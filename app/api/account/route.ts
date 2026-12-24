//LIM_20261224 : 독립 서버 저장소에 연결
//LIM_20261223 : 자체 회원가입·로그인·로그아웃 및 일회용 비밀번호 재설정
//LIM_20261224 : 직원 계정 비밀번호 최소 길이를 화면과 동일하게 적용
import {timingSafeEqual} from 'node:crypto';
import {MIN_PASSWORD_LENGTH} from '../../../lib/password-policy';
import {env} from '../../../server/storage';
import {json,denied,sameSite,authorize,stillAllowed,versionOf,conflict} from '../../../lib/membership';
import {activity,allowed,cookieFor,digest,employeeIdentity,passwordHash,randomKey,sessionToken,verifyPassword} from '../../../lib/employee';
import {mayManage} from '../../../lib/access.mjs';
//LIM_20261224 : 직접 입력한 폐지 부서로 신규 가입하는 경우도 차단
//LIM_20261224 : 회원가입에는 공개 가능한 부서 이름만 제공하고 폐지된 부서로 가입 방지
import {publicDepartments} from '../../../lib/departments';
import {retiredTeam} from '../../../lib/domain.mjs';
export const dynamic='force-dynamic';
const bad=(error:string)=>json({error},400);
const clean=(v:unknown)=>typeof v==='string'?v.trim():'';
const clear=()=>{const r=json({ok:true});r.headers.set('Set-Cookie',cookieFor('',0));return r;};
const day=86400;
const loginError=()=>json({error:'아이디 또는 비밀번호를 확인하세요.'},401);
const invalidCode=()=>bad('아이디와 재설정 코드를 확인하세요. 코드는 발급 후 15분간 유효합니다.');
const duplicate=()=>json({error:'이미 신청한 아이디, 사번 또는 이메일입니다. 기존 계정이 없다면 관리자에게 문의하세요.'},409);
export async function GET(req:Request){
  if(new URL(req.url).searchParams.get('departments')==='1')return json({departments:await publicDepartments(env.DB)});
  //LIM_20261223 : 로그인 성공 후 동일 브라우저에서 세션 쿠키 전달 여부 확인
  return json({signedIn:!!(await employeeIdentity(req,env.DB!)),cookieReceived:!!sessionToken(req)});
}
export async function POST(req:Request){
  try{
    if(Number(req.headers.get('content-length'))>8192)return bad('입력 길이를 확인하세요.');
    const raw=await req.text();
    if(!sameSite(req)||!req.headers.get('content-type')?.startsWith('application/json'))return denied();
    if(raw.length>8192)return bad('입력 길이를 확인하세요.');
    const p=JSON.parse(raw);
    const db=env.DB!;
    const action=p?.action;
    if(action==='logout'){
      const current=await employeeIdentity(req,db);
      if(current)await db.batch([
        db.prepare('DELETE FROM employee_sessions WHERE digest=?').bind(current.digest),
        activity(db,current.id,'로그아웃',current.login,true)
      ]);
      return clear();
    }
    if(action==='issue'){
      const c=await authorize(req);
      if(c instanceof Response)return c;
      if(!c.user.admin||typeof p.id!=='string')return denied();
      const row=await db.prepare('SELECT * FROM members WHERE id=?').bind(p.id).first<any>();
      if(!row||row.status!=='active'||!mayManage(c.member,row,row.role))return denied();
      if(row.version!==p.version)return conflict();
      const code=randomKey(16);
      const [saved]=await db.batch([
        db.prepare(`UPDATE employee_accounts SET reset_hash=?,reset_until=? WHERE member=?
          AND EXISTS(SELECT 1 FROM members WHERE id=? AND version=?) AND ${stillAllowed}`)
          .bind(digest(code),Date.now()+900000,p.id,p.id,row.version,...versionOf(c.member)),
        activity(db,p.id,'재설정 코드 발급',c.email,true)
      ]);
      return saved.meta.changes?json({code}):conflict();
    }
    if(!['register','login','reset','change'].includes(action))return bad('지원하지 않는 요청입니다.');
    const current=action==='change'?await employeeIdentity(req,db):null;
    if(action==='change'&&!current)return denied();
    const login=current?.login||clean(p.login).toLowerCase();
    const password=typeof p.password==='string'?p.password:'';
    if(!/^[a-z0-9][a-z0-9._-]{3,31}$/.test(login))return bad('아이디는 영문과 숫자로 시작하는 4~32자입니다. 점, 밑줄, 하이픈도 사용할 수 있습니다.');
    if(!password||password.length>128)return bad('비밀번호를 확인하세요.');
    if(action!=='login'&&(Array.from(password).length<MIN_PASSWORD_LENGTH||!password.trim()||password!==p.confirm))
      return bad(`비밀번호는 ${MIN_PASSWORD_LENGTH}~128자로 입력하고 확인란에 동일하게 입력하세요.`);
    if(!await allowed(db,req,action,login))return json({error:'시도 횟수를 초과했습니다. 15분 후 다시 시도하세요.'},429);

    if(action==='register'){
      const name=clean(p.name),department=clean(p.department),position=clean(p.position);
      if(retiredTeam(department))return bad('생산팀 또는 CS팀을 선택해 주세요.');
      const email=clean(p.email).toLowerCase(),employeeNo=clean(p.employeeNo).toUpperCase();
      if(![name,department,position].every(v=>v&&v.length<=40&&!/[\x00-\x1F\x7F]/.test(v))||
        !/^[A-Z0-9_-]{1,32}$/.test(employeeNo)||email.length>200||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return bad('이름, 부서, 직급, 사번 및 회사 이메일을 확인하세요.');
      //LIM_20261224 : 배포자가 가진 초기화 키로만 빈 DB에 소유자 한 명을 생성
      const setup=Object.hasOwn(p,'setupKey');
      const key=process.env.WISFAC_SETUP_KEY;
      if(setup){
        if(!key||key.length<32||typeof p.setupKey!=='string'||
          !timingSafeEqual(Buffer.from(digest(p.setupKey)),Buffer.from(digest(key))))return denied();
        if(Array.from(password).length<15)return bad('첫 소유자는 15자 이상의 비밀번호를 사용하세요.');
      }
      const exists=await db.prepare("SELECT 1 FROM members WHERE role='admin' LIMIT 1").first();
      if(setup&&exists)return json({error:'이미 소유자가 설정되었습니다.'},409);
      if(!setup&&!exists)return json({error:'최초 소유자 설정이 필요합니다.'},409);
      if(!await db.prepare('SELECT 1 FROM departments WHERE department=?').bind(department).first())
        return bad('현재 목록에서 부서를 다시 선택해 주세요.');
      const id='employee:'+crypto.randomUUID();
      const encoded=passwordHash(password);
      //LIM_20261223 : 외부에서 전달된 역할과 승인값은 무시하고 중복 신청은 원자적으로 거절
      const [registered]=await db.batch([
        db.prepare(`INSERT OR IGNORE INTO employee_accounts(member,login,employee_no,position,email,password_hash)
          SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM members WHERE lower(email)=?)
            AND EXISTS(SELECT 1 FROM departments WHERE department=?) AND (?=0 OR NOT EXISTS (SELECT 1 FROM members WHERE role='admin'))`)
          .bind(id,login,employeeNo,position,email,encoded,email,department,Number(setup)),
        db.prepare(`INSERT INTO members(id,email,name,department,role,status,changed)
          SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM employee_accounts WHERE member=?)`)
          .bind(id,email,name,department,setup?'admin':'viewer',setup?'active':'pending',new Date().toISOString(),id),
        activity(db,id,setup?'첫 소유자 설정':'가입 신청',login,true)
      ]);
      return registered.meta.changes?json({pending:!setup},201):duplicate();
    }
    const row=await db.prepare(`SELECT a.member,a.password_hash,a.epoch,a.reset_hash,a.reset_until,m.status
      FROM employee_accounts a JOIN members m ON m.id=a.member WHERE a.login=?`).bind(login).first<any>();
    if(action==='login'){
      if(!verifyPassword(password,row?.password_hash)||!row)return loginError();
      if(row.status!=='active')return json({error:row.status==='pending'?'관리자 승인 대기 중입니다. 승인 후 다시 로그인하세요.':'접근이 차단된 계정입니다. 관리자에게 문의하세요.'},403);
      const token=randomKey(),ttl=p.remember===true?30*day:day/2;
      const [created]=await db.batch([
        db.prepare(`INSERT INTO employee_sessions(digest,member,epoch,expires)
          SELECT ?,a.member,a.epoch,? FROM employee_accounts a JOIN members m ON m.id=a.member
          WHERE a.member=? AND a.epoch=? AND m.status='active'`).bind(digest(token),Date.now()+ttl*1000,row.member,row.epoch),
        activity(db,row.member,'로그인',login,true),
        db.prepare('DELETE FROM login_limits WHERE key=?').bind(digest('login:id:'+login)),
        db.prepare('DELETE FROM employee_sessions WHERE digest=?').bind(digest(sessionToken(req)))
      ]);
      if(!created.meta.changes)return conflict();
      const response=json({ok:true});
      response.headers.set('Set-Cookie',cookieFor(token,p.remember===true?ttl:undefined));
      return response;
    }
    //LIM_20261223 : 재설정 코드는 한 번만 사용하고 기존 기기의 모든 로그인 세션 무효화
    const reset=action==='reset';
    if(reset){
      if(!row||row.status!=='active'||row.reset_until<=Date.now()||row.reset_hash!==digest(clean(p.code)))return invalidCode();
    }else if(!row||current?.id!==row.member||typeof p.previous!=='string'||p.previous.length>128||
      !verifyPassword(p.previous,row.password_hash))return loginError();
    const next=passwordHash(password);
    const [changed]=await db.batch([
      db.prepare(`UPDATE employee_accounts SET password_hash=?,reset_hash=NULL,reset_until=NULL,epoch=epoch+1
        WHERE member=? AND epoch=? AND EXISTS(SELECT 1 FROM members WHERE id=? AND status='active')
        AND (?=0 OR (reset_hash=? AND reset_until>?))`)
        .bind(next,row.member,row.epoch,row.member,Number(reset),digest(clean(p.code)),Date.now()),
      activity(db,row.member,reset?'비밀번호 재설정':'비밀번호 변경',login,true),
      db.prepare('DELETE FROM employee_sessions WHERE member=? AND epoch<>(SELECT epoch FROM employee_accounts WHERE member=?)').bind(row.member,row.member)
    ]);
    return changed.meta.changes?clear():conflict();
  }catch(e){
    return e instanceof SyntaxError?bad('입력값을 확인하세요.'):json({error:'현재 계정 요청을 처리할 수 없습니다. 잠시 후 다시 시도하세요.'},503);
  }
}
