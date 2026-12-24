//LIM_20261223 : 격리된 로컬 DB에서 Outlook 접수·원문 보안·거래 첨부·검토 이력 통합 검증
import assert from 'node:assert/strict';
//LIM_20261224 : 새 서버의 자체 계정 세션으로 수신·검토·첨부 권한 검사
export async function checkRecords(origin,admin,staff){
const id=crypto.randomUUID();
async function call(path,body=null,headers=admin,expected=200,binary=false){
 const res=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json',...headers},body:body?Buffer.isBuffer(body)?body:JSON.stringify(body):undefined,signal:AbortSignal.timeout(8500)});
 const buf=Buffer.from(await res.arrayBuffer());
 assert.equal(res.status,expected,path+' response '+res.status+' '+(res.status>=400?buf.toString().slice(0,140):''));
 if(binary)return buf;
 return JSON.parse(buf);
}
const key=await call('records',{action:'connect',source:'Outlook'});
const endpoint='intake?source=Outlook',headers={'x-wisfac-key':key.token};
await call(endpoint,{action:'check'},headers);
const payload={messageId:id,subject:'영업 '+id+' 견적서',receivedAt:new Date().toISOString(),body:'우진FA IIM-3010H 진공 이상 E103. 원인: 센서 접촉 불량 추정. 조치: 커넥터 재연결. 후속: 재점검 예정.\n발주서 번호 AO-22'};
const result=await call(endpoint,payload,headers,201);
assert(!result.duplicate);
assert((await call(endpoint,payload,headers)).duplicate);
const records=await call('records?q='+id);
const record=records.items[0];
assert.equal(records.items.length,1);assert.equal(record.stage,'draft');assert.equal(record.details.code,'E103');
assert.equal((await call('records?q='+id,null,staff)).items.length,0);
await call('records?id='+record.id,null,staff,403);
await call('trade',null,staff,403);
const file=Buffer.from('%PDF-1.4\n% sample\n%%EOF');
const upload={...headers,'content-type':'application/octet-stream','x-wisfac-name':encodeURIComponent('우진FA_견적서.pdf'),'x-wisfac-message':id};
await call(endpoint,file,upload,201);
assert((await call(endpoint,file,upload)).duplicate);
await call(endpoint,file,{...upload,'x-wisfac-name':'other.pdf'},400);
const docs=(await call('trade?q='+id)).items;
assert.equal(docs.length,3);
const pdf=docs.find(d=>d.format==='attachment');
assert.deepEqual(await call('files?trade=1&id='+pdf.id,null,admin,200,true),file);
const txt=docs.find(d=>d.format==='body');
assert((await call('files?trade=1&id='+txt.id,null,admin,200,true)).toString().includes(payload.body));
await call('files?trade=1&id='+pdf.id,null,staff,403);
const publish={action:'publish',id:record.id,version:0,details:record.details,device:'',stage:'open'};
await call('records',publish,staff,403);
await call('records',publish);
await call('records',publish,admin,409);
const team=(await call('records?q='+id,null,staff)).items;assert.equal(team.length,1);assert(!team[0].raw);
await call('records',{action:'disconnect',source:'Outlook'});
await call(endpoint,{action:'check'},headers,403);
console.log('PASS Outlook, deduplication, quote/order full body, file round-trip, permissions, publish, revoke');

}
