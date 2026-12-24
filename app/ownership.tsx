'use client';
//LIM_20261224 : 관리자 인계 요청과 수락을 분리하고 당사자별로 권한 변경 내용을 안내
import React,{useState} from 'react';
//LIM_20261224 : 관리자 인계 화면에서도 폐지된 부서 대신 재지정 안내 표시
import {retiredTeam} from '../lib/domain.mjs';
import {ShieldCheck} from 'lucide-react';

export type Handoff={requestId:string,outgoing:boolean,other:string,expires:number};
//LIM_20261224 : 관리자 인계 시에도 직원 이름과 직급을 함께 대조
type Member={id:string,name:string,position?:string,department:string,login?:string,email:string,employeeNo?:string,status:string,version:number};
type Props={handoff:Handoff|null,refresh:()=>Promise<void>};

async function send(data:object){
 const res=await fetch('/api/ownership',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 if(!res.ok)throw Error(((await res.json()) as {error:string}).error||'요청을 확인하세요.');
}
function Password(){
 return <label>내 WISFAC 비밀번호<input type="password" name="password" autoComplete="current-password" maxLength={128} required/></label>;
}
const until=(request:Handoff)=>new Date(request.expires*1000).toLocaleString('ko-KR');

export function Transfer({me,people,handoff,refresh}:Props&{me:Member,people:Member[]}){
 const [id,select]=useState(''),[busy,wait]=useState(false),[error,report]=useState('');
 const choices=people.filter(m=>m.status==='active'&&m.id!==me.id);
 const target=choices.find(m=>m.id===id);
 const account=target?.login||target?.email;
 async function submit(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();
   if(busy)return;
   const fields=new FormData(e.currentTarget);
   wait(true);report('');
   try{
     if(handoff)await send({action:'cancel',requestId:handoff.requestId});
     else if(target)await send({action:'offer',sender:me.id,senderVersion:me.version,id:target.id,
       version:target.version,confirm:String(fields.get('confirm')).trim(),password:fields.get('password')});
     select('');await refresh();
   }catch(err){report((err as Error).message);}finally{wait(false);}
 }
 return <section className="panel handoff">
  <h2><ShieldCheck size={21}/>관리자 인계</h2>
  <p>현재 소유자　<strong>{me.login||me.email}</strong></p>
  <form onSubmit={submit}>
   {handoff?<><div className="handoff-info" role="status"><strong>수락 대기 중</strong>
    <p>{handoff.other}</p>응답 기한　{until(handoff)}</div>
    <p>직원이 앱에서 수락할 때까지 내 소유자 권한이 유지됩니다. 기한이 지나면 요청은 자동으로 만료됩니다.</p>
    <button className="secondary" disabled={busy}>인계 요청 취소</button></>:<>
    <div className="handoff-info"><strong>수락하면 소유권이 이전됩니다.</strong>
     <p>새 소유자는 관리자 지정, 직원 승인, 메일 원문과 거래 문서 조회 등 모든 권한을 갖습니다. 나는 열람자가 되며 소유권을 돌려받으려면 새 소유자가 다시 인계해야 합니다.</p>
     관리자만 추가하려면 직원 권한에서 역할을 ‘관리자’로 설정하세요.</div>
    {choices.length?<><label>인계받을 직원<select required disabled={busy} value={id} onChange={e=>{select(e.target.value);report('');}}>
      <option value="">승인된 직원을 선택하세요</option>
      {choices.map(m=><option value={m.id} key={m.id}>{[[m.name,m.position].filter(Boolean).join(' '),retiredTeam(m.department)?'부서 재지정 필요':m.department,m.login||m.email].filter(Boolean).join(' · ')}</option>)}
    </select></label>
    {target&&<fieldset key={id} disabled={busy}>
      <strong>{[[target.name,target.position].filter(Boolean).join(' '),target.employeeNo,target.email].filter(Boolean).join(' · ')}</strong>
      <label>선택한 직원의 {target.login?'아이디':'이메일'} ‘{account}’ 입력
        <input name="confirm" required autoCapitalize="none" autoComplete="off" spellCheck={false}/></label>
      {me.login&&<Password/>}
      <p>직원이 24시간 안에 앱에서 수락해야 합니다. 수락 시 두 사람의 기존 WISFAC 직원 로그인과 비밀번호 재설정 코드는 만료됩니다.</p>
      <button className="primary">{busy?'처리 중…':'인계 요청 보내기'}</button>
    </fieldset>}</>:<p>인계 가능한 직원이 없습니다. 직원 권한에서 가입을 먼저 승인하세요.</p>}
   </>}
   {error&&<p role="alert">{error}</p>}
  </form>
 </section>;
}

//LIM_20261224 : 메뉴 권한에 관계없이 수신자 본인에게만 앱 상단에 수락·거절 표시
export function Invitation({handoff,employee,refresh}:Props&{employee:boolean}){
 const [busy,wait]=useState(false),[open,show]=useState(false),[error,report]=useState('');
 if(!handoff||handoff.outgoing)return null;
 const {requestId,other}=handoff;
 async function reply(action:'accept'|'decline',password?:FormDataEntryValue|null){
   if(busy)return;
   wait(true);report('');
   try{
     await send({action,requestId,password});
     if(action==='accept')window.location.replace(employee?'/?ownership=accepted':'/');
     else await refresh();
   }catch(err){report((err as Error).message);}finally{wait(false);}
 }
 return <section className="staff panel handoff incoming">
  <h2><ShieldCheck size={21}/>관리자 인계 요청</h2>
  <p><strong>{other}</strong> 님이 워크스페이스 소유권 인계를 요청했습니다.<br/>응답 기한　{until(handoff)}</p>
  {open?<form onSubmit={e=>{e.preventDefault();void reply('accept',new FormData(e.currentTarget).get('password'));}}>
    <p>수락하면 직원·관리자 지정과 모든 업무 자료를 관리하는 소유자가 됩니다. 기존 소유자는 열람자로 바뀝니다.{employee&&' 수락 후 다시 로그인하세요.'}</p>
    {employee&&<Password/>}
    <div className="staff-save"><button type="button" className="secondary" disabled={busy} onClick={()=>{show(false);report('');}}>취소</button>
    <button className="primary" disabled={busy}>소유권 인수 확정</button></div>
  </form>:<div className="staff-save">
    <button className="secondary" disabled={busy} onClick={()=>reply('decline')}>거절</button>
    <button className="primary" disabled={busy} onClick={()=>show(true)}>인계 수락</button></div>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
