//LIM_20261224 : 독립 서버 저장소에 연결
import type {Database as D1Database} from '../server/storage';
//LIM_20261224 : 소유자·수신자의 권한이나 수신 계정 비밀번호가 달라지면 이전 요청을 무효화
export const validHandoff=`SELECT r.*, s.email AS sender_email, t.email AS recipient_email,
  s.name AS sender_name, t.name AS recipient_name, a.login AS recipient_login
  FROM ownership_requests r
  JOIN members s ON s.id=r.sender AND s.role='admin' AND s.version=r.sender_version
  JOIN members t ON t.id=r.recipient AND t.status='active' AND t.version=r.recipient_version
  LEFT JOIN employee_accounts a ON a.member=t.id
  WHERE r.workspace='main' AND r.expires>unixepoch()
    AND t.role IN ('manager','editor','viewer') AND COALESCE(a.epoch,-1)=r.recipient_epoch`;

//LIM_20261224 : 요청 당사자에게만 상대방 표시 정보와 응답에 필요한 식별자 전달
export async function handoffFor(db:D1Database,uid:string){
  const row=await db.prepare(validHandoff+' AND (r.sender=? OR r.recipient=?)')
    .bind(uid,uid).first<any>();
  if(!row)return null;
  const outgoing=row.sender===uid;
  const other=outgoing?[row.recipient_name,row.recipient_login,row.recipient_email]:[row.sender_name,row.sender_email];
  return {requestId:row.request_id,outgoing,other:other.filter(Boolean).join(' · '),expires:row.expires};
}
