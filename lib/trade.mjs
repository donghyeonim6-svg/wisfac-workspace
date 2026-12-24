//LIM_20261223 : 문서명과 본문의 견적·발주 표현 분류, 요청·문의만 있는 문장은 자동 분류에서 제외
export function categories(value,isFile=false){
 const s=String(value||'').normalize('NFKC');
 const result=new Set();
 const lines=isFile?[s]:s.split(/\r?\n/);
 for(const item of lines){
   const line=item.replace(/^제목:\s*/,'');
   if(!isFile&&/(견적|발주|quotation|purchase order).{0,18}(?:부탁|요청|문의|예정|취소|필요|보내\s*주세요|해\s*주세요)|request for (?:a )?quot|견적\s*의뢰|RFQ\b/i.test(line))continue;
   if(/견\s*적\s*서|見積書|报价单|報價單|\bquotation\b|(?:^|[^a-z])(?:quotation|quote|estimate)(?=$|[^a-z])/i.test(line)||
     (isFile?/견적/.test(line):/견적\s*(?:번호|금액|단가|내역|총액|NO\.?)|견적.{0,50}[\d,]+\s*원/i.test(line)))result.add('견적서');
   if(/발\s*주\s*서|구매\s*주문서|注文書|采购订单|采购单|採購單|purchase[\s._-]*order|(?:^|[^a-z])p[.]?o[.]?(?=$|[^a-z])/i.test(line)||
     (isFile?/발주/.test(line):/발주\s*(?:번호|금액|수량|내역|NO\.?)|발주.{0,50}[\d,]+\s*원/i.test(line)))result.add('발주서');
 }
 return [...result];
}
export function documentType(filename){
 if(!filename||filename.length>200||/[\\/:*?"<>|\x00-\x1f]/.test(filename)||
   !/\.(pdf|xlsx?|docx?|hwpx?|csv|txt|png|jpe?g)$/i.test(filename))return '';
 const found=categories(filename,true);
 return found.length===1?found[0]:'';
}
