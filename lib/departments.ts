//LIM_20261224 : 부서명, 소속 직원, 업무와 대화방을 한 트랜잭션에서 관리
import {createHash} from 'node:crypto';
import {client,type Database} from '../server/storage';
import {json,conflict,denied,stillAllowed,versionOf} from './membership';
import {cleanGrants} from './access.mjs';
import {retiredTeam,teamRoster} from './domain.mjs';
type Department={department:string,version:number,grants:string,roster_key:string|null};
const key=(name:string)=>name.normalize('NFKC').replace(/\s/g,'').toLowerCase();
const reserved=new Set(['전체','미지정','이전 대화','이전 팀','__proto__','prototype','constructor'].map(key));
const invalid=(message:string)=>json({error:message},400);
//LIM_20261224 : 직원 수가 그대로여도 인원이나 권한이 달라졌으면 삭제 전 다시 확인
export function membershipSnapshot(rows:{id:unknown,version:unknown}[]){
 const keys=rows.map(r=>JSON.stringify([r.id,r.version])).sort();
 return createHash('sha256').update(JSON.stringify(keys)).digest('hex');
}
export const departmentQuery='SELECT department,version,grants,roster_key FROM departments ORDER BY rowid';
export async function publicDepartments(db:Database){
 const {results}=await db.prepare('SELECT department FROM departments ORDER BY rowid').all<{department:string}>();
 return results.map(d=>d.department).filter(name=>!retiredTeam(name));
}

//LIM_20261224 : 이전 명부와 승인된 직원만 합쳐서 사용하고 원본 명부에는 덮어쓰지 않음
export function directory(state:any,departments:Department[],members:{department:string,name:string}[]){
 const original:Record<string,string[]>=teamRoster(state.roster);
 const active=departments.filter(d=>!retiredTeam(d.department));
 const names=active.map(d=>d.department);
 const roster:Record<string,string[]>=Object.fromEntries(active.map(d=>{
   const prior=d.roster_key&&Object.hasOwn(original,d.roster_key)?original[d.roster_key]:[];
   const current=members.filter(m=>m.department===d.department).map(m=>m.name).filter(Boolean);
   return [d.department,Array.from(new Set([...prior,...current]))];
 }));
 const setup=active.find(d=>d.roster_key==='SETUP팀')?.department;
 return {names,roster,setup:setup||names.find(n=>n==='SETUP팀')||'미지정'};
}

//LIM_20261224 : 이름 변경 시 담당 부서와 대화방을 연동하고 삭제 이력은 동일 이름의 새 부서와 분리
function updateRecords(payload:string,from:string,to:string|null){
 const state=JSON.parse(payload);
 for(const row of [...state.tasks,...state.events]){
  if(row.team===from)row.team=to||'이전 팀 · '+from;
 }
 for(const m of state.messages)if(m.room===from){
  if(!to)m.previousRoom=from;
  m.room=to||'이전 대화';
 }
 return JSON.stringify(state);
}

export async function manageDepartment(c:{member:any,email:string},p:any){
 const deleting=p.action==='deleteDepartment';
 const name=typeof p.department==='string'?p.department.trim():'';
 const from=typeof p.original==='string'?p.original:name;
 const adding=p.adding===true;
 if(!name||!from||name.length>40||/[\x00-\x1f\x7f]/.test(name)||retiredTeam(name)||retiredTeam(from)
   ||reserved.has(key(name))||key(name).startsWith('이전팀·'))return invalid('사용할 수 없는 부서명입니다.');
 if(deleting&&(adding||from!==name||p.confirm!==name))return invalid('삭제할 부서명을 정확히 입력하세요.');
 let grants;
 try{grants=deleting?{}:cleanGrants(p.grants);}catch{return invalid('부서 권한을 확인하세요.');}
 const tx=await client.transaction('write');
 try{
  const [auth,all]=await tx.batch([{sql:'SELECT 1 WHERE '+stillAllowed,args:versionOf(c.member)},departmentQuery]);
  if(!auth.rows.length)return denied();
  const list=all.rows.map(r=>({...r}) as unknown as Department).filter(d=>!retiredTeam(d.department));
  const old=list.find(d=>d.department===from);
  if(adding?(p.version!==0||from!==name):(!old||old.version!==p.version))return conflict();
  if(!deleting&&list.some(d=>(adding||d!==old)&&key(d.department)===key(name)))
    return invalid('같은 이름의 부서가 이미 있습니다.');
  const renaming=!adding&&!deleting&&name!==from;
  let destination=name;
  let count=0;
  if(deleting||renaming){
   if(deleting&&list.length===1)return invalid('최소 한 개의 부서가 필요합니다.');
   const rows=await tx.execute({sql:'SELECT id,role,version FROM members WHERE department=?',args:[from]});
   count=rows.rows.length;
   if(deleting){
    if(count!==p.count)return conflict();
    if(count){
     if(p.snapshot!==membershipSnapshot(rows.rows.map(r=>({id:r.id,version:r.version}))))return conflict();
     if(c.member.role!=='admin'&&rows.rows.some(m=>m.role==='admin'||m.role==='manager'))return denied();
     const next=list.find(d=>d.department===p.moveTo&&d.department!==from);
     if(!next)return invalid('소속 직원이 이동할 부서를 선택하세요.');
     if(next.version!==p.moveVersion)return conflict();
     destination=next.department;
    }
   }
  }
  const now=new Date().toISOString();
  const previous=old?{department:from,grants:JSON.parse(old.grants)}:{grants:{}};
  const current=deleting?{department:from,status:'departmentDeleted',grants:{},count,moveTo:count?destination:''}:{department:name,grants};
  const action=deleting?'삭제':adding?'추가':renaming?'이름 변경':'권한 변경';
  const writes=[];
  if(deleting)writes.push({sql:'DELETE FROM departments WHERE department=?',args:[from]});
  else if(adding)writes.push({sql:'INSERT INTO departments(department,grants,version) VALUES(?,?,?)',args:[name,JSON.stringify(grants),Date.now()]});
  else writes.push({sql:'UPDATE departments SET department=?,grants=?,version=version+1 WHERE department=?',args:[name,JSON.stringify(grants),from]});
  if(renaming||deleting||adding){
   if(count)writes.push({sql:'UPDATE members SET department=?,version=version+1,changed=? WHERE department=?',args:[destination,now,from]});
   const workspace=await tx.execute("SELECT payload FROM workspaces WHERE id='main'");
   if(workspace.rows.length){
    const payload=String(workspace.rows[0].payload);
    writes.push({sql:"UPDATE workspaces SET payload=?,revision=revision+1 WHERE id='main'",
      args:[adding?payload:updateRecords(payload,from,deleting?null:name)]});
   }
  }
  writes.push({sql:'INSERT INTO permission_log(id,at,actor,target,previous,current) VALUES(?,?,?,?,?,?)',
    args:[crypto.randomUUID(),now,c.email,'부서 '+action+' · '+from,JSON.stringify(previous),JSON.stringify(current)]});
  await tx.batch(writes);
  await tx.commit();
  return json({ok:true});
 }finally{tx.close();}
}
