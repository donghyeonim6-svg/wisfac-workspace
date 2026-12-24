//LIM_20261224 : 배포 환경에서는 외부 데이터베이스와 HTTPS 주소만 허용
import {migrate} from './storage';
import {service} from './http';
const address=new URL(process.env.RENDER_EXTERNAL_URL||process.env.WISFAC_URL||'');
if(address.protocol!=='https:'||!process.env.TURSO_DATABASE_URL?.startsWith('libsql://'))throw Error('서버 주소와 외부 DB 설정을 확인하세요.');
await migrate();
service(address.origin).listen(Number(process.env.PORT||10000),'0.0.0.0');
