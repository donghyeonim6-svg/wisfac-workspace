//LIM_20261224 : 일시적인 단일 이관 전용 입구. 빈 저장소만 허용하고 커밋 전에 모든 값 대조
import {createHash,timingSafeEqual} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {client} from './storage';
import type {IncomingMessage} from 'node:http';
const tables=["members","departments","employee_accounts","workspaces","account_history","permission_log","field_records","record_feeds","record_trail","trade_docs"];
const read=tables.map(t=>'SELECT * FROM '+t+' ORDER BY 1');
const counts=[...tables,'file_objects','file_parts','employee_sessions','ownership_requests'].map(t=>'SELECT COUNT(*) AS n FROM '+t);
const reply=(status:number,result:string)=>Response.json({result},{status});
export async function transition(req:IncomingMessage){
 const key=String(req.headers['x-wisfac-key']||'');
 if(req.method!=='POST'||Date.now()>1798093618341||!timingSafeEqual(createHash('sha256').update(key).digest(),Buffer.from('95db20ca9631f58edd35c01c0ea48a791ef0e54c85fe6e65294c102f4b9c75cf','hex')))return new Response(null,{status:404});
 let size=0;
 const chunks:Buffer[]=[];
 for await(const part of req){size+=part.length;if(size>2000000)return reply(413,'large');chunks.push(part)}
 const raw=Buffer.concat(chunks).toString('utf8');
 if(raw==='preflight'){
  const results=await client.batch(counts,'read');
  return reply(200,results.some(r=>Number(r.rows[0].n))?'occupied':'empty');
 }
 const {mode,data,teams,objects}=JSON.parse(raw);
 if(!['copy','check'].includes(mode)||objects.length||data.workspaces.length!==1||data.workspaces[0].id!=='main')return reply(409,'scope');
 const owner=data.members.filter((m:any)=>m.role==='admin'&&m.status==='active');
 if(owner.length!==1||!data.employee_accounts.some((a:any)=>a.member===owner[0].id)||data.employee_accounts.some((a:any)=>a.reset_hash||a.reset_until||!a.password_hash.startsWith('scrypt-v1$')))return reply(409,'accounts');
 const w=data.workspaces[0];
 const payload=JSON.parse(w.payload);
 if(payload.files?.length||data.trade_docs.length)return reply(409,'files');
 w.payload=JSON.stringify({...payload,roster:teams});
 const tx=await client.transaction(mode==='copy'?'write':'read');
 try{
  if(mode==='copy'){
   const before=await tx.batch(counts);
   if(before.some(r=>Number(r.rows[0].n)))return reply(409,'occupied');
   const columns=await tx.batch(tables.map(t=>'SELECT * FROM '+t+' LIMIT 0'));
   const inserts=tables.flatMap((t,i)=>{
    const fields=columns[i].columns;
    return data[t].map((row:any)=>({
     sql:'INSERT INTO '+t+' ('+fields.join(',')+') VALUES ('+fields.map(()=>'?').join(',')+')',
     args:fields.map(k=>row[k])
    }));
   });
   await tx.batch(inserts);
  }
  const actual=await tx.batch(read);
  for(const [i,t] of tables.entries()){
   if(!isDeepStrictEqual(actual[i].rows.map(r=>({...r})),data[t]))return reply(409,'mismatch_'+t);
  }
  await tx.commit();
  return reply(200,mode==='copy'?'committed':'verified');
 }catch(e){return reply(500,'transaction_failed')}
 finally{tx.close()}
}
