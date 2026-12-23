// /api/kpi — 방문 수 · 월 목표 · 채널별 집행 비용
import { json, fail, readBody, requireUser, slug, logStmt } from '../_lib/core.js';

// 사업파트너 홍보 기획서의 90일 목표를 월 단위로 옮긴 기본값
const DEFAULTS = { visits: 1500, inquiries: 30, meetings: 10, qualified: 2, contracts: 1, response: 100 };

export async function onRequestGet({ request, env }) {
  await requireUser(request, env, 'viewer');
  const [v, c, t] = await env.DB.batch([
    env.DB.prepare(`select substr(day, 1, 7) as month, channel, sum(count) as n from site_visits
                    where day >= date('now', '-26 months') group by 1, 2`),
    env.DB.prepare('select month, channel, cost from channel_costs'),
    env.DB.prepare("select value from app_meta where key = 'targets'")
  ]);
  let targets = {};
  try { targets = JSON.parse(t.results[0].value); } catch (e) {}
  return json({ ok: true, visits: v.results, costs: c.results, targets: Object.assign({}, DEFAULTS, targets) });
}

export async function onRequestPost({ request, env }) {
  const user = await requireUser(request, env, 'admin');
  const b = await readBody(request);
  if (b.action === 'targets') {
    const t = {};
    for (const k of Object.keys(DEFAULTS)) {
      const n = Number(b.targets && b.targets[k]);
      if (!Number.isFinite(n) || n < 0 || n > 1e6 || (k === 'response' && n > 100)) fail('NUMBER_INVALID');
      t[k] = Math.round(n);
    }
    await env.DB.batch([
      env.DB.prepare("insert or replace into app_meta (key, value) values ('targets', ?)").bind(JSON.stringify(t)),
      logStmt(env, user, '월 목표 변경', JSON.stringify(t))]);
    return json({ ok: true });
  }
  if (b.action === 'cost') {
    const channel = slug(b.channel), cost = Math.round(Number(b.cost));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month) || !channel) fail('VALUE_INVALID');
    if (!Number.isFinite(cost) || cost < 0 || cost > 1e10) fail('NUMBER_INVALID');
    await env.DB.batch([
      cost ? env.DB.prepare('insert or replace into channel_costs (month, channel, cost) values (?,?,?)').bind(b.month, channel, cost)
           : env.DB.prepare('delete from channel_costs where month = ? and channel = ?').bind(b.month, channel),
      logStmt(env, user, '집행 비용 입력', `${b.month} ${channel} ${cost}원`)]);
    return json({ ok: true });
  }
  fail('ACTION_INVALID');
}
