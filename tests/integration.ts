//LIM_20261224 : 임시 DB에 첫 관리자와 직원 등록 후 인계·첨부·접근 통제·재시작 확인
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {checkRecords} from './records-api.mjs';
//LIM_20261224 : 테스트 종료 시 자동 해제하는 메모리 DB
//LIM_20261224 : 호스팅 빌드 중에도 시험 프로세스에서만 인메모리 DB 사용
delete process.env.RENDER;
delete process.env.TURSO_AUTH_TOKEN;
process.env.NODE_ENV='test';
process.env.TURSO_DATABASE_URL='file::memory:';
const setupKey=process.env.WISFAC_SETUP_KEY=randomBytes(32).toString('hex');
const {migrate,client}=await import('../server/storage');
const {service}=await import('../server/http');
await migrate();
const origin='http://127.0.0.1:8796';
const server=service(origin);
await new Promise<void>((ok,fail)=>server.once('error',fail).listen(8796,'127.0.0.1',ok));
const ownerPass=crypto.randomUUID();
const base={action:'register',position:'담당',department:'영업팀',name:'직원',login:'worker',employeeNo:'T02',email:'worker@example.test',password:'4321',confirm:'4321'};
const lead={...base,setupKey,name:'소유자',login:'boss',employeeNo:'T01',email:'boss@example.test',password:ownerPass,confirm:ownerPass};
async function call(path:string,data:any=null,headers:Record<string,string>={},expected=200){
 const res=await fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{origin,'content-type':'application/json',...headers},body:data?JSON.stringify(data):undefined});
 const body:any=await res.json();
 assert.equal(res.status,expected,path+' '+data?.action+' '+body.error);
 return {...body,session:{cookie:res.headers.get('set-cookie')?.split(';')[0]}};
}
const login=(who:typeof base)=>call('account',{action:'login',login:who.login,password:who.password});
try{
 assert.equal((await fetch(origin+'/')).status,200);
 await call('workspace',null,{'oai-authenticated-user-id':'owner'},401);
 await call('account',base,{},409);
 await call('account',{...lead,setupKey:'wrong'},{},403);
 await call('account',lead,{},201);
 await call('account',{...base,password:ownerPass,confirm:ownerPass,setupKey},{},409);
 const admin=(await login(lead)).session;
 const workspace=await call('workspace',null,admin);
 assert(workspace.user.owner);assert.equal(workspace.state.inventory.length,0);
 await call('account',{...base,password:'123',confirm:'123'},{},400);
 await call('account',base,{},201);
 await call('account',{...base,action:'login'},{},403);
 const people=await call('staff',null,admin);
 const worker=people.people.find((p:any)=>p.login===base.login);
 await call('staff',{...worker,action:'member',status:'active',role:'editor',grants:{records:2,equipment:1,files:2},deptVersion:0},admin);
 const staff=(await login(base)).session;
 await call('staff',null,staff,403);
 await checkRecords(origin,admin,staff);
 const data=randomBytes(1100000);
 const form=new FormData();form.set('file',new Blob([new Uint8Array(data)]),'테스트.bin');
 const r=await fetch(origin+'/api/files',{method:'POST',body:form,headers:{origin,...staff}});
 assert.equal(r.status,200);
 const file=await r.json() as any;
 await call('workspace',{type:'file.register',requestId:crypto.randomUUID(),payload:file,revision:workspace.revision},staff);
 await migrate();
 const restored=await fetch(origin+'/api/files?id='+file.id,{headers:admin});
 assert.deepEqual(Buffer.from(await restored.arrayBuffer()),data);
 const offer={action:'offer',id:worker.id,sender:people.me,senderVersion:0,version:1,confirm:base.login,password:ownerPass};
 await call('ownership',offer,staff,403);
 await call('ownership',offer,admin);
 const {requestId}=(await call('workspace',null,staff)).handoff;
 await call('ownership',{action:'accept',requestId,password:base.password},staff);
 await call('workspace',null,admin,401);
 assert((await call('workspace',null,(await login(base)).session)).user.owner);
 assert.equal((await call('workspace',null,(await login(lead)).session)).user.role,'viewer');
 console.log('PASS setup, authentication, employees, persistence, file chunks, ownership');
}finally{
 server.close();client.close();
}
