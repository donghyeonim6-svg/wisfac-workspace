//LIM_20261224 : Render와 로컬 미리보기에서 웹 화면과 API를 같은 출처로 제공
//LIM_20261224 : 서버 간 한시적 이전 경로
import {transition} from './transition';
import {createServer,type IncomingMessage} from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {extname} from 'node:path';
import {isIP} from 'node:net';
import * as account from '../app/api/account/route';
import * as workspace from '../app/api/workspace/route';
import * as staff from '../app/api/staff/route';
import * as ownership from '../app/api/ownership/route';
import * as records from '../app/api/records/route';
import * as files from '../app/api/files/route';
import * as intake from '../app/api/intake/route';
import * as trade from '../app/api/trade/route';
const api=new Map<string,Partial<Record<'GET'|'POST',(r:Request)=>Promise<Response>>>>(
 Object.entries({account,workspace,staff,ownership,records,files,intake,trade}).map(([n,v])=>['/api/'+n,v]));
const mime:Record<string,string>={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const staticFiles=new Map<string,string>();
for(const path of readdirSync('dist',{recursive:true,encoding:'utf8'})){
 if(mime[extname(path)])staticFiles.set('/'+path.replaceAll('\\','/'),'dist/'+path);
}
staticFiles.set('/','dist/index.html');
async function handle(req:IncomingMessage,origin:string){
 const url=new URL(req.url||'/',origin);
 const path=url.pathname;
 if(path==='/healthz')return Response.json({ok:true});
 if(url.origin!==origin||req.headers.host!==url.host)return new Response('잘못된 주소',{status:400});
 if(path==='/api/site-transition')return transition(req);
 const route=api.get(path);
 const method=req.method||'GET';
 if(!route){
  const file=staticFiles.get(path);
  if(!file||!['GET','HEAD'].includes(method))return new Response('Not found',{status:404});
  return new Response(readFileSync(file),{headers:{'Content-Type':mime[extname(file)],'Cache-Control':path.startsWith('/assets/')?'public,max-age=31536000,immutable':'no-cache'}});
 }
 if(!['GET','POST'].includes(method)||!Object.hasOwn(route,method))return new Response(null,{status:405});
 //LIM_20261224 : 신뢰할 수 있는 요청 항목만 구성하고 업로드 크기 제한
 const headers=new Headers();
 for(const k of ['origin','content-type','cookie','x-wisfac-key','x-wisfac-message','x-wisfac-name']){
   const v=req.headers[k];if(typeof v==='string')headers.set(k,v);
 }
 const fromProxy=String(req.headers['x-forwarded-for']||'').split(',').at(-1)?.trim()||'';
 headers.set('cf-connecting-ip',process.env.RENDER&&isIP(fromProxy)?fromProxy:req.socket.remoteAddress||'shared');
 const max=['/api/files','/api/intake'].includes(path)?11000000:path==='/api/records'?500000:path==='/api/workspace'?120000:8192;
 let size=0;
 const chunks:Buffer[]=[];
 if(method==='POST'){
   if(Number(req.headers['content-length'])>max)return Response.json({error:'용량 초과'},{status:413});
   for await(const part of req){
    size+=part.length;
    if(size>max)return Response.json({error:'용량 초과'},{status:413});
    chunks.push(part);
   }
   headers.set('content-length',String(size));
 }
 const request=new Request(url,{method,headers,body:method==='POST'?new Uint8Array(Buffer.concat(chunks)):undefined});
 return route[method as 'GET'|'POST']!(request);
}
export function service(origin:string){
 return createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Cache-Control','no-store');
  try{
    const response=await handle(req,origin);
    const data=Buffer.from(await response.arrayBuffer());
    res.statusCode=response.status;
    response.headers.forEach((v,k)=>res.setHeader(k,v));
    res.end(data);
  }catch{
    res.statusCode=503;res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify({error:'서버 연결에 실패했습니다. 잠시 후 다시 시도하세요.'}));
  }
 });
}
