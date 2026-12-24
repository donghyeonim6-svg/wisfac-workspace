//LIM_20261224 : 독립 서버 저장소에 연결
//LIM_20261223 : 본인 가입 신청과 관리자 전용 직원·부서 권한 관리, 변경 전후 감사 기록
import {env} from '../../../server/storage';
import {identity,authorize,json,sameSite,denied,conflict,parseMember,stillAllowed,versionOf} from '../../../lib/membership';
import {cleanGrants,mayManage} from '../../../lib/access.mjs';
//LIM_20261224 : 저장된 부서만 노출하고 변경과 삭제는 전용 트랜잭션으로 처리
import {manageDepartment,departmentQuery,membershipSnapshot} from '../../../lib/departments';
import {retiredTeam} from '../../../lib/domain.mjs';
export const dynamic='force-dynamic';
const error=()=>json({error:'권한 정보를 처리하지 못했습니다. 다시 시도해 주세요.'},503);
const bad=()=>json({error:'이름, 부서, 상태 및 권한 값을 확인하세요.'},400);
const profile=(m:any)=>({name:m.name,department:m.department,role:m.role,status:m.status,grants:m.grants});
export async function GET(req:Request){
  try{
    const c=await authorize(req);
    if(c instanceof Response)return c;
    if(!c.user.admin)return denied();
    //LIM_20261223 : 승인에 필요한 직원 정보만 조인하며 비밀번호 및 보안 정보는 응답에서 제외
    const [people,departments,logs,history]=await c.db.batch([
      c.db.prepare('SELECT m.*,a.login,a.employee_no AS employeeNo,a.position FROM members m LEFT JOIN employee_accounts a ON a.member=m.id ORDER BY m.changed DESC'),
      c.db.prepare(departmentQuery),
      c.db.prepare('SELECT * FROM permission_log ORDER BY at DESC LIMIT 100'),
      //LIM_20261224 : 탈퇴 후에도 계정 이력을 유지하고 재가입 계정과 구분
      c.db.prepare('SELECT h.*,a.login,m.name FROM account_history h LEFT JOIN members m ON m.id=h.member LEFT JOIN employee_accounts a ON a.member=h.member ORDER BY h.at DESC LIMIT 100')
    ]);
    //LIM_20261224 : 부서 목록에서 폐지 팀을 빼되 소속 변경 전까지 기존 직원의 상속 권한 유지
    const presets=departments.results.map((d:any)=>({...d,grants:JSON.parse(String(d.grants))}));
    const peopleList=people.results.map(parseMember).map(m=>retiredTeam(m.department)
      ?{...m,priorPreset:presets.find(d=>d.department===m.department)}:m);
    return json({me:c.uid,history:history.results,people:peopleList,
      //LIM_20261224 : 삭제 확인 화면에서 본 직원 구성을 서버에서 대조할 수 있도록 표시
      departments:presets.filter(d=>!retiredTeam(d.department)).map(d=>({...d,
        snapshot:membershipSnapshot(peopleList.filter(m=>m.department===d.department))})),
      logs:logs.results.map((l:any)=>({...l,previous:JSON.parse(String(l.previous)),current:JSON.parse(String(l.current))}))});
  }catch{return error();}
}
export async function POST(req:Request){
  try{
    const who=await identity(req);
    if(!who)return json({error:'로그인이 필요합니다.'},401);
    if(!sameSite(req)||!req.headers.get('content-type')?.startsWith('application/json'))return denied();
    const raw=await req.text();
    if(raw.length>5000)return bad();
    const p=JSON.parse(raw);
    const name=typeof p.name==='string'?p.name.trim():'';
    const department=typeof p.department==='string'?p.department.trim():'';
    //LIM_20261224 : 계정 삭제는 수정 폼 대신 서버에 저장된 직원 정보로만 처리
    //LIM_20261224 : 직급만 수정할 때는 소속과 권한을 전달받지 않음
    if(p.action!=='delete'&&p.action!=='updatePosition'&&(!department||department.length>40||/[\x00-\x1F]/.test(department+name)))return bad();
    //LIM_20261224 : 구버전 앱에서도 통합 팀 신설 및 배정은 거부하고 기존 계정의 차단은 허용
    const retired=retiredTeam(department);
    const selectTeam=()=>json({error:'생산팀 또는 CS팀을 선택해 주세요.'},400);
    if(retired&&p.action!=='delete'&&!(p.action==='member'&&p.status==='blocked'))return selectTeam();
    const at=new Date().toISOString();
    if(p.action==='request'){
      if(!name||name.length>40)return bad();
      const result=await env.DB!.prepare(`INSERT OR IGNORE INTO members (id,email,role,name,department,status,changed)
        SELECT ?,?,'viewer',?,?,'pending',? WHERE EXISTS(SELECT 1 FROM departments WHERE department=?)`).bind(who.id,who.email,name,department,at,department).run();
      return result.meta.changes?json({ok:true}):conflict();
    }
    const c=await authorize(req);
    if(c instanceof Response)return c;
    if(!c.user.admin)return denied();
    const {db,member}=c;
    if(!Number.isSafeInteger(p.version)||p.version<0)return bad();
    //LIM_20261224 : 소유자 본인의 이름·부서·직급만 수정하고 역할·상태·권한은 변경하지 않음
    if(p.action==='ownerProfile'){
      if(member.role!=='admin'||p.id!==c.uid)return denied();
      const position=typeof p.position==='string'?p.position.trim():'';
      if(!name||name.length>40||!position||position.length>40||/[\x00-\x1F\x7F]/.test(name+department+position))
        return json({error:'이름과 직급은 각각 1~40자로 입력하세요.'},400);
      if(member.version!==p.version||!Number.isSafeInteger(p.deptVersion))return conflict();
      const prior=await db.prepare('SELECT position FROM employee_accounts WHERE member=?').bind(c.uid).first();
      if(!prior)return conflict();
      const [changed]=await db.batch([
        db.prepare(`UPDATE members SET name=?,department=?,changed=?,version=version+1
          WHERE id=? AND role='admin' AND ${stillAllowed}
          AND EXISTS(SELECT 1 FROM departments WHERE department=? AND version=?)`)
          .bind(name,department,at,c.uid,...versionOf(member),department,p.deptVersion),
        db.prepare('UPDATE employee_accounts SET position=? WHERE member=? AND changes()=1').bind(position,c.uid),
        db.prepare(`INSERT INTO permission_log(id,at,actor,target,previous,current)
          SELECT ?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),at,c.email,member.email,
            JSON.stringify({name:member.name,department:member.department,position:prior.position,grants:{}}),
            JSON.stringify({name,department,position,grants:{}}))
      ]);
      return changed.meta.changes?json({ok:true}):conflict();
    }
    //LIM_20261224 : 진급 시 선택한 직원의 직급만 변경하고 기존 권한과 로그인 상태 유지
    if(p.action==='updatePosition'){
      const position=typeof p.position==='string'?p.position.trim():'';
      if(typeof p.id!=='string'||!position||position.length>40||/[\x00-\x1F\x7F]/.test(position))
        return json({error:'직급은 1~40자로 입력하세요.'},400);
      const row=await db.prepare(`SELECT m.id,m.role,m.email,m.version,a.position FROM members m
        JOIN employee_accounts a ON a.member=m.id WHERE m.id=?`).bind(p.id).first<any>();
      if(!row||row.version!==p.version)return conflict();
      if(!mayManage(member,row,row.role))return denied();
      if(row.position===position)return json({ok:true,version:row.version});
      const [changed]=await db.batch([
        db.prepare(`UPDATE members SET changed=?,version=version+1
          WHERE id=? AND version=? AND role=? AND ${stillAllowed}`).bind(at,row.id,row.version,row.role,...versionOf(member)),
        db.prepare('UPDATE employee_accounts SET position=? WHERE member=? AND changes()=1').bind(position,row.id),
        db.prepare(`INSERT INTO permission_log(id,at,actor,target,previous,current)
          SELECT ?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),at,c.email,row.email,
            JSON.stringify({position:row.position,grants:{}}),JSON.stringify({position,grants:{}}))
      ]);
      return changed.meta.changes?json({ok:true,version:row.version+1}):conflict();
    }
    //LIM_20261224 : 관리자 권한과 대상 버전을 다시 확인한 경우에만 계정·세션·인계 요청을 함께 삭제
    if(p.action==='delete'){
      if(typeof p.id!=='string'||!p.id||typeof p.confirm!=='string')return bad();
      const row=await db.prepare(`SELECT m.*,a.login FROM members m
        LEFT JOIN employee_accounts a ON a.member=m.id WHERE m.id=?`).bind(p.id).first<any>();
      if(!row||row.version!==p.version)return conflict();
      if(!mayManage(member,row,row.role))return denied();
      const identifier=row.login||row.email;
      if(!identifier||p.confirm.trim()!==identifier)return json({error:'삭제할 계정의 아이디 또는 이메일을 정확히 입력하세요.'},400);
      //LIM_20261224 : 이력에 기록된 이번 작업의 고유 번호로 후속 작업을 제한하고 업무 원본은 보존
      const marker=crypto.randomUUID();
      const guard='EXISTS(SELECT 1 FROM permission_log WHERE id=?)';
      const [removed]=await db.batch([
        db.prepare(`DELETE FROM members WHERE id=? AND version=? AND role=? AND role<>'admin'
          AND id<>? AND ${stillAllowed}`).bind(row.id,row.version,row.role,c.uid,...versionOf(member)),
        db.prepare(`INSERT INTO permission_log(id,at,actor,target,previous,current)
          SELECT ?,?,?,?,?,? WHERE changes()=1`).bind(marker,at,c.email,'직원 삭제 · '+identifier,
          JSON.stringify(profile(parseMember(row))),JSON.stringify({status:'deleted',grants:{}})),
        db.prepare(`INSERT INTO account_history(id,at,member,event,actor)
          SELECT ?,?,?,?,? WHERE ${guard}`).bind(marker,at,row.id,'계정 삭제 · '+identifier,c.email,marker),
        db.prepare(`DELETE FROM employee_sessions WHERE member=? AND ${guard}`).bind(row.id,marker),
        db.prepare(`DELETE FROM ownership_requests WHERE (sender=? OR recipient=?) AND ${guard}`).bind(row.id,row.id,marker),
        db.prepare(`DELETE FROM employee_accounts WHERE member=? AND ${guard}`).bind(row.id,marker)
      ]);
      return removed.meta.changes===1?json({ok:true}):conflict();
    }
    if(p.action==='department'||p.action==='deleteDepartment')return manageDepartment(c,p);
    let grants;
    try{grants=cleanGrants(p.grants);}catch{return bad();}
    const dept=await db.prepare('SELECT * FROM departments WHERE department=?').bind(department).first<any>();
    const known=!!dept;
    let change,previous,current,target;
    if(p.action==='member'){
      if(!name||name.length>40||!['active','blocked'].includes(p.status)||typeof p.id!=='string')return bad();
      const row=await db.prepare('SELECT * FROM members WHERE id=?').bind(p.id).first<any>();
      if(!row||!mayManage(member,row,p.role))return denied();
      if(retired&&row.department!==department)return selectTeam();
      if(!known&&(p.status==='active'||row.department!==department))return json({error:'등록된 부서를 선택하거나 부서 관리에서 먼저 추가하세요.'},400);
      if((dept?.version||0)!==p.deptVersion||row.version!==p.version)return conflict();
      previous=profile(parseMember(row));current={name,department,role:p.role,status:p.status,grants};target=row.email;
      change=db.prepare(`UPDATE members SET name=?,department=?,role=?,status=?,grants=?,changed=?,version=version+1
        WHERE id=? AND version=? AND COALESCE((SELECT version FROM departments WHERE department=?),-1)=?
        AND ${stillAllowed}`).bind(name,department,p.role,p.status,JSON.stringify(grants),at,p.id,p.version,department,known?p.deptVersion:-1,...versionOf(member));
    }else return bad();
    //LIM_20261223 : 동일 트랜잭션에서 성공한 변경에 대해서만 로그를 남김
    const log=db.prepare(`INSERT INTO permission_log(id,at,actor,target,previous,current)
      SELECT ?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),at,c.email,target,JSON.stringify(previous),JSON.stringify(current));
    //LIM_20261223 : 차단과 역할 변경 시 기존 세션과 재설정 코드의 재사용을 차단
    const writes=[change,log];
    if(p.action==='member'&&(p.status==='blocked'||(previous as any).role!==p.role)){
      writes.push(db.prepare('UPDATE employee_accounts SET epoch=epoch+1,reset_hash=NULL,reset_until=NULL WHERE member=? AND changes()=1').bind(p.id));
      writes.push(db.prepare('DELETE FROM employee_sessions WHERE member=? AND changes()=1').bind(p.id));
    }
    const [result]=await db.batch(writes);
    return result.meta.changes?json({ok:true}):conflict();
  }catch(e){return e instanceof SyntaxError?bad():error();}
}
