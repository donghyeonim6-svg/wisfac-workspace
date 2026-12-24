//LIM_20261224 : 이름이 같아도 사번에 연결된 값을 별개로 선택하고 수기 명부도 유지
import React from 'react';
export type Assignee={name:string,ref:string,label:string};
export const optionKey=(p:Assignee)=>p.ref||'name:'+p.name;
export function selectedOwner(person?:Assignee){
 return {owner:person?.name||'',ownerRef:person?.ref||''};
}
export function firstOwner(options:Assignee[]=[]){
 const first=options[0];
 return selectedOwner(first);
}
export function OwnerSelect({options=[],value,change}:{
 options?:Assignee[],value:{owner:string,ownerRef?:string},change:(p?:Assignee)=>void
}){
 const selected=options.find(p=>p.name===value.owner&&p.ref===(value.ownerRef||''));
 return <select required value={selected?optionKey(selected):''}
  onChange={e=>change(options.find(p=>optionKey(p)===e.target.value))}>
  <option value="" disabled>{options.length?'담당자 선택':'소속 직원 없음'}</option>
  {options.map(p=><option key={optionKey(p)} value={optionKey(p)}>{p.label}</option>)}
 </select>;
}
