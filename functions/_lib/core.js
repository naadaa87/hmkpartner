// 관리자 기능 공용 코드 — 데이터베이스 확장 · 로그인 · 권한 · 기록
//
// 계정은 두 종류입니다.
//   최고관리자 : Cloudflare 변수 ADMIN_ID / ADMIN_PW 로 만든 기존 공용 계정 (id 0)
//   직원 계정  : /admin 에서 가입 신청 → 관리자가 승인한 계정 (admin_users 표)

export const SCHEMA_VERSION = '1';
export const SESSION_HOURS = 12;
const PBKDF2_ROUNDS = 30000; // Cloudflare 무료 요금제의 요청당 연산 한도(10ms) 안에서 잡은 값

/* ── 응답 ─────────────────────────────────── */
export function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, headers || {})
  });
}
export class ApiError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status || 400; }
}
export const fail = (code, status) => { throw new ApiError(code, status); };
export const str = (v, max) => (v == null ? '' : String(v)).trim().slice(0, max || 200);
export const nowIso = () => new Date().toISOString();
export async function readBody(request) {
  let b;
  try { b = await request.json(); } catch (e) { fail('BAD_JSON'); }
  if (!b || typeof b !== 'object') fail('BAD_JSON');
  return b;
}
// 날짜 입력값 확인. 비어 있으면 null
export function isoOrNull(v) {
  if (v == null || v === '') return null;
  const d = new Date(v);
  if (isNaN(d)) fail('DATE_INVALID');
  return d.toISOString();
}

/* ── 신청 단계 ─────────────────────────────── */
export const STEPS = ['new', 'contacted', 'meeting_set', 'meeting_done', 'negotiating', 'contracted'];
export const STAGES = STEPS.concat(['hold', 'rejected']);
const STEP_COLS = [null, 'first_response_at', 'meeting_set_at', 'met_at', 'negotiated_at', 'contracted_at'];

// 단계를 바꿀 때 함께 바뀌는 값. 앞 단계로 되돌리면 뒤 단계 기록을 지웁니다.
export function stageChange(row, stage, at) {
  const set = { stage, handled: stage === 'new' ? 0 : 1 };
  const step = STEPS.indexOf(stage);
  if (step < 0) return set; // 보류 · 부적합은 어디까지 갔는지를 그대로 남김
  const now = nowIso();
  set.max_step = step;
  for (let k = 1; k < STEPS.length; k++) {
    const col = STEP_COLS[k];
    if (k > step) set[col] = null;
    else if (!row[col] && k > (row.max_step || 0)) set[col] = (k === step && at) ? at : now;
  }
  return set;
}
export function updateStmt(env, table, id, set) {
  const cols = Object.keys(set);
  return env.DB.prepare(`update ${table} set ${cols.map(c => c + ' = ?').join(', ')} where id = ?`)
    .bind(...cols.map(c => set[c]), id);
}

/* ── 유입 채널 ─────────────────────────────── */
const HOSTS = [
  [/(^|\.)naver\.(com|me)$/, 'naver'], [/(^|\.)google\./, 'google'], [/(^|\.)(daum\.net|kakao\.com)$/, 'kakao'],
  [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)(facebook\.com|fb\.com)$/, 'facebook'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'], [/(^|\.)bing\.com$/, 'bing'], [/(^|\.)band\.us$/, 'band'],
  [/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai)$/, 'ai_search'],
  [/(^|\.)(hmkholdings\.com|hmkstorage\.com|kimjaedong\.com|orange1000\.com|orangeliveon\.com|orangemembership\.com)$/, 'hmk_sites']
];
export const slug = v => str(v, 40).toLowerCase().replace(/[^a-z0-9가-힣_.-]/g, '');
export function channelOf(utmSource, referrer, page) {
  let u = slug(utmSource);
  if (!u && page) { try { u = slug(new URL(page).searchParams.get('utm_source')); } catch (e) {} }
  if (u) return u;
  let h = '';
  try { h = new URL(referrer).hostname.toLowerCase(); } catch (e) {}
  if (!h || /(^|\.)(hmkpartner\.com|hmkpartner\.pages\.dev)$/.test(h)) return 'direct';
  for (const [re, name] of HOSTS) if (re.test(h)) return name;
  return slug(h.replace(/^www\./, ''));
}

/* ── 데이터베이스 자동 확장 ─────────────────────
   기존 신청 데이터는 그대로 두고 필요한 칸과 표만 더합니다. */
