// Admin screens. The address decides the view: ?tab=NAME, plus &id=ID (one item) or &new=1 (new post).
(() => {
  const { api, member, goLogin, onSubmit, date, STATUS, $ } = window.ehwa;
  const box = $('#admin');
  const params = new URLSearchParams(location.search);
  const get = key => params.get(key) || '';
  const tab = get('tab') || 'consults', id = parseInt(get('id'), 10);
  const TABS = { consults: '상담', showcases: '결혼스토리 · 커플', boards: '게시판', users: '회원', countries: '국가 현황판', logs: '기록' };
  const BOARDS = { NOTICE: '알림방', ARCHIVE: '자료실', STORY: '결혼이야기', LIFE: '사는 이야기', CONSULT: '상담게시판' };
  const SHOWCASES = { CASE: '결혼스토리', COUPLE: '성혼커플' };
  const USER_STATUS = { ACTIVE: '이용 중', SUSPENDED: '정지', WITHDRAWN: '탈퇴' };
  const ACTIONS = {
    CONSULT_READ: '상담 조회', CONSULT_UPDATE: '상담 수정', CONSULT_DELETE: '상담 삭제',
    SHOWCASE_CREATE: '결혼스토리 · 커플 등록', SHOWCASE_UPDATE: '결혼스토리 · 커플 수정', SHOWCASE_DELETE: '결혼스토리 · 커플 삭제',
    BOARD_READ: '상담 글 조회', BOARD_CREATE: '글 등록', BOARD_UPDATE: '글 수정', BOARD_DELETE: '글 삭제',
    COUNTRY_UPDATE: '국가 상태 변경', USER_READ: '회원 조회', USER_SUSPEND: '회원 정지', USER_ACTIVATE: '회원 정지 해제',
  };
  const country = c => (c === 'UNDECIDED' ? '미정' : COUNTRIES[c]);
  const time = iso => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
  const options = (map, selected) => Object.entries(map).map(([k, v]) => `<option value="${k}"${k === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const link = (query, label) => `<a href="?${esc(new URLSearchParams({ tab, ...query }))}">${esc(label)}</a>`;
  const input = (name, label, value, extra = '') => `<div class="field"><label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" value="${esc(value ?? '')}" ${extra} /></div>`;
  const submit = label => `<p class="join-msg" role="alert"></p><button class="btn btn-primary join-submit" type="submit">${label}</button>`;
  const show = html => {
    box.innerHTML = `<nav class="tabs" aria-label="관리자 메뉴">${Object.entries(TABS).map(([k, v]) => `<a class="btn ${k === tab ? 'btn-primary' : 'btn-tertiary'}" href="?tab=${k}">${v}</a>`).join('')}</nav>${html}`;
  };
  // Cells are HTML: escape text with esc() or use link().
  const table = (head, rows) => rows.length ? `<div class="doc-table-wrap"><table class="doc-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="prose">내역이 없습니다.</p>';
  const filters = (inner, extra = '') => `<form class="filters"><input type="hidden" name="tab" value="${tab}" />${inner}<button class="btn btn-tertiary" type="submit">찾기</button>${extra}</form>`;
  const select = (name, all, map) => `<select name="${name}" aria-label="${all}"><option value="">${all}</option>${options(map, get(name))}</select>`;
  const keyword = label => `<input name="keyword" placeholder="${label}" aria-label="${label}" value="${esc(get('keyword'))}" />`;

  // Loads one page of a list with the filters in the address.
  async function list(path, keys) {
    const query = new URLSearchParams({ size: 20, page: get('page') || 0 });
    keys.forEach(k => get(k) && query.set(k, get(k)));
    const { data, pageInfo: p } = await api('GET', `${path}?${query}`);
    const move = (n, label) => `<a class="btn btn-tertiary" href="?${esc(new URLSearchParams({ ...Object.fromEntries(params), tab, page: n }))}">${label}</a>`;
    return { data, pager: `<div class="filters">${p.hasPrevious ? move(p.page - 1, '이전') : ''}<span>전체 ${p.totalElements}건</span>${p.hasNext ? move(p.page + 1, '다음') : ''}</div>` };
  }
  function onDelete(path, text) {
    $('#delete').addEventListener('click', async () => {
      if (!confirm(text)) return;
      await api('DELETE', path).then(() => (location.href = '?tab=' + tab), err => alert(err.message));
    });
  }
  const DELETE = '<button class="btn btn-tertiary" id="delete" type="button">삭제</button>';

  /* ---- Consults ---- */
  async function consults() {
    if (!id) {
      const { data, pager } = await list('/admin/consults', ['status', 'country']);
      return show(filters(select('status', '모든 상태', STATUS) + select('country', '모든 국가', COUNTRIES))
        + table(['이름', '연락처', '희망 국가', '상태', '신청일'], data.map(c => [link({ id: c.id }, c.name), esc(c.phone), country(c.country), STATUS[c.status], time(c.createdAt)])) + pager);
    }
    const { data: c } = await api('GET', '/admin/consults/' + id);
    show(`<h2>${esc(c.name)} 님 상담</h2>
      ${table(['연락처', '희망 국가', '신청일'], [[`<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>`, country(c.country), time(c.createdAt)]])}
      <div class="post-body" style="white-space:pre-line">${esc(c.content)}</div>
      <form class="join-form form-narrow" id="form" novalidate>
        <div class="field"><label for="f-status">상태</label><select id="f-status" name="status">${options(STATUS, c.status)}</select></div>
        <div class="field"><label for="f-memo">메모 (관리자만 봅니다)</label><textarea id="f-memo" name="adminMemo" rows="5" maxlength="2000">${esc(c.adminMemo || '')}</textarea></div>
        ${submit('저장')}</form>${DELETE}`);
    onSubmit($('#form'), async data => { await api('PATCH', '/admin/consults/' + id, data); return '저장했습니다.'; });
    onDelete('/admin/consults/' + id, '상담 내역을 삭제하시겠습니까? 되돌릴 수 없습니다.');
  }

  /* ---- Posts: boards and showcases share one form ---- */
  const state = p => (!p.publishedAt ? '임시저장' : new Date(p.publishedAt) > new Date() ? `예약 ${time(p.publishedAt)}` : `공개 ${date(p.publishedAt)}`);
  const toSlug = title => title.normalize('NFC').toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').slice(0, 100).replace(/^-+|-+$/g, '');

  async function boards() {
    if (!id && !get('new')) {
      const { data, pager } = await list('/admin/boards', ['type', 'keyword']);
      return show(filters(select('type', '모든 게시판', BOARDS) + keyword('제목'), '<a class="btn btn-primary" href="?tab=boards&new=1">새 글</a>')
        + table(['제목', '게시판', '작성자', '댓글', '상태'], data.map(b => [link({ id: b.id }, b.title), BOARDS[b.type], esc(b.writer), b.commentCount, state(b)])) + pager);
    }
    const post = id ? (await api('GET', '/admin/boards/' + id)).data : { type: 'NOTICE', title: '', content: '', files: [], comments: [] };
    if (post.type === 'CONSULT') {
      show(`<h2>${esc(post.title)}</h2><p class="post-date">${esc(post.writer)} · <a href="?tab=users&id=${post.userId}">회원 정보</a></p><div class="post-body">${post.content}</div>${comments(post)}${DELETE}`);
    } else {
      const { CONSULT, ...writable } = BOARDS;
      show(postForm(post, `<div class="field"><label for="f-type">게시판</label><select id="f-type" name="type"${id ? ' disabled' : ''}>${options(writable, post.type)}</select></div>`, '첨부파일')
        + (['STORY', 'LIFE'].includes(post.type) && id ? comments(post) : '') + (id ? DELETE : ''));
      onPostSubmit(post, 'boards');
    }
    onComments();
    if (id) onDelete('/admin/boards/' + id, '글과 댓글을 삭제하시겠습니까? 되돌릴 수 없습니다.');
  }

  async function showcases() {
    if (!id && !get('new')) {
      const { data, pager } = await list('/admin/showcases', ['type', 'country']);
      return show(filters(select('type', '모든 종류', SHOWCASES) + select('country', '모든 국가', COUNTRIES), '<a class="btn btn-primary" href="?tab=showcases&new=1">새 글</a>')
        + table(['제목', '종류', '국가', '상태'], data.map(c => [link({ id: c.id }, c.title), SHOWCASES[c.type], country(c.country), state(c)])) + pager);
    }
    const post = id ? (await api('GET', '/admin/showcases/' + id)).data : { type: 'CASE', country: 'VIETNAM', title: '', content: '', files: [] };
    show(postForm(post, `<div class="fgrid">
        <div class="field"><label for="f-type">종류</label><select id="f-type" name="type"${id ? ' disabled' : ''}>${options(SHOWCASES, post.type)}</select></div>
        <div class="field"><label for="f-country">국가</label><select id="f-country" name="country">${options(COUNTRIES, post.country)}</select></div>
        ${input('visaType', '비자 종류 (선택)', post.visaType, 'maxlength="20" placeholder="F-6"')}${input('result', '결과 (선택)', post.result, 'maxlength="200"')}</div>
        <div class="field"><label for="f-summary">요약</label><textarea id="f-summary" name="summary" rows="2" required maxlength="500">${esc(post.summary || '')}</textarea></div>`, '사진 (첫 번째가 대표 사진)') + (id ? DELETE : ''));
    onPostSubmit(post, 'showcases');
    if (id) onDelete('/admin/showcases/' + id, '글과 사진을 삭제하시겠습니까? 되돌릴 수 없습니다.');
  }

  function postForm(post, fields, fileLabel) {
    const mode = !post.publishedAt ? (id ? 'draft' : 'now') : new Date(post.publishedAt) > new Date() ? 'reserve' : 'now';
    const local = post.publishedAt ? new Date(new Date(post.publishedAt) - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    return `<form class="join-form" id="form" novalidate style="gap:var(--s-lg)">
      ${fields}
      ${input('title', '제목', post.title, 'required maxlength="200"')}
      <div class="field"><label>본문</label>
        <div class="toolbar">${[['h2', '소제목'], ['p', '본문'], ['bold', '굵게'], ['list', '목록'], ['link', '링크'], ['image', '사진'], ['youtube', '유튜브']].map(([k, v]) => `<button type="button" data-cmd="${k}">${v}</button>`).join('')}</div>
        <div class="editor post-body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="본문">${post.content}</div></div>
      <div class="field"><label for="f-files">${fileLabel}</label><input id="f-files" type="file" multiple style="padding:9px" /><div id="files"></div></div>
      ${input('slug', '주소', post.slug, 'maxlength="100" placeholder="예: 베트남-f6-비자"')}
      <div class="fgrid">
        <div class="field"><label for="f-mode">공개</label><select id="f-mode">${options({ now: '바로 공개', reserve: '예약', draft: '임시저장' }, mode)}</select></div>
        <div class="field"><label for="f-at">예약 시각</label><input id="f-at" type="datetime-local" value="${local}" /></div></div>
      <details><summary>검색 결과에 보일 내용 (비우면 자동으로 채웁니다)</summary><div class="fgrid" style="margin-top:var(--s-md)">
        ${input('metaTitle', '검색 제목', post.metaTitle, 'maxlength="100"')}${input('metaDescription', '검색 설명', post.metaDescription, 'maxlength="200"')}
        ${input('ogImage', '공유 이미지 주소', post.ogImage, 'type="url" maxlength="500"')}</div></details>
      ${submit(id ? '저장' : '등록')}</form>`;
  }

  async function upload(file) {
    const form = new FormData();
    form.append('file', file);
    return (await api('POST', '/admin/files', form)).data;
  }

  function onPostSubmit(post, kind) {
    const form = $('#form'), editor = $('.editor', form), files = [...post.files];
    const say = text => ($('[role=alert]', form).textContent = text);
    let dirty = false;
    form.addEventListener('input', () => (dirty = true));
    addEventListener('beforeunload', e => dirty && e.preventDefault());

    // Address: suggested from the title until it is edited or the post has one
    const slug = $('#f-slug'), title = $('#f-title');
    const hasSlug = () => kind === 'showcases' || $('#f-type').value !== 'ARCHIVE';
    let suggest = !post.slug && !id;
    slug.addEventListener('input', () => (suggest = false));
    title.addEventListener('input', () => { if (suggest && hasSlug()) slug.value = toSlug(title.value); });

    // Files
    const drawFiles = () => {
      $('#files').innerHTML = files.map((f, i) => `<div class="file-row" data-i="${i}">${/\.(webp)$/.test(f.url) ? `<img src="${esc(f.url)}" alt="" />` : ''}<span>${esc(f.name)}</span>${i ? '<button type="button" data-do="up">위로</button>' : ''}<button type="button" data-do="remove">빼기</button></div>`).join('');
    };
    drawFiles();
    $('#files').addEventListener('click', e => {
      const row = e.target.closest('.file-row'), act = e.target.dataset.do;
      if (!act) return;
      const i = Number(row.dataset.i), [file] = files.splice(i, 1);
      if (act === 'up') files.splice(i - 1, 0, file);
      dirty = true;
      drawFiles();
    });
    $('#f-files').addEventListener('change', async e => {
      say('');
      try { for (const file of e.target.files) files.push(await upload(file)); } catch (err) { say(err.message); }
      e.target.value = '';
      drawFiles();
    });

    // Editor. Pasted text loses its formatting so posts keep the site's style.
    document.execCommand('defaultParagraphSeparator', false, 'p');
    editor.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    const insert = html => { editor.focus(); document.execCommand('insertHTML', false, html); };
    const commands = {
      h2: () => document.execCommand('formatBlock', false, 'h2'),
      p: () => document.execCommand('formatBlock', false, 'p'),
      bold: () => document.execCommand('bold'),
      list: () => document.execCommand('insertUnorderedList'),
      link: () => {
        const url = prompt('링크 주소 (예: https://… 또는 /cost-vn/)');
        if (url) document.execCommand('createLink', false, url);
      },
      image: () => {
        const range = getSelection().rangeCount && getSelection().getRangeAt(0);
        const picker = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
        picker.onchange = async () => {
          try {
            const file = await upload(picker.files[0]);
            if (range && editor.contains(range.startContainer)) { getSelection().removeAllRanges(); getSelection().addRange(range); }
            insert(`<img src="${esc(file.url)}" alt="${esc(title.value)}">`);
          } catch (err) { say(err.message); }
        };
        picker.click();
      },
      youtube: () => {
        const video = (prompt('유튜브 주소') || '').match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
        if (video) insert(`<iframe src="https://www.youtube.com/embed/${video[1]}" title="유튜브 영상" allowfullscreen></iframe><p><br></p>`);
      },
    };
    $('.toolbar', form).addEventListener('mousedown', e => e.preventDefault()); // keep the selection in the editor
    $('.toolbar', form).addEventListener('click', e => { const run = commands[e.target.dataset.cmd]; if (run) { if (!editor.contains(getSelection().anchorNode)) editor.focus(); run(); dirty = true; } });

    onSubmit(form, async data => {
      const mode = $('#f-mode').value, at = $('#f-at').value;
      if (!editor.textContent.trim() && !$('img, iframe', editor)) throw new Error('본문을 입력해 주세요.');
      if (kind === 'showcases' && !data.slug) throw new Error('주소를 입력해 주세요.');
      if (mode === 'reserve' && !(new Date(at) > new Date())) throw new Error('예약 시각을 지금 이후로 선택해 주세요.');
      const published = post.publishedAt && new Date(post.publishedAt) <= new Date();
      const body = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v || null])); // empty means "not set"
      Object.assign(body, {
        type: $('#f-type').value,
        content: editor.innerHTML,
        fileIds: files.map(f => f.id),
        publishedAt: mode === 'draft' ? null : mode === 'reserve' ? new Date(at).toISOString() : published ? post.publishedAt : new Date().toISOString(),
      });
      const saved = id || (await api('POST', '/admin/' + kind, body)).data.id;
      if (id) await api('PUT', `/admin/${kind}/${id}`, body);
      dirty = false;
      if (!id) location.replace(`?tab=${kind}&id=${saved}`);
      post.publishedAt = body.publishedAt;
      return mode === 'now' ? '저장했습니다. 사이트에는 몇 분 안에 반영됩니다.' : '저장했습니다.';
    });
  }

  /* ---- Comments ---- */
  const comments = post => `<section class="comments"><h3>${post.type === 'CONSULT' ? '답변' : '댓글'} ${post.comments.length}</h3>
    ${post.comments.map(c => `<div class="comment" data-id="${c.id}"><small><b>${esc(c.writer)}</b>${time(c.createdAt)}<button type="button">삭제</button></small><span>${esc(c.content)}</span></div>`).join('')}
    <form id="commentForm" novalidate><div class="field"><label for="cmText">${post.type === 'CONSULT' ? '답변' : '댓글'} 쓰기</label><textarea id="cmText" name="content" rows="4" required maxlength="2000"></textarea></div><p class="login-msg" role="alert" style="margin:0"></p><button class="btn btn-primary" type="submit">등록</button></form></section>`;
  function onComments() {
    onSubmit($('#commentForm'), async data => { await api('POST', `/auth/boards/${id}/comments`, data); location.reload(); });
    box.querySelectorAll('.comment button').forEach(b => b.addEventListener('click', async () => {
      if (confirm('삭제하시겠습니까?')) await api('DELETE', '/auth/comments/' + b.closest('.comment').dataset.id).then(() => location.reload(), err => alert(err.message));
    }));
  }

  /* ---- Users, countries, logs ---- */
  async function users() {
    if (!id) {
      const { data, pager } = await list('/admin/users', ['keyword', 'status']);
      return show(filters(keyword('아이디, 이름, 휴대폰 번호') + select('status', '모든 상태', USER_STATUS))
        + table(['아이디', '이름', '연락처', '국적', '상태', '가입일'], data.map(u => [link({ id: u.id }, u.loginId), esc(u.name), esc(u.phone), esc(nationName(u.nationality)), USER_STATUS[u.status], date(u.createdAt)])) + pager);
    }
    const { data: u } = await api('GET', '/admin/users/' + id);
    const next = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    show(`<h2>${esc(u.name)} (${esc(u.loginId)})</h2>
      ${table(['연락처', '이메일', '국적', '상태', '가입일'], [[esc(u.phone), esc(u.email), esc(nationName(u.nationality)), USER_STATUS[u.status], date(u.createdAt)]])}
      ${u.status === 'WITHDRAWN' || u.role === 'ADMIN' ? '' : `<button class="btn btn-tertiary" id="status">${next === 'ACTIVE' ? '정지 해제' : '이용 정지'}</button>`}`);
    $('#status')?.addEventListener('click', async () => {
      if (confirm(next === 'ACTIVE' ? '정지를 해제하시겠습니까?' : '이 회원의 이용을 정지하시겠습니까? 바로 로그아웃됩니다.')) await api('PATCH', `/admin/users/${id}/status`, { status: next }).then(() => location.reload(), err => alert(err.message));
    });
  }
  async function countries() {
    const { data } = await api('GET', '/countries?now=' + Date.now()); // the plain address is cached for a minute
    const text = on => (on ? '상담 가능' : '잠시 중단');
    show(`<p class="prose">끄면 홈 화면의 현황판에 "상담 잠시 중단"으로 보입니다. 홈 화면에는 1분 안에 반영됩니다.</p>
      <ul class="switches">${data.map(c => `<li><label><span class="flag">${flag(COUNTRY_FLAGS[c.country])}</span><span><b>${esc(c.name)}</b><small>${text(c.status === 'AVAILABLE')}</small></span><input type="checkbox" role="switch" value="${c.country}"${c.status === 'AVAILABLE' ? ' checked' : ''} /></label></li>`).join('')}</ul>`);
    box.querySelectorAll('.switches input').forEach(s => s.addEventListener('change', async () => {
      const label = $('small', s.closest('label'));
      s.disabled = true;
      try {
        await api('PATCH', '/admin/countries/' + s.value, { status: s.checked ? 'AVAILABLE' : 'PAUSED' });
      } catch (err) { s.checked = !s.checked; alert(err.message); }
      label.textContent = text(s.checked);
      s.disabled = false;
    }));
  }
  async function logs() {
    const { data, pager } = await list('/admin/logs', ['action', 'userId']);
    show(filters(select('action', '모든 행동', ACTIONS)) + table(['시각', '관리자', '행동', '대상 번호', 'IP'], data.map(l => [time(l.createdAt), esc(l.loginId), ACTIONS[l.action] || l.action, l.targetId, esc(l.ip)])) + pager);
  }

  const views = { consults, boards, showcases, users, countries, logs };
  if (!member.on) return goLogin();
  (views[tab] || consults)().catch(err => (err.status === 401 ? goLogin() : show(`<p class="prose">${esc(err.status === 403 ? '관리자만 볼 수 있습니다. 관리자라면 마이페이지에서 2단계 인증을 먼저 설정해 주세요.' : err.message)}</p>`)));
})();
