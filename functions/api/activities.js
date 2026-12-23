// /api/activities — 신청 한 건의 상담 기록
import { json, fail, str, readBody, requireUser, activityStmt, stageChange, updateStmt, nowIso } from '../_lib/core.js';

export async function onRequestGet({ request, env }) {
  await requireUser(request, env, 'viewer');
  const id = Number(new URL(request.url).searchParams.get('id'));
  const { results } = await env.DB.prepare(
    'select id, user_name, type, body, created_at from inquiry_activities where inquiry_id = ? order by id desc limit 300').bind(id).all();
  return json({ ok: true, rows: results });
}

export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env, 'manager');
  const b = await readBody(request);
  const id = Number(b.id), type = b.type, body = str(b.body, 2000);
  if (!['call', 'mail', 'message', 'note'].includes(type)) fail('TYPE_INVALID');
  if (!body) fail('BODY_REQUIRED');
  const row = await env.DB.prepare('select * from partner_inquiries where id = ?').bind(id).first();
  if (!row) fail('NOT_FOUND', 404);
  const work = [activityStmt(env, id, user, type, body)];
  let set = {};
  // 신규 신청에 전화 · 메일 · 문자를 남기면 첫 회신으로 보고 '회신 완료'로 옮김
  if (type !== 'note' && row.stage === 'new') {
    set = stageChange(row, 'contacted');
    set.updated_at = nowIso();
    work.push(updateStmt(env, 'partner_inquiries', id, set), activityStmt(env, id, user, 'stage', '신규 접수 → 회신 완료'));
  }
  await env.DB.batch(work);
  return json({ ok: true, set });
}
