// GET /api/inquiries — 신청 목록 · POST — 전화 · 소개로 들어온 문의 직접 등록
import { json, fail, str, readBody, requireUser, channelOf, slug, maskPhone, maskEmail,
         activityStmt, nowIso, isoOrNull } from '../_lib/core.js';

export async function onRequestGet({ request, env }) {
  const user = await requireUser(request, env, 'viewer');
  const { results } = await env.DB.prepare(
    `select id, created_at, name, company, phone, email, fields, status, summary, source, page, memo,
            stage, max_step, grade, partner_type, assignee_id, next_at, next_action, kind, channel,
            utm_medium, utm_campaign, first_response_at, meeting_set_at, met_at, negotiated_at, contracted_at
     from partner_inquiries order by created_at desc limit 5000`).all();
  const hide = user.role === 'viewer';
  const rows = results.map(r => {
    try { r.fields = JSON.parse(r.fields || '[]'); } catch (e) { r.fields = []; }
    if (!r.channel) r.channel = channelOf('', r.source, r.page); // 기능 추가 전에 들어온 신청
    if (hide) { r.phone = maskPhone(r.phone); r.email = maskEmail(r.email); }
    return r;
  });
  return json({ ok: true, rows });
}

export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env, 'manager');
  const b = await readBody(request);
  const name = str(b.name, 40), phone = str(b.phone, 20), status = str(b.status, 40);
  const fields = Array.isArray(b.fields) ? b.fields.map(x => str(x, 40)).filter(Boolean).slice(0, 20) : [];
  if (!name) fail('NAME_REQUIRED');
  if (phone.replace(/\D/g, '').length < 9) fail('PHONE_INVALID');
  if (!fields.length) fail('FIELDS_REQUIRED');
  if (!status) fail('STATUS_REQUIRED');
  const at = isoOrNull(b.created_at) || nowIso();
  if (new Date(at) > Date.now() + 864e5) fail('DATE_INVALID');
  const res = await env.DB.prepare(
    `insert into partner_inquiries (created_at, name, company, phone, email, fields, status, summary, kind, channel, assignee_id, updated_at)
     values (?,?,?,?,?,?,?,?,'manual',?,?,?)`
  ).bind(at, name, str(b.company, 60) || null, phone, str(b.email, 80) || null, JSON.stringify(fields), status,
    str(b.summary, 1500) || null, slug(b.channel) || 'phone', user.id, nowIso()).run();
  const id = res.meta.last_row_id;
  await activityStmt(env, id, user, 'system', '문의를 직접 등록했습니다').run();
  return json({ ok: true, id });
}
