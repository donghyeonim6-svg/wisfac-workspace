//LIM_20261224 : 독립 서버 저장소에 연결
//LIM_20261223 : 승인된 직원에게 허용된 업무만 전달하고 모든 명령의 권한을 저장 전에 재검사
//LIM_20261224 : 앱 동기화 시 로그인한 당사자의 관리자 인계 요청만 전달
//LIM_20261224 : 업무와 부서 명부를 동일한 시점에 조회하고 실제 직원 이름은 권한에 따라 전달
//LIM_20261224 : 승인된 직원의 직급은 화면용 응답에만 포함
//LIM_20261224 : 화면과 저장 검증에서 같은 사번별 직원 명부 사용
import {activePeopleQuery,staffLabels,staffIndex} from '../../../lib/staff-labels';
import {directory,departmentQuery} from '../../../lib/departments';
import {handoffFor} from '../../../lib/ownership';
import {env} from '../../../server/storage';
import {initialState,applyCommand} from '../../../lib/domain.mjs';
import {permits,project} from '../../../lib/access.mjs';
import {authorize,denied,json,conflict,sameSite,stillAllowed,versionOf} from '../../../lib/membership';
export const dynamic='force-dynamic';
async function context(request:Request){
  const c=await authorize(request);
  if(c instanceof Response)return c;
  const select=c.db.prepare("SELECT payload,revision FROM workspaces WHERE id='main'");
  const [current,departments,people]=await c.db.batch([
    select,c.db.prepare(departmentQuery),
    c.db.prepare(activePeopleQuery)
  ]);
  let row=current.results[0];
  if(!row&&c.user.owner){
    await c.db.prepare("INSERT OR IGNORE INTO workspaces (id,payload,revision) VALUES ('main',?,0)").bind(JSON.stringify({...initialState(),tasks:[],events:[],inventory:[],messages:[],demo:false})).run();
    row=await select.first<{payload:string,revision:number}>();
  }
  if(!row)throw Error('DB');
  const state=JSON.parse(row.payload);
  const index=staffIndex(people.results);
  const self=index.people.find(p=>p.id===c.uid);
  return {...c,state,revision:row.revision,index,directory:{
    ...directory(state,departments.results,people.results),resolve:index.resolve,actorRef:self?index.reference(self):undefined
  }};
}
function visible(state:any,c:any){
  const view=project({...state,roster:c.directory.roster},c.user);
  return {...staffLabels(view,c.index,c.uid),teamNames:c.directory.names,setupTeam:c.directory.setup};
}
const unavailable=()=>json({error:'업무 저장소에 연결하지 못했습니다.'},503);
export async function GET(req:Request){
  try{
    const c=await context(req);
    if(c instanceof Response)return c;
    //LIM_20261224 : 소유자의 이름이 바뀌어도 같은 계정인지 구분할 수 있도록 본인 식별자를 전달
    return json({state:visible(c.state,c),revision:c.revision,user:c.user,ownerId:c.user.owner?c.uid:undefined,handoff:await handoffFor(c.db,c.uid)});
  }catch{return unavailable();}
}
export async function POST(req:Request){
  try{
    if(!sameSite(req))return denied();
    //LIM_20261223 : 권한 거부 시에도 요청 본문을 소비해 다음 연결의 재사용 오류 방지
    if(Number(req.headers.get('content-length'))>120000)return json({error:'요청이 너무 큽니다.'},413);
    const raw=await req.text();
    //LIM_20261224 : 재고 원재료 일괄 요청만 기존보다 큰 본문을 허용
    if(raw.length>100000)return json({error:'요청이 너무 큽니다.'},413);
    let command:any;
    try{command=JSON.parse(raw);}catch{return json({error:'요청을 확인하세요.'},400);}
    if(raw.length>30000&&command.type!=='product.import')return json({error:'요청이 너무 큽니다.'},413);
    const c=await context(req);
    if(c instanceof Response)return c;
    if(!permits(c.user,command?.type))return denied();
    if(c.state.applied.includes(command.requestId))return json({state:visible(c.state,c),revision:c.revision,duplicate:true});
    if(command.revision!==c.revision)return conflict();
    if(command.type==='file.register'){
      const file=await env.BUCKET?.head(String(command.payload?.id||''));
      if(!file||file.customMetadata?.owner!==c.uid)return json({error:'이 계정이 업로드한 원본 파일을 확인할 수 없습니다.'},400);
      command.payload={id:command.payload.id,name:file.customMetadata?.name||'file',size:file.size};
    }
    let result;
    try{result=applyCommand(c.state,command,c.email,c.directory);}catch(e){return json({error:(e as Error).message},400);}
    const saved=await c.db.prepare(`UPDATE workspaces SET payload=?,revision=revision+1
      WHERE id='main' AND revision=? AND ${stillAllowed}`).bind(JSON.stringify(result.state),c.revision,...versionOf(c.member)).run();
    if(!saved.meta.changes)return conflict();
    return json({state:visible(result.state,c),revision:c.revision+1,target:result.target});
  }catch(e){return e instanceof SyntaxError?json({error:'요청을 확인하세요.'},400):unavailable();}
}
