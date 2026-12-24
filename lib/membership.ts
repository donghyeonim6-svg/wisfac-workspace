//LIM_20261224 : 독립 서버 저장소에 연결
//LIM_20261223 : 기존 소유자 보존, 신규 계정 기본 거부, 모든 API에서 로그인 및 최신 권한 확인
//LIM_20261223 : 개인 계정은 직원 세션으로 인증하고 기존 소유자 인증은 별도 유지
import {employeeIdentity,sessionToken} from './employee';
import { env } from '../server/storage';
import {effective,cleanGrants} from './access.mjs';
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function identity(req:Request){
  if(sessionToken(req))return employeeIdentity(req,env.DB!);
  //LIM_20261224 : 외부에서 전달되는 사용자 헤더를 신뢰하지 않고 서버가 발급한 직원 세션만 인정
  return null;
}
export const denied=()=>json({error:'이 작업에 대한 권한이 없습니다.'},403);
export const conflict=()=>json({error:'다른 변경이 먼저 저장되었습니다. 새로고침 후 다시 확인하세요.'},409);
export const sameSite=(req:Request)=>req.headers.get('origin')===new URL(req.url).origin;
export const parseMember=(row:any)=>({...row,grants:cleanGrants(JSON.parse(row.grants)),
  status:row.role==='admin'?'active':row.status});
export async function authorize(req:Request){
  const who=await identity(req);
  if(!who)return json({error:'로그인이 필요합니다.'},401);
  const db=env.DB;
  if(!db)throw Error('DB');
  const row=await db.prepare(`SELECT m.*,d.grants AS preset,COALESCE(d.version,0) AS deptVersion
    FROM members m LEFT JOIN departments d ON d.department=m.department WHERE m.id=?`).bind(who.id).first<any>();
  if(!row)return json({gate:'new',email:who.email,error:'관리자에게 승인을 요청하세요.'},403);
  const member=parseMember(row);
  if(member.status!=='active')return json({gate:member.status,email:who.email,error:'현재 접근할 수 없습니다.'},403);
  const rights=effective(member,cleanGrants(JSON.parse(row.preset||'{}')));
  const employee=true;
  const user={name:employee?member.name+' ('+who.login+')':who.email,employee,role:rights.admin?'admin':member.role,owner:member.role==='admin',...rights};
  return {db,member,user,uid:who.id,email:employee?who.login+' · '+member.name:who.email};
}
//LIM_20261223 : 저장 직전 관리자 차단·부서 권한 변경이 생기면 이전 요청의 반영 방지
export const stillAllowed=`EXISTS (SELECT 1 FROM members m LEFT JOIN departments d
  ON m.department=d.department WHERE m.id=? AND m.version=? AND COALESCE(d.version,0)=?)`;
export const versionOf=(m:any)=>[m.id,m.version,m.deptVersion];
