// /api/* 공통 — 다른 사이트에서 보낸 요청 차단, 오류 응답 정리
import { json, ApiError } from '../_lib/core.js';

export async function onRequest({ request, next }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('Origin');
    let ok = true;
    if (origin) { try { ok = new URL(origin).host === new URL(request.url).host; } catch (e) { ok = false; } }
    if (!ok) return json({ ok: false, error: 'BAD_ORIGIN' }, 403);
  }
  try {
    return await next();
  } catch (e) {
    if (e instanceof ApiError) return json({ ok: false, error: e.code }, e.status);
    console.log('[오류]', request.url, String(e && e.stack || e));
    return json({ ok: false, error: 'SERVER_ERROR' }, 500);
  }
}
