// POST /api/update — 신청 내용 변경(보낸 항목만 저장) · 삭제
import { json, fail, str, readBody, requireUser, STAGES, stageChange, updateStmt,
         activityStmt, logStmt, nowIso, isoOrNull } from '../_lib/core.js';

const STAGE_NAME = { new: '신규 접수', contacted: '회신 완료', meeting_set: '미팅 예정', meeting_done: '미팅 완료',
  negotiating: '조건 협의', contracted: '계약 완료', hold: '보류', rejected: '부적합' };
const TYPES = ['총괄', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', '투자'];

export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env, 'manager');
  const b = await readBody(request);
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) fail('ID_REQUIRED');
  const row = await env.DB.prepare('select * from partner_inquiries where id = ?').bind(id).first();
  if (!row) fail('NOT_FOUND', 404);

  if (b.action === 'delete') {
    if (user.role !== 'admin' && user.role !== 'owner') fail('FORBIDDEN', 403);
    await env.DB.batch([
      env.DB.prepare('delete from inquiry_activities where inquiry_id = ?').bind(id),
      env.DB.prepare('delete from inquiry_meetings where inquiry_id = ?').bind(id),
      env.DB.prepare('delete from partner_inquiries where id = ?').bind(id),
      logStmt(env, user, '신청 삭제', `신청 번호 ${id}`)
    ]);
    return json({ ok: true, deleted: true });
  }

  const set = {}, acts = [];
  if ('stage' in b && b.stage !== row.stage) {
    if (!STAGES.includes(b.stage)) fail('STAGE_INVALID');
    Object.assign(set, stageChange(row, b.stage));
    acts.push(activityStmt(env, id, user, 'stage', `${STAGE_NAME[row.stage]} → ${STAGE_NAME[b.stage]}`));
  }
  if ('assignee_id' in b) {
    const a = b.assignee_id === null || b.assignee_id === '' ? null : Number(b.assignee_id);
    if (a !== row.assignee_id) {
      let who = '담당자 없음';
      if (a === 0) who = '최고관리자';
      else if (a !== null) {
        const u = await env.DB.prepare("select name from admin_users where id = ? and status = 'active'").bind(a).first();
        if (!u) fail('ASSIGNEE_INVALID');
        who = u.name;
      }
      set.assignee_id = a;
      acts.push(activityStmt(env, id, user, 'assign', who));
    }
  }
  if ('grade' in b) set.grade = ['A', 'B', 'C'].includes(b.grade) ? b.grade : null;
  if ('partner_type' in b) set.partner_type = TYPES.includes(b.partner_type) ? b.partner_type : null;
  if ('next_at' in b) set.next_at = isoOrNull(b.next_at);
  if ('next_action' in b) set.next_action = str(b.next_action, 200) || null;
  if ('memo' in b) set.memo = str(b.memo, 4000) || null;
  if (!Object.keys(set).length) return json({ ok: true, set: {} });

  set.updated_at = nowIso();
  await env.DB.batch([updateStmt(env, 'partner_inquiries', id, set), ...acts]);
  return json({ ok: true, set });
}
