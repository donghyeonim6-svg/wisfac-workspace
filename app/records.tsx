'use client';
//LIM_20261223 : 외부 수신함·검토·장비별 이력 및 관리자 전용 거래 문서함
import React,{useEffect,useState,useRef} from 'react';
import {ClipboardList,Download,Inbox,Settings,Plus,RefreshCw,X,LockKeyhole,Link2} from 'lucide-react';
import {fields,kinds,sources,extractRecord} from '../lib/records.mjs';
import './records.css';
const when=(at:string)=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
const status:any={draft:'검토 대기',open:'진행 중',closed:'처리 완료'};
const docLink=(d:any)=><a className="secondary" key={d.id} href={'/api/files?trade=1&id='+d.id}><Download size={15}/>{d.name}</a>;
export async function getList(path:string,body?:any){
 const r=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
 const obj:any=await r.json();if(!r.ok)throw Error(obj.error||'업무 기록을 열 수 없습니다.');return obj;
}
function useListing(url:string,stamp:number){
 const [result,setResult]=useState<any>(null),[failed,setFailed]=useState('');
 useEffect(()=>{
   let alive=true;
   async function refresh(){try{const d=await getList(url);if(alive){setResult(d);setFailed('');}}
    catch(e){if(alive){setResult(null);setFailed((e as Error).message);}}}
   setResult(null);void refresh();const timer=setInterval(()=>{if(!document.hidden)void refresh();},20000);
   return()=>{alive=false;clearInterval(timer);};
 },[url,stamp]);
 return {result,failed};
}
function Pages({offset,setOffset,more}:any){
 return (offset>0||more)?<div className="rec-tools"><button disabled={!offset} className="secondary" onClick={()=>setOffset(offset-30)}>이전</button>
 <span>{offset/30+1} 페이지</span><button className="secondary" disabled={!more} onClick={()=>setOffset(offset+30)}>다음</button></div>:null;
}
export function Trade({initial=''}:{initial?:string}){
 const [category,setCategory]=useState(initial),[q,setQ]=useState(''),[offset,setOffset]=useState(0);
 const {result,failed}=useListing('/api/trade?'+new URLSearchParams({category,q,offset:String(offset)}),0);
 return <section className="records trade-box panel">
 <div className="rec-tools"><LockKeyhole size={16}/><strong>견적서 · 발주서</strong><span className="badge blue">관리자 전용</span>
 <input type="search" aria-label="거래 문서 검색" placeholder="메일 제목, 파일명, 장비 검색" value={q} onChange={e=>{setQ(e.target.value);setOffset(0);}}/></div>
 <div className="rec-filters">{['','견적서','발주서'].map(k=><button key={k} aria-pressed={category===k} onClick={()=>{setCategory(k);setOffset(0);}}>{k||'전체 문서'}</button>)}</div>
 <p className="rec-sub">Outlook에서 분류한 메일 본문과 첨부 원본입니다. 거래 전 문서 종류와 금액을 원본에서 확인하세요.</p>
 {failed&&<p role="alert">{failed}</p>}
 {result?.items.map((d:any)=><div className="rec-doc" key={d.id}><div><strong>{d.category} · {d.subject||d.name}</strong>
 <small>{when(d.received)} · {d.format==='body'?'메일 본문':'첨부 원본'} · {Math.ceil(d.size/1024)} KB</small></div>{docLink(d)}</div>)}
 {result&&!result.items.length&&<p className="rec-empty">조건에 맞는 거래 문서가 없습니다.</p>}
 <Pages offset={offset} setOffset={setOffset} more={result?.more}/></section>;
}
export default function Records({user,devices,seed,onTrade,onTask}:any){
 const [stage,setStage]=useState(''),[q,setQ]=useState(seed.q||''),[source,setSource]=useState(''),[device,setDevice]=useState(seed.device||'');
 const [offset,setOffset]=useState(0),[stamp,setStamp]=useState(0),[mode,setMode]=useState(seed.text?'add':'');
 const [row,setRow]=useState<any>(null),[raw,setRaw]=useState(seed.text||''),[origin,setOrigin]=useState(seed.text?'팀 메신저':'Outlook');
 const [msg,setMsg]=useState(''),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState('');
 const [feed,setFeed]=useState('Outlook'),[secret,setSecret]=useState(''),[received,setReceived]=useState('');
 const url='/api/records?'+new URLSearchParams({q,source,stage,device,offset:String(offset)});
 const {result,failed}=useListing(url,stamp);
 const counts=result?.counts||{},total=Object.values(counts).reduce((a:number,n:any)=>a+n,0) as number;
 const configured=result?.feeds?.find((f:any)=>f.source===feed);
 const preview:any=raw?extractRecord(raw,devices):null;
 const view=(what:string)=>{setMode(what);setMsg('');setErr('');setConfirm('');setSecret('');};
 const request=useRef(0);
 function close(){request.current++;view('');setRow(null);}
 useEffect(()=>{function esc(e:KeyboardEvent){if(e.key==='Escape'&&!busy)close();}window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc);},[busy]);
 async function show(item:any){
   const n=++request.current;view('detail');setRow(item);
   if(!user.admin)return;
   try{const d=await getList('/api/records?id='+item.id);if(n===request.current)setRow((r:any)=>({...r,...d}));}
   catch(e){if(n===request.current)setErr((e as Error).message);}
 }
 async function act(action:string){
   setBusy(true);setErr('');
   try{
    const cmd=action==='submit'?{action,source:origin,raw,received:received?new Date(received).toISOString():''}:
     mode==='setup'?{action,source:feed}:{action,id:row.id,version:row.version,stage:row.stage==='draft'?'open':row.stage,details:row.details,device:row.device};
    const d=await getList('/api/records',cmd);setStamp(s=>s+1);setConfirm('');
    if(mode==='setup'){setSecret(d.token||'');return;}
    if(action==='submit'){setRaw('');setReceived('');setOffset(0);setStage('');setQ('');setDevice('');setSource('');}
    close();setMsg(d.duplicate?'이미 접수된 원문입니다.':action==='submit'?'관리자 검토함에 저장했습니다.':action==='discard'?'검토 목록에서 제외했습니다.':'업무 기록에 반영했습니다.');
   }catch(e){setErr((e as Error).message);}finally{setBusy(false);}
 }
 const large=['symptom','cause','action','next'];
 const details=row?.details;
 function update(key:string,value:string){setRow({...row,details:{...details,[key]:value}});}
 return <section className="records">
 <div className="rec-tools"><button className="secondary" onClick={()=>setStamp(s=>s+1)}><RefreshCw size={16}/>새로고침</button>
 {user.admin&&<button className="secondary" onClick={()=>onTrade('')}><Download size={16}/>견적서 · 발주서</button>}
 {user.owner&&<button className="secondary" onClick={()=>view('setup')}><Settings size={16}/>채널 연동</button>}
 {user.permissions.records>=2&&<button className="primary" onClick={()=>view('add')}><Plus size={17}/>대화 · 메일 등록</button>}</div>
 {msg&&<p className="rec-info" role="status">{msg}</p>}
 <div className="panel rec-inbox"><div className="rec-filters">
 {['',...(user.admin?['draft']:[]),'open','closed'].map(s=><button key={s} aria-pressed={stage===s} onClick={()=>{setStage(s);setOffset(0);}}>{status[s]||'전체 기록'} <b>{s?counts[s]||0:total}</b></button>)}</div>
 <div className="rec-tools"><input type="search" aria-label="업무 기록 검색" placeholder="고객사, 장비, 증상, 알람 코드" value={q} onChange={e=>{setQ(e.target.value);setOffset(0);}}/>
 <select aria-label="출처 필터" value={source} onChange={e=>{setSource(e.target.value);setOffset(0);}}><option value="">전체 채널</option>{sources.map(s=><option key={s}>{s}</option>)}</select>
 <select aria-label="장비 필터" value={device} onChange={e=>{setDevice(e.target.value);setOffset(0);}}><option value="">전체 장비</option>{devices.map((d:any)=><option key={d.id} value={d.id}>{d.customer} · {d.model} · {d.serial}</option>)}</select></div>
 {failed?<p role="alert">{failed}</p>:!result?<p className="rec-empty">불러오는 중…</p>:!result.items.length?<div className="rec-empty"><Inbox size={34}/><h2>표시할 업무 기록이 없습니다</h2>
 <p>{user.owner?'채널을 연결하거나 대화와 메일을 등록하면 검토 대기 목록에 표시됩니다.':'관리자가 확인한 업무 기록을 여기서 볼 수 있습니다.'}</p></div>:
 result.items.map((r:any)=><button className="rec-item" key={r.id} onClick={()=>show(r)}>
 <span><b className={'badge '+(r.stage==='draft'?'amber':r.stage==='closed'?'gray':'blue')}>{status[r.stage]}</b>
 <small>{r.source}</small></span><span><small>{[r.details.kind,r.details.customer,r.details.model,r.details.serial,r.details.code].filter(Boolean).join(' · ')}</small>
 <strong>{r.details.title}</strong><small>{r.details.action||r.details.symptom||'내용 확인'}</small></span><small>{when(r.received)}</small></button>)}
 <Pages offset={offset} setOffset={setOffset} more={offset+30<(stage?counts[stage]:total)}/></div>
 {mode&&<div className="modal-backdrop"><section className="modal rec-modal" role="dialog" aria-modal="true" aria-label="업무 기록">
 <div className="rec-head"><h2>{mode==='add'?'대화 · 메일 등록':mode==='setup'?'채널 연동':'업무 기록 상세'}</h2><button className="icon-btn" disabled={busy} aria-label="닫기" onClick={close}><X size={20}/></button></div>
 {mode==='setup'&&<><label>수신 채널<select value={feed} disabled={busy} onChange={e=>{setFeed(e.target.value);setSecret('');setConfirm('');}}>{sources.slice(0,4).map(s=><option key={s}>{s}</option>)}</select></label>
 <p className="rec-info">{configured?(configured.last?'최근 수신 · '+when(configured.last):'키 발급 완료 · 첫 수신 대기'):'연동 키 미발급'}</p>
 {feed==='Outlook'?<ol><li>아래에서 수신 키를 발급하세요.</li><li>클래식 Outlook과 WISFAC Outlook 연결 프로그램을 실행하세요.</li><li>수신 키를 붙여넣고 업무 폴더를 선택한 뒤 연동을 시작하세요.</li></ol>:
 <p>이 채널은 회사가 승인한 중계 시스템이 필요합니다. 개인 대화방은 자동으로 읽지 않습니다. 대화 · 메일 등록에서 선택한 대화를 붙여넣을 수도 있습니다.</p>}
 <p>원문은 관리자에게만 표시되며 검토한 기록만 권한이 있는 직원에게 공유됩니다.</p>
 <details><summary>수신 API 정보</summary><code>{location.origin+'/api/intake?source='+encodeURIComponent(feed)}</code><p>POST · application/json · X-Wisfac-Key 헤더 사용</p><code>{JSON.stringify({messageId:'unique-id',receivedAt:'2026-12-23T09:00:00+09:00',subject:'제목',body:'본문'})}</code></details>
 {secret&&<div className="rec-info">수신 키는 지금만 표시됩니다. 채팅이나 메일로 공유하지 마세요.<code>{secret}</code>
 <button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(secret);setSecret('');}catch{setErr('키를 직접 선택하여 복사하세요.');}}}>키 복사 후 숨기기</button></div>}
 {!confirm&&<div className="rec-tools">{configured&&<button disabled={busy} className="secondary" onClick={()=>setConfirm('disconnect')}>연동 해제</button>}
 <button disabled={busy} className="primary" onClick={()=>configured?setConfirm('connect'):act('connect')}>{configured?'수신 키 재발급':'수신 키 발급'}</button></div>}</>}
 {mode==='add'&&<><div className="rec-grid"><label>출처<select value={origin} onChange={e=>setOrigin(e.target.value)}>{sources.map(s=><option key={s}>{s}</option>)}</select></label>
 <label>수신 일시 · 선택<input type="datetime-local" value={received} onChange={e=>setReceived(e.target.value)}/></label></div>
 <label>대화 또는 메일 원문<textarea rows={7} maxLength={100000} value={raw} onChange={e=>setRaw(e.target.value)} placeholder="예) 우진FA IIM-3010H E103 알람 발생. 원인: 센서 접촉 불량 추정. 조치: 커넥터 재체결. 후속: 재발 여부 확인"/></label>
 <label>텍스트 파일 불러오기<input type="file" accept=".txt,text/plain" onChange={async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>400000){setErr('10만 자 이하의 텍스트를 선택하세요.');return;}setRaw(await f.text());}}/></label>
 {preview&&<div className="rec-info"><strong>{preview.data.kind} · {preview.device?'장비 후보 있음':'장비 확인 필요'}</strong>
 <p>{[preview.data.customer,preview.data.model,preview.data.serial,preview.data.code].filter(Boolean).join(' · ')}</p>
 {large.map(k=>preview.data[k]?<p key={k}>{(fields as any)[k]}　{preview.data[k]}</p>:null)}</div>}
 <p className="rec-sub">한 건씩 입력하세요. 원문 전체가 관리자에게 전달됩니다. 개인적인 내용은 먼저 제거하세요.</p>
 <button className="primary" disabled={!raw.trim()||busy} onClick={()=>act('submit')}>검토함에 저장</button></>}
 {mode==='detail'&&row&&<><p className="rec-sub">{row.source} · {when(row.received)} · {status[row.stage]}</p>
 {user.admin&&<><details><summary>관리자 전용 원문 · 처리 이력</summary>
 {/* //LIM_20261224 : 원문 검토 이력의 직원 이름 옆에 직급 표시 */}
 <pre>{row.raw??'원문을 불러오는 중입니다.'}</pre>{row.log?.map((l:any,i:number)=><small key={i}>{when(l.at)} · {l.actorLabel||l.actor} · {l.event}</small>)}</details>
 {row.docs?.length>0&&<div className="rec-tools">{row.docs.map(docLink)}</div>}
 {row.source==='Outlook'&&<p className="rec-sub">파일명으로 종류를 판별하기 어려운 첨부는 자동 저장하지 않습니다. 첨부가 누락된 경우 Outlook에서 원본을 확인하세요.</p>}
 <p className="rec-info">장비 후보와 추출된 내용을 원문과 대조하세요. 확인되지 않은 원인은 비워 두세요. 저장하면 아래 내용이 업무 기록 열람자에게 공개됩니다.</p>
 <label>연결 장비<select value={row.device} onChange={e=>{const machine=devices.find((d:any)=>d.id===e.target.value);
 setRow({...row,device:e.target.value,details:machine?{...details,model:machine.model,serial:machine.serial,customer:machine.customer}:details});}}>
 <option value="">미연결 · 직접 확인</option>{devices.map((d:any)=><option key={d.id} value={d.id}>{d.customer} · {d.model} · {d.serial}</option>)}</select></label>
 <div className="rec-grid"><label>업무 분류<select value={details.kind} onChange={e=>update('kind',e.target.value)}>{kinds.map(k=><option key={k}>{k}</option>)}</select></label>
 <label>저장할 상태<select value={row.stage==='draft'?'open':row.stage} onChange={e=>setRow({...row,stage:e.target.value})}><option value="open">진행 중</option><option value="closed">처리 완료</option></select></label></div></>}
 <div className="rec-grid">{Object.entries(fields).map(([k,n])=><label key={k} className={large.includes(k)||k==='title'?'rec-full':''}>{n}
 {!user.admin?<span>{details[k]||'미기록'}</span>:large.includes(k)?<textarea value={details[k]} maxLength={1200} onChange={e=>update(k,e.target.value)}/>:
 <input value={details[k]} disabled={!!row.device&&['model','serial','customer'].includes(k)} maxLength={160} onChange={e=>update(k,e.target.value)}/>}</label>)}</div>
 <div className="rec-tools">
 {onTask&&(row.version>0)&&<button className="secondary" onClick={()=>{close();onTask(details);}}><Link2 size={16}/>후속 업무 등록</button>}
 {user.admin&&!confirm&&<>{row.version===0&&<button className="secondary" disabled={busy} onClick={()=>setConfirm('discard')}>검토 제외</button>}
 <button className="primary" disabled={busy||row.raw===undefined} onClick={()=>act('publish')}><ClipboardList size={16}/>확인 후 기록 저장</button></>}
 </div></>}
 {confirm&&<><p className="rec-info">{confirm==='discard'?'검토 목록에서 제외하고 원문을 삭제할까요? 이미 저장된 견적서와 발주서는 유지됩니다.':'기존 수신 키는 즉시 사용할 수 없게 됩니다. 계속할까요?'}</p>
 <div className="rec-tools"><button className="secondary" onClick={()=>setConfirm('')}>취소</button><button className="primary" disabled={busy} onClick={()=>act(confirm)}>확인</button></div></>}
 {err&&<p role="alert">{err}</p>}</section></div>}
 </section>;
}
