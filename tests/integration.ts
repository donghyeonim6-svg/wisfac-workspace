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
 //LIM_20261224 : 저장된 통합 부서가 목록과 신규 가입·권한 변경으로 복원되지 않도록 검사
 const retired='생산/CS팀';
 const departmentCommand={action:'department',department:retired,grants:{inventory:0},version:0};
 await client.execute({sql:'INSERT INTO departments(department,grants,version) VALUES (?,?,1)',args:[retired,JSON.stringify(departmentCommand.grants)]});
 await call('account',{...base,department:retired},{},400);
 await call('staff',{...departmentCommand,version:1},admin,400);
 await call('staff',{...departmentCommand,department:'생산 / cs팀'},admin,400);
 for(const department of ['생산팀','CS팀'])await call('staff',{...departmentCommand,department,grants:{}},admin);
 const depts=(await call('staff',null,admin)).departments.map((d:any)=>d.department);
 assert(!depts.includes(retired)&&depts.includes('생산팀')&&depts.includes('CS팀'));
 await call('account',base,{},201);
 await call('account',{...base,action:'login'},{},403);
 const people=await call('staff',null,admin);
 const worker=people.people.find((p:any)=>p.login===base.login);
 //LIM_20261224 : 기존 직원의 부서 재지정 전까지 부서 권한 보존 및 신규 통합 팀 배정 거부
 await call('staff',{...worker,action:'member',department:retired,deptVersion:1,status:'active'},admin,400);
 await client.execute({sql:'UPDATE members SET department=? WHERE id=?',args:[retired,worker.id]});
 const oldWorker=(await call('staff',null,admin)).people.find((m:any)=>m.id===worker.id);
 assert.equal(oldWorker.priorPreset.grants.inventory,0);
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
 //LIM_20261224 : 가상 계정으로 삭제 권한, 버전 충돌, 기존 세션과 이력, 재가입 및 인계 취소 검사
 const find=async(login:string)=>(await call('staff',null,admin)).people.find((m:any)=>m.login===login);
 async function registerTest(loginName:string,role:string){
   const person={...base,login:loginName,name:loginName,email:loginName+'@example.test',employeeNo:loginName};
   await call('account',person,{},201);
   const pending=await find(loginName);
   await call('staff',{...pending,action:'member',status:'active',role,deptVersion:0},admin);
   return {person,row:await find(loginName),session:(await login(person)).session};
 }
 const mgr=await registerTest('manager1','manager');
 const other=await registerTest('manager2','manager');
 const del=({id,login,version}:any)=>({action:'delete',id,confirm:login,version});
 await call('staff',del(await find(lead.login)),admin,403);
 await call('staff',del(await find(lead.login)),mgr.session,403);
 await call('staff',del(mgr.row),mgr.session,403);
 await call('staff',{...del(other.row),role:'viewer'},mgr.session,403);
 await call('staff',del(other.row),staff,403);
 const temp=await registerTest('teststaff','viewer');
 const remove=del(temp.row);
 const second=(await login(temp.person)).session;
 await call('staff',{...remove,confirm:'wrong'},admin,400);
 await call('staff',{...remove,version:0},admin,409);
 await call('staff',remove,{...admin,origin:'https://example.test'},403);
 await call('workspace',null,second);
 await call('account',{action:'issue',id:remove.id,version:remove.version},admin);
 await call('ownership',{action:'offer',id:remove.id,sender:people.me,senderVersion:0,version:remove.version,confirm:remove.confirm,password:ownerPass},admin);
 const beforeDelete=await call('workspace',null,admin);
 assert(beforeDelete.handoff?.outgoing);
 await call('staff',remove,mgr.session);
 await call('staff',remove,mgr.session,409);
 const afterDelete=await call('workspace',null,admin);
 assert.equal(afterDelete.handoff,null);
 assert.deepEqual(afterDelete.state,beforeDelete.state);
 assert.equal(await find(remove.confirm),undefined);
 for(const auth of [temp.session,second])await call('workspace',null,auth,401);
 await call('account',{action:'login',login:remove.confirm,password:base.password},{},401);
 for(const table of ['employee_accounts','employee_sessions','ownership_requests']){
   const rows=await client.execute({sql:'SELECT * FROM '+table+' WHERE '+(table==='ownership_requests'?'recipient':'member')+'=?',args:[remove.id]});
   assert.equal(rows.rows.length,0);
 }
 const log=await call('staff',null,admin);
 assert.equal(log.logs.filter((l:any)=>l.current.status==='deleted').length,1);
 assert(log.history.some((h:any)=>h.member===remove.id&&h.event.startsWith('계정 삭제')));
 await call('account',temp.person,{},201);
 const again=await find(remove.confirm);
 assert.notEqual(again.id,remove.id);
 assert.equal(again.status,'pending');
 await call('staff',del(again),admin);
 await call('staff',del(other.row),admin);
 await call('workspace',null,other.session,401);
 console.log('PASS staff deletion, permissions, sessions, handoff, retained history, re-registration');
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
