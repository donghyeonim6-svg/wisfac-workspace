//LIM_20261224 : 독립 서버 저장소에 연결
import type {Database as D1Database} from '../server/storage';
//LIM_20261223 : 승인 전 원문은 관리자 검토함에 보관하고 동일 수신 건은 한 번만 기록
import {categories} from './trade.mjs';
import {extractRecord} from './records.mjs';
import {digest} from './employee';
import {stillAllowed,versionOf} from './membership';
export async function machines(db:D1Database){
 const row=await db.prepare("SELECT payload FROM workspaces WHERE id='main'").first<{payload:string}>();
 return (row?JSON.parse(row.payload).equipment||[]:[]) as any[];
}
export function trail(db:D1Database,id:string,actor:string,event:string){
 return db.prepare('INSERT INTO record_trail (id,record,at,actor,event) SELECT ?,?,?,?,? WHERE changes()=1')
   .bind(crypto.randomUUID(),id,new Date().toISOString(),actor,event);
}
export async function receive(db:D1Database,source:string,key:string,received:string,raw:string,options:{member?:any,actor?:string,feed?:string}){
 const row=extractRecord(raw,await machines(db));
 const id=crypto.randomUUID(),now=new Date().toISOString();
 const author=options.member?.id||'feed';
 const where=options.member?stillAllowed:'EXISTS(SELECT 1 FROM record_feeds WHERE source=? AND digest=?)';
 const bind=options.member?versionOf(options.member):[source,options.feed!];
 const insert=db.prepare(`INSERT OR IGNORE INTO field_records
   (id,source,fingerprint,received,raw,details,stage,device,author,updated,reviewer)
   SELECT ?,?,?,?,?,?,'draft',?,?,?,''
   WHERE ${where}`).bind(id,source,digest(JSON.stringify([source,author,key])),received,raw,JSON.stringify(row.data),
      row.device,author,now,...bind);
 const writes=[insert,trail(db,id,options.actor||source,'검토 요청')];
 //LIM_20261223 : 같은 메일에 두 종류가 있으면 각각의 자료 분류에서 원문에 접근
 if(source==='Outlook'){
   for(const category of categories(raw)){
     writes.push(db.prepare(`INSERT OR IGNORE INTO trade_docs(id,record,category,name,format,size,received,subject)
       SELECT ?,id,?,?,'body',?,received,? FROM field_records WHERE id=?`)
       .bind(digest(id+category),category,category+'_'+received.slice(0,10)+'.txt',
         new TextEncoder().encode(raw).length,row.data.title,id));
   }
 }
 if(options.feed)writes.push(db.prepare('UPDATE record_feeds SET last=? WHERE source=? AND digest=?').bind(now,source,options.feed));
 const [res]=await db.batch(writes);
 return {duplicate:!res.meta.changes};
}
