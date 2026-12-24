//LIM_20261223 : 권한 상속·승인·차단·복합 권한 및 데이터 노출 회귀 검사
import test from 'node:test';
import assert from 'node:assert/strict';
import {effective,mayManage,cleanGrants,permits,project} from '../lib/access.mjs';
import {initialState} from '../lib/domain.mjs';
const owner={id:'owner',role:'admin'}, manager={id:'chief',status:'active',role:'manager'};
const person={id:'staff',status:'active',role:'editor',grants:{inventory:2,tasks:0}};
test('기존 관리자 보존 및 본인·상위 관리자 변경 금지',()=>{
 assert(effective(owner).admin);
 assert(!mayManage(owner,owner,'editor'));
 assert(!mayManage(manager,owner,'viewer'));
 assert(!mayManage(manager,person,'manager'));
 assert(mayManage(owner,person,'manager'));
 assert(!mayManage(person,manager,'viewer'));
 assert(mayManage(manager,person,'editor'));
});
test('대기·차단 계정은 관리자 역할이 있어도 모든 접근 거부',()=>{
 for(const status of ['pending','blocked']){
   const rights=effective({...manager,status});
   assert(!rights.admin);assert(Object.values(rights.permissions).every(v=>v===0));
   assert(!permits(rights,'maps.configure'));
 }
});
test('부서 기본값, 개인 예외와 열람자 상한 적용',()=>{
 const p=effective(person,{inventory:3,files:2,tasks:2});
 assert.equal(p.permissions.tasks,0);assert(permits(p,'inventory.move'));
 assert(!permits(p,'product.delete'));assert(!permits(p,'product.restore'));assert(!permits(p,'product.import'));
 assert(permits(p,'file.register'));assert(!permits(p,'maps.configure'));
 assert(permits(effective({...person,grants:{inventory:3}}),'product.delete'));assert(permits(effective({...person,grants:{inventory:3}}),'product.import'));
 assert(!permits(effective({...person,role:'viewer'}),'inventory.move'));
 assert(!permits(p,'unknown.command'));assert(!permits(p,'constructor'));
 assert.throws(()=>cleanGrants({inventory:4}));assert.throws(()=>cleanGrants({files:3}));
 assert.throws(()=>cleanGrants({admin:1}));assert.throws(()=>cleanGrants({tasks:-1}));
});
test('출장 셋업은 자료 조회 및 일정·장비 수정 권한 모두 필요',()=>{
 const p={equipment:2,calendar:2,files:1};
 for(const k of Object.keys(p))assert(!permits(effective(person,{...p,[k]:0}),'equipment.setup'));
 assert(permits(effective(person,p),'equipment.setup'));
});
test('허용하지 않은 메뉴 정보는 이력·보관함·지도·첨부 및 일정 응답에서도 제외',()=>{
 const s=initialState();
 s.audit=[{type:'task.create',summary:'비공개'},{type:'equipment.setup',summary:'비공개'},{type:'product.delete',summary:'비공개'}];
 s.events.push({equipmentId:'비공개'});s.applied=['비공개'];s.equipment=[{id:'비공개'}];
 s.archivedInventory=['비공개'];s.mapConfig={key:'비공개'};s.files=[{name:'비공개'}];
 const data=project(s,effective(person,{audit:1,files:0,equipment:0}));
 assert(!JSON.stringify(data).includes('비공개'));assert.equal(data.tasks.length,0);assert(data.inventory.length);
 assert(!JSON.stringify(project(s,effective({...person,status:'blocked'}))).includes('비공개'));
});
