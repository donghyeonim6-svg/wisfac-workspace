//LIM_20261224 : 임시 DB에 첫 관리자와 직원 등록 후 인계·첨부·접근 통제·재시작 확인
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {checkRecords} from './records-api.mjs';
//LIM_20261224 : 이 시험 프로세스의 연결끼리만 메모리 DB를 공유하고 마지막 연결 종료 시 폐기
import {createClient} from '@libsql/client';
delete process.env.RENDER;
delete process.env.TURSO_AUTH_TOKEN;
process.env.NODE_ENV='test';
process.env.TURSO_DATABASE_URL='file::memory:?cache=shared';
const keepAlive=createClient({url:process.env.TURSO_DATABASE_URL});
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
 //LIM_20261224 : 업무와 이력은 동일하고 계정으로 추가된 담당자만 현재 명부에서 제외
 //LIM_20261224 : 계정 삭제 시 표시용 명부에서도 제외하고 업무 원본은 유지
 //LIM_20261224 : 동명이인을 구분하는 선택 목록에서도 삭제한 직원만 제외
 const {roster:beforeRoster,rosterLabels:beforeLabels,assignees:beforePeople,...beforeWork}=beforeDelete.state;
 const {roster:afterRoster,rosterLabels:afterLabels,assignees:afterPeople,...afterWork}=afterDelete.state;
 assert.equal(beforeLabels['영업팀'].teststaff,'teststaff 담당');
 assert.equal(afterLabels['영업팀'].teststaff,undefined);
 assert.deepEqual(afterPeople['영업팀'],beforePeople['영업팀'].filter((p:any)=>p.name!=='teststaff'));
 assert.deepEqual(afterWork,beforeWork);
 assert(beforeRoster['영업팀'].includes('teststaff')&&!afterRoster['영업팀'].includes('teststaff'));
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
 //LIM_20261224 : 부서명 변경과 담당자, 권한, 업무, 일정, 이전 대화, 세션 및 삭제 검증
 const deptList=async()=> (await call('account?departments=1')).departments as string[];
 const deptRow=async(name:string)=>(await call('staff',null,admin)).departments.find((d:any)=>d.department===name);
 const createDept={action:'department',department:'품질팀',adding:true,version:0,grants:{tasks:2,calendar:2,messenger:2}};
 await call('staff',createDept,staff,403);
 await call('staff',{...createDept,department:'전체'},admin,400);
 await call('staff',createDept,admin);
 await call('staff',createDept,admin,400);
 assert((await deptList()).includes('품질팀'));
 const qa={...base,department:'품질팀',login:'qateam',name:'검사 담당',employeeNo:'QA02',email:'qa@example.test'};
 await call('account',qa,{},201);
 const qDept=await deptRow('품질팀');
 await call('staff',{...await find(qa.login),action:'member',status:'active',role:'editor',grants:{inventory:2},deptVersion:qDept.version},admin);
 const qaSession=(await login(qa)).session;
 //LIM_20261224 : 가입 시 직접 입력한 직급을 관리자만 수정하며 다른 직원과 권한·상태·세션은 그대로 유지
 const beforePromotion=await find(qa.login);
 assert.equal(beforePromotion.position,qa.position);
 const promote={action:'updatePosition',id:beforePromotion.id,version:beforePromotion.version,position:'선임 연구원'};
 await call('staff',promote,qaSession,403);
 await call('staff',{...promote,position:'  '},admin,400);
 await call('staff',{...promote,position:'가'.repeat(41)},admin,400);
 await call('staff',{...promote,id:mgr.row.id,version:mgr.row.version},mgr.session,403);
 const promoted=await call('staff',{...promote,role:'admin',status:'blocked',grants:{},department:'CS팀'},admin);
 await call('staff',{...promote,position:'오래된 요청'},admin,409);
 const afterPromotion=await find(qa.login);
 assert.equal(promoted.version,beforePromotion.version+1);
 assert.deepEqual(afterPromotion,{...beforePromotion,position:promote.position,version:promoted.version,changed:afterPromotion.changed});
 assert.equal((await find(base.login)).position,base.position);
 assert((await call('staff',null,admin)).logs.some((l:any)=>l.previous.position===qa.position&&l.current.position===promote.position));
 console.log('PASS signup position, employee promotion, permissions and stale changes');
 const work=async()=>await call('workspace',null,qaSession);
 const assign={title:'부서 이관',team:'품질팀',owner:qa.name,date:'2026-12-24',due:'2026-12-24'};
 for(const type of ['task.create','event.create','message.send']){
  await call('workspace',{type,requestId:crypto.randomUUID(),revision:(await work()).revision,
   payload:type==='message.send'?{room:'품질팀',text:'기존 기록'}:assign},qaSession);
 }
 //LIM_20261224 : 메신저와 업무·일정에 현재 직급을 표시하되 원래 작성자와 담당자 값은 그대로 저장
 const displayed=(await work()).state;
 const signed=qa.login+' · '+qa.name;
 const fullName=qa.name+' '+promote.position;
 assert.equal(displayed.profileLabel,fullName+' ('+qa.login+')');
 assert.equal(displayed.messages.at(-1).author,signed);
 assert.equal(displayed.messages.at(-1).authorLabel,fullName);
 assert.equal(displayed.tasks[0].owner,qa.name);
 assert.equal(displayed.tasks[0].ownerLabel,fullName);
 assert.equal(displayed.events.at(-1).ownerLabel,fullName);
 assert.equal(displayed.rosterLabels['품질팀'][qa.name],fullName);
 assert.equal((await call('workspace',null,admin)).state.audit[0].actorLabel,signed+' '+promote.position);
 const originalPayload=async()=>String((await client.execute("SELECT payload FROM workspaces WHERE id='main'")).rows[0].payload);
 const stored=await originalPayload();
 assert(!stored.includes('ownerLabel')&&!stored.includes('authorLabel')&&!stored.includes('rosterLabels'));
 await call('staff',{...promote,version:promoted.version,position:'책임 연구원'},admin);
 const latest=(await work()).state;
 assert.equal(latest.tasks[0].ownerLabel,qa.name+' 책임 연구원');
 assert.equal(latest.messages.at(-1).authorLabel,qa.name+' 책임 연구원');
 assert.equal(await originalPayload(),stored);
 //LIM_20261224 : 동명이인의 잘못된 직급 표시와 메신저 전용 계정으로의 명부 노출 방지
 const twin={...qa,login:'chatonly',employeeNo:'CHAT1',email:'chatonly@example.test',position:'주임'};
 await call('account',twin,{},201);
 assert.equal((await work()).state.tasks[0].ownerLabel,qa.name+' 책임 연구원');
 await call('staff',{...await find(twin.login),action:'member',status:'active',deptVersion:qDept.version,
   role:'editor',grants:{tasks:0,calendar:0,messenger:2}},admin);
 const twinSession=(await login(twin)).session;
 const limited=(await call('workspace',null,twinSession)).state;
 assert.equal(limited.assignees,undefined);
 assert.equal(limited.roster,undefined);
 assert.equal(limited.rosterLabels,undefined);
 assert.equal(limited.tasks.length,0);
 //LIM_20261224 : 같은 부서의 동명이인을 각각 표시하되 이름·직급 외에 사번이나 아이디는 표시하지 않음
 const qaLabel=qa.name+' 책임 연구원',twinLabel=twin.name+' 주임';
 assert.equal(limited.messages.at(-1).authorLabel,qaLabel);
 const both=(await work()).state;
 const options=both.assignees['품질팀'];
 assert.deepEqual(options.map((p:any)=>p.label).sort(),[qaLabel,twinLabel].sort());
 assert(!JSON.stringify(options).includes(twin.employeeNo));
 const qaRef=options.find((p:any)=>p.label===qaLabel).ref;
 const twinRef=options.find((p:any)=>p.label===twinLabel).ref;
 assert.notEqual(qaRef,twinRef);
 assert.equal(both.tasks[0].ownerLabel,qaLabel);
 const send=async(type:string,payload:any,session=qaSession,expected=200)=>call('workspace',
   {type,payload,revision:(await work()).revision,requestId:crypto.randomUUID()},session,expected);
 await send('task.create',assign,qaSession,400);
 await send('task.create',{...assign,ownerRef:'unknown'},qaSession,400);
 await send('task.create',{...assign,ownerRef:twinRef});
 const chat=await send('message.send',{room:'품질팀',text:'동명이인 구분'},twinSession);
 assert.equal(chat.state.messages.at(-1).authorLabel,twinLabel);
 const device=await send('equipment.save',{model:'TEST',serial:'TWIN01',customer:'테스트'},admin);
 const setup=await send('equipment.setup',{id:device.target,setupOwner:twin.name,setupOwnerRef:twinRef,setupDate:assign.date},admin);
 assert.equal(setup.state.events.at(-1).ownerLabel,twinLabel);
 assert.equal(setup.state.equipment.find((e:any)=>e.id===device.target).setupOwnerLabel,twinLabel);
 await send('event.create',{...assign,ownerRef:twinRef});
 const linked=(await work()).state;
 assert.equal(linked.tasks[0].ownerLabel,twinLabel);
 assert.equal(linked.events.at(-1).ownerLabel,twinLabel);
 assert.equal(linked.tasks[1].ownerLabel,qaLabel);
 await send('task.create',{...assign,ownerRef:qaRef});
 await send('event.create',{...assign,ownerRef:qaRef});
 await call('staff',del(await find(twin.login)),admin);
 assert.equal((await work()).state.tasks[1].ownerLabel,twin.name);
 console.log('PASS current positions, messenger-only access, duplicate names, unchanged workspace payload');
 const rename={...qDept,original:'품질팀',action:'department',department:'공정팀'};
 await call('staff',{...rename,department:'영업팀'},admin,400);
 await call('staff',rename,admin);
 await call('staff',rename,admin,409);
 await call('account',{...qa,department:'품질팀'}, {},400);
 const moved=await work();
 assert.equal((await find(qa.login)).department,'공정팀');
 assert(moved.state.roster['공정팀'].includes(qa.name)&&!moved.state.teamNames.includes('품질팀'));
 assert.equal(moved.state.tasks[0].team,'공정팀');
 assert.equal(moved.state.tasks[0].ownerLabel,qa.name+' 책임 연구원');
 assert.equal(moved.state.events.at(-1).team,'공정팀');
 assert.equal(moved.state.messages.at(-1).room,'공정팀');
 const drop={action:'deleteDepartment',snapshot:(await deptRow('공정팀')).snapshot,department:'공정팀',confirm:'공정팀',version:(await deptRow('공정팀')).version,count:1};
 //LIM_20261224 : 확인한 대상이 달라지면 같은 인원수라도 부서 삭제 차단
 await call('staff',{...drop,snapshot:'outdated',moveTo:'CS팀',moveVersion:(await deptRow('CS팀')).version},admin,409);
 await call('staff',drop,admin,400);
 await call('staff',{...drop,confirm:'오타'},admin,400);
 await call('staff',{...drop,count:0},admin,409);
 await call('staff',{...drop,moveTo:'CS팀',moveVersion:0},admin,409);
 await call('staff',{...drop,moveTo:'CS팀',moveVersion:(await deptRow('CS팀')).version},admin);
 const done=await work();
 assert(!done.state.teamNames.includes('공정팀'));
 assert.equal(done.state.messages.at(-1).room,'이전 대화');
 assert.equal(done.state.events.at(-1).team,'이전 팀 · 공정팀');
 assert.equal(done.state.tasks[0].team,'이전 팀 · 공정팀');
 assert.equal(done.user.permissions.inventory,2);
 assert.equal(done.user.permissions.tasks,1);
 assert.equal((await find(qa.login)).department,'CS팀');
 assert((await call('staff',null,admin)).logs.some((l:any)=>l.current.status==='departmentDeleted'&&l.current.moveTo==='CS팀'));
 await call('staff',{action:'deleteDepartment',department:'생산팀',confirm:'생산팀',count:0,version:(await deptRow('생산팀')).version},admin);
 await migrate();
 assert(!(await deptList()).includes('생산팀'));
 assert(!(await work()).state.teamNames.includes('생산팀'));
 console.log('PASS department creation, duplicate prevention, rename, reassignment, archive, default deletion, persistence');
 //LIM_20261224 : 소유자 본인 정보만 수정하고 권한·세션·인계와 다른 직원 정보가 유지되는지 확인
 const ownerBefore=await find(lead.login);
 const updateOwner={action:'ownerProfile',id:ownerBefore.id,version:ownerBefore.version,
   name:'테스트 소유자',department:'CS팀',deptVersion:(await deptRow('CS팀')).version,position:'대표이사'};
 await call('staff',updateOwner,staff,403);
 await call('staff',updateOwner,mgr.session,403);
 await call('staff',{...updateOwner,id:mgr.row.id},mgr.session,403);
 await call('staff',{...updateOwner,id:worker.id},admin,403);
 await call('staff',{...updateOwner,name:' '},admin,400);
 await call('staff',{...updateOwner,position:''},admin,400);
 await call('staff',{...updateOwner,department:'미등록'},admin,409);
 await call('staff',{...updateOwner,deptVersion:updateOwner.deptVersion+1},admin,409);
 await call('staff',{...updateOwner,department:retired},admin,400);
 assert.deepEqual(await find(lead.login),ownerBefore);
 await call('staff',{...updateOwner,role:'viewer',grants:{tasks:0},status:'blocked'},admin);
 await call('staff',{...updateOwner,name:'이전 화면'},admin,409);
 const ownerNow=await find(lead.login);
 assert.deepEqual(ownerNow,{...ownerBefore,name:updateOwner.name,department:updateOwner.department,position:updateOwner.position,
   changed:ownerNow.changed,version:ownerBefore.version+1});
 assert.equal((await find(base.login)).position,base.position);
 const synced=await call('workspace',null,admin);
 assert(synced.user.owner&&synced.ownerId===ownerNow.id&&synced.user.name.includes(updateOwner.name));
 assert(synced.state.roster['CS팀'].includes(updateOwner.name));
 await call('staff',del(ownerNow),admin,403);
 await call('staff',{...ownerNow,action:'member',role:'viewer',deptVersion:updateOwner.deptVersion},admin,403);
 console.log('PASS owner profile, staff position, directory, protected role and stale edits');
 const offer={action:'offer',id:worker.id,sender:people.me,senderVersion:ownerNow.version,version:1,confirm:base.login,password:ownerPass};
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
 keepAlive.close();
}
