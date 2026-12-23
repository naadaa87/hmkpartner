// POST /api/visit — 방문 수 집계. 날짜와 유입 채널별 숫자만 더하고 개인을 알아볼 정보는 저장하지 않습니다.
import { json, readBody, ensureSchema, channelOf } from '../_lib/core.js';

export async function onRequestPost({ request, env }) {
  if (!request.headers.get('Origin') || /bot|crawl|spider|yeti|headless|lighthouse/i.test(request.headers.get('User-Agent') || '')) {
    return json({ ok: true });
  }
  await ensureSchema(env);
  const b = await readBody(request);
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
  await env.DB.prepare(
    `insert into site_visits (day, channel, count) values (?, ?, 1)
     on conflict (day, channel) do update set count = count + 1`).bind(day, channelOf(b.utm_source, b.ref) || 'direct').run();
  return json({ ok: true });
}
