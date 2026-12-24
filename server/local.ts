//LIM_20261224 : 로컬 미리보기는 별도 저장소와 임시 설정 키를 사용
import {randomBytes} from 'node:crypto';
import {mkdirSync} from 'node:fs';
if(process.env.RENDER||process.env.NODE_ENV==='production')throw Error('로컬 실행 전용입니다.');
mkdirSync('.local',{recursive:true});
process.env.TURSO_DATABASE_URL='file:.local/demo.db';
process.env.WISFAC_SETUP_KEY=randomBytes(24).toString('hex');
const {migrate,client}=await import('./storage');
const {service}=await import('./http');
await migrate();
const exists=(await client.execute("SELECT id FROM members WHERE role='admin'")).rows.length;
service('http://127.0.0.1:8797').listen(8797,'127.0.0.1',()=>{
 console.log('http://127.0.0.1:8797/'+(exists?'':'#setup'));
 if(!exists)console.log('최초 등록용 키  '+process.env.WISFAC_SETUP_KEY);
});