const INQUIRY_COLS = {
  stage: "TEXT NOT NULL DEFAULT 'new'", max_step: 'INTEGER NOT NULL DEFAULT 0', grade: 'TEXT',
  partner_type: 'TEXT', assignee_id: 'INTEGER', next_at: 'TEXT', next_action: 'TEXT',
  kind: "TEXT NOT NULL DEFAULT 'web'", channel: 'TEXT', utm_medium: 'TEXT', utm_campaign: 'TEXT',
  first_response_at: 'TEXT', meeting_set_at: 'TEXT', met_at: 'TEXT', negotiated_at: 'TEXT',
  contracted_at: 'TEXT', updated_at: 'TEXT'
};
const TABLES = [
  `CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS partner_inquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, name TEXT NOT NULL, company TEXT,
    phone TEXT NOT NULL, email TEXT, fields TEXT NOT NULL, status TEXT NOT NULL, summary TEXT, source TEXT,
    page TEXT, handled INTEGER NOT NULL DEFAULT 0, memo TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_partner_created ON partner_inquiries (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, login_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, dept TEXT, title TEXT,
    phone TEXT, email TEXT, pw_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'manager',
    status TEXT NOT NULL DEFAULT 'pending', must_change INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, approved_at TEXT, last_login_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, tag TEXT, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admin_attempts (key TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_attempts ON admin_attempts (key, at)`,
  `CREATE TABLE IF NOT EXISTS inquiry_activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT, inquiry_id INTEGER NOT NULL, user_id INTEGER, user_name TEXT,
    type TEXT NOT NULL, body TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_activity ON inquiry_activities (inquiry_id, id)`,
  `CREATE TABLE IF NOT EXISTS inquiry_meetings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, inquiry_id INTEGER NOT NULL, at TEXT NOT NULL, place TEXT, attendees TEXT,
    status TEXT NOT NULL DEFAULT 'scheduled', result TEXT, created_by TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_meeting ON inquiry_meetings (at)`,
  `CREATE TABLE IF NOT EXISTS site_visits (
    day TEXT NOT NULL, channel TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, channel))`,
  `CREATE TABLE IF NOT EXISTS channel_costs (
    month TEXT NOT NULL, channel TEXT NOT NULL, cost INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (month, channel))`,
  `CREATE TABLE IF NOT EXISTS admin_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, user_name TEXT, action TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL)`
];

let schemaReady = null;
export function ensureSchema(env) {
  if (!env.DB) fail('DB_NOT_BOUND', 500);
  if (!schemaReady) schemaReady = migrate(env).catch(e => { schemaReady = null; throw e; });
  return schemaReady;
}
async function migrate(env) {
  try {
    const v = await env.DB.prepare("select value from app_meta where key = 'schema'").first('value');
    if (v === SCHEMA_VERSION) return;
  } catch (e) { /* 첫 실행 — 표가 아직 없음 */ }
  await env.DB.batch(TABLES.map(q => env.DB.prepare(q)));
  const { results } = await env.DB.prepare('PRAGMA table_info(partner_inquiries)').all();
  const have = new Set(results.map(c => c.name));
  for (const col of Object.keys(INQUIRY_COLS)) {
    if (have.has(col)) continue;
    try { await env.DB.prepare(`ALTER TABLE partner_inquiries ADD COLUMN ${col} ${INQUIRY_COLS[col]}`).run(); }
    catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
  }
  // 예전에 '처리 완료'로 표시한 신청은 '회신 완료' 단계로 옮김
  await env.DB.batch([
    env.DB.prepare("update partner_inquiries set stage = 'contacted', max_step = 1 where handled = 1 and stage = 'new'"),
    env.DB.prepare("insert or replace into app_meta (key, value) values ('schema', ?)").bind(SCHEMA_VERSION)
  ]);
}

/* ── 암호 ─────────────────────────────────── */
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const randomHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
export const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const secretOf = env => env.AUTH_SECRET || ((env.ADMIN_PW || '') + '|hmk-partner');
export async function same(a, b) { // 비교 시간으로 값을 짐작하지 못하게 해시끼리 비교
  const [x, y] = await Promise.all([sha256('c|' + a), sha256('c|' + b)]);
  return x === y;
}
async function derive(pw, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: rounds }, key, 256));
}
export async function hashPassword(pw) {
  const salt = randomHex(16);
  return `${PBKDF2_ROUNDS}$${salt}$${await derive(pw, salt, PBKDF2_ROUNDS)}`;
}
export async function checkPassword(pw, stored) {
  const [rounds, salt, want] = String(stored || `${PBKDF2_ROUNDS}$none$none`).split('$');
  return same(await derive(pw, salt, Number(rounds)), want);
}
export function passwordProblem(pw, loginId) {
  if (typeof pw !== 'string' || pw.length < 10 || pw.length > 100) return 'PW_LENGTH';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'PW_MIX';
  if (loginId && pw.toLowerCase().includes(loginId.toLowerCase())) return 'PW_HAS_ID';
  return null;
}

