//LIM_20261223 : 관리자 원문 검토, 장비별 이력 검색 및 메뉴 권한이 있는 직원에게 확정본만 표시
import {authorize,denied,json,sameSite,conflict,stillAllowed,versionOf} from '../../../lib/membership';
//LIM_20261224 : 업무 기록 변경자의 원문을 보존하고 조회할 때 직급 추가
import {activePeopleQuery,actorLabels} from '../../../lib/staff-labels';
import {digest,randomKey} from '../../../lib/employee';
import {machines,receive,trail} from '../../../lib/field-store';
import {sources,validateDetails} from '../../../lib/records.mjs';
export const dynamic='force-dynamic';
const fail=()=>json({error:'업무 기록을 처리하지 못했습니다. 다시 시도하세요.'},503);
const bad=(error:string)=>json({error},400);
const valid=(c:any)=>c.user.permissions.records>0&&c.user.permissions.equipment>0;
export async function GET(req:Request){
 try{
  const c=await authorize(req);if(c instanceof Response)return c;
  if(!valid(c))return denied();
  const {db,user}=c,params=new URL(req.url).searchParams;
  const id=params.get('id');
  if(id){
    if(!user.admin)return denied();
    const r=await db.prepare('SELECT raw FROM field_records WHERE id=?').bind(id).first();
    if(!r)return json({error:'기록이 없습니다.'},404);
    const log=await db.prepare('SELECT at,actor,event FROM record_trail WHERE record=? ORDER BY at DESC LIMIT 50').bind(id).all();
    const docs=await db.prepare('SELECT id,category,name,format FROM trade_docs WHERE record=?').bind(id).all();
    const actor=actorLabels((await db.prepare(activePeopleQuery).all()).results);
    return json({raw:r.raw,log:log.results.map(l=>({...l,actorLabel:actor(l.actor)})),docs:docs.results});
  }
  const where=[user.admin?"stage<>'discarded'":"stage IN ('open','closed')"];
  const values:string[]=[];
  for(const key of ['device','source']){
    const v=params.get(key);if(v){where.push(key+'=?');values.push(v);}
  }
  for(const word of (params.get('q')||'').trim().slice(0,160).split(/\s+/).filter(Boolean).slice(0,8)){
    where.push('instr(lower(details),lower(?))>0');values.push(word);
  }
  const clause=where.join(' AND '),stage=params.get('stage')||'';
  const offset=Math.max(0,Math.trunc(Number(params.get('offset'))||0));
  const [stats,items]=await db.batch<any>([
    db.prepare('SELECT stage,count(*) AS num FROM field_records WHERE '+clause+' GROUP BY stage').bind(...values),
    db.prepare(`SELECT id,received,source,stage,device,details,reviewer,version,updated FROM field_records WHERE ${clause}
      AND (?='' OR stage=?) ORDER BY received DESC,id LIMIT 30 OFFSET ?`).bind(...values,stage,stage,offset)
  ]);
  const feeds=user.owner?(await db.prepare('SELECT source,changed,last FROM record_feeds').all()).results:[];
  return json({items:items.results.map(r=>({...r,details:JSON.parse(r.details)})),counts:Object.fromEntries(stats.results.map(r=>[r.stage,r.num])),feeds});
 }catch{return fail();}
}
export async function POST(req:Request){
 try{
  if(!sameSite(req)||!req.headers.get('content-type')?.startsWith('application/json'))return denied();
  if(Number(req.headers.get('content-length'))>500000)return bad('한 번에 10만 자까지 가능합니다.');
  const raw=await req.text();if(raw.length>500000)return bad('입력이 너무 깁니다.');
  const c=await authorize(req);if(c instanceof Response)return c;
  if(!valid(c)||c.user.permissions.records<2)return denied();
  const {db,user,member}=c,p=JSON.parse(raw);
  const now=new Date().toISOString();
  if(p.action==='connect'||p.action==='disconnect'){
    if(!user.owner||!sources.slice(0,4).includes(p.source))return denied();
    const token=randomKey();
    const sql=p.action==='connect'?db.prepare(`INSERT INTO record_feeds(source,folder,digest,scope,changed,actor,last)
      VALUES (?,'',?,'text',?,?,'') ON CONFLICT(source) DO UPDATE SET digest=excluded.digest,changed=excluded.changed,actor=excluded.actor,last=''`)
      .bind(p.source,digest(token),now,c.email):db.prepare('DELETE FROM record_feeds WHERE source=?').bind(p.source);
    await db.batch([sql,trail(db,p.source,c.email,p.action==='connect'?'연동 키 발급':'연동 해제')]);
    return json(p.action==='connect'?{token}:{ok:true});
  }
  if(p.action==='submit'){
    if(!sources.includes(p.source)||typeof p.raw!=='string'||!p.raw.trim()||p.raw.length>100000)return bad('원문은 1~100,000자로 입력하세요.');
    const stamp=p.received?new Date(p.received):new Date();
    if(!Number.isFinite(stamp.getTime()))return bad('날짜를 확인하세요.');
    return json(await receive(db,p.source,digest(p.raw.trim()+'|'+(p.received||'')),stamp.toISOString(),p.raw,{member,actor:c.email}));
  }
  if(!user.admin||!['publish','discard'].includes(p.action)||typeof p.id!=='string')return denied();
  const old=await db.prepare('SELECT stage,version FROM field_records WHERE id=?').bind(p.id).first<any>();
  if(!old||old.version!==p.version||old.stage==='discarded')return conflict();
  const discard=p.action==='discard';
  if(discard&&old.stage!=='draft')return denied();
  let device='',details='{}';
  if(!discard){
    if(!['open','closed'].includes(p.stage))return bad('처리 상태를 선택하세요.');
    const linked=p.device?(await machines(db)).find(d=>d.id===p.device):null;
    if(p.device&&!linked)return bad('장비를 다시 선택하세요.');
    if(linked){device=linked.id;Object.assign(p.details,{customer:linked.customer,model:linked.model,serial:linked.serial});}
    try{details=JSON.stringify(validateDetails(p.details));}catch(e){return bad((e as Error).message);}
  }
  const stage=discard?'discarded':p.stage;
  const update=db.prepare(`UPDATE field_records SET device=?,details=?,stage=?,raw=CASE WHEN ?='discarded' AND NOT EXISTS(SELECT 1 FROM trade_docs t WHERE t.record=field_records.id AND t.format='body') THEN '' ELSE raw END,
    updated=?,reviewer=?,version=version+1 WHERE id=? AND version=? AND ${stillAllowed}`)
    .bind(device,details,stage,stage,now,c.email,p.id,p.version,...versionOf(member));
  const [result]=await db.batch([update,trail(db,p.id,c.email,discard?'검토 제외 (보관 문서 유지)':stage==='closed'?'처리 완료':'진행 중으로 저장')]);
  return result.meta.changes?json({ok:true}):conflict();
 }catch(e){return e instanceof SyntaxError?bad('요청 형식을 확인하세요.'):fail();}
}
