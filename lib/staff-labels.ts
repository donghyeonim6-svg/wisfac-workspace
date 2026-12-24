//LIM_20261224 : 사번으로 동명이인을 구분하고 재가입 시 사번이 재사용돼도 과거 담당자를 바꾸지 않음
import {createHash} from 'node:crypto';
type Person={id:string,login:string|null,name:string,department:string,position:string|null,employeeNo:string|null};
export const activePeopleQuery=`SELECT m.id,m.department,m.name,a.login,a.position,a.employee_no AS employeeNo
 FROM members m LEFT JOIN employee_accounts a ON a.member=m.id
 WHERE m.status='active' AND m.name<>'' ORDER BY m.name,a.employee_no`;

//LIM_20261224 : 원본 사번을 모든 업무에 복사하지 않고 사번과 계정의 조합으로 고정 참조값 생성
function reference(p:Person){
 return createHash('sha256').update(JSON.stringify([p.employeeNo,p.id])).digest('hex');
}
export function staffIndex(people:Person[]){
 const names=new Map<string,Person[]>();
 const refs=new Map<string,Person>();
 const authors=new Map<string,Person>();
 for(const p of people){
   if(!names.has(p.name))names.set(p.name,[]);
   names.get(p.name)!.push(p);
   refs.set(reference(p),p);
   if(p.login)authors.set(p.login+' · '+p.name,p);
 }
 function candidates(name:string,team?:string){
   return (names.get(name)||[]).filter(p=>team===undefined||p.department===team);
 }
 //LIM_20261224 : 사번은 내부에서만 대조하고 동명이인도 이름과 직급만 표시
 function label(p:Person){
   return [p.name,p.position].filter(Boolean).join(' ');
 }
 function option(p:Person){
   return {name:p.name,ref:reference(p),label:label(p)};
 }
 //LIM_20261224 : 서버에서 부서·이름과 선택한 사번을 대조하고 예전 앱에서 보낸 모호한 요청 거부
 function resolve(name:string,team:string|undefined,ref?:string){
   const matches=candidates(name,team);
   if(ref){
     if(!matches.some(p=>reference(p)===ref))throw Error('담당자를 다시 선택하세요.');
     return ref;
   }
   if(matches.length>1)throw Error('담당자 목록에서 이름과 직급을 선택하세요.');
   return matches.length?reference(matches[0]):undefined;
 }
 function assigned(name:string,team:string|undefined,ref?:string){
   if(ref){
     const linked=refs.get(ref);
     return {ownerLabel:linked?label(linked):name};
   }
   const matches=candidates(name,team);
   if(matches.length>1&&new Set(matches.map(label)).size>1)return {ownerLabel:name};
   return {ownerLabel:matches.length?label(matches[0]):name};
 }
 function actor(actor:string,ref?:string,compact=false){
   const p=ref?refs.get(ref):authors.get(actor);
   if(!p?.login)return actor;
   return compact?label(p):p.login+' · '+label(p);
 }
 return {resolve,assigned,actor,option,candidates,people,label,reference};
}

export function actorLabels(people:Person[]){return staffIndex(people).actor;}

//LIM_20261224 : 이름 기반 기존 명부는 호환용으로 유지하고 담당자 선택 목록에는 동명이인을 개별 표시
export function staffLabels(view:any,index:ReturnType<typeof staffIndex>,uid:string){
 const {assigned,actor,option,candidates,people,label}=index;
 const self=people.find(p=>p.id===uid);
 const roster=Object.entries((view.roster||{}) as Record<string,string[]>);
 const assignees=view.roster?Object.fromEntries(roster.map(([team,names])=>[team,names.flatMap(name=>{
   const matches=candidates(name,team);
   return matches.length?matches.map(option):[{name,label:name,ref:''}];
 })])):undefined;
 const rosterLabels=view.roster?Object.fromEntries(roster.map(([team,names])=>
   [team,Object.fromEntries(names.map(name=>[name,assigned(name,team).ownerLabel]))])):undefined;
 return {...view,rosterLabels,assignees,
   profileLabel:self?.login&&self.position?label(self)+' ('+self.login+')':undefined,
   messages:view.messages.map((m:any)=>({...m,authorLabel:actor(m.author,m.authorRef,true)})),
   audit:view.audit.map((a:any)=>({...a,actorLabel:actor(a.actor,a.actorRef)})),
   tasks:view.tasks.map((t:any)=>({...t,...assigned(t.owner,t.team,t.ownerRef)})),
   events:view.events.map((e:any)=>({...e,...assigned(e.owner,e.equipmentId?undefined:e.team,e.ownerRef)})),
   equipment:view.equipment?.map((e:any)=>{
     const info=assigned(e.setupOwner,undefined,e.setupOwnerRef);
     return {...e,setupOwnerLabel:info.ownerLabel};
   })
 };
}
