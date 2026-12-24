//LIM_20261126 : QR 식별·부분 이름 검색·제품 정보 검증을 공통 업무 계층으로 분리
export const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\-_.]/g,'');
export function qrIdentity(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>1024)throw Error('QR 내용은 1~1,024자로 입력해 주세요.');
 const value=raw.trim();
 if(value.startsWith('{')){let obj;try{obj=JSON.parse(value);}catch{throw Error('QR의 JSON 형식이 올바르지 않습니다.');}if(typeof obj.code!=='string'||!obj.code.trim()||obj.code.length>100)throw Error('QR JSON에는 문자열 code 관리번호가 필요합니다.');return obj.code.trim();}
 if(/^https?:\/\//i.test(value)){const u=new URL(value);const code=u.searchParams.get('code');if(code){if(code.length>100)throw Error('QR 관리번호가 너무 깁니다.');return code.trim();}}
 return value;
}
export function findByQr(items,raw){const key=normalize(qrIdentity(raw));return items.filter(x=>[x.code,x.qrValue,x.serial].filter(Boolean).some(v=>{try{return normalize(qrIdentity(v))===key;}catch{return false;}}));}
export function searchProducts(items,query){
 const term=normalize(String(query).replace(/어디.*$|위치.*$|찾아.*$|찾기.*$|정보.*$|재고.*$/g,'').trim().replace(/(?:은|는|을|를|이|가)$/,''));
 if(!term)return [];
 return items.filter(x=>[x.name,x.code,x.serial,x.qrValue].filter(Boolean).some(v=>normalize(v).includes(term)||term.includes(normalize(v))));
}
function string(v,label,max=200){if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error(label+'을(를) 확인해 주세요.');return v.trim();}
function optional(v,label,max){if(v==null||v==='')return '';return string(v,label,max);}
function integer(v,label){if(v===''||v==null||typeof v==='boolean')throw Error(label+'을(를) 입력해 주세요.');const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>100000000)throw Error(label+'은(는) 0~100,000,000 정수여야 합니다.');return n;}
export function validateProduct(p,items,excludeId){
 const value={name:string(p.name,'제품명'),code:string(p.code,'관리번호',100),company:string(p.company,'자산 회사',100),location:string(p.location,'보관 위치',100),shelf:optional(p.shelf,'상세 위치',100),serial:optional(p.serial,'시리얼',100),qrValue:optional(p.qrValue,'QR 내용',1024),qty:integer(p.qty,'수량'),min:integer(p.min??0,'안전재고'),kind:string(p.kind,'유형',10),condition:string(p.condition,'상태',30),note:optional(p.note,'제품 설명',2000)};
 if(!['위스팩','커미조아'].includes(value.company)||!['장비','부품'].includes(value.kind)||!['신품','수리품','고장품','제품','반제품','미분류'].includes(value.condition))throw Error('회사·유형·상태를 확인해 주세요.');
 if(value.qrValue)qrIdentity(value.qrValue);
 assertUnique(value,items,excludeId);return value;
}
export function assertUnique(value,items,excludeId){
 if(items.some(x=>x.id!==excludeId&&['code','company','location','condition','serial','shelf'].every(k=>normalize(x[k])===normalize(value[k]))))throw Error('같은 관리번호·회사·위치·상태의 제품이 있습니다. 기존 제품을 수정해 주세요.');
 const qr=value.qrValue||value.code;
 if(findByQr(items.filter(x=>x.id!==excludeId),qr).some(x=>normalize(x.code)!==normalize(value.code)))throw Error('이 QR은 다른 관리번호의 제품에 연결되어 있습니다.');
}
export function productCommand(s,type,p,actor){
 let before=null,after=null,target='',summary='';
 //LIM_20261224 : 재고 원재료 일괄 등록은 원본 행 관리번호로 중복만 건너뛰고 기존 품목은 보존
 if(type==='product.import'){
  if(p.source!=='장비 재고 (2026.12.31) · 장비 원재료'||!Array.isArray(p.items)||!p.items.length||p.items.length>400)throw Error('장비 원재료 시트 가져오기 정보를 확인해 주세요.');
  const codes=new Set();let imported=0,skipped=0;before={inventoryCount:s.inventory.length};
  for(const row of p.items){
   if(typeof row.code!=='string'||!/^WISFAC-RM-20261231-\d{1,4}$/.test(row.code)||codes.has(row.code))throw Error('원본 행 관리번호가 중복되었거나 잘못되었습니다.');
   codes.add(row.code);
   if(s.inventory.some(x=>x.code===row.code&&x.company==='위스팩')){skipped++;continue;}
   const item={...validateProduct({...row,company:'위스팩',kind:'부품',condition:'미분류',min:0},s.inventory),id:crypto.randomUUID()};
   s.inventory.push(item);imported++;
  }
  target='inventory-import-20261231';after={imported,skipped,source:p.source};summary=`장비 원재료 재고 가져오기 · ${imported}개 추가, ${skipped}개 기존 항목 유지`;
 }
 else if(type==='product.create'){const item={...validateProduct(p,s.inventory),id:crypto.randomUUID()};s.inventory.unshift(item);target=item.id;after=item;summary='제품 등록 · '+item.name;}
 else if(type==='product.update'){const index=s.inventory.findIndex(x=>x.id===p.id);if(index<0)throw Error('제품을 찾을 수 없습니다. 새로 조회해 주세요.');before={...s.inventory[index]};after={...validateProduct(p,s.inventory,p.id),id:p.id};s.inventory[index]=after;target=p.id;summary='제품 정보 수정 · '+after.name;}
 else if(type==='product.delete'){const index=s.inventory.findIndex(x=>x.id===p.id);if(index<0)throw Error('제품을 찾을 수 없습니다.');const reason=string(p.reason,'삭제 사유',300);before={...s.inventory[index]};s.inventory.splice(index,1);after={...before,deletedAt:new Date().toISOString(),deletedBy:actor,deleteReason:reason};s.archivedInventory??=[];s.archivedInventory.unshift(after);target=p.id;summary='제품 삭제(보관) · '+before.name;}
 else if(type==='product.restore'){const index=(s.archivedInventory||[]).findIndex(x=>x.id===p.id);if(index<0)throw Error('삭제된 제품을 찾을 수 없습니다.');before={...s.archivedInventory[index]};const {deletedAt,deletedBy,deleteReason,...item}=before;assertUnique(item,s.inventory);s.archivedInventory.splice(index,1);s.inventory.push(item);after=item;target=item.id;summary='제품 복구 · '+item.name;}
 else throw Error('지원하지 않는 제품 명령입니다.');
 return {before,after,target,summary};
}
