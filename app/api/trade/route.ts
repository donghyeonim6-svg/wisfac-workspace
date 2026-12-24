//LIM_20261223 : 관리자가 자료관리에서 수신된 계약 문서 원본을 조회·검색·다운로드

import {authorize,denied,json} from '../../../lib/membership';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const c=await authorize(req);if(c instanceof Response)return c;
 if(!c.user.admin)return denied();
 const params=new URL(req.url).searchParams;
 const category=params.get('category')||'',q=(params.get('q')||'').slice(0,120);
 const offset=Math.max(0,Math.trunc(Number(params.get('offset'))||0));
 const rows=await c.db.prepare(`SELECT t.*,r.device FROM trade_docs t JOIN field_records r ON r.id=t.record
   WHERE (?='' OR category=?) AND instr(lower(name||' '||subject||' '||details),lower(?))>0
   ORDER BY t.received DESC,t.id LIMIT 31 OFFSET ?`).bind(category,category,q,offset).all();
 return json({items:rows.results.slice(0,30),more:rows.results.length>30});
}
