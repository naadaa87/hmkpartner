// POST /api/export — 화면에 보이는 신청을 엑셀용 CSV로 내려받기 (관리자 이상, 기록 남김)
import { json, readBody, fail, requireUser, logStmt } from '../_lib/core.js';

const STAGE_NAME = { new: '신규 접수', contacted: '회신 완료', meeting_set: '미팅 예정', meeting_done: '미팅 완료',
  negotiating: '조건 협의', contracted: '계약 완료', hold: '보류', rejected: '부적합' };
const kst = iso => (iso ? new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : '');
const cell = v => {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 엑셀이 수식으로 실행하지 않도록
  return '"' + s.replace(/"/g, '""') + '"';
};

export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env, 'admin');
  const b = await readBody(request);
  if (!Array.isArray(b.ids) || !b.ids.length) fail('EMPTY');
  const want = new Set(b.ids.map(Number));
  const { results } = await env.DB.prepare(
    `select p.*, case when p.assignee_id = 0 then '최고관리자' else u.name end as assignee
     from partner_inquiries p left join admin_users u on u.id = p.assignee_id order by p.created_at desc limit 5000`).all();
  const rows = results.filter(r => want.has(r.id));
  const head = ['접수일시', '성함', '회사·상호', '연락처', '이메일', '관심분야', '현재상황', '경력·사업요약', '단계', '등급',
    '파트너구분', '담당자', '다음할일', '다음일정', '유입채널', '첫회신', '계약일', '메모'];
  const lines = rows.map(r => {
    let f = []; try { f = JSON.parse(r.fields); } catch (e) {}
    return [kst(r.created_at), r.name, r.company, r.phone, r.email, f.join(' / '), r.status, r.summary, STAGE_NAME[r.stage],
      r.grade, r.partner_type, r.assignee, r.next_action, kst(r.next_at), r.channel, kst(r.first_response_at), kst(r.contracted_at), r.memo];
  });
  await logStmt(env, user, '엑셀 내려받기', `${rows.length}건`).run();
  return new Response('\uFEFF' + [head].concat(lines).map(l => l.map(cell).join(',')).join('\r\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}
