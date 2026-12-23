// POST /api/logout — 로그아웃
import { json, endSession } from '../_lib/core.js';

export async function onRequestPost({ request, env }) {
  let cookie;
  try { cookie = await endSession(request, env); }
  catch (e) { cookie = 'hmk_admin=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'; }
  return json({ ok: true }, 200, { 'Set-Cookie': cookie });
}
