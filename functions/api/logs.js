// GET /api/logs — 관리자 활동 기록 (관리자 이상)
import { json, requireUser } from '../_lib/core.js';

export async function onRequestGet({ request, env }) {
  await requireUser(request, env, 'admin');
  const { results } = await env.DB.prepare(
    'select id, user_name, action, detail, created_at from admin_logs order by id desc limit 300').all();
  return json({ ok: true, rows: results });
}
