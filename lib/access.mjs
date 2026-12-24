//LIM_20261223 : 부서 기본값과 직원별 예외를 합산하고 실제 명령·조회 범위를 제한
//LIM_20261224 : 업무 화면과 설치 앱에 폐지한 팀의 명부 키를 전달하지 않음
import {activeRoster} from './domain.mjs';
export const menus = [
  ['tasks','팀별 업무',2], ['calendar','업무 달력',2], ['inventory','재고 · 제품 QR',3],
  ['messenger','팀 메신저',2], ['files','자료관리',2],
  //LIM_20261223 : 신규 업무 기록은 명시적으로 허용한 직원에게만 노출
  ['records','업무 기록',2], ['equipment','장비 관리',2], ['audit','변경 이력',1]
];
export const levels = ['접근 불가','조회','등록·수정','삭제·복구 포함'];
export const roles = {admin:'소유자',manager:'관리자',viewer:'열람자',editor:'편집자'};
export const statuses = {pending:'승인 대기',active:'사용 중',blocked:'차단'};
export const defaults = Object.fromEntries(menus.map(([k])=>[k,['audit','records'].includes(k)?0:1]));
export function cleanGrants(input) {
  if (!input || Array.isArray(input) || typeof input!=='object') throw Error('권한 형식 오류');
  const result={};
  for(const [key,v] of Object.entries(input)){
    const row=menus.find(([k])=>k===key);
    if(!row || !Number.isInteger(v) || v<0 || v>row[2]) throw Error('권한 범위 오류');
    result[key]=v;
  }
  return result;
}
export function effective(member,dept={}) {
  const active=member?.role==='admin'||member?.status==='active';
  const admin=active && ['admin','manager'].includes(member.role);
  /** @type {Record<string,number>} */
  const permissions={};
  for(const [key,,max] of menus){
    const value=member?.grants?.[key]??dept[key]??defaults[key];
    permissions[key]=admin?max:!active?0:member.role==='viewer'?Math.min(1,value):member.role==='editor'?value:0;
  }
  return {admin,permissions};
}
const commands={
  'task.create':'tasks','task.progress':'tasks','event.create':'calendar',
  //LIM_20261224 : 원재료 일괄 가져오기는 삭제·복구와 같이 관리자 재고 권한으로 제한
  'inventory.move':'inventory','product.create':'inventory','product.update':'inventory','product.import':'inventory',
  'product.delete':'inventory','product.restore':'inventory','message.send':'messenger',
  'file.register':'files','document.update':'files','equipment.save':'equipment','equipment.import':'equipment',
  'equipment.setup':'equipment','maps.configure':'equipment'
};
export function permits(user,type,payload={}) {
  if(typeof type!=='string'||!Object.hasOwn(commands,type))return false;
  const p=user?.permissions||{};
  if(type==='maps.configure')return !!user?.admin;
  if(type==='equipment.setup' && (!(p.calendar>=2)||!(p.files>=1)))return false;
  return p[commands[type]] >= (['product.delete','product.restore','product.import'].includes(type)?3:2);
}
export function project(s,user){
  const p=user.permissions;
  //LIM_20261223 : 응답에 미허용 메뉴·원본 파일·변경 전후 값이 섞이지 않도록 허용 목록만 구성
  const safeEquipment=e=>p.files?e:{...e,certificateId:''};
  return {
    //LIM_20261224 : 업무 또는 일정 권한이 있는 로그인 사용자만 담당자 명부 조회
    ...(s.roster&&(p.tasks||p.calendar)?{roster:activeRoster(s.roster)}:{}),
    tasks:p.tasks?s.tasks:[],events:p.calendar?s.events.filter(e=>p.equipment||!e.equipmentId):[],
    inventory:p.inventory?s.inventory:[],archivedInventory:p.inventory===3?s.archivedInventory||[]:[],
    messages:p.messenger?s.messages:[],files:p.files?s.files:[],
    equipment:p.equipment?(s.equipment||[]).map(safeEquipment):[],mapConfig:p.equipment?s.mapConfig:undefined,
    audit:!p.audit?[]:s.audit.filter(a=>Object.hasOwn(commands,a.type)&&p[commands[a.type]] &&
      (a.type!=='maps.configure'||user.admin) && (!a.type.startsWith('equipment.')||p.files) &&
      (a.type!=='equipment.setup'||p.calendar) &&
      (!['product.delete','product.restore'].includes(a.type)||p.inventory===3))
  };
}
export function mayManage(actor,target,newRole) {
  if(!actor || !target || actor.id===target.id || target.role==='admin')return false;
  if(!['manager','editor','viewer'].includes(newRole))return false;
  return actor.role==='admin'||(actor.role==='manager'&&actor.status==='active'&&
    target.role!=='manager'&&newRole!=='manager');
}
