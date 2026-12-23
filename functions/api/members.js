// /api/members — 직원 계정 관리 (관리자 이상)
import { json, fail, readBody, requireUser, hashPassword, randomHex, logStmt, nowIso } from '../_lib/core.js';

const ROLES = { viewer: '열람', manager: '담당자', admin: '관리자' };

export async function onRequestGet({ request, env }) {
  await requireUser(request, env, 'admin');
  const { results } = await env.DB.prepare(
    `select id, login_id, name, dept, title, phone, email, role, status, created_at, approved_at, last_login_at
     from admin_users order by case status when 'pending' then 0 when 'active' then 1 else 2 end, name`).all();
  return json({ ok: true, rows: results });
}

export async function onRequestPost({ request, env }) {
  const me = await requireUser(request, env, 'admin');
  const b = await readBody(request);
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) fail('ID_REQUIRED');
  if (id === me.id) fail('SELF_CHANGE');
  const u = await env.DB.prepare('select id, name, login_id, role, status from admin_users where id = ?').bind(id).first();
  if (!u) fail('NOT_FOUND', 404);
  // 관리자 권한을 주거나 관리자 계정을 바꾸는 일은 최고관리자만
  if (me.role !== 'owner' && (u.role === 'admin' || b.role === 'admin')) fail('OWNER_ONLY', 403);

  const who = `${u.name} (${u.login_id})`;
  const db = env.DB, dropSessions = db.prepare('delete from admin_sessions where user_id = ?').bind(id);

  switch (b.action) {
    case 'approve':
    case 'role': {
      if (!ROLES[b.role]) fail('ROLE_INVALID');
      const ok = b.action === 'approve';
      if (ok && u.status === 'active') fail('ALREADY');
      await db.batch([
        ok ? db.prepare("update admin_users set role = ?, status = 'active', approved_at = ? where id = ?").bind(b.role, nowIso(), id)
           : db.prepare('update admin_users set role = ? where id = ?').bind(b.role, id),
        logStmt(env, me, ok ? '계정 승인' : '권한 변경', `${who} → ${ROLES[b.role]}`)
      ]);
      return json({ ok: true });
    }
    case 'suspend':
      if (u.status !== 'active') fail('ALREADY');
      await db.batch([db.prepare("update admin_users set status = 'suspended' where id = ?").bind(id), dropSessions,
        logStmt(env, me, '계정 정지', who)]);
      return json({ ok: true });
    case 'remove':
      if (u.status === 'active') fail('SUSPEND_FIRST');
      await db.batch([
        db.prepare('update partner_inquiries set assignee_id = null where assignee_id = ?').bind(id),
        dropSessions, db.prepare('delete from admin_users where id = ?').bind(id),
        logStmt(env, me, u.status === 'pending' ? '가입 거절' : '계정 삭제', who)]);
      return json({ ok: true });
    case 'reset': {
      const temp = 'hmk' + randomHex(5) + '7';
      await db.batch([
        db.prepare('update admin_users set pw_hash = ?, must_change = 1 where id = ?').bind(await hashPassword(temp), id),
        dropSessions, logStmt(env, me, '임시 비밀번호 발급', who)]);
      return json({ ok: true, temp });
    }
  }
  fail('ACTION_INVALID');
}
