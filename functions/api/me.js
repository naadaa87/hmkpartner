// GET /api/me — 내 정보와 담당자 목록 · POST — 내 정보 수정, 비밀번호 변경
import { json, fail, str, readBody, requireUser, checkPassword, hashPassword, passwordProblem,
         startSession, tooMany, countAttempt, logStmt } from '../_lib/core.js';

export async function onRequestGet({ request, env }) {
  const user = await requireUser(request, env);
  const { results } = await env.DB.prepare(
    "select id, name, title, role, status from admin_users where status in ('active','suspended') order by name").all();
  const pending = user.role === 'owner' || user.role === 'admin'
    ? await env.DB.prepare("select count(*) as n from admin_users where status = 'pending'").first('n') : 0;
  return json({ ok: true, user, staff: [{ id: 0, name: '최고관리자', role: 'owner', status: 'active' }].concat(results), pending });
}

export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env);
  if (user.id === 0) fail('OWNER_IN_CLOUDFLARE');
  const b = await readBody(request);

  if (b.action === 'password') {
    const key = 'pw|' + user.id;
    if (await tooMany(env, key, 5, 15)) fail('TOO_MANY', 429);
    const cur = await env.DB.prepare('select pw_hash from admin_users where id = ?').bind(user.id).first('pw_hash');
    if (!await checkPassword(String(b.current || ''), cur)) { await countAttempt(env, key); fail('PW_WRONG'); }
    const bad = passwordProblem(b.next, user.login_id);
    if (bad) fail(bad);
    await env.DB.batch([
      env.DB.prepare('update admin_users set pw_hash = ?, must_change = 0 where id = ?').bind(await hashPassword(b.next), user.id),
      env.DB.prepare('delete from admin_sessions where user_id = ?').bind(user.id), // 다른 기기는 로그아웃
      logStmt(env, user, '비밀번호 변경')
    ]);
    return json({ ok: true }, 200, { 'Set-Cookie': await startSession(env, user.id) });
  }

  const name = str(b.name, 30), phone = str(b.phone, 20), email = str(b.email, 80);
  if (!name) fail('NAME_REQUIRED');
  if (phone.replace(/\D/g, '').length < 9) fail('PHONE_INVALID');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('EMAIL_INVALID');
  await env.DB.prepare('update admin_users set name = ?, dept = ?, title = ?, phone = ?, email = ? where id = ?')
    .bind(name, str(b.dept, 30) || null, str(b.title, 30) || null, phone, email || null, user.id).run();
  return json({ ok: true });
}
