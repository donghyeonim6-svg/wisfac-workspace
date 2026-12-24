//LIM_20261223 : 원문에 나온 사실만 추출하며 일치하는 장비가 하나일 때만 연결 후보를 제시
export const sources=['Outlook','LINE','WeChat','카카오톡','팀 메신저','직접 입력'];
export const kinds=['장비 이슈','점검·정비','입출고·일정','일반 업무'];
export const fields={title:'제목',customer:'고객사',model:'장비 모델',serial:'시리얼',code:'알람 코드',symptom:'증상 · 요청 내용',cause:'원인 · 추정 근거',action:'조치 내용',next:'후속 업무',owner:'담당자'};
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().trim();
const compact=s=>norm(s).replace(/[\s_-]/g,'');
function includesId(message,id){
 const value=norm(id);
 if(!value)return false;
 const escaped=value.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replace(/[\s_-]+/g,'[\\s_-]*');
 return new RegExp('(?:^|[^a-z0-9])'+escaped+'(?![a-z0-9])','i').test(norm(message));
}
export function extractRecord(input,devices=[]){
 const text=String(input||'').normalize('NFKC').replace(/\r/g,'').trim().slice(0,24000);
 const lines=text.split(/\n+|[;；]|(?<=[.!?])\s+|(?=(?:고객사|장비명|모델|시리얼|증상|문제|원인|조치|담당자|후속|알람|에러 코드|S\/N|故障|原因|处理)\s*[:：])/i)
   .map(s=>s.trim().replace(/^[-•*]\s*/, '')).filter(Boolean);
 const label=(keys)=>lines.map(l=>l.match(new RegExp('^(?:'+keys+')\\s*[:：=]\\s*(.+)$','i'))?.[1]).find(Boolean)||'';
 const serial=label('시리얼(?: 번호)?|S/?N|serial(?: number)?|序列号').split(/[\s,]/)[0]||
   text.match(/(?:시리얼|S\/N|serial)\s*[:#=]?\s*([A-Z0-9][A-Z0-9_-]{2,})/i)?.[1]||'';
 const customer=label('고객사?|업체|customer|客户');
 const matches=devices.filter(d=>includesId(text,d.serial));
 const byModel=devices.filter(d=>includesId(text,d.model));
 const message=compact(text);
 const byClient=byModel.filter(d=>d.customer&&message.includes(compact(d.customer)));
 const model=label('장비명|모델(?:명)?|model|设备型号').split(/[\s,]/)[0]||byModel[0]?.model||matches[0]?.model||
   text.match(/\b[A-Z]{2,8}[-_]\d{3,}[A-Z0-9-]*\b/i)?.[0]||'';
 const candidates=matches.length?matches:serial?[]:byClient.length?byClient:byModel;
 let selected=candidates.length===1?candidates[0]:null;
 if(selected&&((serial&&compact(serial)!==compact(selected.serial))||
   (model&&compact(model)!==compact(selected.model))||
   (customer&&compact(customer)!==compact(selected.customer))||
   new Set(byModel.map(d=>compact(d.model))).size>1))selected=null;
 const looksLikeIssue=/장애|불량|고장|불가|안\s*됨|안\s*돼|이상|오류|에러|알람|정지|문제|미동작|파손|누설|증상|故障|异常|报警|エラー|error|fail|alarm|fault|trouble|timeout/i;
 const symptom=label('증상|문제|현상|요청|issue|symptom|故障|现象')||lines.find(l=>looksLikeIssue.test(l))||'';
 const code=label('에러 코드|오류 코드|알람(?: 코드)?|alarm|error code|报警代码').split(/[\s,]/)[0]||
  text.match(/\b(?:ALM?|ERR|E)[-._]?\d{2,7}(?:[-.]\d{1,4})?\b(?!-[a-f0-9]{4}-)/i)?.[0]||'';
 const cause=label('원인|cause|原因')||lines.find(l=>/원인(?:은|으로)|의심|추정|suspected|疑似/i.test(l))||'';
 const action=label('조치(?: 내용)?|대응|처리|action|措施|处理')||lines.find(l=>/교체했|교체 완료|복구 완료|조치 완료|재가동|replaced|已更换/i.test(l))||'';
 const next=label('후속(?: 업무)?|예정|계획|next|计划')||lines.find(l=>/예정|확인 필요|점검 필요|요청|please|计划/i.test(l))||'';
 const kind=looksLikeIssue.test(text)||code?'장비 이슈':/점검|정비|교체|수리|maintenance|维修/i.test(text)?'점검·정비':/입고|출고|일정|납기|출장|shipment/i.test(text)?'입출고·일정':'일반 업무';
 const title=label('제목|subject')||symptom||lines[0]||'';
 const data={title,customer:selected?.customer||customer,model:selected?.model||model,serial:selected?.serial||serial,code,symptom,cause,action,next,owner:label('담당(?:자)?|owner|负责人'),kind};
 for(const key of Object.keys(fields))data[key]=data[key].slice(0,['symptom','cause','action','next'].includes(key)?1200:160);
 return {data,device:selected?.id||'',ambiguous:!selected&&candidates.length>0};
}
export function validateDetails(input){
 if(!input||!kinds.includes(input.kind))throw Error('분류를 선택하세요.');
 const value={kind:input.kind};
 for(const k of Object.keys(fields)){
   const s=String(input[k]??'').trim();
   if(s.length>(['symptom','cause','action','next'].includes(k)?1200:160))throw Error(fields[k]+' 항목이 너무 깁니다.');
   value[k]=s;
 }
 if(!value.title)throw Error('제목을 입력하세요.');
 if(input.kind==='장비 이슈'&&!value.symptom)throw Error('장비 증상을 입력하세요.');
 return value;
}
export function recordKeywords(text){
 if(!/(장애|고장|불량|에러|알람|조치|이슈|문제|업무\s*기록|수리|정비|장비\s*이력)/.test(text))return null;
 return text.replace(/업무\s*기록|장비\s*이력|보여\s*줘|알려\s*줘|찾아\s*줘|분석해\s*줘|정리해\s*줘|최근|장애|고장|불량|에러|알람|조치|이슈|문제|수리|정비|이력|내역|목록|어떤|발생|장비|관련|어떻게|있어|기록|[?？]/g,' ').replace(/(?:에서|에게|이|가|을|를|의|에|들)(?=\s|$)/g,'').trim().replace(/\s+/g,' ');
}
