//LIM_20261224 : 독립 서버 저장소에 연결
//LIM_20261125 : 인증된 자료 업로드 및 안전한 첨부 다운로드
import { env } from '../../../server/storage';
//LIM_20261223 : 원본 직접 다운로드와 업로드에도 승인 상태 및 자료 권한 적용
import {authorize,denied,json} from '../../../lib/membership';
export const dynamic='force-dynamic';
export async function POST(req:Request){
 const c=await authorize(req);if(c instanceof Response)return c;
 const uid=c.uid;
 if(req.headers.get('origin')!==new URL(req.url).origin)return Response.json({error:'허용되지 않은 요청입니다.'},{status:403});
 if(c.user.permissions.files<2)return denied();
 const length=Number(req.headers.get('content-length')||0);if(length>11000000)return Response.json({error:'10MB 이하의 파일을 선택해 주세요.'},{status:413});
 const form=await req.formData();const f=form.get('file');if(!(f instanceof File)||f.size>10000000||!f.size||!env.BUCKET)return Response.json({error:'파일을 확인해 주세요. 최대 10MB입니다.'},{status:400});
 const id=crypto.randomUUID();await env.BUCKET.put(id,await f.arrayBuffer(),{customMetadata:{name:f.name,owner:uid}});return Response.json({id,name:f.name,size:f.size});
}
export async function GET(req:Request){
 const c=await authorize(req);if(c instanceof Response)return c;
 if(!c.user.permissions.files)return denied();
 const id=new URL(req.url).searchParams.get('id');if(!id)return new Response('파일 ID 필요',{status:400});
 //LIM_20261223 : 기존 PC·안드로이드·아이폰 다운로드 경로에서 관리자만 거래 문서 원본 수신
 if(new URL(req.url).searchParams.get('trade')==='1'){
   if(!c.user.admin)return denied();
   const f=await c.db.prepare('SELECT * FROM trade_docs WHERE id=?').bind(id).first<any>();
   if(!f)return json({error:'자료가 없습니다.'},404);
   const content=f.format==='body'?(await c.db.prepare('SELECT raw FROM field_records WHERE id=?').bind(f.record).first<any>())?.raw:(await env.BUCKET?.get('trade/'+id))?.body;
   if(!content)return json({error:'원본을 찾을 수 없습니다.'},404);
   return new Response(content,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(f.name),
    'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}});
 }
 const row=await c.db.prepare("SELECT payload FROM workspaces WHERE id='main'").first<{payload:string}>();
 if(!row||!JSON.parse(row.payload).files.some((x:any)=>x.id===id))return new Response('파일 없음',{status:404});
 const f=await env.BUCKET?.get(id);if(!f)return new Response('파일 없음',{status:404});return new Response(f.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(f.customMetadata?.name||'file')}`,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});}
