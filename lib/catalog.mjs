//LIM_20261126 : 자료 분류·장비 생애주기·대화 조회의 공통 업무 계층
const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[\s_-]/g,'');
const text=(v,max=200)=>String(v||'').trim().slice(0,max);
const required=(v,label)=>{const x=text(v);if(!x)throw Error(label+'을 입력하세요.');return x;};
const date=v=>{if(!v)return '';if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('날짜를 확인하세요.');return v;};
//LIM_20261224 : 셋업 부서의 이름이 바뀌어도 출장 일정에 현재 부서명 사용
//LIM_20261224 : 장비 셋업과 자동 생성되는 출장 일정에 같은 사번 연결
//LIM_20261224 : 장비 호기 원본 필드를 보존하고 직원 연결 해석을 기존 셋업 흐름에 적용
export function catalogCommand(s,type,p,actor,setupTeam='SETUP팀',resolve=undefined){
 let before=null,after=null,target='',summary='';
 s.equipment??=[];
 if(type==='document.update'){
  const f=s.files.find(x=>x.id===p.id);if(!f)throw Error('등록된 파일이 없습니다.');before={...f};
  Object.assign(f,{category:required(p.category,'자료 종류'),equipment:text(p.equipment),partner:text(p.partner),version:text(p.version,50),revisionDate:date(p.revisionDate),note:text(p.note,2000)});
  after=f;target=f.id;summary='자료 분류 수정 · '+f.name;
 }else if(type==='equipment.save'){
  const old=p.id?s.equipment.find(x=>x.id===p.id):null;if(p.id&&!old)throw Error('장비를 찾을 수 없습니다.');
  before=old?{...old}:null;
  const x={id:old?.id||crypto.randomUUID(),model:required(p.model,'장비명'),serial:required(p.serial,'시리얼'),customer:required(p.customer,'고객사'),unitNo:text(p.unitNo,50),material:text(p.material,100),customerEquipmentNo:text(p.customerEquipmentNo,100),laserSensor:text(p.laserSensor,100),lightController:text(p.lightController,100),manufacturedAt:date(p.manufacturedAt),shippedAt:date(p.shippedAt),sourceSheet:text(p.sourceSheet,100),sourceSerial:text(p.sourceSerial,200),importKey:text(p.importKey,200),city:text(p.city),address:text(p.address),outboundDate:date(p.outboundDate),inboundDate:date(p.inboundDate),receivedDate:date(p.receivedDate),setupOwner:old?.setupOwner||'',setupOwnerRef:old?.setupOwnerRef,setupDate:old?.setupDate||'',certificateId:old?.certificateId||'',warrantyUntil:old?.warrantyUntil||'',note:text(p.note,2000),lat:null,lng:null};
  if(s.equipment.some(e=>e.id!==x.id&&norm(e.serial)===norm(x.serial)))throw Error('이미 등록된 시리얼입니다.');
  if((p.lat!==''&&p.lat!=null)||(p.lng!==''&&p.lng!=null)){const a=Number(p.lat),b=Number(p.lng);if(p.lat===''||p.lng===''||p.lat==null||p.lng==null||!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>90||Math.abs(b)>180)throw Error('위도와 경도를 함께 확인하세요.');x.lat=a;x.lng=b;}
  if(old)Object.assign(old,x);else s.equipment.push(x);target=x.id;after=x;summary='장비 등록·수정 · '+x.model+' / '+x.serial;
 }else if(type==='equipment.import'){
  //김성범_20261224 : 엑셀 가져오기는 기존 항목을 덮지 않고 호기 키와 시리얼 중복을 건너뜀
  if(!Array.isArray(p.records)||p.records.length<1||p.records.length>20)throw Error('엑셀 가져오기는 한 번에 1~20대를 처리합니다.');
  let added=0,alreadyImported=0,serialConflict=0;
  for(const row of p.records){
   const importKey=required(row.importKey,'호기 식별값');
   const unitNo=required(String(row.unitNo||''),'호기 번호');
   if(s.equipment.some(e=>e.importKey===importKey)){alreadyImported++;continue;}
   const serial=text(row.serial,200);
   if(serial&&s.equipment.some(e=>norm(e.serial)===norm(serial))){serialConflict++;continue;}
   const x={id:crypto.randomUUID(),importKey,sourceSheet:text(row.sourceSheet,100),unitNo,model:required(row.model,'장비명'),serial,
    sourceSerial:text(row.sourceSerial,200),customer:text(row.customer,200),city:text(row.city,200),address:'',material:text(row.material,100),
    customerEquipmentNo:text(row.customerEquipmentNo,100),laserSensor:text(row.laserSensor,100),lightController:text(row.lightController,100),
    manufacturedAt:date(row.manufacturedAt),shippedAt:date(row.shippedAt),outboundDate:'',inboundDate:'',receivedDate:'',setupOwner:'',setupDate:'',
    certificateId:'',warrantyUntil:'',note:text(row.note,2000),lat:null,lng:null};
   s.equipment.push(x);added++;
  }
  target='equipment-import';after={added,alreadyImported,serialConflict};summary=`엑셀 장비 가져오기 · ${added}대 추가, ${alreadyImported+serialConflict}대 건너뜀`;
 }else if(type==='equipment.setup'){
  const e=s.equipment.find(x=>x.id===p.id);if(!e)throw Error('장비를 찾을 수 없습니다.');before={...e};
  const setupDate=date(p.setupDate);if(!setupDate)throw Error('셋업일을 입력하세요.');const warrantyUntil=date(p.warrantyUntil);if(warrantyUntil&&warrantyUntil<setupDate)throw Error('보증 종료일은 셋업일 이후여야 합니다.');
  if(p.certificateId&&!s.files.some(f=>f.id===p.certificateId))throw Error('등록된 셋업 확인서 파일을 선택하세요.');
  const setupOwner=required(p.setupOwner,'셋업 담당자');const setupOwnerRef=resolve?.(setupOwner,e.setupOwnerRef,p.setupOwnerRef);
  Object.assign(e,{setupOwner,setupOwnerRef,setupDate,certificateId:text(p.certificateId),warrantyUntil});
  const event={id:crypto.randomUUID(),equipmentId:e.id,title:e.model+' 셋업 출장',customer:e.customer,team:setupTeam,owner:e.setupOwner,ownerRef:setupOwnerRef,date:setupDate,end:setupDate,kind:'출장',source:'장비 셋업 기록'};s.events.push(event);
  target=e.id;after={...e,eventId:event.id};summary='셋업 기록 및 출장 일정 연결 · '+e.serial;
 }else if(type==='maps.configure'){
  const key=text(p.key);if(key&&!/^[A-Za-z0-9_-]{20,200}$/.test(key))throw Error('Google Maps 브라우저 키 형식을 확인하세요.');
  s.mapConfig={key,mapId:text(p.mapId)||'DEMO_MAP_ID'};target='maps';summary='Google 지도 연결 설정';after={configured:!!key};
 }else throw Error('지원하지 않는 명령입니다.');
 return {before,after,target,summary};
}
export function catalogQuery(q,s,year=new Date().getFullYear()){
 const n=norm(q),equipment=s.equipment||[];
 if(/매뉴얼|메뉴얼|manual|sop|pdf|자료|문서/i.test(q)){
  if(/분석|요약/.test(q))return {answer:'현재는 등록 자료 검색과 원본 다운로드를 지원합니다. PDF 본문 분석·요약은 자체 AI 연결 후 제공됩니다.',navigate:'files'};
  const term=q.replace(/최신|매뉴얼|메뉴얼|manual|sop|pdf|파일|자료|문서|찾아줘|찾아|보여줘|알려줘|주세요|을|를/gi,'').trim();
  let rows=s.files.filter(f=>norm([f.name,f.equipment,f.partner].join(' ')).includes(norm(term)));
  if(/sop/i.test(q))rows=rows.filter(f=>/sop/i.test(f.category||f.name));
  else if(/매뉴얼|메뉴얼|manual/i.test(q))rows=rows.filter(f=>/매뉴얼|메뉴얼|manual/i.test((f.category||'')+' '+f.name));
  if(/pdf/i.test(q))rows=rows.filter(f=>/\.pdf$/i.test(f.name));
  if(/최신/.test(q)){const dated=rows.filter(f=>f.revisionDate);if(rows.length&&!dated.length)return {answer:'일치하는 자료에 개정일이 없습니다. 최신 여부를 확인하려면 자료관리에서 개정일을 등록해 주세요.',files:rows.map(f=>f.id),navigate:'files'};rows=dated.sort((a,b)=>b.revisionDate.localeCompare(a.revisionDate));if(rows.length)rows=rows.filter(f=>f.revisionDate===rows[0].revisionDate);}
  return {answer:rows.length?rows.map(f=>`${f.name} · ${f.version||'버전 미등록'} · 개정일 ${f.revisionDate||'미등록'}`).join('\n'):'일치하는 등록 자료가 없습니다. 자료관리에서 원본과 장비명·협력사·개정일을 등록하세요.',files:rows.map(f=>f.id),navigate:'files'};
 }
 if(/장비|고객사|출고|입고|셋업|보증|지도/.test(q)&&(/리스트|목록|예정|일정|보여|알려|찾아|언제|분석|지도/.test(q))){
  const y=q.match(/(20\d{2})\s*년/),m=q.match(/(\d{1,2})\s*월/);if(m&&(Number(m[1])<1||Number(m[1])>12))return {answer:'조회할 월은 1~12월로 입력해 주세요.'};
  const month=m?`${y?y[1]:year}-${m[1].padStart(2,'0')}`:'';
  const field=/출고/.test(q)?'outboundDate':/입고/.test(q)?(/예정/.test(q)?'inboundDate':'receivedDate'):'';
  // 요청에서 날짜와 명령어를 제거하고 남은 고객사·모델을 실제 기록에 대조한다.
  const term=q.replace(/20\d{2}\s*년|\d{1,2}\s*월|출고해야하는|출고|입고|예정|장비|고객사|해당|리스트|목록|일정|보여줘|알려줘|찾아줘|분석해줘|지도로|지도|보기|언제|되어|있는|전체|들과|들의|와|과|을|를|및/g,'').trim();
  let rows=equipment.filter(e=>!term||norm(e.customer+' '+e.model+' '+e.serial+' '+e.city).includes(norm(term)));
  if(field)rows=rows.filter(e=>e[field]&&(!month||e[field].startsWith(month)));
  else if(month)rows=rows.filter(e=>[e.outboundDate,e.inboundDate,e.receivedDate,e.setupDate].some(d=>d?.startsWith(month)));
  return {answer:(month?month+' 기준\n':'')+(rows.length?rows.map(e=>`${e.customer} · ${e.model} (${e.serial})\n${e.city||'도시 미등록'} · 출고 예정 ${e.outboundDate||'미등록'} / 입고 예정 ${e.inboundDate||'미등록'} / 실제 입고 ${e.receivedDate||'미등록'}\n셋업 ${e.setupOwner||'미지정'} · ${e.setupDate||'미등록'} / 보증 종료 ${e.warrantyUntil||'미등록'}`).join('\n\n'):'조건에 맞는 등록 장비가 없습니다.')+(!y&&m?'\n연도 미지정: '+year+'년 기준입니다.':''),navigate:'equipment'};
 }
 return null;
}
