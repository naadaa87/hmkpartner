// POST /api/login — 최고관리자(ADMIN_ID · ADMIN_PW)와 승인된 직원 계정 로그인
import { json, fail, str, readBody, ensureSchema, same, checkPassword, startSession,
         ipKey, tooMany, countAttempt, logStmt, ownerUser, nowIso } from '../_lib/core.js';

export async function onRequestPost({ request, env }) {
  await ensureSchema(env);
  const b = await readBody(request);
  const id = str(b.id, 40), pw = typeof b.pw === 'string' ? b.pw.slice(0, 200) : '';
  if (!id || !pw) fail('INVALID', 401);

  const ip = await ipKey(request, env);
  const kIp = 'login|' + ip, kId = 'login|' + ip + '|' + id.toLowerCase();
  if (await tooMany(env, kId, 5, 15) || await tooMany(env, kIp, 20, 15)) fail('TOO_MANY', 429);

  if (env.ADMIN_ID && env.ADMIN_PW && await same(id, env.ADMIN_ID) && await same(pw, env.ADMIN_PW)) {
    const cookie = await startSession(env, 0);
    await logStmt(env, ownerUser(), '로그인').run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  }

  const u = await env.DB.prepare('select id, name, pw_hash, status from admin_users where login_id = ?')
    .bind(id.toLowerCase()).first();
  const good = await checkPassword(pw, u && u.pw_hash);
  if (!u || !good) {
    await countAttempt(env, kIp, kId);
    if (!env.ADMIN_ID || !env.ADMIN_PW) {
      if (!await env.DB.prepare('select 1 as x from admin_users limit 1').first()) fail('NOT_CONFIGURED', 500);
    }
    fail('INVALID', 401);
  }
  if (u.status === 'pending') fail('PENDING', 403);
  if (u.status !== 'active') fail('SUSPENDED', 403);

  const cookie = await startSession(env, u.id);
  await env.DB.batch([
    env.DB.prepare('update admin_users set last_login_at = ? where id = ?').bind(nowIso(), u.id),
    logStmt(env, u, '로그인')
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie });
}
