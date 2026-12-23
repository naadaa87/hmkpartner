/* HMK파트너 관리자 화면 */
(function () {
  'use strict';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const HOUR = 3600e3, DAY = 864e5;

  const STEPS = [['new', '신규 접수'], ['contacted', '회신 완료'], ['meeting_set', '미팅 예정'], ['meeting_done', '미팅 완료'], ['negotiating', '조건 협의'], ['contracted', '계약 완료']];
  const OUTS = [['hold', '보류'], ['rejected', '부적합']];
  const STAGE = Object.fromEntries(STEPS.concat(OUTS));
  const TYPES = [['총괄', '사업총괄'], ['D1', '창고형매장 운영'], ['D2', 'MD · 상품소싱'], ['D3', '공동구매 · 벌크'], ['D4', '유통 · 물류'], ['D5', '라이브커머스'], ['D6', '마케팅'], ['D7', '지역 다점포'], ['투자', '투자파트너']];
  const ROLE = { owner: '최고관리자', admin: '관리자', manager: '담당자', viewer: '열람' };
  const LEVEL = { viewer: 1, manager: 2, admin: 3, owner: 4 };
  const CH = { direct: '직접 입력 · 확인 불가', naver: '네이버 검색', naver_pl: '네이버 파워링크', google: '구글', kakao: '카카오 · 다음', instagram: '인스타그램', facebook: '페이스북', youtube: '유튜브', bing: '빙', band: '네이버 밴드', ai_search: 'AI 검색', hmk_sites: 'HMK 계열 사이트', phone: '전화', referral: '지인 소개', event: '행사 · 설명회', visit: '사무실 방문', remember: '리멤버', saramin: '사람인' };
  const chName = c => CH[c] || c;
  const FIELDS = ['사업총괄·기획', '유통·물류·소싱', '창고형 할인매장', '공동구매·벌크', '공유창고', '라이브커머스', '마케팅·운영관리', '컨설팅·교육', '투자 동업', '파트너 소개(헤드헌팅)', '기타'];
  const SITUATIONS = ['개인', '팀·조직 단위', '매장·회사 운영 중', '투자 검토'];
  const MT = { scheduled: '예정', done: '완료', cancelled: '취소', noshow: '불참' };
  const ERR = {
    INVALID: '아이디 또는 비밀번호가 맞지 않습니다.', TOO_MANY: '시도가 많아 잠시 막혔습니다. 15분 뒤에 다시 해 주십시오.',
    PENDING: '아직 승인 대기 중입니다. 관리자에게 확인해 주십시오.', SUSPENDED: '정지된 계정입니다. 관리자에게 문의해 주십시오.',
    NOT_CONFIGURED: 'Cloudflare에 ADMIN_ID와 ADMIN_PW가 설정되지 않았습니다.', DB_NOT_BOUND: 'Cloudflare에 데이터베이스(DB)가 연결되지 않았습니다.',
    ID_FORMAT: '아이디는 영문 소문자로 시작하는 4~20자로 적어 주십시오.', ID_TAKEN: '이미 쓰고 있는 아이디입니다.',
    NAME_REQUIRED: '이름을 적어 주십시오.', PHONE_INVALID: '연락처를 확인해 주십시오.', EMAIL_INVALID: '이메일 형식을 확인해 주십시오.',
    CONSENT_REQUIRED: '개인정보 수집에 동의해 주십시오.', PW_LENGTH: '비밀번호는 10자 이상이어야 합니다.', PW_MIX: '비밀번호에 영문과 숫자를 모두 넣어 주십시오.',
    PW_HAS_ID: '비밀번호에 아이디를 넣을 수 없습니다.', PW_WRONG: '현재 비밀번호가 맞지 않습니다.', PW_DIFF: '비밀번호 확인이 일치하지 않습니다.',
    FORBIDDEN: '이 작업을 할 권한이 없습니다.', OWNER_ONLY: '관리자 권한은 최고관리자만 바꿀 수 있습니다.', FIELDS_REQUIRED: '관심 분야를 하나 이상 골라 주십시오.',
    DATE_INVALID: '날짜를 확인해 주십시오.', MEETING_FUTURE: '아직 지나지 않은 미팅은 완료로 바꿀 수 없습니다.', NUMBER_INVALID: '숫자를 확인해 주십시오.',
    BODY_REQUIRED: '내용을 적어 주십시오.', NOT_FOUND: '이미 삭제된 항목입니다. 새로고침해 주십시오.', NETWORK: '접속에 실패했습니다. 잠시 후 다시 시도해 주십시오.'
  };
  const msgOf = e => ERR[e.message] || '처리하지 못했습니다. 잠시 후 다시 시도해 주십시오. (' + e.message + ')';

  const S = { me: null, staff: [], rows: [], meetings: [], kpi: null, pending: 0 };
  const F = { q: '', stage: 'all', type: '', field: '', who: '', channel: '', view: 'list', mine: false, kq: '', period: 'this' };
  const can = r => LEVEL[S.me.role] >= LEVEL[r];

  /* ── 공통 ── */
  async function api(path, body) {
    let r;
    try {
      r = await fetch('/api/' + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch (e) { throw new Error('NETWORK'); }
    if (path === 'export' && r.ok) return r.blob();
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (r.ok && j && j.ok) return j;
    const code = (j && j.error) || 'HTTP_' + r.status;
    if (code === 'UNAUTHORIZED' && S.me) { location.reload(); }
    throw new Error(code);
  }
  const toastEl = $('#toast'); let toastT; // 상세 창을 다시 그리면 DOM에서 빠질 수 있어 요소를 들고 있음
  function toast(msg, bad) {
    const t = toastEl;
    t.textContent = msg; t.className = 'toast is-on' + (bad ? ' is-bad' : '');
    // 열려 있는 대화상자 위에도 보이도록 그 안으로 옮김
    ($('#modal[open]') || $('#sheet[open]') || document.body).appendChild(t);
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), bad ? 4500 : 1900);
  }
  const p2 = n => String(n).padStart(2, '0');
  const dt = v => { const d = new Date(v); return `${d.getMonth() + 1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]}) ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const dshort = v => { const d = new Date(v), y = d.getFullYear(); return (y === new Date().getFullYear() ? '' : y + '.') + (d.getMonth() + 1) + '.' + d.getDate(); };
  const full = v => { const d = new Date(v); return `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const toLocal = v => { if (!v) return ''; const d = new Date(v); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
  const fromLocal = v => (v ? new Date(v).toISOString() : null);
  const mkey = v => { const d = new Date(v); return d.getFullYear() + '-' + p2(d.getMonth() + 1); };
  const won = n => Math.round(n).toLocaleString('ko-KR') + '원';
  const nameOf = id => id == null ? '' : ((S.staff.find(u => u.id === id) || {}).name || '');
  const opts = (list, cur, first) => (first == null ? '' : `<option value="">${esc(first)}</option>`) +
    list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur == null ? '' : cur) ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const staffOpts = cur => S.staff.filter(u => u.status === 'active' || u.id === cur).map(u => [u.id, u.name + (u.title ? ' ' + u.title : '')]);

  // 주말을 뺀 시간. 공휴일은 반영하지 않음
  function workHours(from, to) {
    let a = new Date(from), sum = 0; const b = new Date(to);
    while (a < b) {
      const next = new Date(a); next.setHours(24, 0, 0, 0);
      const end = next < b ? next : b;
      if (a.getDay() % 6 !== 0) sum += end - a;
      a = next;
    }
    return sum / HOUR;
  }
  const isLate = r => r.stage === 'new' && r.kind !== 'manual' && workHours(r.created_at, Date.now()) > 24;
  const isOpen = r => !['contracted', 'rejected'].includes(r.stage);
  const isExpired = r => r.stage !== 'contracted' && Date.now() - new Date(r.created_at) > 365 * DAY;
  const digits = p => String(p || '').replace(/\D/g, '');
  const sameCount = r => can('manager') ? S.rows.filter(x => x.id !== r.id && digits(x.phone) === digits(r.phone)).length : 0;
  const stageTag = r => isLate(r) ? '<span class="tag tag--late">회신 지연</span>' :
    `<span class="tag ${r.stage === 'new' ? 'tag--new' : r.stage === 'contracted' ? 'tag--ok' : r.stage === 'hold' || r.stage === 'rejected' ? 'tag--off' : ''}">${STAGE[r.stage]}</span>`;

  /* ── 로그인 · 가입 ── */
  function gate(which) {
    $('#app').hidden = true; $('#gate').hidden = false;
    $('#loginForm').hidden = which !== 'login';
    $('#signupForm').hidden = which !== 'signup';
    $('#signupDone').hidden = which !== 'done';
    const f = $(which === 'signup' ? '#signupForm input' : '#loginForm input'); if (f && which !== 'done') f.focus();
  }
  $$('[data-gate]').forEach(b => b.addEventListener('click', () => gate(b.dataset.gate)));
  function onForm(form, fn) {
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const b = $('button:not([type=button])', form), er = $('.err', form);
      if (er) er.textContent = '';
      b.disabled = true;
      try { await fn(Object.fromEntries(new FormData(form)), form); }
      catch (e) { if (er) er.textContent = msgOf(e); else toast(msgOf(e), true); }
      b.disabled = false;
    });
  }
  onForm($('#loginForm'), async (d, f) => { await api('login', { id: d.id.trim(), pw: d.pw }); f.reset(); await start(); });
  onForm($('#signupForm'), async (d, f) => {
    if (d.pw !== d.pw2) throw new Error('PW_DIFF');
    delete d.pw2; d.consent = !!d.consent; d.login_id = d.login_id.trim().toLowerCase();
    await api('signup', d); f.reset(); gate('done');
  });
  $('#logoutBtn').addEventListener('click', async () => { try { await api('logout', {}); } catch (e) {} location.reload(); });

  async function start() {
    let j;
    try { j = await api('me'); }
    catch (e) { gate('login'); if (e.message !== 'UNAUTHORIZED') $('#loginForm .err').textContent = msgOf(e); return; }
    S.me = j.user; S.staff = j.staff; S.pending = j.pending;
    $('#gate').hidden = true; $('#app').hidden = false;
    $('#meName').textContent = S.me.name; $('#meRole').textContent = ROLE[S.me.role];
    $$('#nav [data-min]').forEach(a => { a.hidden = LEVEL[S.me.role] < Number(a.dataset.min); });
    badge();
    if (S.me.must_change) { location.hash = '#me'; route(); return; }
    await reload();
  }
  function badge() { const b = $('#pendingBadge'); b.hidden = !S.pending; b.textContent = S.pending; }
  async function reload() {
    $('#main').innerHTML = '<p class="none">불러오는 중입니다…</p>';
    try {
      const [a, b, c] = await Promise.all([api('inquiries'), api('meetings'), api('kpi')]);
      S.rows = a.rows; S.meetings = b.rows; S.kpi = c;
      route();
    } catch (e) {
      $('#main').innerHTML = `<p class="none">${esc(msgOf(e))}</p><button class="btn btn--line" data-act="reload">다시 불러오기</button>`;
    }
  }

  /* ── 화면 전환 ── */
  const VIEWS = { home, inquiries, meetings, kpi, members, logs, me };
  function route() {
    if (!S.me) return;
    let v = location.hash.slice(1) || 'home';
    if (!VIEWS[v] || (['members', 'logs'].includes(v) && !can('admin'))) v = 'home';
    if (S.me.must_change) v = 'me';
    $$('#nav a').forEach(a => { const on = a.getAttribute('href') === '#' + v; a.classList.toggle('is-on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    VIEWS[v]($('#main'));
  }
  window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
  const refresh = () => route();

  /* ── KPI 계산 ── */
  function periodMonths(p) {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth(), out = [];
    const add = (yy, mm) => out.push(mkey(new Date(yy, mm, 1)));
    if (p === 'last') add(y, m - 1);
    else if (p === 'q') for (let i = 2; i >= 0; i--) add(y, m - i);
    else if (p === 'year') for (let i = 0; i <= m; i++) add(y, i);
    else add(y, m);
    return out;
  }
  // 완료한 미팅 + 미팅 일정을 따로 적지 않고 '미팅 완료'로 넘긴 신청
  function doneMeetings() {
    const list = S.meetings.filter(m => m.status === 'done').map(m => ({ at: m.at, id: m.inquiry_id }));
    const has = new Set(list.map(x => x.id));
    return list.concat(S.rows.filter(r => r.met_at && !has.has(r.id)).map(r => ({ at: r.met_at, id: r.id })));
  }
  function response(rows) {
    let ok = 0, all = 0, hours = 0, n = 0;
    rows.forEach(r => {
      if (r.kind === 'manual') return;
      if (r.first_response_at) { const h = workHours(r.created_at, r.first_response_at); all++; n++; hours += h; if (h <= 24) ok++; }
      else if (isLate(r)) all++;
    });
    return { rate: all ? ok / all * 100 : null, avg: n ? hours / n : null };
  }
  function calc(months) {
    const inM = v => v && months.includes(mkey(v));
    const rows = S.rows.filter(r => inM(r.created_at));
    return {
      rows,
      visits: S.kpi.visits.filter(v => months.includes(v.month)).reduce((a, v) => a + v.n, 0),
      inquiries: rows.length,
      meetings: doneMeetings().filter(m => inM(m.at)).length,
      qualified: S.rows.filter(r => inM(r.negotiated_at)).length,
      contracts: S.rows.filter(r => inM(r.contracted_at)).length,
      response: response(rows)
    };
  }
  function goalsHtml(k, n, withVisits) {
    const t = S.kpi.targets;
    const list = [['문의', k.inquiries, t.inquiries * n, '건'], ['완료한 미팅', k.meetings, t.meetings * n, '건'],
      ['유효 후보', k.qualified, t.qualified * n, '명'], ['계약', k.contracts, t.contracts * n, '건']];
    if (withVisits) list.unshift(['방문', k.visits, t.visits * n, '회']);
    const tile = (name, v, goal, unit, pct) => `<div class="goal"><dt>${name}</dt><dd><strong class="num">${v}</strong> ${unit}
      <div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div><small>목표 ${goal.toLocaleString()}${unit === '%' ? '%' : unit}${pct >= 100 ? ' 달성' : ''}</small></dd></div>`;
    return '<dl class="goals">' + list.map(([a, v, g, u]) => tile(a, v.toLocaleString(), g, u, g ? v / g * 100 : 100)).join('') +
      (k.response.rate == null
        ? '<div class="goal"><dt>24시간 내 회신</dt><dd><strong>–</strong><small>집계할 신청이 아직 없습니다</small></dd></div>'
        : tile('24시간 내 회신', Math.round(k.response.rate), t.response, '%', t.response ? k.response.rate / t.response * 100 : 100)) + '</dl>';
  }

  /* ── 오늘 ── */
  function home(el) {
    const mineOk = id => !F.mine || id === S.me.id;
    const byId = new Map(S.rows.map(r => [r.id, r]));
    const end = new Date(); end.setHours(24, 0, 0, 0);
    const start0 = new Date(); start0.setHours(0, 0, 0, 0);
    const fresh = S.rows.filter(r => r.stage === 'new' && mineOk(r.assignee_id)).sort((a, b) => a.created_at < b.created_at ? -1 : 1);
    const mts = S.meetings.filter(m => m.status === 'scheduled' && byId.has(m.inquiry_id) && mineOk(byId.get(m.inquiry_id).assignee_id)).sort((a, b) => a.at < b.at ? -1 : 1);
    const today = mts.filter(m => new Date(m.at) >= start0 && new Date(m.at) < end);
    const past = mts.filter(m => new Date(m.at) < start0);
    const next = S.rows.filter(r => r.next_at && new Date(r.next_at) < end && isOpen(r) && mineOk(r.assignee_id)).sort((a, b) => a.next_at < b.next_at ? -1 : 1);
    const item = (r, sub, time, late) => `<button class="todo" data-open="${r.id}"><p><b>${esc(r.name)}</b> <span>${esc(r.company || r.status)}</span></p>
      <time class="${late ? 'is-late' : ''}">${time}</time><span>${esc(sub)}</span></button>`;
    const box = (title, list, none) => `<section class="sec"><div class="sec__hd"><h2>${title}</h2><span class="num">${list.length}건</span></div>
      ${list.length ? list.slice(0, 8).join('') : `<p class="none">${none}</p>`}${list.length > 8 ? `<p class="sec__note">외 ${list.length - 8}건</p>` : ''}</section>`;
    const lateN = fresh.filter(isLate).length;
    el.innerHTML = `<div class="top"><h1>오늘 할 일</h1>
      <label class="chk"><input type="checkbox" id="mine"${F.mine ? ' checked' : ''}><span>내 담당만</span></label>
      <button class="btn btn--line" data-act="reload">새로고침</button></div>
      ${goalsHtml(calc(periodMonths('this')), 1)}
      <div class="cols">
      ${box('회신할 신청' + (lateN ? ` <span class="tag tag--late">${lateN}건 지연</span>` : ''), fresh.map(r => item(r, r.fields.join(', '), isLate(r) ? '24시간 지남' : dshort(r.created_at) + ' 접수', isLate(r))), '회신을 기다리는 신청이 없습니다.')}
      ${box('오늘 미팅', today.map(m => item(byId.get(m.inquiry_id), m.place || '장소 미정', dt(m.at).split(' ').pop())), '오늘 잡힌 미팅이 없습니다.')}
      ${box('오늘까지 할 일', next.map(r => item(r, r.next_action || '할 일 내용 없음', dshort(r.next_at), new Date(r.next_at) < start0)), '기한이 된 할 일이 없습니다.')}
      ${box('결과를 적지 않은 미팅', past.map(m => item(byId.get(m.inquiry_id), m.place || '', dshort(m.at), true)), '모두 정리되어 있습니다.')}
      </div>`;
    $('#mine').addEventListener('change', e => { F.mine = e.target.checked; refresh(); });
  }

  /* ── 신청 관리 ── */
  function filtered(ignoreStage) {
    const q = F.q.trim().toLowerCase(), qd = digits(q);
    return S.rows.filter(r => {
      if (!ignoreStage) {
        if (F.stage === 'late') { if (!isLate(r)) return false; }
        else if (F.stage === 'expired') { if (!isExpired(r)) return false; }
        else if (F.stage !== 'all' && r.stage !== F.stage) return false;
      }
      if (F.type && r.partner_type !== F.type) return false;
      if (F.field && !r.fields.includes(F.field)) return false;
      if (F.channel && r.channel !== F.channel) return false;
      if (F.who === 'none' ? r.assignee_id != null : F.who && String(r.assignee_id) !== F.who) return false;
      if (q && ![r.name, r.company, r.phone, r.email, r.summary, r.memo, r.next_action, r.fields.join(' ')].join(' ').toLowerCase().includes(q) &&
        !(qd.length >= 4 && digits(r.phone).includes(qd))) return false;
      return true;
    });
  }
  function inquiries(el) {
    const fs = [...new Set(FIELDS.concat(...S.rows.map(r => r.fields)))];
    const chs = [...new Set(S.rows.map(r => r.channel))].sort();
    el.innerHTML = `<div class="top"><h1>신청 관리</h1>
      <div class="seg" role="group" aria-label="보기 방식"><button data-view="list">목록</button><button data-view="board">단계별</button></div>
      ${can('admin') ? '<button class="btn btn--line" data-act="export">엑셀 내려받기</button>' : ''}
      ${can('manager') ? '<button class="btn btn--pri" data-act="add">문의 직접 등록</button>' : ''}</div>
      <div class="filters"><input type="search" id="fq" placeholder="이름, 회사, 연락처, 내용 검색" aria-label="검색" value="${esc(F.q)}">
        <select data-f="type" aria-label="파트너 구분">${opts(TYPES.map(t => [t[0], t[0][0] === 'D' ? t[0] + ' ' + t[1] : t[1]]), F.type, '파트너 구분 전체')}</select>
        <select data-f="field" aria-label="관심 분야">${opts(fs.map(x => [x, x]), F.field, '관심 분야 전체')}</select>
        <select data-f="who" aria-label="담당자">${opts([['none', '담당자 없음']].concat(staffOpts(null)), F.who, '담당자 전체')}</select>
        <select data-f="channel" aria-label="유입 채널">${opts(chs.map(c => [c, chName(c)]), F.channel, '유입 채널 전체')}</select>
        <button class="btn btn--line" data-act="clear">초기화</button></div>
      <div id="listBox"></div>`;
    $$('[data-view]', el).forEach(b => b.classList.toggle('is-on', b.dataset.view === F.view));
    $('#fq').addEventListener('input', e => { F.q = e.target.value; drawList(); });
    $$('[data-f]', el).forEach(s => s.addEventListener('change', () => { F[s.dataset.f] = s.value; drawList(); }));
    drawList();
  }
  function drawList() {
    const box = $('#listBox'); if (!box) return;
    const base = filtered(true);
    if (F.view === 'board') {
      box.innerHTML = '<div class="board">' + STEPS.concat(OUTS).map(([k, t]) => {
        const l = base.filter(r => r.stage === k);
        return `<section class="col" data-col="${k}"><h2>${t}<span class="num">${l.length}</span></h2>${l.slice(0, 60).map(r =>
          `<div class="mini" data-open="${r.id}"${can('manager') ? ' draggable="true"' : ''}><b role="button" tabindex="0">${esc(r.name)}</b>${r.grade ? ` <span class="tag" style="display:inline-block">${r.grade}</span>` : ''}
          <span>${esc(r.company || r.status)}</span><span>${esc(nameOf(r.assignee_id) || '담당자 없음')} · ${isLate(r) ? '<b class="is-late">회신 지연</b>' : dshort(r.created_at)}</span></div>`).join('')}</section>`;
      }).join('') + '</div>' + (can('manager') ? '<p class="count">카드를 끌어 다른 단계로 옮길 수 있습니다. 휴대폰에서는 카드를 눌러 단계를 바꾸십시오.</p>' : '');
      const bd = $('.board', box); bd.scrollLeft = F.bx || 0; bd.addEventListener('scroll', () => { F.bx = bd.scrollLeft; });
      return;
    }
    const n = k => base.filter(k === 'all' ? () => true : k === 'late' ? isLate : k === 'expired' ? isExpired : r => r.stage === k).length;
    const chips = [['all', '전체'], ['late', '회신 지연']].concat(STEPS, OUTS, [['expired', '보관 1년 지남']])
      .filter(([k]) => !['late', 'expired'].includes(k) || n(k) || F.stage === k);
    const list = filtered();
    box.innerHTML = `<div class="chips">${chips.map(([k, t]) => `<button data-stage="${k}" class="${F.stage === k ? 'is-on' : ''}" aria-pressed="${F.stage === k}">${t}<b class="num">${n(k)}</b></button>`).join('')}</div>
      ${F.stage === 'expired' ? '<p class="count">신청서에 안내한 개인정보 보관 기간(접수 후 1년)이 지난 신청입니다. 내용을 확인한 뒤 상세 화면에서 삭제해 주십시오.</p>' : `<p class="count">${list.length}건</p>`}
      ${list.length ? '<div class="rows">' + list.slice(0, 300).map(r => `<button class="row" data-open="${r.id}">
        <p><b>${esc(r.name)}</b> ${r.grade ? `<span class="tag">${r.grade}</span>` : ''}${sameCount(r) ? ' <span class="tag tag--off">재신청</span>' : ''}<span class="sub">${esc([r.company, r.summary || r.fields.join(', ')].filter(Boolean).join(' · '))}</span></p>
        <span>${stageTag(r)}</span>
        <span class="hide-s"><span class="sub" style="color:var(--text)">${esc(nameOf(r.assignee_id) || '담당자 없음')}</span><span class="sub">${esc(r.partner_type || '구분 전')}</span></span>
        <span class="hide-m hide-s"><span class="sub">${r.next_at || r.next_action ? esc((r.next_at ? dshort(r.next_at) + ' ' : '') + (r.next_action || '')) : ''}</span><span class="sub">${esc(chName(r.channel))}</span></span>
        <span class="side-t">${dshort(r.created_at)}</span></button>`).join('') + '</div>' : '<p class="none">조건에 맞는 신청이 없습니다.</p>'}
      ${list.length > 300 ? '<p class="count">최근 300건만 표시합니다. 검색이나 조건으로 좁혀 주십시오.</p>' : ''}`;
  }

  async function patch(id, data, quiet) {
    const j = await api('update', Object.assign({ id }, data));
    Object.assign(S.rows.find(r => r.id === id), j.set);
    if (!quiet) toast('저장했습니다');
    refresh();
  }

  /* 단계별 보기에서 끌어 옮기기 */
  let drag = null;
  document.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.mini'); if (c) { drag = Number(c.dataset.open); e.dataTransfer.setData('text/plain', drag); } });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.mini b')) { e.preventDefault(); e.target.click(); } });
  document.addEventListener('dragover', e => { const c = drag && e.target.closest('.col'); $$('.col').forEach(x => x.classList.toggle('is-over', x === c)); if (c) e.preventDefault(); });
  document.addEventListener('dragend', () => { drag = null; $$('.col').forEach(x => x.classList.remove('is-over')); });
  document.addEventListener('drop', async e => {
    const c = drag && e.target.closest('.col'); if (!c) return;
    e.preventDefault(); const id = drag; drag = null;
    if (S.rows.find(r => r.id === id).stage === c.dataset.col) return refresh();
    try { await patch(id, { stage: c.dataset.col }); } catch (x) { toast(msgOf(x), true); refresh(); }
  });

  /* ── 신청 상세 ── */
  const sheet = $('#sheet'); let cur = null, logType = 'call', acts = [];
  function openSheet(id) {
    cur = S.rows.find(r => r.id === id); if (!cur) return;
    logType = 'call'; acts = null;
    drawSheet(); if (!sheet.open) sheet.showModal();
    $('.sh__body', sheet).scrollTop = 0;
    loadActs();
  }
  async function loadActs() {
    const id = cur.id;
    try { const j = await api('activities?id=' + id); if (cur && cur.id === id) { acts = j.rows; drawActs(); } }
    catch (e) { const b = $('#tl'); if (b) b.innerHTML = `<li class="none">${esc(msgOf(e))}</li>`; }
  }
  function drawActs() {
    const N = { call: '통화', mail: '메일', message: '문자 · 카톡', note: '메모', stage: '단계 변경', assign: '담당자 변경', meeting: '미팅', system: '등록' };
    const b = $('#tl'); if (!b || !acts) return;
    b.innerHTML = acts.map(a => `<li><span>${N[a.type] || ''} · ${esc(a.user_name)} · ${full(a.created_at)}</span><p>${esc(a.body)}</p></li>`).join('') +
      `<li><span>${cur.kind === 'manual' ? '문의일' : '홈페이지 접수'} · ${full(cur.created_at)}</span></li>`;
  }
  function drawSheet() {
    const r = cur, ro = can('manager') ? '' : ' disabled', step = STEPS.findIndex(s => s[0] === r.stage);
    const mts = S.meetings.filter(m => m.inquiry_id === r.id).sort((a, b) => a.at < b.at ? 1 : -1);
    const same = can('manager') ? S.rows.filter(x => x.id !== r.id && digits(x.phone) === digits(r.phone)) : [];
    const tel = digits(r.phone), web = v => /^https?:\/\//.test(v || '');
    const top = $('.sh__body', sheet) ? $('.sh__body', sheet).scrollTop : 0;
    const draft = $('#logBody') ? $('#logBody').value : '';
    sheet.innerHTML = `<header class="sh__hd"><div><h2 id="shName">${esc(r.name)}</h2><p>${esc([r.company, r.status].filter(Boolean).join(' · '))}</p></div>
      ${can('manager') ? `<a class="btn btn--line btn--sm" href="tel:${esc(tel)}">전화</a>${r.email ? `<a class="btn btn--line btn--sm" href="mailto:${esc(r.email)}">메일</a>` : ''}` : ''}
      <button class="x" data-act="close" aria-label="닫기">&times;</button></header>
      <div class="sh__body">
      ${isLate(r) ? '<p class="err" style="margin-bottom:12px">접수한 지 24시간이 지났습니다. 회신한 뒤 아래에 통화나 메일 기록을 남겨 주십시오.</p>' : ''}
      <div class="steps" role="group" aria-label="진행 단계">${STEPS.map(([k, t], i) => `<button data-set="${k}" class="${i === step ? 'is-on' : i <= (step < 0 ? r.max_step : step) ? 'is-past' : ''}" aria-pressed="${i === step}"${ro}>${t}</button>`).join('')}</div>
      <div class="outs">${OUTS.map(([k, t]) => `<button data-set="${k}" class="${r.stage === k ? 'is-on' : ''}" aria-pressed="${r.stage === k}"${ro}>${t}</button>`).join('')}</div>
      <div class="grid">
        <label class="f"><span>담당자</span><select data-save="assignee_id"${ro}>${opts(staffOpts(r.assignee_id), r.assignee_id, '없음')}</select></label>
        <label class="f"><span>파트너 구분</span><select data-save="partner_type"${ro}>${opts(TYPES.map(t => [t[0], t[0][0] === 'D' ? t[0] + ' ' + t[1] : t[1]]), r.partner_type, '구분 전')}</select></label>
        <label class="f"><span>등급</span><select data-save="grade"${ro}>${opts([['A', 'A 바로 만날 분'], ['B', 'B 더 알아볼 분'], ['C', 'C 참고']], r.grade, '평가 전')}</select></label>
        <label class="f wide"><span>다음 할 일</span><input data-save="next_action" maxlength="200" value="${esc(r.next_action)}" placeholder="예) 회사 소개 자료 보내고 통화"${ro}></label>
        <label class="f"><span>기한</span><input type="datetime-local" data-save="next_at" value="${toLocal(r.next_at)}"${ro}></label>
      </div>
      <h3>신청 내용</h3>
      <dl class="info"><dt>연락처</dt><dd>${can('manager') ? `<a href="tel:${esc(tel)}">${esc(r.phone)}</a>` : esc(r.phone)}</dd>
        ${r.email ? `<dt>이메일</dt><dd>${can('manager') ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : esc(r.email)}</dd>` : ''}
        <dt>관심 분야</dt><dd>${esc(r.fields.join(', '))}</dd>
        <dt>유입 채널</dt><dd>${esc(chName(r.channel))}${r.utm_campaign ? ' · ' + esc(r.utm_campaign) : ''}${web(r.source) ? `<br><small>${esc(r.source)}</small>` : ''}</dd>
        ${same.length ? `<dt>같은 연락처</dt><dd>${same.slice(0, 5).map(x => `<button class="lnk" data-open="${x.id}">${dshort(x.created_at)} ${esc(x.name)} (${STAGE[x.stage]})</button>`).join('<br>')}</dd>` : ''}</dl>
      ${r.summary ? `<h3>경력 · 사업 요약</h3><p class="quote">${esc(r.summary)}</p>` : ''}
      <h3>담당자 메모</h3><textarea data-save="memo" rows="3" maxlength="4000" aria-label="담당자 메모" placeholder="이 분에 대해 계속 봐야 할 내용을 적어 두십시오."${ro}>${esc(r.memo)}</textarea>
      <div class="sec__hd" style="margin:26px 0 4px"><h2>미팅</h2>${ro ? '' : '<button class="btn btn--line btn--sm" data-act="mt-new">미팅 잡기</button>'}</div>
      ${mts.map(m => `<div class="mt"><div><b>${dt(m.at)}</b> <span class="tag ${m.status === 'done' ? 'tag--ok' : m.status === 'scheduled' ? '' : 'tag--off'}">${MT[m.status]}</span><p>${esc([m.place, m.attendees].filter(Boolean).join(' · '))}${m.result ? '\n' + esc(m.result) : ''}</p></div>${ro ? '' : `<button class="btn btn--line btn--sm" data-mt="${m.id}">${m.status === 'scheduled' ? '결과 입력' : '수정'}</button>`}</div>`).join('') || '<p class="none">잡힌 미팅이 없습니다.</p>'}
      <h3>상담 기록</h3>
      ${ro ? '' : `<div class="log"><div class="seg" role="group" aria-label="기록 종류">${[['call', '통화'], ['mail', '메일'], ['message', '문자 · 카톡'], ['note', '메모']].map(([k, t]) => `<button data-log="${k}" class="${k === logType ? 'is-on' : ''}" aria-pressed="${k === logType}">${t}</button>`).join('')}</div>
        <textarea id="logBody" rows="3" maxlength="2000" aria-label="상담 내용" placeholder="나눈 이야기와 약속한 내용을 적어 주십시오."></textarea>
        <div class="log__act"><small>${r.stage === 'new' ? '통화 · 메일 · 문자를 남기면 회신 완료로 바뀝니다.' : ''}</small><button class="btn btn--pri btn--sm" data-act="log">기록 남기기</button></div></div>`}
      <ul class="tl" id="tl"><li class="none">불러오는 중입니다…</li></ul>
      ${can('admin') ? '<p style="margin-top:28px"><button class="btn btn--bad btn--sm" data-act="del">이 신청 삭제</button></p>' : ''}</div>`;
    if ($('#logBody')) $('#logBody').value = draft;
    if (toastEl.classList.contains('is-on') && !modal.open) sheet.appendChild(toastEl);
    drawActs();
    $('.sh__body', sheet).scrollTop = top;
  }
  function closeSheet() { if (document.activeElement) document.activeElement.blur(); sheet.close(); } // blur로 쓰던 칸을 저장
  sheet.addEventListener('cancel', e => { if (e.target === sheet) { e.preventDefault(); closeSheet(); } });
  sheet.addEventListener('close', () => { if (!sheet.open) { document.body.appendChild(toastEl); sheet.innerHTML = ''; cur = null; } });
  sheet.addEventListener('mousedown', e => { if (e.target === sheet && e.clientX < sheet.getBoundingClientRect().left) closeSheet(); });
  sheet.addEventListener('change', async e => {
    const k = e.target.dataset.save; if (!k || !cur) return;
    const id = cur.id, v = k === 'next_at' ? fromLocal(e.target.value) : k === 'assignee_id' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value;
    try { await patch(id, { [k]: v }); if (cur && cur.id === id && k === 'assignee_id') loadActs(); } catch (x) { toast(msgOf(x), true); }
  });
  async function sheetClick(e) {
    const t = e.target.closest('button'); if (!t || !cur) return;
    const id = cur.id;
    try {
      if (t.dataset.set && t.dataset.set !== cur.stage) {
        const to = STEPS.findIndex(s => s[0] === t.dataset.set);
        if (to >= 0 && to < cur.max_step && !confirm(`'${STAGE[t.dataset.set]}'(으)로 되돌립니다. 이후 단계의 날짜 기록은 지워집니다.`)) return;
        await patch(id, { stage: t.dataset.set }); drawSheet(); loadActs();
      }
      else if (t.dataset.log) { logType = t.dataset.log; $$('[data-log]', sheet).forEach(b => { const on = b === t; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); }); }
      else if (t.dataset.mt) meetingForm(S.meetings.find(m => m.id === Number(t.dataset.mt)));
      else if (t.dataset.act === 'close') closeSheet();
      else if (t.dataset.act === 'mt-new') meetingForm(null);
      else if (t.dataset.act === 'log') {
        t.disabled = true;
        try {
          const j = await api('activities', { id, type: logType, body: $('#logBody').value });
          Object.assign(cur, j.set); $('#logBody').value = ''; drawSheet(); loadActs(); refresh(); toast('기록했습니다');
        } finally { t.disabled = false; }
      }
      else if (t.dataset.act === 'del') {
        if (!confirm(`${cur.name} 님의 신청과 상담 기록, 미팅을 모두 삭제합니다. 되돌릴 수 없습니다.`)) return;
        await api('update', { id, action: 'delete' });
        S.rows = S.rows.filter(r => r.id !== id); S.meetings = S.meetings.filter(m => m.inquiry_id !== id);
        sheet.close(); refresh(); toast('삭제했습니다');
      }
    } catch (x) { toast(msgOf(x), true); }
  }
  sheet.addEventListener('click', sheetClick);

  /* ── 작은 창 ── */
  const modal = $('#modal');
  function openModal(html, submit) {
    modal.innerHTML = html;
    $$('[data-x]', modal).forEach(b => b.addEventListener('click', () => modal.close()));
    const f = $('form', modal); if (f) onForm(f, submit);
    if (!modal.open) modal.showModal();
  }
  modal.addEventListener('close', () => { (sheet.open ? sheet : document.body).appendChild(toastEl); modal.innerHTML = ''; });
  const actRow = t => `<p class="err" role="alert"></p><div class="modal__act"><button type="button" class="btn btn--line" data-x>취소</button><button class="btn btn--pri">${t}</button></div>`;

  function meetingForm(m) {
    const inq = cur, soon = new Date(Date.now() + DAY); soon.setHours(14, 0, 0, 0);
    openModal(`<form novalidate><h2>${m ? '미팅 내용' : '미팅 잡기'}</h2>
      <div class="two"><label class="f"><span>일시 <em>필수</em></span><input type="datetime-local" name="at" value="${toLocal(m ? m.at : soon)}"></label>
      <label class="f"><span>상태</span><select name="status">${opts(Object.entries(MT), m ? (m.status === 'scheduled' && new Date(m.at) < Date.now() ? 'done' : m.status) : 'scheduled')}</select></label></div>
      <label class="f"><span>장소</span><input name="place" maxlength="100" value="${esc(m ? m.place : '강남 신논현 본사')}"></label>
      <label class="f"><span>참석자</span><input name="attendees" maxlength="100" value="${esc(m && m.attendees)}" placeholder="예) 김재동 회장님, 최시준 상무"></label>
      <label class="f"><span>결과</span><textarea name="result" rows="4" maxlength="2000" placeholder="논의한 내용과 다음 단계">${esc(m && m.result)}</textarea></label>${actRow('저장')}</form>`,
      async d => {
        const j = await api('meetings', Object.assign(d, { id: m && m.id, inquiry_id: inq.id, at: fromLocal(d.at) }));
        Object.assign(inq, j.set);
        S.meetings = (await api('meetings')).rows;
        modal.close(); if (cur) { drawSheet(); loadActs(); } refresh(); toast('저장했습니다');
      });
  }
  function addForm() {
    const ch = [['phone', '전화'], ['referral', '지인 소개'], ['event', '행사 · 설명회'], ['visit', '사무실 방문'], ['kakao', '카카오톡'], ['remember', '리멤버'], ['saramin', '사람인']];
    openModal(`<form novalidate><h2>문의 직접 등록</h2><p class="note">전화나 소개로 들어온 문의를 홈페이지 신청과 함께 관리합니다.</p>
      <div class="two"><label class="f"><span>성함 <em>필수</em></span><input name="name" maxlength="40"></label>
      <label class="f"><span>연락처 <em>필수</em></span><input name="phone" type="tel" maxlength="20"></label>
      <label class="f"><span>회사 · 상호</span><input name="company" maxlength="60"></label>
      <label class="f"><span>이메일</span><input name="email" type="email" maxlength="80"></label>
      <label class="f"><span>들어온 경로</span><select name="channel">${opts(ch)}</select></label>
      <label class="f"><span>현재 상황</span><select name="status">${opts(SITUATIONS.map(x => [x, x]))}</select></label></div>
      <div class="f"><span>관심 분야 <em>필수</em></span><div class="picks">${FIELDS.map(x => `<label class="chk"><input type="checkbox" name="fields" value="${esc(x)}"><span>${esc(x)}</span></label>`).join('')}</div></div>
      <label class="f"><span>문의한 날</span><input type="datetime-local" name="created_at" value="${toLocal(new Date())}"></label>
      <label class="f"><span>내용</span><textarea name="summary" rows="3" maxlength="1500"></textarea></label>${actRow('등록')}</form>`,
      async (d, f) => {
        d.fields = new FormData(f).getAll('fields'); d.created_at = fromLocal(d.created_at);
        const j = await api('inquiries', d);
        S.rows = (await api('inquiries')).rows; modal.close(); refresh(); openSheet(j.id); toast('등록했습니다');
      });
  }

  /* ── 미팅 ── */
  function meetings(el) {
    const byId = new Map(S.rows.map(r => [r.id, r]));
    const list = S.meetings.filter(m => byId.has(m.inquiry_id));
    const up = list.filter(m => m.status === 'scheduled').sort((a, b) => a.at < b.at ? -1 : 1);
    const old = list.filter(m => m.status !== 'scheduled').sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 100);
    const table = (rows, none, late) => rows.length ? `<div class="scroll"><table><thead><tr><th>일시</th><th>만나는 분</th><th>장소</th><th>참석자</th><th>담당자</th><th>상태</th></tr></thead><tbody>${rows.map(m => {
      const r = byId.get(m.inquiry_id), over = late && new Date(m.at) < Date.now();
      return `<tr><td class="num" style="white-space:nowrap">${dt(m.at)}</td><td><button class="lnk" data-open="${r.id}">${esc(r.name)}</button> ${esc(r.company)}</td><td>${esc(m.place)}</td><td>${esc(m.attendees)}</td><td>${esc(nameOf(r.assignee_id))}</td>
        <td><span class="tag ${over ? 'tag--late' : m.status === 'done' ? 'tag--ok' : m.status === 'scheduled' ? '' : 'tag--off'}">${over ? '결과 입력 필요' : MT[m.status]}</span></td></tr>`;
    }).join('')}</tbody></table></div>` : `<p class="none">${none}</p>`;
    el.innerHTML = `<div class="top"><h1>미팅</h1></div>
      <section class="sec"><div class="sec__hd"><h2>예정된 미팅</h2><span class="num">${up.length}건</span></div>${table(up, '예정된 미팅이 없습니다. 신청 상세 화면에서 미팅을 잡을 수 있습니다.', true)}</section>
      <section class="sec"><div class="sec__hd"><h2>지난 미팅</h2></div>${table(old, '아직 기록된 미팅이 없습니다.')}</section>`;
  }

  /* ── KPI ── */
  const hbars = (list, max, extra) => `<div class="hb">${list.map(([n, v], i) => `<span>${esc(n)}</span><div class="hb__t" title="${esc(n)} ${v}건"><i style="width:${max ? v / max * 100 : 0}%"></i></div><span class="hb__v">${v}${extra ? `<small>${extra(v, i)}</small>` : ''}</span>`).join('')}</div>`;
  function vbars(months, vals) {
    const max = Math.max(1, ...vals);
    return `<div class="vb">${vals.map((v, i) => `<div title="${months[i]} ${v}건">${v}<i style="height:${v / max * 112}px"></i></div>`).join('')}</div><div class="vbx">${months.map(m => `<span>${Number(m.slice(5))}월</span>`).join('')}</div>`;
  }
  function kpi(el) {
    const ms = periodMonths(F.period), k = calc(ms), rows = k.rows;
    const six = []; for (let i = 5; i >= 0; i--) { const n = new Date(); six.push(mkey(new Date(n.getFullYear(), n.getMonth() - i, 1))); }
    const dm = doneMeetings();
    const reach = STEPS.map(([key, t], i) => [t, i ? rows.filter(r => r.max_step >= i).length : rows.length]);
    reach[0][0] = '문의';
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
    const chs = {}; const C = c => chs[c] || (chs[c] = { v: 0, q: 0, m: 0, d: 0, cost: 0 });
    S.kpi.visits.forEach(v => { if (ms.includes(v.month)) C(v.channel).v += v.n; });
    S.kpi.costs.forEach(v => { if (ms.includes(v.month)) C(v.channel).cost += v.cost; });
    rows.forEach(r => { const c = C(r.channel); c.q++; if (r.max_step >= 3) c.m++; if (r.max_step >= 5) c.d++; });
    const cl = Object.entries(chs).sort((a, b) => b[1].q - a[1].q || b[1].v - a[1].v);
    const fc = {}; rows.forEach(r => r.fields.forEach(f => { fc[f] = (fc[f] || 0) + 1; }));
    const fl = Object.entries(fc).sort((a, b) => b[1] - a[1]);
    const who = [...new Set(rows.map(r => r.assignee_id))].map(id => {
      const l = rows.filter(r => r.assignee_id === id), rs = response(l);
      return [id == null ? '담당자 없음' : nameOf(id) || '삭제된 계정', l.length, rs, l.filter(r => r.max_step >= 3).length, l.filter(r => r.max_step >= 5).length];
    }).sort((a, b) => b[1] - a[1]);
    el.innerHTML = `<div class="top"><h1>KPI</h1>
      <select id="period" aria-label="기간">${opts([['this', '이번 달'], ['last', '지난달'], ['q', '최근 3개월'], ['year', '올해']], F.period)}</select>
      ${can('admin') ? '<button class="btn btn--line" data-act="cost">집행 비용 입력</button><button class="btn btn--line" data-act="targets">월 목표 바꾸기</button>' : ''}</div>
      ${goalsHtml(k, ms.length, true)}
      <div class="cols">
      <section class="sec"><div class="sec__hd"><h2>문의가 어디까지 이어졌나</h2></div>${rows.length ? hbars(reach, rows.length, (v, i) => i ? '앞 단계의 ' + pct(v, reach[i - 1][1]) : '') : '<p class="none">이 기간에 들어온 문의가 없습니다.</p>'}
        <p class="sec__note">이 기간에 들어온 문의가 지금까지 도달한 가장 앞 단계 기준입니다.${k.response.avg != null ? ` 첫 회신까지 평균 ${k.response.avg.toFixed(1)}시간(주말 제외) 걸렸습니다.` : ''}</p></section>
      <section class="sec"><div class="sec__hd"><h2>관심 분야별 문의</h2></div>${fl.length ? hbars(fl, fl[0][1]) : '<p class="none">이 기간에 들어온 문의가 없습니다.</p>'}${fl.length ? '<p class="sec__note">한 분이 여러 분야를 고를 수 있어 합계가 문의 수보다 많을 수 있습니다.</p>' : ''}</section>
      <section class="sec"><div class="sec__hd"><h2>월별 문의, 최근 6개월</h2></div>${vbars(six, six.map(m => S.rows.filter(r => mkey(r.created_at) === m).length))}</section>
      <section class="sec"><div class="sec__hd"><h2>월별 완료 미팅, 최근 6개월</h2></div>${vbars(six, six.map(m => dm.filter(x => mkey(x.at) === m).length))}</section></div>
      <section class="sec"><div class="sec__hd"><h2>유입 채널별 성과</h2></div>${cl.length ? `<div class="scroll"><table><thead><tr><th>채널</th><th class="r">방문</th><th class="r">문의</th><th class="r">방문 대비 문의</th><th class="r">미팅</th><th class="r">계약</th><th class="r">집행 비용</th><th class="r">문의 1건당</th><th class="r">미팅 1건당</th></tr></thead><tbody>${cl.map(([c, x]) => `<tr><td>${esc(chName(c))}</td><td class="r">${x.v}</td><td class="r">${x.q}</td><td class="r">${x.v >= x.q ? pct(x.q, x.v) : '–'}</td><td class="r">${x.m}</td><td class="r">${x.d}</td><td class="r">${x.cost ? won(x.cost) : '–'}</td><td class="r">${x.cost && x.q ? won(x.cost / x.q) : '–'}</td><td class="r">${x.cost && x.m ? won(x.cost / x.m) : '–'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="none">이 기간의 방문과 문의가 없습니다.</p>'}
        <p class="sec__note">방문 수는 2026년 12월 23일부터 집계했습니다. 광고 주소 끝에 ?utm_source=채널이름 을 붙이면 채널별로 나뉘어 잡힙니다.</p></section>
      <section class="sec"><div class="sec__hd"><h2>담당자별 현황</h2></div>${who.length ? `<div class="scroll"><table><thead><tr><th>담당자</th><th class="r">맡은 문의</th><th class="r">24시간 내 회신</th><th class="r">평균 첫 회신</th><th class="r">미팅</th><th class="r">계약</th></tr></thead><tbody>${who.map(w => `<tr><td>${esc(w[0])}</td><td class="r">${w[1]}</td><td class="r">${w[2].rate == null ? '–' : Math.round(w[2].rate) + '%'}</td><td class="r">${w[2].avg == null ? '–' : w[2].avg.toFixed(1) + '시간'}</td><td class="r">${w[3]}</td><td class="r">${w[4]}</td></tr>`).join('')}</tbody></table></div>` : '<p class="none">이 기간에 들어온 문의가 없습니다.</p>'}</section>`;
    $('#period').addEventListener('change', e => { F.period = e.target.value; refresh(); $('#period').focus(); });
  }
  function targetsForm() {
    const t = S.kpi.targets, L = [['visits', '방문 (회)'], ['inquiries', '문의 (건)'], ['meetings', '완료한 미팅 (건)'], ['qualified', '유효 후보 (명)'], ['contracts', '계약 (건)'], ['response', '24시간 내 회신 (%)']];
    openModal(`<form novalidate><h2>월 목표</h2><p class="note">여러 달을 함께 볼 때는 달 수만큼 곱해서 보여줍니다. 유효 후보는 '조건 협의' 단계까지 간 분입니다.</p>
      <div class="two">${L.map(([k, n]) => `<label class="f"><span>${n}</span><input type="number" min="0" name="${k}" value="${t[k]}"></label>`).join('')}</div>${actRow('저장')}</form>`,
      async d => { if (Object.values(d).some(v => v === '')) throw new Error('NUMBER_INVALID'); await api('kpi', { action: 'targets', targets: d }); S.kpi = await api('kpi'); modal.close(); refresh(); toast('저장했습니다'); });
  }
  function costForm() {
    const known = [...new Set(['naver_pl', 'google', 'kakao', 'instagram', 'facebook', 'youtube', 'band', 'remember', 'saramin', 'event', 'referral'].concat(S.rows.map(r => r.channel), S.kpi.visits.map(v => v.channel)))].filter(c => c !== 'direct');
    openModal(`<form novalidate><h2>집행 비용 입력</h2><p class="note">같은 달, 같은 채널에 다시 넣으면 새 금액으로 바뀝니다. 0을 넣으면 지워집니다.</p>
      <div class="two"><label class="f"><span>달</span><input type="month" name="month" value="${mkey(new Date())}"></label>
      <label class="f"><span>채널</span><select name="channel">${opts(known.map(c => [c, chName(c)]))}</select></label></div>
      <label class="f"><span>금액 (원)</span><input name="cost" inputmode="numeric" placeholder="예) 1,500,000"></label>${actRow('저장')}</form>`,
      async d => { d.cost = d.cost.replace(/[,\s원]/g, ''); if (d.cost === '') throw new Error('NUMBER_INVALID'); await api('kpi', Object.assign(d, { action: 'cost' })); S.kpi = await api('kpi'); modal.close(); refresh(); toast('저장했습니다'); });
  }

  /* ── 회원 관리 ── */
  async function members(el) {
    el.innerHTML = '<div class="top"><h1>회원 관리</h1></div><p class="none">불러오는 중입니다…</p>';
    let rows; try { rows = (await api('members')).rows; } catch (e) { el.lastChild.textContent = msgOf(e); return; }
    if (location.hash !== '#members') return;
    S.pending = rows.filter(u => u.status === 'pending').length; badge();
    const roles = [['viewer', '열람'], ['manager', '담당자']].concat(S.me.role === 'owner' ? [['admin', '관리자']] : []);
    const who = u => `<b>${esc(u.name)}</b> ${esc([u.dept, u.title].filter(Boolean).join(' '))}<br><small>${esc(u.login_id)}</small>`;
    const wait = rows.filter(u => u.status === 'pending'), act = rows.filter(u => u.status !== 'pending');
    const locked = u => u.id === S.me.id || (u.role === 'admin' && S.me.role !== 'owner');
    el.innerHTML = `<div class="top"><h1>회원 관리</h1></div>
      <section class="sec"><div class="sec__hd"><h2>승인 대기</h2><span class="num">${wait.length}명</span></div>${wait.length ? `<div class="scroll"><table><tbody>${wait.map(u => `<tr><td>${who(u)}</td><td>${esc(u.phone)}<br><small>${esc(u.email)}</small></td><td><small>${full(u.created_at)} 신청</small></td><td><div class="act"><select aria-label="권한" data-role-for="${u.id}">${opts(roles, 'manager')}</select><button class="btn btn--pri btn--sm" data-m="approve" data-id="${u.id}">승인</button><button class="btn btn--bad btn--sm" data-m="remove" data-id="${u.id}" data-ask="${esc(u.name)} 님의 가입 신청을 거절합니다. 신청 정보는 삭제됩니다.">거절</button></div></td></tr>`).join('')}</tbody></table></div>` : '<p class="none">승인을 기다리는 신청이 없습니다. 직원에게 이 주소를 알려 주고 가입 신청을 하도록 안내해 주십시오.</p>'}</section>
      <section class="sec"><div class="sec__hd"><h2>직원 계정</h2><span class="num">${act.length}명</span></div>${act.length ? `<div class="scroll"><table><thead><tr><th>이름</th><th>연락처</th><th>권한</th><th>마지막 로그인</th><th></th></tr></thead><tbody>${act.map(u => `<tr><td>${who(u)}</td><td>${esc(u.phone)}<br><small>${esc(u.email)}</small></td>
        <td>${u.status === 'suspended' ? '<span class="tag tag--off">정지됨</span>' : locked(u) ? ROLE[u.role] : `<select aria-label="${esc(u.name)} 권한" data-m="role" data-id="${u.id}" style="width:auto">${opts(roles, u.role)}</select>`}</td>
        <td><small>${u.last_login_at ? full(u.last_login_at) : '없음'}</small></td><td><div class="act">${locked(u) ? '' : u.status === 'active' ? `<button class="btn btn--line btn--sm" data-m="reset" data-id="${u.id}" data-ask="${esc(u.name)} 님의 비밀번호를 임시 비밀번호로 바꿉니다.">임시 비밀번호</button><button class="btn btn--bad btn--sm" data-m="suspend" data-id="${u.id}" data-ask="${esc(u.name)} 님의 계정을 정지합니다. 바로 로그아웃되고 다시 로그인할 수 없습니다.">정지</button>` : `<button class="btn btn--line btn--sm" data-m="approve" data-role="${u.role}" data-id="${u.id}">다시 사용</button><button class="btn btn--bad btn--sm" data-m="remove" data-id="${u.id}" data-ask="${esc(u.name)} 님의 계정을 삭제합니다. 맡고 있던 신청은 담당자 없음으로 바뀝니다.">삭제</button>`}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="none">아직 승인된 직원 계정이 없습니다.</p>'}</section>
      <section class="sec"><div class="sec__hd"><h2>권한별로 할 수 있는 일</h2></div><dl class="info"><dt>열람</dt><dd>신청과 KPI를 볼 수 있습니다. 연락처와 이메일은 일부가 가려집니다.</dd><dt>담당자</dt><dd>신청 내용을 고치고 상담 기록과 미팅을 남길 수 있습니다.</dd><dt>관리자</dt><dd>신청 삭제, 엑셀 내려받기, 목표와 비용 입력, 회원 승인까지 할 수 있습니다.</dd><dt>최고관리자</dt><dd>기존 공용 계정입니다. 관리자 권한을 주거나 거둘 수 있습니다.</dd></dl></section>`;
  }
  async function memberAct(t, role) {
    if (t.dataset.ask && !confirm(t.dataset.ask)) return;
    try {
      const j = await api('members', { id: Number(t.dataset.id), action: t.dataset.m, role });
      const m = await api('me'); S.staff = m.staff; S.pending = m.pending; badge();
      if (t.dataset.m === 'remove') S.rows.forEach(r => { if (r.assignee_id === Number(t.dataset.id)) r.assignee_id = null; });
      if (j.temp) openModal(`<div class="in"><h2>임시 비밀번호</h2><p class="temp">${esc(j.temp)}</p><p class="note">이 창을 닫으면 다시 볼 수 없습니다. 본인에게 직접 전달해 주십시오. 로그인하면 새 비밀번호로 바꾸게 됩니다.</p><div class="modal__act"><button class="btn btn--pri" data-x>확인</button></div></div>`);
      else toast('반영했습니다');
    } catch (e) { toast(msgOf(e), true); }
    refresh();
  }

  /* ── 활동 기록 ── */
  async function logs(el) {
    el.innerHTML = '<div class="top"><h1>활동 기록</h1></div><p class="none">불러오는 중입니다…</p>';
    try {
      const { rows } = await api('logs');
      if (location.hash !== '#logs') return;
      el.innerHTML = `<div class="top"><h1>활동 기록</h1></div><section class="sec">${rows.length ? `<div class="scroll"><table><thead><tr><th>일시</th><th>이름</th><th>한 일</th><th>내용</th></tr></thead><tbody>${rows.map(r => `<tr><td class="num" style="white-space:nowrap">${full(r.created_at)}</td><td>${esc(r.user_name || '–')}</td><td>${esc(r.action)}</td><td>${esc(r.detail)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="none">기록이 없습니다.</p>'}<p class="sec__note">로그인, 엑셀 내려받기, 삭제, 계정과 목표 변경을 최근 300건까지 보여줍니다.</p></section>`;
    } catch (e) { el.lastChild.textContent = msgOf(e); }
  }

  /* ── 내 정보 ── */
  function me(el) {
    const u = S.me;
    if (u.id === 0) {
      el.innerHTML = '<div class="top"><h1>내 정보</h1></div><section class="sec"><p>최고관리자 계정의 아이디와 비밀번호는 Cloudflare의 변수 ADMIN_ID와 ADMIN_PW에서 바꿉니다.</p><p class="sec__note">누가 무엇을 했는지 남기려면 직원마다 계정을 만들어 쓰시는 편이 좋습니다.</p></section>';
      return;
    }
    el.innerHTML = `<div class="top"><h1>${u.must_change ? '새 비밀번호를 정해 주십시오' : '내 정보'}</h1></div><div class="cols">
      <section class="sec"><form id="pwForm" class="f" style="gap:14px" novalidate><h2>비밀번호 바꾸기</h2>
        <label class="f"><span>${u.must_change ? '임시 비밀번호' : '현재 비밀번호'}</span><input type="password" name="current" autocomplete="current-password"></label>
        <label class="f"><span>새 비밀번호</span><input type="password" name="next" autocomplete="new-password"><small>영문과 숫자를 섞어 10자 이상</small></label>
        <label class="f"><span>새 비밀번호 확인</span><input type="password" name="next2" autocomplete="new-password"></label>
        <p class="err" role="alert"></p><button class="btn btn--pri">바꾸기</button></form></section>
      ${u.must_change ? '' : `<section class="sec"><form id="meForm" class="f" style="gap:14px" novalidate><h2>기본 정보</h2><p class="note">아이디 ${esc(u.login_id)} · 권한 ${ROLE[u.role]}</p>
        <div class="two"><label class="f"><span>이름</span><input name="name" maxlength="30" value="${esc(u.name)}"></label><label class="f"><span>연락처</span><input name="phone" maxlength="20" value="${esc(u.phone)}"></label>
        <label class="f"><span>부서</span><input name="dept" maxlength="30" value="${esc(u.dept)}"></label><label class="f"><span>직책</span><input name="title" maxlength="30" value="${esc(u.title)}"></label></div>
        <label class="f"><span>이메일</span><input name="email" maxlength="80" value="${esc(u.email)}"></label><p class="err" role="alert"></p><button class="btn btn--pri">저장</button></form></section>`}</div>`;
    onForm($('#pwForm'), async (d, f) => {
      if (d.next !== d.next2) throw new Error('PW_DIFF');
      await api('me', { action: 'password', current: d.current, next: d.next });
      f.reset(); toast('비밀번호를 바꿨습니다');
      if (S.me.must_change) { location.hash = '#home'; await start(); }
    });
    if ($('#meForm')) onForm($('#meForm'), async d => { await api('me', d); const j = await api('me'); S.me = j.user; S.staff = j.staff; $('#meName').textContent = S.me.name; toast('저장했습니다'); });
  }

  /* ── 누르기 공통 ── */
  document.addEventListener('click', async e => {
    const t = e.target.closest('button,.mini'); if (!t) return;
    if (t.dataset.open) return openSheet(Number(t.dataset.open));
    if (t.dataset.stage) { F.stage = t.dataset.stage; return drawList(); }
    if (t.dataset.view) { F.view = t.dataset.view; return refresh(); }
    if (t.dataset.m && t.tagName === 'BUTTON') { const s = $(`[data-role-for="${t.dataset.id}"]`); return memberAct(t, s && t.dataset.m === 'approve' ? s.value : t.dataset.role); }
    switch (t.dataset.act) {
      case 'reload': return reload();
      case 'add': return addForm();
      case 'targets': return targetsForm();
      case 'cost': return costForm();
      case 'clear': Object.assign(F, { q: '', stage: 'all', type: '', field: '', who: '', channel: '' }); return refresh();
      case 'export': {
        const ids = (F.view === 'board' ? filtered(true) : filtered()).map(r => r.id);
        if (!ids.length) return toast('내려받을 신청이 없습니다', true);
        try {
          const a = document.createElement('a'); a.href = URL.createObjectURL(await api('export', { ids }));
          a.download = `HMK파트너신청_${toLocal(new Date()).slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        } catch (x) { toast(msgOf(x), true); }
      }
    }
  });
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.m === 'role') memberAct(e.target, e.target.value); });

  start();
})();
