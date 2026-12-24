'use client';
//LIM_20261223 : 직원별 신청·승인, 부서 기본 권한, 차단 및 이력 조회 화면
import React,{useEffect,useState} from 'react';
//LIM_20261224 : 직원 계정 삭제 동작을 별도의 위험 작업으로 표시
import {Trash2,ShieldCheck,Search,Link2,Check,ChevronRight,LockKeyhole,RefreshCw,Users,Clock3,Building2} from 'lucide-react';
//LIM_20261223 : 사번·직급 대조, 직원 로그인 이력과 관리자 본인 확인 후 코드 발급
//LIM_20261224 : 소유자에게만 인계 전용 탭 제공
import {Transfer,type Handoff} from './ownership';
import {accountAction,useDepartments} from './accounts';
import {retiredTeam} from '../lib/domain.mjs';
import {menus,defaults,levels,roles,statuses,effective,mayManage} from '../lib/access.mjs';
const roleName=(key:string)=>(roles as any)[key];
const statusName=(key:string)=>(statuses as any)[key];

async function call(data?:any){
  const res=await fetch('/api/staff',data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{cache:'no-store'});
  const body:any=await res.json();
  if(!res.ok)throw Error(body.error||'권한을 확인하세요.');
  return body;
}
export function Gate({gate,refresh}:any){
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  //LIM_20261224 : 가입과 접근 신청 시 관리자 등록 부서만 선택
  const kind=gate.gate;
  const {options,failed}=useDepartments(kind==='new');
  async function request(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);
    try{await call({action:'request',...Object.fromEntries(new FormData(e.currentTarget))});await refresh();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <div className="gate-wrap"><section className="staff gate-body">
    <div className="brand-symbol">W</div><small>WISFAC WORKSPACE</small>
    <h1>{kind==='new'?'직원 접근 신청':kind==='blocked'?'접근이 차단되었습니다':'관리자 승인 대기 중'}</h1>
    <strong>{gate.email}</strong>
    {kind==='new'?<form onSubmit={request}><p>관리자가 본인과 부서를 확인한 후 업무 공간을 이용할 수 있습니다.</p>
      <label>이름<input name="name" autoComplete="name" maxLength={40} required placeholder="실명을 입력하세요"/></label>
      <label>부서<select name="department" required defaultValue=""><option disabled value="">{failed?'새로고침해 주세요':'부서 선택'}</option>
      {options.map(n=><option key={n}>{n}</option>)}</select></label>
      <button disabled={busy} className="primary"><ShieldCheck size={18}/>승인 요청</button>
    </form>:<><p>{kind==='blocked'?'접근 권한이 필요하면 관리자에게 문의하세요.':'승인되면 업무 공간이 자동으로 열립니다.'}</p>
    <button className="secondary" onClick={refresh}><RefreshCw size={16}/>상태 확인</button></>}
    {error&&<p role="alert">{error}</p>}
    {/* //LIM_20261224 : 독립 계정 로그아웃 후 다른 계정으로 전환 */}
    <button onClick={async()=>{await accountAction({action:'logout'});location.replace('/');}}>다른 계정으로 로그인</button>
  </section></div>;
}
function describe(x:any){
  //LIM_20261224 : 직원 직급 변경 전후를 기존 이력에 표시
  //LIM_20261224 : 소유자 정보 변경 이력에는 이름과 소속도 함께 표시
  if(x.position)return [x.name,x.department,'직급',x.position].filter(Boolean).join(' · ');
  //LIM_20261224 : 삭제된 권한 기록에 빈 권한 목록 대신 삭제 상태 표시
  //LIM_20261224 : 부서 삭제 결과에 직원 이동 수와 새 소속을 표시
  if(x.status==='departmentDeleted')return '부서 삭제'+(x.count?' · '+x.count+'명 → '+x.moveTo:'');
  if(x.status==='deleted')return '직원 계정 삭제';
  return [x.name,x.department,statusName(x.status),roleName(x.role),...menus.filter(([k])=>x.grants[k]!==undefined).map(([k,n])=>n+' '+levels[x.grants[k]])].filter(Boolean).join(' · ')||'기본 설정';
}
export default function Staff({handoff,refresh}:{handoff:Handoff|null,refresh:()=>Promise<void>}){
 //LIM_20261224 : 삭제 확인은 수정 중인 이름과 분리해 저장된 계정으로만 진행
 //LIM_20261224 : 가입자가 직접 입력한 직급을 직원별로 별도 수정
 const [position,setPosition]=useState('');
 const [deleteText,setDeleteText]=useState<string|null>(null);
 const [reset,setReset]=useState(''),[verify,setVerify]=useState(false);
 const [data,setData]=useState<any>(null),[draft,setDraft]=useState<any>(null),[tab,setTab]=useState('member');
 //LIM_20261223 : 휴대폰 내장 브라우저에서도 동일하게 확인할 수 있도록 화면 내 재확인 사용
 const [confirm,setConfirm]=useState<{status:string,message:string}|null>(null);
 const [filter,setFilter]=useState('all'),[q,setQ]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(){
   setError('');
   try{setData(await call());}catch(e){setError((e as Error).message);setData(null);}
 }
 useEffect(()=>{void load();},[]);
 const people:any[]=data?.people||[];
 const me=people.find(m=>m.id===data?.me);
 //LIM_20261224 : 폐지 부서는 선택할 수 없도록 하고 기존 권한은 새 소속을 정할 때까지 표시
 const dept=(name:string)=>retiredTeam(name)?draft?.priorPreset:data?.departments.find((d:any)=>d.department===name);
 const needsDepartment=retiredTeam(draft?.department);
 //LIM_20261224 : 원래 부서명으로 수정 대상을 고정하고 삭제 시 소속 이동을 별도 확인
 const departments:string[]=(data?.departments||[]).map((d:any)=>d.department);
 const [moveTo,setMoveTo]=useState('');
 const affected=people.filter(m=>m.department===draft?.original);
 const protectedMembers=me?.role!=='admin'&&affected.some(m=>['admin','manager'].includes(m.role));
 const duplicateDepartment=draft&&tab==='department'&&departments.some(d=>d!==draft.original&&d.toLowerCase()===draft.department.trim().toLowerCase());
 const pending=people.filter(x=>x.status==='pending').length;
 const shown=people.filter(m=>(filter==='all'||filter===m.status)&&[m.email,m.name,m.department,m.employeeNo||'',m.login||''].some(v=>v.toLowerCase().includes(q.toLowerCase())))
  .sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending'));
 const member=tab==='member';
 const selected=member&&draft?people.find(m=>m.id===draft.id):null;
 const identifier=selected?.login||selected?.email;
 //LIM_20261224 : 본인 정보 편집은 계정 삭제·권한 변경 잠금과 독립적으로 허용
 const ownerProfile=me?.role==='admin'&&selected?.id===me.id;
 const locked=member&&draft&&!mayManage(me,selected,selected?.role);
 const full=member&&['admin','manager'].includes(draft?.role);
 const preset=member?dept(draft?.department)?.grants||{}:{};
 const access=effective({...draft,status:'active'},preset).permissions;
 function choose(x:any){setPosition(x?.position||'');setMoveTo('');setDeleteText(null);setReset('');setVerify(false);setConfirm(null);setDraft(x);if(x&&window.innerWidth<1080)requestAnimationFrame(()=>document.querySelector('.staff-detail')?.scrollIntoView({block:'start'}));setError('');setNotice('');}
 function patch(values:any){setReset('');setVerify(false);setConfirm(null);setDraft({...draft,...values});setNotice('');}
 function changeTab(t:string){setTab(t);choose(null);setFilter('all');setQ('');void load();}
 //LIM_20261224 : 입력한 식별자와 선택한 직원 버전을 대조한 후 목록과 인계 상태 갱신
 async function deleteEmployee(){
   if(busy||locked||!identifier||deleteText===null||deleteText.trim()!==identifier)return;
   setBusy(true);setError('');setNotice('');
   try{
     await call({action:'delete',id:selected.id,version:selected.version,confirm:deleteText.trim()});
     choose(null);
     setNotice(identifier+' 계정을 삭제했습니다. 기존 업무 기록은 유지됩니다.');
     document.querySelector('.staff-tools')?.scrollIntoView({block:'center'});
     await load();
     await refresh();
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 //LIM_20261224 : 진급 시 부서·역할·승인 상태를 건드리지 않고 직급만 저장
 async function savePosition(){
   if(busy||locked||!selected?.login||!position.trim()||position.trim()===selected.position)return;
   setBusy(true);setError('');setNotice('');setConfirm(null);
   try{
     const {version}=await call({action:'updatePosition',id:selected.id,version:selected.version,position:position.trim()});
     const saved={position:position.trim(),version};
     setData({...data,people:people.map(m=>m.id===selected.id?{...m,...saved}:m)});
     setDraft({...draft,...saved});setPosition(saved.position);
     setNotice(selected.name+' · 직급 변경 완료 · '+selected.position+' → '+saved.position);
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 //LIM_20261224 : 소유자 본인의 이름과 부서, 직급만 한 번에 저장하고 직원 목록과 담당자 명부 갱신
 async function saveOwnerProfile(){
   if(!ownerProfile||busy||!position.trim()||!draft.name.trim()||!departments.includes(draft.department))return;
   setBusy(true);setError('');setNotice('');
   try{
     await call({action:'ownerProfile',id:selected.id,version:selected.version,name:draft.name.trim(),
       department:draft.department,deptVersion:dept(draft.department).version,position:position.trim()});
     choose(null);setNotice('내 정보를 저장했습니다.');
     document.querySelector('.staff-tools')?.scrollIntoView({block:'center'});
     await load();await refresh();
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function issue(){
   setBusy(true);setError('');
   try{
     const result=await accountAction({action:'issue',id:draft.id,version:draft.version});
     setReset(result.code);setVerify(false);
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 //LIM_20261224 : 부서명 확인과 대체 부서 선택이 완료된 후에만 삭제 요청
 async function deleteDepartment(){
   if(busy||protectedMembers||!draft.original||deleteText===null||draft.original!==deleteText.trim()||(affected.length&&!moveTo))return;
   setBusy(true);setError('');
   try{
     await call({action:'deleteDepartment',department:draft.original,confirm:deleteText.trim(),version:draft.version,
       count:affected.length,snapshot:draft.snapshot,moveTo,moveVersion:dept(moveTo)?.version});
     choose(null);
     setNotice(draft.original+' 삭제 완료'+(affected.length?' · 직원 '+affected.length+'명 이동 → '+moveTo:''));
     document.querySelector('.staff-tools')?.scrollIntoView({block:'center'});
     await load();await refresh();
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function save(status:string){
   const target=member?draft.email:draft.department.trim();
   const rename=!member&&draft.original&&draft.original!==target;
   const message=status==='blocked'?target+' 계정의 업무 접근을 차단할까요?':
    rename?'부서명을 변경할까요? '+draft.original+' → '+target+' · 소속 직원 '+affected.length+'명과 기존 업무, 일정, 대화방에 반영됩니다.':
    !member&&draft.adding?'새 부서를 추가할까요? · '+target:
    !member?target+' 부서의 기본 권한을 적용할까요? 개인별 예외 설정은 유지됩니다.':
    full?target+' 계정에 모든 업무와 직원 관리 권한을 부여할까요?':'';
   if(message&&confirm?.status!==status){setConfirm({status,message});return;}
   setConfirm(null);
   setBusy(true);setError('');setNotice('');
   try{
     await call({...draft,action:tab,status,deptVersion:dept(draft.department)?.version||0});
     setReset('');setVerify(false);setDraft(null);document.querySelector('.staff-tools')?.scrollIntoView({block:'center'});setNotice(target+' · '+(!member?(draft.adding?'부서를 추가했습니다.':'부서 정보를 저장했습니다.'):status==='blocked'?'접근을 차단했습니다.':'권한을 저장했습니다.'));await load();await refresh();
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="staff">
 <div className="staff-tools">
 <div className="staff-tabs">{[['member','직원 권한',Users],['department','부서 관리',Building2],['history','권한 이력',Clock3],['accounts','계정 이력',ShieldCheck],...(me?.role==='admin'?[['ownership','관리자 인계',LockKeyhole]]:[])].map(([k,n,Icon]:any)=>
 <button key={k} disabled={busy} aria-pressed={tab===k} onClick={()=>changeTab(k)}><Icon size={17}/>{n}</button>)}</div>
 <button className="secondary" disabled={busy} onClick={()=>changeTab(tab)}><RefreshCw size={16}/>새로고침</button>
 <button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+'/#join');setNotice('직원 신청 링크를 복사했습니다. 직원이 링크에서 직접 회원가입하면 승인 대기 목록에 표시됩니다.');}catch{setNotice('직원 신청 링크 · '+location.origin+'/#join');}}}><Link2 size={16}/>신청 링크 복사</button>
 </div>
 {notice&&<p className="staff-note" role="status">{notice}</p>}
 {error&&<p role="alert">{error}</p>}
 {data&&tab==='history'&&<section className="panel staff-history"><h2>최근 권한 변경 100건</h2>
 {data.logs.length===0&&<p>아직 변경한 권한이 없습니다.</p>}
 {data.logs.map((l:any)=><details key={l.id}><summary><b>{l.target}</b> · {l.actor} · {new Date(l.at).toLocaleString('ko-KR')}</summary><p>변경 전　{describe(l.previous)}</p><p>변경 후　{describe(l.current)}</p></details>)}</section>}
 {data&&tab==='accounts'&&<section className="panel staff-history"><h2>직원 계정 이력 · 최근 100건</h2>
 {!data.history.length&&<p>아직 계정 이력이 없습니다.</p>}
 {data.history.map((h:any)=><div className="account-record" key={h.id}><strong>{h.login?h.name+' ('+h.login+')':h.name||'삭제된 직원'}</strong><span>{h.event}</span><small>{h.actor} · {new Date(h.at).toLocaleString('ko-KR')}</small></div>)}</section>}
 {/* //LIM_20261224 : 직원 권한 편집과 소유권 인계를 서로 다른 화면으로 구분 */}
 {tab==='ownership'&&me?.role==='admin'&&<Transfer key={handoff?.requestId||'offer'} me={me} people={people} handoff={handoff} refresh={refresh}/>}
 {data&&(member||tab==='department')&&<div className="staff-layout"><section className="panel staff-list">
 {member?<><h2>직원 {people.length}명 <span>승인 대기 {pending}</span></h2>
 <div className="staff-find"><Search size={17}/><input aria-label="직원 검색" placeholder="이름, 아이디, 사번 검색" value={q} onChange={e=>setQ(e.target.value)}/></div>
 <div className="staff-filters">{[['all','전체'],['pending','대기'],['active','사용 중'],['blocked','차단']].map(([k,n])=><button key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{n}</button>)}</div>
 {shown.map(m=><button className="staff-person" disabled={busy} key={m.id} aria-pressed={draft?.id===m.id} onClick={()=>choose(m)}>
 {/* //LIM_20261224 : 직원 목록에서 이름 바로 옆에 현재 직급 표시 */}
 <span><b>{m.name||(m.role==='admin'?'소유자':m.email)}{m.position&&<span className="staff-rank"> {m.position}</span>}{me.id===m.id?' (나)':''}</b><small>{m.login?m.login+' · '+m.employeeNo:m.email}</small><small>{retiredTeam(m.department)?'부서 재지정 필요':m.department||'전체 부서'} · {roleName(m.role)}</small></span>
 <em className={m.status}>{statusName(m.status)}</em></button>)}
 {!shown.length&&<p>조건에 맞는 직원이 없습니다.</p>}</>:<>
 <h2>부서 {departments.length}개</h2>
 {departments.map(d=><button className="staff-person" key={d} disabled={busy} aria-pressed={draft?.original===d} onClick={()=>choose({...dept(d),original:d})}><span>{d}<small>소속 직원 {people.filter(m=>m.department===d).length}명</small></span><ChevronRight size={17}/></button>)}
 <button className="secondary" disabled={busy} onClick={()=>choose({department:'',version:0,grants:{},adding:true})}>새 부서 추가</button></>}
 </section>
 <section className="panel staff-detail">
 {!draft?<div className="staff-empty"><ShieldCheck size={37}/><h2>{member?'직원을 선택하세요':'부서를 선택하세요'}</h2>
 <p>{member?'직원이 회원가입하면 승인 대기 목록에 표시됩니다. 사번과 회사 이메일을 사내 명부에서 확인한 뒤 권한을 지정하세요.':'부서를 추가하거나 선택한 부서의 이름과 기본 권한을 변경할 수 있습니다. 소속 직원이 있으면 이동할 부서를 선택한 후 삭제하세요.'}</p>
 {member&&<button className="secondary" onClick={()=>setFilter('pending')}>승인 대기 {pending}명 보기</button>}</div>:<>
 {/* //LIM_20261224 : 저장된 직원 정보로 삭제 대상을 확인하고 차단과 영구 삭제를 명확히 구분 */}
 <div className="staff-person-title">
 <h2>{member?(deleteText===null?draft.name:selected?.name)||(draft.role==='admin'?'소유자':draft.email):draft.adding?'새 부서':draft.original}</h2>
 {/* //LIM_20261224 : 부서 삭제와 직원 계정 삭제를 분리 */}
 {!member&&!draft.adding&&deleteText===null&&<button className="secondary staff-stop" disabled={busy}
 onClick={()=>{setConfirm(null);setError('');setMoveTo('');setDeleteText('');}}><Trash2 size={16}/>부서 삭제</button>}
 {member&&!locked&&identifier&&deleteText===null&&<button type="button" className="secondary staff-stop" disabled={busy}
 onClick={()=>{setReset('');setVerify(false);setConfirm(null);setError('');setNotice('');setDeleteText('');}}>
 <Trash2 size={16}/>직원 삭제</button>}
 </div>
 {!member&&deleteText!==null&&<section className="staff-delete" aria-label="부서 삭제 확인">
 <strong>{draft.original} 부서를 삭제할까요?</strong>
 {departments.length<=1?<p>마지막 부서입니다. 먼저 다른 부서를 추가하세요.</p>:protectedMembers?<p>소유자나 관리자가 소속된 부서는 소유자가 삭제할 수 있습니다.</p>:<>
 <p>기존 업무와 일정은 이전 팀 기록으로 남고 대화는 읽기 전용으로 보관됩니다. 직원 계정은 삭제되지 않습니다.</p>
 {affected.length>0&&<><p>소속 직원 {affected.length}명 · {affected.map(m=>m.name||m.login||m.email).join(', ')}</p>
 <label>이동할 부서<select value={moveTo} onChange={e=>setMoveTo(e.target.value)} disabled={busy}>
 <option value="">부서 선택</option>{departments.filter(d=>d!==draft.original).map(d=><option key={d}>{d}</option>)}</select></label>
 <p>승인 대기와 차단 상태를 포함한 모든 소속 직원이 이동합니다. 개인별 설정은 유지되고 기본 권한은 새 부서를 따릅니다.</p></>}
 <label>확인을 위해 <b>{draft.original}</b> 입력
 <input disabled={busy} autoComplete="off" value={deleteText} onChange={e=>setDeleteText(e.target.value)}/></label>
 </>}
 {error&&<p role="alert">{error}</p>}
 <div className="staff-save"><button className="secondary" disabled={busy} onClick={()=>{setDeleteText(null);setError('');}}>취소</button>
 {departments.length>1&&!protectedMembers&&<button className="primary" disabled={busy||deleteText.trim()!==draft.original||!!affected.length&&!moveTo}
 onClick={deleteDepartment}><Trash2 size={16}/>{busy?'처리 중…':'삭제 확정'}</button>}</div></section>}
 {member&&!locked&&deleteText!==null&&<section className="staff-delete" aria-label="직원 삭제 확인">
 <strong>{selected.name||identifier} 계정을 영구 삭제할까요?</strong>
 <p>모든 기기에서 접근이 중단되고 진행 중인 관리자 인계 요청도 취소됩니다. 업무 기록과 이력은 남습니다. 계정은 복구할 수 없으며 다시 사용하려면 가입과 승인이 필요합니다.</p>
 <label>{selected.login?'아이디':'이메일'} <b>{identifier}</b> 입력
 <input autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={busy} value={deleteText} onChange={e=>setDeleteText(e.target.value)}/></label>
 {error&&<p role="alert">{error}</p>}
 <div className="staff-save">
 <button className="secondary" disabled={busy} onClick={()=>{setDeleteText(null);setError('');}}>취소</button>
 <button className="primary" disabled={busy||deleteText.trim()!==identifier} onClick={deleteEmployee}><Trash2 size={16}/>{busy?'삭제 중…':'영구 삭제'}</button>
 </div></section>}
 {member&&<p>{draft.email} · {statusName(draft.status)}</p>}
 {/* //LIM_20261224 : 직원 권한 화면에서 선택한 직원의 직급만 직접 입력해 저장 */}
 {member&&draft.login&&<><strong>아이디 {draft.login} · 사번 {draft.employeeNo}{!ownerProfile&&(locked||deleteText!==null)&&' · '+draft.position}</strong>
 {!locked&&deleteText===null&&<form className="staff-position" onSubmit={e=>{e.preventDefault();void savePosition();}}>
 <label>직급<input required maxLength={40} disabled={busy} value={position} onChange={e=>setPosition(e.target.value)}/></label>
 <button className="secondary" disabled={busy||!position.trim()||position.trim()===selected.position}>직급 저장</button></form>}
 {draft.status==='pending'&&<p className="staff-note">신청자가 직접 입력한 정보입니다. 이메일 소유 여부는 자동으로 확인되지 않습니다. 승인 전 사번과 연락처를 사내 명부와 대조하세요.</p>}</>}
 {/* //LIM_20261224 : 소유자인 본인에게만 역할 대신 직급 입력과 내 정보 저장 제공 */}
 {locked&&!ownerProfile&&<p className="staff-note"><LockKeyhole size={14}/> 본인과 소유자 권한은 변경할 수 없습니다. 다른 관리자 권한은 소유자가 관리합니다.</p>}
 <fieldset disabled={(!!locked&&!ownerProfile)||busy||deleteText!==null}>
 {member?<div className="staff-fields">
 <label>직원 이름<input value={draft.name} maxLength={40} onChange={e=>patch({name:e.target.value})}/></label>
 <label>부서<select value={draft.department} onChange={e=>patch({department:e.target.value})}>
 {needsDepartment?<option value={draft.department} disabled>새 부서 선택</option>:!departments.includes(draft.department)&&<option value={draft.department}>{draft.department||'전체 부서'}{!locked?' (미등록)':''}</option>}
 {departments.map(d=><option key={d}>{d}</option>)}</select></label>
 {ownerProfile?<label>직급<input value={position} maxLength={40} onChange={e=>{setPosition(e.target.value);setNotice('');}}/></label>:
 <label>역할<select value={draft.role} onChange={e=>patch({role:e.target.value,grants:e.target.value==='viewer'?Object.fromEntries(Object.entries(draft.grants).map(([k,v])=>[k,Math.min(1,Number(v))])):draft.grants})}>
 {['viewer','editor',...(me.role==='admin'||full?['manager']:[]),...(draft.role==='admin'?['admin']:[])].map(r=><option value={r} key={r}>{roleName(r)}</option>)}</select></label>}
 </div>:<label>부서명<input value={draft.department} maxLength={40} onChange={e=>patch({department:e.target.value})}/></label>}
 {!member&&duplicateDepartment&&<p role="alert">같은 이름의 부서가 있습니다.</p>}
 {needsDepartment&&<p className="staff-note">{member?'기존 권한은 유지됩니다. 새 소속을 선택한 후 저장하세요.':'생산팀 또는 CS팀을 사용하세요.'}</p>}
 {ownerProfile&&<div className="staff-save"><button className="primary" disabled={!draft.name.trim()||!position.trim()||!departments.includes(draft.department)||
   (draft.name.trim()===selected.name&&draft.department===selected.department&&position.trim()===selected.position)}
   onClick={saveOwnerProfile}><Check size={16}/>{busy?'저장 중…':'내 정보 저장'}</button></div>}
 </fieldset>
 <fieldset disabled={!!locked||busy||deleteText!==null}>
 <p>{full?'모든 업무와 직원 권한을 관리할 수 있습니다.':member?draft.role==='viewer'?'열람자는 부서 기본 권한이 높아도 조회까지만 가능합니다.':'부서 기본값 대신 개인별 권한을 선택할 수 있습니다.':'업무 기록과 변경 이력은 기본적으로 숨겨집니다. 업무 기록 이용 시 장비 관리 조회 권한도 필요합니다.'}</p>
 <div className="staff-row staff-label"><span>메뉴</span><span>{member?'개별 설정':'부서 설정'}</span><span>{member?'적용 권한':'기본 권한'}</span></div>
 {menus.map(([k,n,max]:any)=><div className="staff-row" key={k}><b>{n}</b>
 {full?<span>전체 허용</span>:<select aria-label={n+' 권한'} value={draft.grants[k]??''} onChange={e=>{
 const g={...draft.grants};if(e.target.value==='')delete g[k];else g[k]=Number(e.target.value);patch({grants:g});}}>
 <option value="">{member?'부서 기본':'기본값'}</option>
 {levels.slice(0,member&&draft.role==='viewer'?2:max+1).map((n,i)=><option key={i} value={i}>{n}</option>)}
 </select>}<span className="staff-level">{levels[member?access[k]:draft.grants[k]??defaults[k]]}</span></div>)}
 <p>등록·수정에는 메시지 전송, 파일 업로드 등 해당 메뉴의 작업이 포함됩니다. 출장·셋업 기록은 장비와 달력의 수정 권한 및 자료 조회 권한이 필요합니다.</p>
 {confirm&&<><p role="status" className="staff-note">{confirm.message}</p><div className="staff-save">
 <button className="secondary" onClick={()=>setConfirm(null)}>취소</button><button className="primary" onClick={()=>save(confirm.status)}>확인하고 저장</button></div></>}
 {!locked&&!confirm&&<div className="staff-save">
 {member&&draft.status!=='blocked'&&<button className="secondary staff-stop" onClick={()=>save('blocked')}>{draft.status==='pending'?'가입 거절':'접근 차단'}</button>}
 <button className="primary" disabled={needsDepartment||!draft.department.trim()||(member&&!draft.name.trim())||duplicateDepartment} onClick={()=>save('active')}><Check size={16}/>{busy?'저장 중…':!member?draft.adding?'부서 추가':'부서 수정 저장':draft.status==='pending'?'승인 및 저장':draft.status==='blocked'?'차단 해제 및 저장':'권한 저장'}</button>
 </div>}</fieldset>
 {member&&draft.login&&!locked&&deleteText===null&&draft.status==='active'&&<div className="reset-panel">
 {reset?<><strong>일회용 재설정 코드</strong><code>{reset}</code>
 <p>15분 안에 본인에게만 전달하세요. 비밀번호 찾기 화면에서 한 번 사용하면 모든 기기에서 로그아웃됩니다.</p>
 <button className="secondary" onClick={()=>setReset('')}>코드 닫기</button></>:verify?<><p>{draft.login} 직원의 신원을 확인했나요? 이전 재설정 코드는 만료됩니다.</p>
 <button className="secondary" onClick={()=>setVerify(false)}>취소</button> <button className="primary" disabled={busy} onClick={issue}>본인 확인 후 발급</button></>:
 <button className="secondary" onClick={()=>setVerify(true)}><LockKeyhole size={15}/>비밀번호 재설정 코드 발급</button>}
 </div>}
 {error&&deleteText===null&&<p role="alert">{error}</p>}
 </>}
 </section></div>}
 </div>;
}
