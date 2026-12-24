//LIM_20261224 : 독립 서버 저장소에 연결
import type {Database as D1Database} from '../server/storage';
//LIM_20261223 : 직원 비밀번호 검증, 불투명 세션 식별자와 만료 처리
import {randomBytes,createHash,scryptSync,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';

export const cookieName='__Host-wisfac';
export const cookieFor=(value:string,seconds?:number)=>
  cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax'+(seconds===undefined?'':'; Max-Age='+seconds);
export const randomKey=(bytes=32)=>randomBytes(bytes).toString('hex');
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export function passwordHash(password:string,salt=randomKey(16)){
  const derived=scryptSync(password,salt,32,{N:16384,r:8,p:5,maxmem:32*1024*1024});
  return 'scrypt-v1$'+salt+'$'+derived.toString('hex');
}
export function verifyPassword(password:string,stored?:string){
  const [scheme,salt,hash]=(stored||'').split('$');
  const actual=passwordHash(password,salt||randomKey(16)).split('$')[2];
  return scheme==='scrypt-v1'&&/^[a-f0-9]{64}$/.test(hash)&&timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(hash,'hex'));
}
export function sessionToken(req:Request){
  return (req.headers.get('cookie')||'').split(';').map(v=>v.trim())
    .find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
}
export function activity(db:D1Database,member:string,event:string,actor:string,conditional=false){
  return db.prepare('INSERT INTO account_history(id,at,member,event,actor) SELECT ?,?,?,?,?'+(conditional?' WHERE changes()=1':''))
    .bind(crypto.randomUUID(),new Date().toISOString(),member,event,actor);
}
export async function employeeIdentity(req:Request,db:D1Database){
  const token=sessionToken(req);
  if(!/^[0-9a-f]{64}$/.test(token))return null;
  const row=await db.prepare(`SELECT a.member AS id, a.login, a.email, s.digest FROM employee_sessions s
    JOIN employee_accounts a ON a.member=s.member AND a.epoch=s.epoch
    WHERE s.digest=? AND s.expires>?`).bind(digest(token),Date.now())
    .first<{id:string,login:string,email:string,digest:string}>();
  return row;
}
//LIM_20261223 : 반복 시도는 계정별 및 접속 경로별로 제한하고 원래 주소는 저장하지 않음
export async function allowed(db:D1Database,req:Request,kind:string,login:string){
  const now=Date.now(), until=now+15*60*1000;
  const source=req.headers.get('cf-connecting-ip');
  const bump=(key:string)=>db.prepare(`INSERT INTO login_limits(key,hits,expires) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN expires<=? THEN 1 ELSE hits+1 END,
    expires=CASE WHEN expires<=? THEN ? ELSE expires END RETURNING hits`).bind(digest(key),until,now,now,until);
  const [byLogin,byNetwork]=await db.batch<{hits:number}>([
    bump(kind+':id:'+login),bump(kind+':source:'+(source||'shared')),
    db.prepare('DELETE FROM login_limits WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM employee_sessions WHERE expires<=?').bind(now)
  ]);
  return byLogin.results[0].hits<=10&&byNetwork.results[0].hits<=(source?(kind==='register'?25:150):400);
}