/* ── 로그인 상태 ─────────────────────────────── */
const COOKIE = 'hmk_admin';
const ownerTag = env => sha256(['owner', secretOf(env), env.ADMIN_ID, env.ADMIN_PW].join('|'));
export const ROLE_LEVEL = { viewer: 1, manager: 2, admin: 3, owner: 4 };

function tokenOf(request) {
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)hmk_admin=([a-f0-9]{64})(?:;|$)/);
  return m ? m[1] : null;
}
export async function startSession(env, userId) {
  const token = randomHex(32);
  await env.DB.batch([
    env.DB.prepare('delete from admin_sessions where expires_at < ?').bind(Date.now()),
    env.DB.prepare('insert into admin_sessions (token_hash, user_id, tag, expires_at) values (?,?,?,?)')
      .bind(await sha256(token), userId, userId === 0 ? await ownerTag(env) : null, Date.now() + SESSION_HOURS * 3600e3)
  ]);
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_HOURS * 3600}`;
}
export async function endSession(request, env) {
  const t = tokenOf(request);
  if (t && env.DB) await env.DB.prepare('delete from admin_sessions where token_hash = ?').bind(await sha256(t)).run();
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
export const ownerUser = () => ({ id: 0, login_id: '', name: '최고관리자', role: 'owner', status: 'active' });

// 로그인과 권한을 확인하고 사용자 정보를 돌려줌
export async function requireUser(request, env, minRole) {
  await ensureSchema(env);
  const t = tokenOf(request);
  if (!t) fail('UNAUTHORIZED', 401);
  const s = await env.DB.prepare('select user_id, tag from admin_sessions where token_hash = ? and expires_at > ?')
    .bind(await sha256(t), Date.now()).first();
  if (!s) fail('UNAUTHORIZED', 401);
  let user;
  if (s.user_id === 0) {
    if (!env.ADMIN_ID || !env.ADMIN_PW || s.tag !== await ownerTag(env)) fail('UNAUTHORIZED', 401);
    user = ownerUser();
  } else {
    user = await env.DB.prepare(
      `select id, login_id, name, dept, title, phone, email, role, status, must_change
       from admin_users where id = ? and status = 'active'`).bind(s.user_id).first();
    if (!user) fail('UNAUTHORIZED', 401);
  }
  if (minRole && user.must_change) fail('PW_CHANGE_REQUIRED', 403);
  if (ROLE_LEVEL[user.role] < ROLE_LEVEL[minRole || 'viewer']) fail('FORBIDDEN', 403);
  return user;
}

/* ── 반복 시도 제한 ─────────────────────────── */
export const ipKey = async (request, env) =>
  (await sha256(secretOf(env) + '|' + (request.headers.get('CF-Connecting-IP') || 'local'))).slice(0, 24);
export async function tooMany(env, key, limit, minutes) {
  const n = await env.DB.prepare('select count(*) as n from admin_attempts where key = ? and at > ?')
    .bind(key, Date.now() - minutes * 60e3).first('n');
  return n >= limit;
}
export function countAttempt(env, ...keys) {
  const now = Date.now();
  return env.DB.batch([env.DB.prepare('delete from admin_attempts where at < ?').bind(now - 864e5)]
    .concat(keys.map(k => env.DB.prepare('insert into admin_attempts (key, at) values (?,?)').bind(k, now))));
}

/* ── 기록 ─────────────────────────────────── */
export const logStmt = (env, user, action, detail) =>
  env.DB.prepare('insert into admin_logs (user_id, user_name, action, detail, created_at) values (?,?,?,?,?)')
    .bind(user ? user.id : null, user ? user.name : null, action, detail ? str(detail, 300) : null, nowIso());
export const activityStmt = (env, inquiryId, user, type, body) =>
  env.DB.prepare('insert into inquiry_activities (inquiry_id, user_id, user_name, type, body, created_at) values (?,?,?,?,?,?)')
    .bind(inquiryId, user.id, user.name, type, body || null, nowIso());

/* ── 개인정보 가림 (열람 권한) ───────────────── */
export const maskPhone = p => String(p || '').replace(/\d(?=(?:\D*\d){4})/g, (d, i) => (i < 3 ? d : '*'));
export const maskEmail = e => (e ? String(e).replace(/^(.{1,2})[^@]*/, '$1***') : e);
