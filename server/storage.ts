//LIM_20261224 : 기존 권한 검사와 변경 이력 SQL을 로컬 SQLite 및 원격 Turso에서 동일하게 실행
import {createClient,type InValue,type ResultSet} from '@libsql/client';
import {readdirSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const url=process.env.TURSO_DATABASE_URL||'';
const authToken=process.env.TURSO_AUTH_TOKEN;
const remote=/^libsql:\/\/[a-z0-9.-]+\.turso\.io\/?$/i.test(url);
if(!remote&&(!url.startsWith('file:')||process.env.RENDER||process.env.NODE_ENV==='production'))throw Error('지속 저장용 Turso libSQL 주소가 필요합니다.');
if(remote&&!authToken)throw Error('TURSO_AUTH_TOKEN 누락');
export const client=createClient({url,authToken:remote?authToken:undefined});
const result=<T=any>(r:ResultSet)=>({results:r.rows.map(row=>({...row}) as T),meta:{changes:r.rowsAffected}});
class Statement{
 constructor(readonly sql:string,readonly args:InValue[]=[]){}
 bind(...args:InValue[]){return new Statement(this.sql,args);}
 async all<T=any>(){return result<T>(await client.execute({sql:this.sql,args:this.args}));}
 run(){return this.all();}
 async first<T=any>():Promise<T|null>{return (await this.all<T>()).results[0]??null;}
}
const DB={
 prepare:(sql:string)=>new Statement(sql),
 async batch<T=any>(statements:Statement[]){
   const read=statements.every(s=>/^\s*SELECT\b/i.test(s.sql));
   const rows=await client.batch(statements.map(({sql,args})=>({sql,args})),read?'read':'write');
   return rows.map(r=>result<T>(r));
 }
};
export type Database=typeof DB;
export async function migrate(){
 await client.execute('CREATE TABLE IF NOT EXISTS schema_history (name TEXT PRIMARY KEY, checksum TEXT NOT NULL)');
 for(const name of readdirSync('drizzle').filter(x=>/^\d+_.+\.sql$/.test(x)).sort()){
  const sql=readFileSync('drizzle/'+name,'utf8').replaceAll('\r\n','\n');
  const sum=createHash('sha256').update(sql).digest('hex');
  const prior=await DB.prepare('SELECT checksum FROM schema_history WHERE name=?').bind(name).first();
  if(prior){if(prior.checksum!==sum)throw Error('기존 DB 변경 파일이 수정되었습니다. '+name);continue;}
  const changes=sql.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean);
  await client.batch([...changes,{sql:'INSERT INTO schema_history VALUES (?,?)',args:[name,sum]}],'write');
 }
}
//LIM_20261224 : 원본을 분할 저장하고 모든 조각이 준비된 뒤에만 다운로드 허용
const portion=512*1024;
async function head(id:string){
 const row=await DB.prepare('SELECT name,owner,size,parts FROM file_objects WHERE id=?').bind(id).first();
 return row?{customMetadata:{name:row.name,owner:row.owner},size:row.size,parts:row.parts}:null;
}
const BUCKET={
 head,
 async put(id:string,data:ArrayBuffer,opts?:{customMetadata:{name:string,owner:string}}){
   if(!data.byteLength||data.byteLength>10000000)throw Error('파일 용량 오류');
   const parts=Math.ceil(data.byteLength/portion);
   for(let i=0;i<parts;i++){
     await DB.prepare('INSERT OR IGNORE INTO file_parts VALUES (?,?,?)')
      .bind(id,i,data.slice(i*portion,(i+1)*portion)).run();
   }
   await DB.prepare('INSERT OR IGNORE INTO file_objects VALUES (?,?,?,?,?,unixepoch())')
     .bind(id,opts?.customMetadata.name||'',opts?.customMetadata.owner||'',data.byteLength,parts).run();
 },
 async get(id:string){
   const file=await head(id);
   if(!file)return null;
   const bytes=new Uint8Array(file.size);
   for(let i=0;i<file.parts;i++){
    const row=await DB.prepare('SELECT data FROM file_parts WHERE id=? AND part=?').bind(id,i).first();
    if(!row||row.data.byteLength!==Math.min(portion,file.size-i*portion))throw Error('저장 파일 불완전');
    bytes.set(new Uint8Array(row.data),i*portion);
   }
   return {...file,body:bytes.buffer};
 }
};
export const env={DB,BUCKET};
