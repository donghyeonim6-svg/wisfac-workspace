//LIM_20261224 : 독립 서버 저장소에 연결
//LIM_20261223 : 채널별 쓰기 전용 키로 신규 메시지를 수신하며 원문 조회·업무 변경은 허용하지 않음
import {env} from '../../../server/storage';
import {createHash} from 'node:crypto';
import {documentType} from '../../../lib/trade.mjs';
import {digest} from '../../../lib/employee';
import {json,denied} from '../../../lib/membership';
import {sources} from '../../../lib/records.mjs';
import {receive} from '../../../lib/field-store';
export const dynamic='force-dynamic';
export async function POST(req:Request){
 try{
  const db=env.DB!,source=new URL(req.url).searchParams.get('source')||'';
  const key=req.headers.get('x-wisfac-key')||'';
  if(!sources.slice(0,4).includes(source)||!/^[0-9a-f]{64}$/.test(key))return denied();
  const hash=digest(key);
  const feed=await db.prepare('SELECT folder FROM record_feeds WHERE source=? AND digest=?').bind(source,hash).first<{folder:string}>();
  if(!feed)return denied();
  //LIM_20261223 : 온전한 원본 파일만 비공개 저장소에 보관하며 같은 메일·이름·내용의 재시도는 한 번만 기록
  if(source==='Outlook'&&req.headers.get('content-type')==='application/octet-stream'){
   const mid=req.headers.get('x-wisfac-message')||'';
   const filename=decodeURIComponent(req.headers.get('x-wisfac-name')||'');
   const category=documentType(filename);
   if(Number(req.headers.get('content-length'))>10000000)return json({error:'10MB 제한'},413);
   const file=await req.arrayBuffer();
   if(!category||!mid||mid.length>1024)return json({error:'견적서 또는 발주서 파일명을 확인하세요.'},400);
   if(!env.BUCKET)return json({error:'원본 저장소 연결 오류'},503);
   const fp=digest(JSON.stringify([source,'feed',mid]));
   const row=await db.prepare("SELECT id,received,details FROM field_records WHERE fingerprint=? AND source='Outlook' AND stage<>'discarded'").bind(fp).first<any>();
   if(!row)return json({error:'메일을 먼저 저장하세요.'},409);
   if(!file.byteLength||file.byteLength>10000000)return json({error:'10MB 제한'},413);
   const id=digest(JSON.stringify([row.id,filename,createHash('sha256').update(new Uint8Array(file)).digest('hex')]));
   if(await db.prepare('SELECT id FROM trade_docs WHERE id=?').bind(id).first())return json({duplicate:true});
   await env.BUCKET.put('trade/'+id,file);
   const saved=await db.prepare(`INSERT OR IGNORE INTO trade_docs (id,record,category,name,format,size,received,subject)
     SELECT ?,?,?,?,'attachment',?,?,? WHERE EXISTS(SELECT 1 FROM record_feeds WHERE source=? AND digest=?)`)
    .bind(id,row.id,category,filename,file.byteLength,row.received,JSON.parse(row.details).title,source,hash).run();
   return json({duplicate:!saved.meta.changes},saved.meta.changes?201:200);
  }
  if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON required'},415);
  const large=()=>json({error:'본문 용량 초과. 원문을 잘라서 저장하지 않았습니다.'},413);
  if(Number(req.headers.get('content-length'))>4000000)return large();
  const data=await req.text();
  if(data.length>4000000)return large();
  const p=JSON.parse(data);
  if(p?.action==='check')return json({ready:true});
  if(!p||typeof p.messageId!=='string'||!p.messageId.trim()||p.messageId.length>1024||
     typeof p.body!=='string'||typeof p.subject!=='string'||!(p.body+p.subject).trim()||
     typeof p.receivedAt!=='string'||!Number.isFinite(Date.parse(p.receivedAt)))return json({error:'형식을 확인하세요.'},400);
  const raw=(p.subject?'제목: '+p.subject+'\n\n':'')+p.body;
  if(new TextEncoder().encode(raw).length>1400000)return large();
  const result=await receive(db,source,p.messageId,new Date(p.receivedAt).toISOString(),raw,{feed:hash});
  return json(result,result.duplicate?200:201);
 }catch(e){return json({error:'수신 실패'},e instanceof SyntaxError?400:503);}
}
