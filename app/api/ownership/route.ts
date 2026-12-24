//LIM_20261224 : 소유자가 승인된 직원에게 인계를 요청하고 지정된 본인만 수락하도록 제한
import {authorize,conflict,denied,json,parseMember,sameSite} from '../../../lib/membership';
import {allowed,digest,sessionToken,verifyPassword} from '../../../lib/employee';
import {validHandoff} from '../../../lib/ownership';

export const dynamic='force-dynamic';
const bad=(error='이전 요청을 확인하세요.')=>json({error},400);
const stale=()=>json({error:'요청이 만료되었거나 계정이 변경되었습니다. 새로고침 후 확인하세요.'},409);
const profile=(m:any)=>({name:m.name,department:m.department,status:m.status,role:m.role,grants:m.grants});

export async function POST(req:Request){
 try{
  //LIM_20261224 : 잘못된 출처의 요청도 크기를 제한한 뒤 본문을 소비해 연결 재사용 오류 방지
  if(Number(req.headers.get('content-length'))>4096)return bad();
  const raw=await req.text();
  if(raw.length>4096)return bad();
  if(!sameSite(req)||req.headers.get('content-type')?.split(';')[0]!=='application/json')return denied();
  const p=JSON.parse(raw);
  const c=await authorize(req);
  if(c instanceof Response)return c;
  const {db,uid,member,user}=c;
  const offer=p?.action==='offer';
  if(offer&&!user.owner)return denied();
  if(!offer&&(!['accept','decline','cancel'].includes(p?.action)||typeof p.requestId!=='string'))return bad();

  //LIM_20261224 : 직원 계정은 요청·수락 시 본인 비밀번호를 재확인하고 저장 시 세션도 다시 확인
  const session=user.employee?`EXISTS(SELECT 1 FROM employee_sessions e JOIN employee_accounts a
    ON a.member=e.member AND a.epoch=e.epoch WHERE e.member=? AND e.digest=? AND e.expires>unixepoch()*1000)`:'1';
  const sessionArgs=user.employee?[uid,digest(sessionToken(req))]:[];
  async function authenticate(){
    if(!user.employee)return;
    const a=await db.prepare('SELECT login,password_hash FROM employee_accounts WHERE member=?').bind(uid)
      .first<{login:string,password_hash:string}>();
    if(!a||typeof p.password!=='string'||!p.password||p.password.length>128)return bad('본인 비밀번호를 입력하세요.');
    if(!await allowed(db,req,'ownership',a.login))return json({error:'시도 횟수를 초과했습니다. 15분 후 다시 시도하세요.'},429);
    if(!verifyPassword(p.password,a.password_hash))return bad('본인 비밀번호를 확인하세요.');
  }
  if(offer){
    if(typeof p.id!=='string'||p.id===uid||p.sender!==uid)return denied();
    const to=await db.prepare(`SELECT m.*,a.login,a.epoch FROM members m LEFT JOIN employee_accounts a
      ON a.member=m.id WHERE m.id=? AND m.status='active' AND m.role IN ('manager','editor','viewer')`)
      .bind(p.id).first<any>();
    if(!to||(p.id.startsWith('employee:')&&!to.login))return denied();
    if(to.version!==p.version||member.version!==p.senderVersion)return conflict();
    if(!p.confirm||p.confirm!==(to.login||to.email))return bad('선택한 직원의 아이디 또는 이메일을 정확히 입력하세요.');
    const error=await authenticate();
    if(error)return error;
    //LIM_20261224 : 기존 유효 요청은 덮어쓰지 않고 24시간이 지나면 새 요청 허용
    const result=await db.prepare(`INSERT OR REPLACE INTO ownership_requests
      (workspace,request_id,sender,recipient,sender_version,recipient_version,recipient_epoch,expires)
      SELECT 'main',?,s.id,t.id,s.version,t.version,COALESCE(a.epoch,-1),unixepoch()+86400
      FROM members s JOIN members t ON t.id=? LEFT JOIN employee_accounts a ON a.member=t.id
      WHERE s.id=? AND s.role='admin' AND s.version=? AND t.version=? AND t.status='active'
        AND t.role IN ('manager','editor','viewer') AND COALESCE(a.epoch,-1)=?
        AND ${session} AND NOT EXISTS(${validHandoff})`)
      .bind(crypto.randomUUID(),to.id,uid,member.version,to.version,to.epoch??-1,...sessionArgs).run();
    return result.meta.changes?json({ok:true}):conflict();
  }

  const request=await db.prepare(validHandoff+' AND r.request_id=?').bind(p.requestId).first<any>();
  if(!request)return stale();
  if(uid!==(p.action==='cancel'?request.sender:request.recipient))return denied();
  if(p.action!=='accept'){
    const result=await db.prepare(`DELETE FROM ownership_requests WHERE workspace='main' AND request_id=? AND ${session}`)
      .bind(p.requestId,...sessionArgs).run();
    return result.meta.changes?json({ok:true}):stale();
  }
  const error=await authenticate();
  if(error)return error;
  const prior=parseMember(await db.prepare('SELECT * FROM members WHERE id=?').bind(request.sender).first());
  const at=new Date().toISOString(),marker=crypto.randomUUID();
  const from=profile(prior),to=profile(member);
  //LIM_20261224 : 일괄 처리 안에서 요청·권한을 다시 검사한 후 성공한 인계에만 두 계정의 변경 이력 기록
  const guard='EXISTS(SELECT 1 FROM permission_log WHERE id=?)';
  const [saved]=await db.batch([
    db.prepare(`INSERT INTO permission_log(id,at,actor,target,previous,current)
      SELECT ?,?,?,?,?,? WHERE EXISTS(${validHandoff} AND r.request_id=? AND r.recipient=?)
      AND (SELECT count(*) FROM members WHERE role='admin')=1 AND ${session}`)
      .bind(marker,at,c.email,'소유권 인계 · '+prior.email,JSON.stringify(from),JSON.stringify({...from,role:'viewer',grants:{}}),
        p.requestId,uid,...sessionArgs),
    db.prepare(`INSERT INTO permission_log(id,at,actor,target,previous,current) SELECT ?,?,?,?,?,? WHERE ${guard}`)
      .bind(crypto.randomUUID(),at,prior.email,'소유권 인수 · '+member.email,JSON.stringify(to),
        JSON.stringify({...to,role:'admin',grants:{}}),marker),
    db.prepare(`UPDATE members SET role=CASE WHEN id=? THEN 'admin' ELSE 'viewer' END,
      status='active',grants='{}',changed=?,version=version+1 WHERE id IN (?,?) AND ${guard}`)
      .bind(uid,at,uid,prior.id,marker),
    //LIM_20261224 : 기존 기기와 미사용 재설정 코드로 새 권한을 얻지 못하도록 양측 세션 폐기
    db.prepare(`UPDATE employee_accounts SET epoch=epoch+1,reset_hash=NULL,reset_until=NULL
      WHERE member IN (?,?) AND ${guard}`).bind(uid,prior.id,marker),
    db.prepare(`DELETE FROM employee_sessions WHERE member IN (?,?) AND ${guard}`).bind(uid,prior.id,marker),
    db.prepare(`DELETE FROM ownership_requests WHERE request_id=? AND ${guard}`).bind(p.requestId,marker)
  ]);
  return saved.meta.changes?json({ok:true}):stale();
 }catch(e){
  return e instanceof SyntaxError?bad():json({error:'인계 요청을 처리할 수 없습니다. 새로고침 후 상태를 확인하세요.'},503);
 }
}
