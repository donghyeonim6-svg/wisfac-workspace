//LIM_20261224 : 인계용 개발 사본의 예시 담당자 이름을 가명으로 치환
//LIM_20261126 : 자료·장비 대화 조회 및 연결 명령 통합
import {catalogCommand,catalogQuery} from './catalog.mjs';
//LIM_20261125 : 업무·일정·재고·대화를 연결하는 검증 및 변경 명령 계층
//LIM_20261126 : 제품 CRUD와 위치 검색을 동일 감사 이력에 통합
import { productCommand, searchProducts } from './products.mjs';
//LIM_20261224 : 새 업무는 생산팀과 CS팀으로 나누고 이전 팀 기록용 명부를 보존
export const teams = { '영업팀':['담당자01'], 'R&D팀':['담당자02','담당자03'], 'SETUP팀':['담당자04','담당자05'], '생산팀':['담당자06'], 'CS팀':['담당자07'], 'SW팀':['담당자08','담당자09','담당자10'], '경영지원팀':['담당자11','담당자12'] };
//LIM_20261224 : 통합 팀은 폐지하고 이전 명부에서 분리된 팀의 누락된 담당자만 보완
export function retiredTeam(name) {
 return typeof name==='string'&&name.normalize('NFKC').replace(/\s/g,'').toUpperCase()==='생산/CS팀';
}
export function activeRoster(roster) {
 const resolved={...roster};
 for(const name of Object.keys(resolved)){
  if(!retiredTeam(name))continue;
  const combined=resolved[name];
  delete resolved[name];
  if(!Array.isArray(combined))continue;
  for(const team of ['생산팀','CS팀']){
   if(!Object.hasOwn(resolved,team))resolved[team]=[...combined];
  }
 }
 return resolved;
}
export function teamRoster(roster) {
 return {...teams,...activeRoster(roster)};
}
export const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function dateAdd(date, n) { const d = new Date(date+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); }
const id = () => crypto.randomUUID();
export function initialState() {
 const d=today();
 return { demo:true, tasks:[
 {id:'task-1',title:'SK실트론 IIM-3010H 셋업 점검',team:'SETUP팀',owner:'담당자04',equipment:'IIM-3010H',customer:'SK실트론',due:d,progress:65,priority:'높음',status:'진행 중',note:'진공도 확인 후 고객사 검수 진행',source:'예시 데이터'},
 {id:'task-2',title:'EPMS-3000 출하 전 품질 검수',team:'생산팀',owner:'담당자06',equipment:'EPMS-3000',customer:'RND / TEST',due:dateAdd(d,1),progress:40,priority:'보통',status:'진행 중',note:'인터락 점검과 포장 예약 확인',source:'예시 데이터'},
 {id:'task-3',title:'장비 제어 SW 통신 오류 분석',team:'SW팀',owner:'담당자09',equipment:'IIM-3020',customer:'중환 이싱',due:dateAdd(d,-1),progress:30,priority:'높음',status:'진행 중',note:'현장 로그 수신 대기',source:'예시 데이터'},
 {id:'task-4',title:'DS&G 견적 검토 및 납기 확인',team:'영업팀',owner:'담당자01',equipment:'IIM-3010H',customer:'DS&G',due:dateAdd(d,2),progress:20,priority:'보통',status:'진행 중',note:'회신 내용 확인',source:'예시 데이터'}],
 events:[{id:'event-1',title:'SK실트론 현장 셋업',team:'SETUP팀',owner:'담당자04',date:d,end:d,kind:'출장',customer:'SK실트론',source:'예시 데이터'}, {id:'event-2',title:'EPMS-3000 출하 검수',team:'생산팀',owner:'담당자06',date:dateAdd(d,1),end:dateAdd(d,1),kind:'출고',customer:'RND / TEST',source:'예시 데이터'}],
 inventory:[{id:'part-1',name:'진공 센서',code:'WF-PT-001',company:'위스팩',location:'신동 클린룸',qty:24,min:10,kind:'부품',condition:'신품'}, {id:'part-2',name:'서보 드라이브',code:'CM-PT-002',company:'커미조아',location:'세종1클린룸',qty:3,min:5,kind:'부품',condition:'신품'}, {id:'eq-1',name:'IIM-3010H',code:'WF-EQ-001',company:'위스팩',location:'세종2클린룸',qty:2,min:0,kind:'장비',condition:'제품'}, {id:'eq-2',name:'EPMS-3000',code:'WF-EQ-002',company:'위스팩',location:'신동 클린룸',qty:1,min:0,kind:'장비',condition:'반제품'}],
 messages:[{id:'msg-1',room:'전체',author:'담당자04 · 예시',text:'SK실트론 현장 점검 중입니다. 진공 센서 확인 후 진행 상황 공유하겠습니다.',at:new Date().toISOString()}], files:[], audit:[], applied:[] };
}
function required(v,label,max=300){ if(typeof v!=='string'||!v.trim()||v.length>max)throw Error(label+'을(를) 확인해 주세요.');return v.trim(); }
function validDate(v){ if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('올바른 날짜를 입력해 주세요.');return v; }
//LIM_20261224 : 이전한 담당자 명부에서 팀별 업무와 일정 담당자를 검증
function person(p,roster){if(typeof p.team!=='string'||!Object.hasOwn(roster,p.team)||!roster[p.team].includes(p.owner))throw Error('팀과 담당자를 선택해 주세요.');}
//LIM_20261224 : 서버의 최신 부서 목록을 기준으로 업무·일정·대화 등록을 검증
//LIM_20261224 : 담당자와 작성자를 서버에서 확인한 사번별 참조값으로 저장
/** @param {{names:string[],roster:Record<string,string[]>,setup:string,resolve?:Function,actorRef?:string}|null} [directory] */
export function applyCommand(current,command,actor,directory=null){
 const s=structuredClone(current), {type,payload:p={},requestId}=command;
 required(requestId,'요청 ID');
 if(s.applied.includes(requestId))return {state:s,duplicate:true};
 let summary='',target='',before=null,after=null;
 if(type==='task.create') {person(p,directory?.roster??teamRoster(s.roster)); const t={id:id(),title:required(p.title,'업무 제목'),team:p.team,owner:p.owner,ownerRef:directory?.resolve?.(p.owner,p.team,p.ownerRef),equipment:String(p.equipment||'').slice(0,100),customer:String(p.customer||'').slice(0,100),due:validDate(p.due),progress:0,priority:p.priority==='높음'?'높음':'보통',status:'진행 중',note:String(p.note||'').slice(0,2000),source:String(p.source||'직접 등록').slice(0,300)};s.tasks.unshift(t);target=t.id;after=t;summary='업무 등록 · '+t.title;}
 else if(type==='task.progress'){const t=s.tasks.find(x=>x.id===p.id);if(!t)throw Error('업무를 찾을 수 없습니다.');before={...t};const n=Number(p.progress);if(!Number.isFinite(n)||n<0||n>100)throw Error('진행률은 0~100 사이여야 합니다.');t.progress=n;t.status=n===100?'완료':'진행 중';target=t.id;after=t;summary='진행률 변경 · '+t.title+' '+n+'%';}
 else if(type==='event.create'){person(p,directory?.roster??teamRoster(s.roster));const date=validDate(p.date),end=validDate(p.end||p.date);if(end<date)throw Error('종료일은 시작일 이후여야 합니다.');const e={id:id(),title:required(p.title,'일정 제목'),team:p.team,owner:p.owner,ownerRef:directory?.resolve?.(p.owner,p.team,p.ownerRef),date,end,kind:['출장','출고','입고','회의'].includes(p.kind)?p.kind:'회의',customer:String(p.customer||'').slice(0,100),source:String(p.source||'직접 등록').slice(0,300)};s.events.push(e);target=e.id;after=e;summary='일정 등록 · '+e.title;}
 else if(type==='inventory.move'){const item=s.inventory.find(x=>x.id===p.id);if(!item)throw Error('품목을 찾을 수 없습니다.');before={...item};const n=Number(p.qty);if(!Number.isSafeInteger(n)||n<=0)throw Error('수량은 1 이상의 정수여야 합니다.');if(!['입고','출고','이동'].includes(p.kind))throw Error('처리 유형을 확인해 주세요.');if(p.kind!=='입고'&&n>item.qty)throw Error('현재 재고보다 많이 처리할 수 없습니다.');required(p.note,'처리 사유');if(p.kind==='이동'){const location=required(p.location,'도착 위치');if(!['신동 클린룸','세종1클린룸','세종2클린룸'].includes(location)||location===item.location)throw Error('다른 보관 위치를 선택해 주세요.');let dest=s.inventory.find(x=>x.code===item.code&&x.company===item.company&&x.condition===item.condition&&x.location===location&&(x.serial||'')===(item.serial||'')&&!(x.shelf||''));if(!dest){dest={...item,id:id(),location,shelf:'',qty:0};s.inventory.push(dest);}item.qty-=n;dest.qty+=n;after={from:item,to:dest};}else{item.qty+=p.kind==='입고'?n:-n;after=item;}target=item.id;summary=item.name+' '+p.kind+' '+n+' · '+p.note;}
 else if(type==='message.send'){if(!['전체',...(directory?.names??Object.keys(teams))].includes(p.room))throw Error('대화방을 확인해 주세요.');const m={id:id(),room:p.room,text:required(p.text,'메시지',4000),author:actor,authorRef:directory?.actorRef,at:new Date().toISOString()};s.messages.push(m);target=m.id;summary='메시지 전송 · '+p.room;after={room:p.room};}
 else if(type==='file.register'){const f={id:required(p.id,'파일 ID'),name:required(p.name,'파일명'),size:p.size,at:new Date().toISOString(),author:actor};s.files.push(f);after=f;target=f.id;summary='자료 등록 · '+f.name;}
 else if(type==='document.update'||type.startsWith('equipment.')||type==='maps.configure'){({summary,target,before,after}=catalogCommand(s,type,p,actor,directory?.setup,directory?.resolve));}
 else if(type.startsWith('product.')){({summary,target,before,after}=productCommand(s,type,p,actor));}
 else throw Error('지원하지 않는 업무 명령입니다.');
 s.audit.unshift({id:id(),at:new Date().toISOString(),actor,actorRef:directory?.actorRef,type,target,summary,before,after,source:p.source||'직접 등록'});s.applied.push(requestId);s.applied=s.applied.slice(-2000);return {state:s,duplicate:false,target};
}
//LIM_20261125 : 모델 연결 전 명시적 업무 명령을 안전한 확인 초안으로 변환
export function interpret(text,s){
 const q=text.trim();
 const catalog=catalogQuery(q,s,Number(today().slice(0,4)));if(catalog)return catalog;
 //LIM_20261126 : 음성 인식 문장의 품목명·관리번호를 위치와 제품 정보로 조회
 if(/어디|위치|찾아|찾기/.test(q)){
 const rows=searchProducts(s.inventory,q);
 return {answer:rows.length?rows.map(x=>`${x.name} (${x.code})\n${x.company} · ${x.location}${x.shelf?' / '+x.shelf:''}\n${x.qty}${x.kind==='장비'?'대':'개'} · ${x.condition}${x.serial?' · 시리얼 '+x.serial:''}`).join('\n\n'):'일치하는 등록 제품이 없습니다. 제품명이나 관리번호를 다시 말씀해 주세요.',products:rows.map(x=>x.id)};
 }
 if(/재고/.test(q)){const rows=s.inventory.filter(x=>q.includes(x.name)||q.includes(x.code));if(rows.length)return {answer:rows.map(x=>`${x.name} · ${x.company} · ${x.location}: ${x.qty}${x.kind==='장비'?'대':'개'}`).join('\n')};}
 const task=s.tasks.find(x=>q.includes(x.title));const progress=q.match(/(\d+)\s*[%퍼]/);
 if(task&&progress&&/변경|수정|업데이트/.test(q))return {draft:{type:'task.progress',payload:{id:task.id,progress:Number(progress[1]),source:'대화: '+q}},answer:'진행률 변경 초안을 확인해 주세요.'};
 if(/분석|요약|브리핑/.test(q)){const team=[...(s.teamNames??Object.keys(teams))].sort((a,b)=>b.length-a.length).find(t=>q.includes(t));const ts=s.tasks.filter(x=>!team||x.team===team);return {answer:`${team||'전체 팀'} 업무 ${ts.length}건 중 완료 ${ts.filter(x=>x.progress===100).length}건, 기한 경과 ${ts.filter(x=>x.due<today()&&x.progress<100).length}건입니다.\n부족 재고는 ${s.inventory.filter(x=>x.qty<x.min).length}개 위치·품목입니다.\n등록된 업무 데이터 기준 집계입니다.`};}
 if(/입고|출고/.test(q)){const item=s.inventory.find(x=>q.includes(x.code)||q.includes(x.name));const count=q.match(/(\d+)\s*(개|대)/);if(item&&count){const matches=s.inventory.filter(x=>x.code===item.code);const chosen=matches.find(x=>q.includes(x.location))||(matches.length===1?item:null);if(!chosen)return {answer:'동일 품목이 여러 위치에 있습니다. 보관 위치를 함께 입력해 주세요.'};return {draft:{type:'inventory.move',payload:{id:chosen.id,kind:q.includes('출고')?'출고':'입고',qty:Number(count[1]),note:q,source:'대화: '+q}},answer:'재고 처리 초안입니다. 품목과 위치를 확인한 후 반영해 주세요.'};}}
 return {answer:'업무나 일정은 아래 등록 버튼으로 담당자와 날짜를 지정해 주세요. 재고 조회·입출고·업무 분석 명령을 사용할 수 있습니다. 자유로운 GPT 대화·문서 분석은 모델 연결 후 제공됩니다.',suggestForm:/출장|일정/.test(q)?'event':'task'};
}
