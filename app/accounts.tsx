'use client';
//LIM_20261223 : 직원 자체 계정과 소유자 로그인 분리, 회원가입 및 복구 화면
import React,{useEffect,useState} from 'react';
import {ArrowLeft,ArrowRight,Eye,EyeOff,LockKeyhole,UserRound,ShieldCheck,LogOut,CheckCircle2} from 'lucide-react';
//LIM_20261224 : 가입 화면과 접근 신청에서 같은 부서 목록 사용
export function useDepartments(enabled:boolean){
 const [options,setOptions]=useState<string[]>([]);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
   if(!enabled)return;
   const controller=new AbortController();
   setFailed(false);
   fetch('/api/account?departments=1',{cache:'no-store',signal:controller.signal})
     .then(async r=>{if(!r.ok)throw Error();return r.json()})
     .then(d=>{if(!controller.signal.aborted)setOptions(d.departments)})
     .catch(()=>{if(!controller.signal.aborted)setFailed(true)});
   return ()=>controller.abort();
 },[enabled]);
 return {options,failed};
}
//LIM_20261224 : 새 비밀번호와 확인란에 최소 4자 기준 적용
import {MIN_PASSWORD_LENGTH} from '../lib/password-policy';
import './accounts.css';
export async function accountAction(body:Record<string,unknown>){
  const r=await fetch('/api/account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
  const result:any=await r.json().catch(()=>null);
  if(!r.ok||!result)throw Error(result?.error||'계정 서버에 연결할 수 없습니다. 잠시 후 다시 시도하세요.');
  return result;
}
export function SignOut({employee}:{employee:boolean}){
  const [error,setError]=useState(false);
  async function exit(){
    try{await accountAction({action:'logout'});window.location.replace('/');}
    catch{setError(true);}
  }
  return employee?<button className="settings-link" onClick={exit}><LogOut size={17}/>{error?'로그아웃 다시 시도':'로그아웃'}</button>:
    null;
}
function Password({name,label,existing=false,setup=false}:{name:string,label:string,existing?:boolean,setup?:boolean}){
 const [show,setShow]=useState(false);
 return <div className="account-field"><label htmlFor={'pw-'+name}>{label}</label>
  <div className="account-box"><LockKeyhole size={18}/><input id={'pw-'+name} name={name} required type={show?'text':'password'}
    placeholder={existing?'비밀번호 입력':name==='confirm'?'비밀번호를 한 번 더 입력':`${setup?15:MIN_PASSWORD_LENGTH}~128자 입력`} maxLength={128} minLength={existing?1:setup?15:MIN_PASSWORD_LENGTH}
    autoComplete={existing?'current-password':'new-password'}/>
    <button type="button" aria-label={label+(show?' 숨기기':' 보기')} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button>
  </div></div>;
}
export function PasswordChange(){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 return <details className="panel account-change"><summary>내 비밀번호 변경</summary>
 <form onSubmit={async e=>{e.preventDefault();setBusy(true);try{
   await accountAction({action:'change',...Object.fromEntries(new FormData(e.currentTarget))});
   window.location.replace('/?password=changed');
 }catch(err){setError((err as Error).message);setBusy(false);}}}>
 <p>변경 후 모든 기기에서 다시 로그인해야 합니다.</p>
 <Password existing name="previous" label="현재 비밀번호"/><Password name="password" label="새 비밀번호"/><Password name="confirm" label="새 비밀번호 확인"/>
 {error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy}>변경하고 로그아웃</button></form></details>;
}
type Mode='login'|'register'|'sent'|'reset';
export default function Accounts({hosted=false}:{hosted?:boolean}){
 //LIM_20261224 : 최초 소유자 등록 주소와 초기화 키 확인
 const [mode,setMode]=useState<Mode>(()=>['#join','#setup'].includes(location.hash)?'register':'login');
 const {options,failed}=useDepartments(mode==='register');
 const setup=mode==='register'&&location.hash==='#setup';
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[login,setLogin]=useState('');
 //LIM_20261224 : 인계 완료 후 직원 세션 재로그인 안내
 const [info,setInfo]=useState(()=>location.search==='?ownership=accepted'?'소유권을 인수했습니다. 다시 로그인하세요.':location.search==='?password=changed'?'비밀번호를 변경했습니다. 새 비밀번호로 로그인하세요.':'');
 const join=mode==='register',reset=mode==='reset',sign=mode==='login';
 function go(m:Mode){
   setError('');setInfo('');setMode(m);history.replaceState(null,'',m==='register'?'/#join':'/');
   window.scrollTo(0,0);
 }
 async function submit(e:React.FormEvent<HTMLFormElement>){
   e.preventDefault();if(busy)return;setBusy(true);setError('');setInfo('');
   const fields=Object.fromEntries(new FormData(e.currentTarget));
   try{
     if(!sign&&fields.password!==fields.confirm)throw Error('비밀번호 확인란이 일치하지 않습니다.');
     await accountAction({...fields,action:mode,remember:fields.remember==='on'});
     if(setup){go('login');setInfo('설정이 완료됐습니다. 소유자 계정으로 로그인하세요.');return;}
     if(join){go('sent');return;}
     if(reset){go('login');setInfo('재설정이 완료되었습니다. 새 비밀번호로 로그인하세요.');return;}
     const status:any=await (await fetch('/api/account',{cache:'no-store'})).json();
     if(!status.signedIn)throw Error('로그인을 유지할 수 없습니다. 이 사이트의 쿠키를 허용한 후 다시 시도하세요.');
     window.location.replace('/');
   }catch(err){setError((err as Error).message);}finally{setBusy(false);}
 }
 return <div className="account-page"><div className={'account-panel '+(join?'account-wide':'')}>
 <div className="account-visual">
  <div className="account-brand"><span>W</span>WISFAC</div>
  <div className="account-tag"><div>WORKSPACE</div><h2>현장과 사무실을<br/>하나의 업무 공간으로.</h2></div>
  <img src="/equipment-line.svg" alt="" width="440" height="315"/>
 </div>
 <div className="account-content" key={mode}>
 {mode==='sent'?<div className="account-done"><CheckCircle2 size={44}/><h1>가입 신청 완료</h1>
 <p><b>{login}</b> 계정은 관리자 승인 대기 중입니다.<br/>소속과 권한이 확인되면 로그인할 수 있습니다.</p>
 <button className="account-main" onClick={()=>go('login')}>로그인 화면으로<ArrowRight size={17}/></button></div>:<>
 {!sign&&<button className="account-back" onClick={()=>go('login')}><ArrowLeft size={16}/>로그인으로 돌아가기</button>}
 <h1>{setup?'첫 소유자 등록':sign?'직원 로그인':join?'직원 회원가입':'비밀번호 재설정'}</h1>
 <p>{setup?'서버 초기화 키와 15자 이상의 소유자 비밀번호를 입력하세요.':sign?'WISFAC 아이디로 로그인하세요.':join?'관리자 승인 후 업무 공간을 이용할 수 있습니다.':'관리자에게 본인 확인 후 발급받은 15분 유효 코드를 입력하세요.'}</p>
 <form onSubmit={submit}>
 <fieldset disabled={busy}>
 {/* //LIM_20261224 : 초기화 키는 브라우저에 저장하지 않음 */}
 {setup&&<label>초기화 키<input name="setupKey" type="password" required autoComplete="off"/></label>}
 {join&&<div className="account-grid">
 <label>이름<input required name="name" autoComplete="name" maxLength={40} placeholder="실명"/></label>
 <label>사번<input required name="employeeNo" maxLength={32} pattern="[a-zA-Z0-9_\-]+" placeholder="영문, 숫자, - 또는 _"/></label>
 <label>부서<select required name="department" defaultValue=""><option value="" disabled>{failed?'부서 조회 실패 · 새로고침하세요':options.length?'부서 선택':'부서 불러오는 중…'}</option>
 {options.map(team=><option key={team}>{team}</option>)}</select></label>
 <label>직급<input required name="position" maxLength={40} placeholder="예) 대리"/></label>
 <label className="account-span">회사 이메일<input name="email" type="email" autoComplete="email" required maxLength={200} placeholder="name@company.com"/></label></div>}
 <label className="account-field">아이디<div className="account-box"><UserRound size={18}/>
 <input required name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} value={login} onChange={e=>setLogin(e.target.value)} maxLength={32} placeholder={join?'영문, 숫자, 점, 밑줄, 하이픈 4~32자':'아이디 입력'}/></div></label>
 {reset&&<label className="account-field">재설정 코드<input name="code" required autoComplete="one-time-code" placeholder="일회용 코드 입력"/></label>}
 <Password name="password" existing={sign} setup={setup} label={reset?'새 비밀번호':'비밀번호'}/>
 {!sign&&<Password name="confirm" label="비밀번호 확인"/>}
 {sign&&<div className="account-options"><label><input type="checkbox" name="remember"/>로그인 유지</label>
 <button type="button" onClick={()=>go('reset')}>비밀번호 찾기</button></div>}
 {info&&<div role="status">{info}</div>}{error&&<div role="alert">{error}</div>}
 <button className="account-main" type="submit">{busy?'처리 중…':setup?'소유자 등록':sign?'로그인':join?'가입 신청':'새 비밀번호 저장'}<ArrowRight size={18}/></button>
 </fieldset></form>
 {sign&&<><div className="account-join">처음 이용하시나요? <button onClick={()=>go('register')}>회원가입</button></div>
 </>}
 </>}
 </div></div></div>;
}
