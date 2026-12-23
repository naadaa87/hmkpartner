// POST /api/submit — 랜딩페이지 신청 폼 접수 + 담당자 이메일 알림
//
// 필요한 환경 변수 (Cloudflare Pages → 설정 → 변수 및 암호)
//   RESEND_API_KEY : Resend에서 발급받은 키 (암호로 저장)
//   NOTIFY_EMAIL   : 알림을 받을 주소 (예: hmkholdings@hmkholdings.com)
//   NOTIFY_FROM    : 보내는 주소. 생략하면 Resend 기본 주소를 사용합니다.
//                    도메인 인증을 마친 뒤 'HMK 파트너신청 <partner@hmkholdings.com>' 형태로 지정
//
// 위 변수가 없으면 이메일만 건너뛰고 접수는 정상 처리됩니다.

import { ensureSchema, channelOf, slug } from '../_lib/core.js';

export async function onRequestPost(context) {
  const { request, env } = context;

  const json = (obj, status) =>
    new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });

  if (!env.DB) return json({ ok: false, error: 'DB_NOT_BOUND' }, 500);

  let d;
  try { d = await request.json(); }
  catch (e) { return json({ ok: false, error: 'BAD_JSON' }, 400); }

  // 스팸 봇이 채우는 숨김 필드 — 조용히 성공 처리
  if (d.website) return json({ ok: true });

  const s = (v, max) => (v == null ? '' : String(v)).trim().slice(0, max || 200);
  const name = s(d.name, 40);
  const phone = s(d.phone, 20);
  const fields = Array.isArray(d.fields) ? d.fields.map(x => s(x, 40)).slice(0, 20) : [];
  const status = s(d.status, 40);

  if (!name) return json({ ok: false, error: 'NAME_REQUIRED' }, 400);
  if (phone.replace(/[^0-9]/g, '').length < 9) return json({ ok: false, error: 'PHONE_INVALID' }, 400);
  if (!fields.length) return json({ ok: false, error: 'FIELDS_REQUIRED' }, 400);
  if (!status) return json({ ok: false, error: 'STATUS_REQUIRED' }, 400);

  const rec = {
    createdAt: new Date().toISOString(),
    name,
    company: s(d.company, 60) || null,
    phone,
    email: s(d.email, 80) || null,
    fields,
    status,
    summary: s(d.summary, 1500) || null,
    source: s(d.source, 300) || null,
    page: s(d.page, 300) || null,
  };
  const channel = channelOf(d.utm_source, d.source, d.page);

  const base = [rec.createdAt, rec.name, rec.company, rec.phone, rec.email,
    JSON.stringify(rec.fields), rec.status, rec.summary, rec.source, rec.page];
  try {
    await ensureSchema(env);
    await env.DB.prepare(
      `insert into partner_inquiries
       (created_at, name, company, phone, email, fields, status, summary, source, page, channel, utm_medium, utm_campaign)
       values (?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(...base, channel, slug(d.utm_medium) || null, slug(d.utm_campaign) || null).run();
  } catch (e) {
    // 표 확장에 문제가 있어도 신청만은 반드시 저장되도록 기본 항목으로 한 번 더 시도
    console.log('[접수] 기본 항목으로 재시도', String(e && e.message || e));
    try {
      await env.DB.prepare(
        `insert into partner_inquiries
         (created_at, name, company, phone, email, fields, status, summary, source, page)
         values (?,?,?,?,?,?,?,?,?,?)`
      ).bind(...base).run();
    } catch (e2) {
      return json({ ok: false, error: 'SAVE_FAILED' }, 500);
    }
  }

  // 저장이 끝난 뒤 알림을 보냅니다.
  // 메일 발송이 실패해도 접수는 이미 저장됐으므로 신청자에게는 영향이 없습니다.
  const notify = sendNotification(env, rec, request);
  if (context.waitUntil) context.waitUntil(notify);
  else await notify;

  return json({ ok: true });
}

/* ── 이메일 알림 ────────────────────────────────────────── */

async function sendNotification(env, rec, request) {
  try {
    if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL) {
      console.log('[알림] RESEND_API_KEY 또는 NOTIFY_EMAIL이 없어 메일을 건너뜁니다.');
      return;
    }

    const to = env.NOTIFY_EMAIL.split(',').map(x => x.trim()).filter(Boolean);
    const from = env.NOTIFY_FROM || 'HMK 파트너신청 <onboarding@resend.dev>';

    const more = rec.fields.length > 1 ? ' 외 ' + (rec.fields.length - 1) : '';
    const payload = {
      from,
      to,
      subject: '[파트너신청] ' + rec.name + (rec.company ? ' · ' + rec.company : '') + ' — ' + rec.fields[0] + more,
      html: buildHtml(rec, request),
      text: buildText(rec),
    };

    // 신청자가 이메일을 남겼으면 회신 버튼으로 바로 답장할 수 있게 합니다.
    if (rec.email) payload.reply_to = rec.email;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.log('[알림] 발송 실패', res.status, await res.text());
    } else {
      console.log('[알림] 발송 완료 →', to.join(', '));
    }
  } catch (e) {
    console.log('[알림] 예외', String(e && e.message || e));
  }
}

/* ── 본문 만들기 ────────────────────────────────────────── */

function kst(iso) {
  const t = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  const z = n => String(n).padStart(2, '0');
  const day = ['일', '월', '화', '수', '목', '금', '토'][t.getUTCDay()];
  return t.getUTCFullYear() + '년 ' + (t.getUTCMonth() + 1) + '월 ' + t.getUTCDate() +
         '일(' + day + ') ' + z(t.getUTCHours()) + ':' + z(t.getUTCMinutes());
}

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildText(r) {
  const L = [];
  L.push('HMK홀딩스그룹 사업파트너 신청이 접수되었습니다.');
  L.push('');
  L.push('접수 시각 : ' + kst(r.createdAt));
  L.push('성함 : ' + r.name);
  if (r.company) L.push('회사 · 상호 : ' + r.company);
  L.push('연락처 : ' + r.phone);
  if (r.email) L.push('이메일 : ' + r.email);
  L.push('관심 분야 : ' + r.fields.join(', '));
  L.push('현재 상황 : ' + r.status);
  if (r.summary) { L.push(''); L.push('경력 · 사업 요약'); L.push(r.summary); }
  if (r.source) { L.push(''); L.push('유입 경로 : ' + r.source); }
  L.push('');
  L.push('회신 기한은 영업일 기준 24시간입니다.');
  return L.join('\n');
}

function buildHtml(r, request) {
  const ORANGE = '#E76D27', NAVY = '#1C2A4F', INK = '#2A3550', MUTED = '#6B7688';
  const LINE = '#E3E7EE', MIST = '#F5F7FA';

  let adminUrl = '';
  try { adminUrl = new URL(request.url).origin + '/admin'; } catch (e) {}

  const row = (label, value, bold) =>
    '<tr>' +
    '<td style="padding:11px 14px;background:' + MIST + ';border-bottom:1px solid ' + LINE + ';' +
    'font-size:14px;color:' + MUTED + ';white-space:nowrap;width:110px;">' + esc(label) + '</td>' +
    '<td style="padding:11px 14px;border-bottom:1px solid ' + LINE + ';font-size:15px;color:' + INK +
    ';font-weight:' + (bold ? '700' : '400') + ';">' + value + '</td></tr>';

  const chips = r.fields.map(function (f) {
    return '<span style="display:inline-block;padding:5px 11px;margin:0 5px 5px 0;background:#FDF1E7;' +
      'border:1px solid #F3C9A8;border-radius:20px;font-size:13px;color:' + NAVY + ';">' + esc(f) + '</span>';
  }).join('');

  const phoneDigits = r.phone.replace(/[^0-9]/g, '');

  return '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">' +
'<meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
'<body style="margin:0;padding:0;background:#F0F2F5;">' +
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F0F2F5;padding:24px 12px;">' +
'<tr><td align="center">' +
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
'style="max-width:600px;background:#FFFFFF;border-radius:12px;overflow:hidden;' +
"font-family:'Malgun Gothic','맑은 고딕',-apple-system,sans-serif;\">" +

'<tr><td style="height:5px;background:' + ORANGE + ';"></td></tr>' +

'<tr><td style="padding:26px 28px 8px;">' +
'<div style="font-size:13px;font-weight:700;color:' + ORANGE + ';letter-spacing:.5px;">HMK홀딩스그룹 · 사업파트너 신청</div>' +
'<div style="font-size:23px;font-weight:800;color:' + NAVY + ';margin-top:8px;line-height:1.4;">새 신청이 접수되었습니다</div>' +
'<div style="font-size:14px;color:' + MUTED + ';margin-top:8px;">' + esc(kst(r.createdAt)) + '</div>' +
'</td></tr>' +

'<tr><td style="padding:18px 28px 0;">' +
'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
'style="border:1px solid ' + LINE + ';border-radius:8px;overflow:hidden;">' +
row('성함', esc(r.name), true) +
(r.company ? row('회사 · 상호', esc(r.company)) : '') +
row('연락처', '<a href="tel:' + esc(phoneDigits) + '" style="color:' + NAVY + ';font-weight:700;text-decoration:none;">' + esc(r.phone) + '</a>') +
(r.email ? row('이메일', '<a href="mailto:' + esc(r.email) + '" style="color:' + ORANGE + ';text-decoration:none;">' + esc(r.email) + '</a>') : '') +
row('관심 분야', chips) +
row('현재 상황', esc(r.status)) +
'</table></td></tr>' +

(r.summary ?
'<tr><td style="padding:18px 28px 0;">' +
'<div style="font-size:13px;font-weight:700;color:' + MUTED + ';margin-bottom:8px;">경력 · 사업 요약</div>' +
'<div style="padding:14px 16px;background:' + MIST + ';border-left:3px solid ' + ORANGE + ';' +
'border-radius:0 6px 6px 0;font-size:14px;line-height:1.75;color:' + INK + ';white-space:pre-wrap;">' +
esc(r.summary) + '</div></td></tr>' : '') +

'<tr><td style="padding:22px 28px 6px;">' +
'<a href="' + esc(adminUrl) + '" style="display:inline-block;padding:13px 26px;background:' + ORANGE + ';' +
'color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:8px;">접수 목록에서 보기</a>' +
'</td></tr>' +

'<tr><td style="padding:10px 28px 24px;">' +
'<div style="font-size:13px;color:' + MUTED + ';line-height:1.7;">회신 기한은 영업일 기준 24시간입니다.' +
(r.email ? ' 이 메일에 그대로 답장하시면 신청자에게 전달됩니다.' : '') + '</div></td></tr>' +

(r.source ?
'<tr><td style="padding:0 28px 22px;">' +
'<div style="padding-top:14px;border-top:1px solid ' + LINE + ';font-size:12px;color:#9AA3B2;word-break:break-all;">' +
'유입 경로 · ' + esc(r.source) + '</div></td></tr>' : '') +

'</table>' +
'<div style="max-width:600px;margin:14px auto 0;font-size:11px;color:#9AA3B2;text-align:center;">' +
'이 메일은 hmkpartner 신청 폼에서 자동 발송되었습니다.</div>' +
'</td></tr></table></body></html>';
}
