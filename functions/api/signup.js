// POST /api/signup — 직원 계정 가입 신청. 관리자가 승인해야 로그인할 수 있습니다.
import { json, fail, str, readBody, ensureSchema, hashPassword, passwordProblem,
         ipKey, tooMany, countAttempt, logStmt, nowIso } from '../_lib/core.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  await ensureSchema(env);
  const b = await readBody(request);
  if (b.website) return json({ ok: true }); // 자동 입력 프로그램 차단용 숨김 칸

  const loginId = str(b.login_id, 40).toLowerCase();
  const name = str(b.name, 30), phone = str(b.phone, 20), email = str(b.email, 80);
  if (!/^[a-z][a-z0-9_.-]{3,19}$/.test(loginId)) fail('ID_FORMAT');
  if (!name) fail('NAME_REQUIRED');
  if (phone.replace(/\D/g, '').length < 9) fail('PHONE_INVALID');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('EMAIL_INVALID');
  if (!b.consent) fail('CONSENT_REQUIRED');
  const bad = passwordProblem(b.pw, loginId);
  if (bad) fail(bad);

  const key = 'signup|' + await ipKey(request, env);
  if (await tooMany(env, key, 5, 60)) fail('TOO_MANY', 429);
  const waiting = await env.DB.prepare("select count(*) as n from admin_users where status = 'pending'").first('n');
  if (waiting >= 50) fail('TOO_MANY', 429);
  await countAttempt(env, key);

  if (loginId === String(env.ADMIN_ID || '').toLowerCase()) fail('ID_TAKEN', 409);
  if (await env.DB.prepare('select 1 as x from admin_users where login_id = ?').bind(loginId).first()) fail('ID_TAKEN', 409);

  try {
    await env.DB.prepare(
      `insert into admin_users (login_id, name, dept, title, phone, email, pw_hash, created_at)
       values (?,?,?,?,?,?,?,?)`
    ).bind(loginId, name, str(b.dept, 30) || null, str(b.title, 30) || null, phone, email || null,
      await hashPassword(b.pw), nowIso()).run();
  } catch (e) {
    if (/unique/i.test(String(e && e.message))) fail('ID_TAKEN', 409);
    throw e;
  }
  await logStmt(env, null, '가입 신청', `${name} (${loginId})`).run();
  context.waitUntil(notify(env, request, name, str(b.dept, 30), str(b.title, 30)));
  return json({ ok: true });
}

async function notify(env, request, name, dept, title) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL) return;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.NOTIFY_FROM || 'HMK 파트너신청 <onboarding@resend.dev>',
        to: env.NOTIFY_EMAIL.split(',').map(x => x.trim()).filter(Boolean),
        subject: `[관리자 가입 신청] ${name}`,
        text: `${name}${dept || title ? ' (' + [dept, title].filter(Boolean).join(' ') + ')' : ''} 님이 관리자 계정을 신청했습니다.\n` +
              `아래 주소의 회원 관리에서 승인하거나 거절해 주십시오.\n\n${new URL(request.url).origin}/admin/#members`
      })
    });
    if (!res.ok) console.log('[가입 알림] 발송 실패', res.status);
  } catch (e) { console.log('[가입 알림] 예외', String(e)); }
}
