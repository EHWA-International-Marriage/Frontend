// Backend API client, member features (login, sign-up, account recovery, my page) and consult requests.
(() => {
  const API = '__API_URL__';
  const TURNSTILE_SITE_KEY = '__TURNSTILE_SITE_KEY__';
  const OTP_REQUIRED = '인증 코드를 입력해주세요.';
  const STATUS = { RECEIVED: '접수', IN_PROGRESS: '상담 중', DONE: '완료' };
  const $ = (sel, root = document) => root.querySelector(sel);
  const date = iso => new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });

  /* ---- API ---- */
  async function send(method, path, body) {
    let res;
    try {
      res = await fetch(API + path, {
        method,
        credentials: 'include',
        headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {},
        body: body instanceof FormData ? body : body && JSON.stringify(body),
      });
    } catch {
      throw new Error('서버에 연결할 수 없습니다. 잠시 후 다시 시도하시거나 02-2269-3457로 전화해 주세요.');
    }
    return { status: res.status, ...(await res.json().catch(() => ({ error: !res.ok }))) };
  }

  // The login lasts 30 minutes; after that it is renewed once and the request is sent again.
  // Tabs take turns, because a renewal token works only once.
  async function api(method, path, body) {
    let res = await send(method, path, body);
    if (res.status === 401 && /^\/(auth|admin)\//.test(path)) {
      const retry = async () => {
        res = await send(method, path, body);
        if (res.status === 401 && (await send('POST', '/sessions/refresh')).status === 200) res = await send(method, path, body);
      };
      await (navigator.locks ? navigator.locks.request('session', retry) : retry());
    }
    if (res.error) {
      // Field errors arrive as "field: message, field: message"
      const message = (res.message || '잠시 후 다시 시도해 주세요.').replace(/(^|, )[a-zA-Z]+: /g, '$1');
      throw Object.assign(new Error(message), { status: res.status });
    }
    return res;
  }

  /* ---- Login state: only remembers that there was a login, so visitors never trigger member requests ---- */
  const member = {
    get on() { try { return localStorage.getItem('member') === '1'; } catch { return false; } },
    set on(v) { try { v ? localStorage.setItem('member', '1') : localStorage.removeItem('member'); } catch { /* private mode */ } },
  };
  const goLogin = () => { member.on = false; location.replace('/login/?next=' + encodeURIComponent(location.pathname + location.search)); };
  async function logout() {
    await api('DELETE', '/sessions').catch(() => {});
    member.on = false;
    location.href = '/';
  }
  if (member.on) {
    document.querySelectorAll('.pb-links, .drawer-group').forEach(box => {
      const login = $('a[href="/login/"]', box), signup = $('a[href="/signup/"]', box);
      if (!login || !signup) return;
      login.textContent = '마이페이지'; login.href = '/mypage/';
      signup.textContent = '로그아웃'; signup.href = '#';
      signup.addEventListener('click', e => { e.preventDefault(); logout(); });
    });
  }
  function nextPath() {
    const next = new URLSearchParams(location.search).get('next');
    if (!next) return '/';
    const url = new URL(next, location.origin);
    return url.origin === location.origin ? url.pathname + url.search : '/';
  }

  /* ---- Turnstile (only when a site key is set) ---- */
  const turnstileBox = $('[data-turnstile]');
  if (turnstileBox && TURNSTILE_SITE_KEY) {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.onload = () => window.turnstile.render(turnstileBox, { sitekey: TURNSTILE_SITE_KEY });
    document.head.append(s);
  }
  const turnstileToken = () => (window.turnstile ? window.turnstile.getResponse() : '');
  const resetTurnstile = () => window.turnstile && window.turnstile.reset(); // a token works only once

  // Korean numbers stay as they are; others become +84912345678
  const toPhone = (dial, number) => {
    const digits = number.replace(/\D/g, '');
    return dial === '82' || !digits ? number.trim() : `+${dial}${digits.replace(/^0+/, '')}`;
  };

  /* ---- Select boxes: with a mouse or keyboard, a list that stays right below the box and can be searched.
     Phones keep their own picker. Works for boxes added later, because it listens on the document. ---- */
  let picker;
  function closePicker(focus) {
    if (!picker) return;
    const { panel, select } = picker;
    picker = null;
    panel.remove();
    if (focus) select.focus();
  }
  function openPicker(select) {
    closePicker();
    const options = [...select.options], rect = select.getBoundingClientRect();
    const room = innerHeight - rect.bottom - 16;
    const panel = document.createElement('div');
    panel.className = 'picker';
    panel.style.cssText = `left:${rect.left + scrollX}px;top:${rect.bottom + scrollY + 6}px;min-width:${Math.max(rect.width, 160)}px;max-height:${Math.min(340, Math.max(room, 240))}px`;
    panel.innerHTML = `${options.length > 12 ? '<input type="search" placeholder="나라 이름이나 번호 검색" aria-label="검색" autocomplete="off" />' : ''}<div class="picker-list" role="listbox" tabindex="-1"></div>`;
    const search = panel.querySelector('input'), list = panel.querySelector('.picker-list');
    let shown = [], at = -1;
    const mark = i => {
      list.querySelector('.on')?.classList.remove('on');
      at = Math.max(0, Math.min(shown.length - 1, i));
      const el = list.querySelector(`[data-i="${at}"]`);
      if (!el) return;
      el.classList.add('on');
      // scroll only the list, never the page
      if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 6;
      else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 6;
    };
    const draw = () => {
      const word = (search?.value || '').trim().toLowerCase();
      shown = options.filter(o => !o.disabled && (!word || (o.value && o.text.toLowerCase().includes(word))));
      let group = null;
      list.innerHTML = shown.map((o, i) => {
        const label = !word && o.parentElement.label !== group ? (group = o.parentElement.label) : null;
        return `${label ? `<div class="picker-group">${esc(label)}</div>` : ''}<div class="picker-option" role="option" data-i="${i}" aria-selected="${o.selected}">${esc(o.text)}</div>`;
      }).join('') || '<div class="picker-group">찾는 나라가 없습니다</div>';
      mark(word ? 0 : Math.max(0, shown.findIndex(o => o.selected)));
    };
    const choose = i => {
      if (!shown[i]) return;
      const changed = select.selectedIndex !== shown[i].index;
      select.selectedIndex = shown[i].index;
      closePicker(true);
      if (changed) ['input', 'change'].forEach(type => select.dispatchEvent(new Event(type, { bubbles: true })));
    };
    panel.addEventListener('click', e => { const el = e.target.closest('.picker-option'); if (el) choose(Number(el.dataset.i)); });
    list.addEventListener('mousemove', e => { const el = e.target.closest('.picker-option'); if (el && Number(el.dataset.i) !== at) { list.querySelector('.on')?.classList.remove('on'); el.classList.add('on'); at = Number(el.dataset.i); } });
    panel.addEventListener('wheel', e => { e.preventDefault(); list.scrollTop += e.deltaY; }, { passive: false }); // the page stays still
    panel.addEventListener('keydown', e => {
      const move = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
      if (move) mark(at + move);
      else if (e.key === 'Enter' && !e.isComposing) choose(at);
      else if (e.key === 'Escape' || e.key === 'Tab') closePicker(true);
      else return;
      e.preventDefault();
    });
    search?.addEventListener('input', draw);
    document.body.append(panel);
    picker = { panel, select };
    draw();
    (search || list).focus({ preventScroll: true });
  }
  const mouse = matchMedia('(hover: hover) and (pointer: fine)');
  document.addEventListener('mousedown', e => {
    const select = e.target.closest?.('select');
    if (picker && !picker.panel.contains(e.target)) { const same = picker.select === select; closePicker(); if (same) return e.preventDefault(); }
    if (!select || select.disabled || e.button || !mouse.matches) return;
    e.preventDefault(); // the browser's own list
    openPicker(select);
  });
  document.addEventListener('keydown', e => {
    if (e.target.tagName !== 'SELECT' || !mouse.matches || !['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    openPicker(e.target);
  });
  addEventListener('resize', () => closePicker());

  /* ---- Forms ---- */
  // Checks the fields, sends, and shows the result. `submit` gets the form values and may return a success message.
  function onSubmit(form, submit) {
    if (!form) return;
    const msg = $('[role=alert]', form), button = $('[type=submit]', form);
    const say = (text, ok) => { msg.textContent = text || ''; msg.classList.toggle('ok', !!ok); };
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const bad = [...form.elements].find(el => el.willValidate && !el.checkValidity());
      if (bad) { say(`'${bad.labels[0].textContent.trim()}' 항목을 확인해 주세요.`); return bad.focus(); }
      const data = Object.fromEntries(new FormData(form));
      if ('dial' in data) { data.phone = toPhone(data.dial, data.phone); delete data.dial; }
      if ('passwordConfirm' in data && data.password !== data.passwordConfirm) return say('비밀번호와 비밀번호 확인이 다릅니다.');
      say('');
      button.disabled = true;
      try { say(await submit(data), true); } catch (err) { say(err.message); } finally { button.disabled = false; }
    });
  }

  onSubmit($('#loginForm'), async data => {
    try {
      await api('POST', '/sessions', data);
    } catch (err) {
      if (err.message === OTP_REQUIRED) { $('#otpField').hidden = false; $('#loginOtp').focus(); }
      throw err;
    }
    member.on = true;
    const { data: me } = await api('GET', '/auth/me');
    const next = nextPath();
    location.href = me.role !== 'ADMIN' ? next : !me.otpEnabled ? '/mypage/' : next === '/' ? '/admin/' : next;
  });

  const joinForm = $('#joinForm');
  if (joinForm) {
    const boxes = [...joinForm.querySelectorAll('.agree')], all = $('#agreeAll');
    all.addEventListener('change', () => boxes.forEach(c => (c.checked = all.checked)));
    boxes.forEach(c => c.addEventListener('change', () => (all.checked = boxes.every(b => b.checked))));
    const id = $('#mbId'), hint = $('#mbIdHint'), hintText = hint.textContent;
    id.addEventListener('change', async () => {
      hint.textContent = hintText;
      if (!id.checkValidity()) return;
      const res = await api('GET', '/users/login-id-availability?loginId=' + encodeURIComponent(id.value)).catch(() => null);
      if (res) hint.textContent = res.data.available ? '사용할 수 있는 아이디입니다.' : '이미 있는 아이디입니다.';
    });
    onSubmit(joinForm, async data => {
      const agreements = boxes.filter(c => c.checked).map(c => c.value);
      if (!agreements.includes('SERVICE') || !agreements.includes('PRIVACY')) throw new Error('필수 약관 두 가지에 동의해 주세요.');
      try {
        await api('POST', '/users', { ...data, agreements, turnstileToken: turnstileToken() });
      } finally { resetTurnstile(); }
      await api('POST', '/sessions', { loginId: data.loginId, password: data.password });
      member.on = true;
      location.href = '/mypage/';
    });
  }

  const SENT = '입력하신 정보와 맞는 회원이 있으면 가입하신 이메일로 안내를 보내 드립니다.';
  onSubmit($('#findIdForm'), async data => { await api('POST', '/login-id-reminders', data); return SENT; });
  onSubmit($('#findPwForm'), async data => { await api('POST', '/password-resets', data); return SENT; });

  const resetForm = $('#resetPwForm');
  if (resetForm) {
    const token = new URLSearchParams(location.hash.slice(1)).get('token') || '';
    history.replaceState(null, '', location.pathname); // keep the token out of the address bar and history
    onSubmit(resetForm, async data => {
      await api('PATCH', '/password-resets', { ...data, token });
      member.on = false;
      resetForm.reset();
      setTimeout(() => (location.href = '/login/'), 1500);
      return '비밀번호를 바꿨습니다. 로그인 화면으로 이동합니다.';
    });
  }

  /* ---- Consult ---- */
  const consultForm = $('#consultForm');
  onSubmit(consultForm, async data => {
    if (!data.privacyAgreed) throw new Error('개인정보 수집에 동의해 주세요.');
    try {
      await api('POST', '/consults', { ...data, privacyAgreed: true, turnstileToken: turnstileToken() });
    } finally { resetTurnstile(); }
    consultForm.hidden = true;
    $('#consultDone').hidden = false;
    showConsultStatus();
  });
  const table = (head, rows) => `<div class="doc-table-wrap"><table class="doc-table"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  async function showConsultStatus() {
    const box = $('#consultStatus');
    if (!box) return;
    try {
      const { data } = await api('GET', '/consults');
      box.innerHTML = data.length
        ? table(['신청인', '희망 국가', '상태', '신청일'], data.map(c => [c.name, c.country === 'UNDECIDED' ? '미정' : COUNTRIES[c.country], STATUS[c.status], date(c.createdAt)]))
        : '<p class="prose">아직 접수된 상담이 없습니다.</p>';
    } catch (err) { box.innerHTML = `<p class="prose">${esc(err.message)}</p>`; }
  }
  showConsultStatus();

  /* ---- Country board on the home page ---- */
  const countryRows = document.querySelectorAll('tr[data-country]');
  if (countryRows.length) api('GET', '/countries').then(({ data }) => countryRows.forEach(tr => {
    if (data.find(c => c.country === tr.dataset.country)?.status !== 'PAUSED') return;
    const status = $('.status', tr);
    status.classList.add('paused');
    status.lastChild.textContent = '상담 잠시 중단';
  })).catch(() => {}); // keep the default text

  /* ---- Attachments: document links open only for a few minutes, so they are fetched when the page is read ---- */
  const fileList = files => files.length ? `<div class="post-files">${files.map(f => `<a href="${esc(f.url)}" target="_blank" rel="noopener">📎 ${esc(f.name)}</a>`).join('')}</div>` : '';
  const filesBox = $('[data-board-files]');
  if (filesBox) api('GET', '/boards/' + filesBox.dataset.boardFiles).then(({ data }) => (filesBox.innerHTML = fileList(data.files))).catch(() => {});

  window.ehwa = { api, member, goLogin, onSubmit, fileList, date, STATUS, $ };

  /* ---- My page ---- */
  const mypage = $('#mypage');
  if (mypage) (member.on ? showMypage().catch(err => {
    if (err.status === 401) return goLogin();
    mypage.innerHTML = `<p class="prose">${esc(err.message)}</p>`;
  }) : goLogin());

  async function showMypage() {
    const { data: me } = await api('GET', '/auth/me');
    const { data: consults } = await api('GET', '/auth/consults');
    const field = (id, name, label, extra = '') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${name}" ${extra} /></div>`;
    const end = label => `<p class="login-msg" role="alert"></p><button class="btn btn-primary join-submit" type="submit">${label}</button>`;
    mypage.innerHTML = `
      ${me.role === 'ADMIN' && me.otpEnabled ? '<p><a class="btn btn-primary" href="/admin/">관리자 화면</a></p>' : ''}
      ${me.role === 'ADMIN' && !me.otpEnabled ? '<section class="my-sec" id="otpSec"><h2>관리자 2단계 인증</h2><p class="prose">관리자 기능을 쓰시려면 휴대폰 인증 앱(Google Authenticator 등)을 등록해 주세요.</p><p class="login-msg" role="alert"></p><button class="btn btn-primary" id="otpStart">등록 시작</button></section>' : ''}
      <section class="my-sec"><h2>내 상담</h2>${consults.length
        ? table(['희망 국가', '내용', '상태', '신청일'], consults.map(c => [c.country === 'UNDECIDED' ? '미정' : COUNTRIES[c.country], c.content, STATUS[c.status], date(c.createdAt)]))
        : '<p class="prose">신청하신 상담이 없습니다. <a href="/consult/">상담 신청하기 →</a></p>'}</section>
      <section class="my-sec"><h2>내 정보</h2><div class="form-pair">
        <form class="login-card" id="profileForm" novalidate><h3>정보 수정</h3>
          ${field('pfName', 'name', '이름', `required maxlength="50" autocomplete="name" value="${esc(me.name)}"`)}
          <div class="field">${phoneField('pfPhone', '휴대폰 번호').replace('placeholder="010-0000-0000"', `placeholder="${esc(me.phone)}"`)}</div>
          ${field('pfEmail', 'email', '이메일', `type="email" autocomplete="off" placeholder="${esc(me.email)}"`)}
          <div class="field"><label for="pfNation">국적</label><select id="pfNation" name="nationality" required>${nationOptions(me.nationality)}</select><small>휴대폰 번호와 이메일은 바꿀 때만 입력하세요.</small></div>
          ${end('저장')}</form>
        <form class="login-card" id="passwordForm" novalidate><h3>비밀번호 변경</h3>
          <input type="text" name="username" autocomplete="username" value="${esc(me.loginId)}" hidden />
          ${field('pwNow', 'currentPassword', '현재 비밀번호', 'type="password" autocomplete="current-password" required')}
          ${field('pwNew', 'password', '새 비밀번호', 'type="password" autocomplete="new-password" required minlength="6" maxlength="64"')}
          ${field('pwNew2', 'passwordConfirm', '새 비밀번호 확인', 'type="password" autocomplete="new-password" required')}
          ${end('변경하고 다시 로그인')}</form>
        <form class="login-card" id="withdrawForm" novalidate><h3>회원 탈퇴</h3>
          <p class="prose">탈퇴하시면 회원 정보가 바로 삭제되며 되돌릴 수 없습니다.</p>
          ${field('wdPw', 'password', '비밀번호', 'type="password" autocomplete="current-password" required')}
          ${end('탈퇴')}</form>
      </div></section>`;

    onSubmit($('#profileForm'), async data => {
      // Empty phone and email mean "keep"
      await api('PATCH', '/auth/me', Object.fromEntries(Object.entries(data).filter(([, v]) => v)));
      return '저장했습니다.';
    });
    onSubmit($('#passwordForm'), async data => {
      await api('PUT', '/auth/me/password', data);
      goLogin();
    });
    onSubmit($('#withdrawForm'), async data => {
      if (!confirm('정말 탈퇴하시겠습니까?')) return '';
      await api('DELETE', '/auth/me', data);
      member.on = false;
      location.href = '/';
    });
    const start = $('#otpStart');
    if (start) start.addEventListener('click', () => setupOtp().catch(err => ($('#otpSec [role=alert]').textContent = err.message)));
  }

  async function setupOtp() {
    const { data } = await api('POST', '/auth/otp');
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
      s.integrity = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k';
      s.crossOrigin = 'anonymous';
      s.onload = resolve;
      s.onerror = () => reject(new Error('QR 코드를 불러오지 못했습니다. 다시 시도해 주세요.'));
      document.head.append(s);
    });
    const qr = window.qrcode(0, 'M');
    qr.addData(data.uri);
    qr.make();
    $('#otpSec').innerHTML = `<h2>관리자 2단계 인증</h2>
      <form class="login-card" id="otpForm" novalidate>
        <p class="prose">인증 앱으로 QR 코드를 찍고, 앱에 나온 6자리 숫자를 입력해 주세요.</p>
        <div>${qr.createSvgTag({ cellSize: 4, margin: 8 })}</div>
        <p class="otp-key">직접 입력할 키: ${esc(data.secret)}</p>
        <div class="field"><label for="otpCode">인증 코드</label><input id="otpCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required /></div>
        <p class="login-msg" role="alert"></p><button class="btn btn-primary join-submit" type="submit">등록하고 다시 로그인</button>
      </form>`;
    onSubmit($('#otpForm'), async body => {
      await api('PUT', '/auth/otp', body);
      goLogin();
    });
  }
})();
