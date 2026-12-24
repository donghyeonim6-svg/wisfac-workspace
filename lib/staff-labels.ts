//LIM_20261224 : 저장된 담당자 이름과 대화 원문을 유지하고 조회 권한이 있는 항목에만 최신 직급을 표시
type Person={id:string,login:string|null,name:string,department:string,position:string|null};
export const activePeopleQuery=`SELECT m.id,m.department,m.name,a.login,a.position
 FROM members m LEFT JOIN employee_accounts a ON a.member=m.id
 WHERE m.status='active' AND m.name<>'' ORDER BY m.name`;

//LIM_20261224 : 부서와 이름만 남은 업무에서 같은 팀의 동명이인에게 직급을 잘못 붙이지 않음
function uniquePositions(people:Person[],key:(person:Person)=>string){
 const map=new Map<string,string>();
 for(const person of people){
   const id=key(person);
   map.set(id,map.has(id)?'':person.position||'');
 }
 return map;
}
const teamKey=(team:string,name:string)=>JSON.stringify([team,name]);
const label=(name:string,position?:string)=>position?name+' '+position:name;

//LIM_20261224 : 메신저와 변경 이력의 기존 아이디·이름이 모두 일치하는 경우에만 직급 연결
export function actorLabels(people:Person[]){
 const positions=uniquePositions(people.filter(p=>p.login),p=>p.login+' · '+p.name);
 return (actor:string)=>label(actor,positions.get(actor));
}

export function staffLabels(view:any,people:Person[],uid:string){
 const actor=actorLabels(people);
 const byTeam=uniquePositions(people,p=>teamKey(p.department,p.name));
 const byName=uniquePositions(people,p=>p.name);
 const member=(team:string,name:string)=>label(name,byTeam.get(teamKey(team,name)));
 const self=people.find(p=>p.id===uid);
 //LIM_20261224 : 화면에 허용된 명부만 변환하고 계정 목록·로그인 정보는 별도로 보내지 않음
 const rosterLabels=view.roster?Object.fromEntries(Object.entries(view.roster as Record<string,string[]>)
   .map(([team,names])=>[team,Object.fromEntries(names.map(name=>[name,member(team,name)]))])):undefined;
 return {...view,rosterLabels,
   profileLabel:self?.login&&self.position?label(self.name,self.position)+' ('+self.login+')':undefined,
   messages:view.messages.map((m:any)=>({...m,authorLabel:actor(m.author)})),
   audit:view.audit.map((a:any)=>({...a,actorLabel:actor(a.actor)})),
   tasks:view.tasks.map((t:any)=>({...t,ownerLabel:member(t.team,t.owner)})),
   events:view.events.map((e:any)=>({...e,ownerLabel:e.equipmentId?label(e.owner,byName.get(e.owner)):member(e.team,e.owner)})),
   equipment:view.equipment?.map((e:any)=>({...e,setupOwnerLabel:label(e.setupOwner,byName.get(e.setupOwner))}))
 };
}
