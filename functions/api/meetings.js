// /api/meetings — 미팅 일정과 결과
import { json, fail, str, readBody, requireUser, STEPS, stageChange, updateStmt, activityStmt, nowIso, isoOrNull } from '../_lib/core.js';

const STATUS = { scheduled: '예정', done: '완료', cancelled: '취소', noshow: '불참' };

export async function onRequestGet({ request, env }) {
  await requireUser(request, env, 'viewer');
  const { results } = await env.DB.prepare(
    `select id, inquiry_id, at, place, attendees, status, result from inquiry_meetings order by at desc limit 3000`).all();
  return json({ ok: true, rows: results });
}

export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env, 'manager');
  const b = await readBody(request);
  let m = null;
  if (b.id) {
    m = await env.DB.prepare('select * from inquiry_meetings where id = ?').bind(Number(b.id)).first();
    if (!m) fail('NOT_FOUND', 404);
  }
  const inquiryId = m ? m.inquiry_id : Number(b.inquiry_id);
  const row = await env.DB.prepare('select * from partner_inquiries where id = ?').bind(inquiryId).first();
  if (!row) fail('NOT_FOUND', 404);

  const at = isoOrNull(b.at);
  if (!at) fail('DATE_INVALID');
  const status = STATUS[b.status] ? b.status : 'scheduled';
  if (status === 'done' && new Date(at) > Date.now()) fail('MEETING_FUTURE');
  const val = { at, place: str(b.place, 100) || null, attendees: str(b.attendees, 100) || null,
                status, result: str(b.result, 2000) || null };
  const when = new Date(new Date(at).getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const work = [
    m ? updateStmt(env, 'inquiry_meetings', m.id, val)
      : env.DB.prepare(`insert into inquiry_meetings (inquiry_id, at, place, attendees, status, result, created_by, created_at)
                        values (?,?,?,?,?,?,?,?)`)
          .bind(inquiryId, val.at, val.place, val.attendees, val.status, val.result, user.name, nowIso()),
    activityStmt(env, inquiryId, user, 'meeting', `미팅 ${STATUS[status]} · ${when}` + (val.result ? '\n' + val.result : ''))
  ];
  // 미팅을 잡거나 마치면 신청 단계도 함께 앞으로 옮김 (뒤로는 옮기지 않음)
  const want = status === 'done' ? 'meeting_done' : status === 'scheduled' ? 'meeting_set' : null;
  let set = {};
  if (want && (row.max_step || 0) < STEPS.indexOf(want)) {
    set = stageChange(row, want, status === 'done' ? at : null);
    set.updated_at = nowIso();
    work.push(updateStmt(env, 'partner_inquiries', inquiryId, set));
  }
  await env.DB.batch(work);
  return json({ ok: true, inquiry_id: inquiryId, set });
}
