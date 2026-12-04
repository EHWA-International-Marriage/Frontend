// Community boards: list, read, write and comment. The address decides the view: ?board=TYPE, ?post=ID, ?write=TYPE, ?edit=ID
(() => {
  const { api, member, goLogin, onSubmit, fileList, date, $ } = window.ehwa;
  const BOARDS = { STORY: '결혼이야기', LIFE: '사는 이야기', CONSULT: '상담게시판', ARCHIVE: '자료실' };
  const MEMBERS_ONLY = ['CONSULT', 'ARCHIVE'];
  const WRITABLE = ['STORY', 'LIFE', 'CONSULT'];
  const box = $('#community');
  const params = new URLSearchParams(location.search);

  // Posts are written as plain text and stored as HTML.
  const toHtml = text => esc(text).replace(/\r?\n/g, '<br>');
  const toText = html => new DOMParser().parseFromString(html.replace(/\n/g, '').replace(/<br\s*\/?>|<\/(p|li|blockquote)>/gi, '\n'), 'text/html').body.textContent.trim();

  const tabs = current => `<nav class="tabs" aria-label="게시판">${Object.entries(BOARDS).map(([k, v]) =>
    `<a class="btn ${k === current ? 'btn-primary' : 'btn-tertiary'}" href="?board=${k}"${k === current ? ' aria-current="page"' : ''}>${v}</a>`).join('')}</nav>`;

  async function showList(type) {
    if (MEMBERS_ONLY.includes(type) && !member.on) {
      box.innerHTML = `${tabs(type)}<p class="prose">회원만 볼 수 있는 게시판입니다. <a href="/login/?next=${encodeURIComponent('/community/?board=' + type)}">로그인하기 →</a></p>`;
      return;
    }
    const page = Math.max(0, parseInt(params.get('page'), 10) || 0);
    const { data, pageInfo } = await api('GET', `${MEMBERS_ONLY.includes(type) ? '/auth' : ''}/boards?type=${type}&page=${page}`);
    const first = pageInfo.totalElements - page * pageInfo.size;
    box.innerHTML = `${tabs(type)}
      ${type === 'CONSULT' ? '<p class="sec-sub">상담 글은 작성하신 분과 관리자만 볼 수 있습니다.</p>' : ''}
      ${data.length ? `<ul class="notice-list">${data.map((b, i) => `<li><a class="board-row" href="?post=${b.id}"><span class="no">${String(first - i).padStart(2, '0')}</span><span class="t">${esc(b.title)}${b.commentCount ? ` [${b.commentCount}]` : ''}</span><span class="d">${esc(b.writer)} · ${date(b.publishedAt)}</span></a></li>`).join('')}</ul>` : EMPTY}
      <div class="post-nav">
        ${pageInfo.hasPrevious ? `<a class="btn btn-tertiary" href="?board=${type}&page=${page - 1}">이전</a>` : ''}
        ${pageInfo.hasNext ? `<a class="btn btn-tertiary" href="?board=${type}&page=${page + 1}">다음</a>` : ''}
        ${WRITABLE.includes(type) ? `<a class="btn btn-primary" href="?write=${type}">글쓰기</a>` : ''}
      </div>`;
  }

  async function getPost(id) {
    if (member.on) {
      try {
        return (await api('GET', '/auth/boards/' + id)).data;
      } catch (err) {
        if (err.status !== 401) throw err;
        member.on = false; // the login ended; open posts can still be read
      }
    }
    return (await api('GET', '/boards/' + id)).data;
  }

  async function showPost(id) {
    const post = await getPost(id);
    const canComment = WRITABLE.includes(post.type);
    box.innerHTML = `${tabs(post.type)}
      <h2 style="margin-top:var(--s-xxl)">${esc(post.title)}</h2>
      <p class="post-date">${esc(post.writer)} · ${date(post.publishedAt)}</p>
      <div class="post-body" style="margin-top:var(--s-xl)">${post.content}</div>
      ${fileList(post.files)}
      <div class="post-nav"><a class="btn btn-tertiary" href="?board=${post.type}">목록으로</a>
        ${post.mine && canComment ? `<a class="btn btn-tertiary" href="?edit=${post.id}">수정</a><button class="btn btn-tertiary" id="postDelete">삭제</button>` : ''}</div>
      ${canComment ? `<section class="comments"><h3>${post.type === 'CONSULT' ? '답변' : '댓글'} ${post.comments.length}</h3>
        ${post.comments.map(c => `<div class="comment" data-id="${c.id}"><small><b>${esc(c.writer)}</b>${date(c.createdAt)}${c.mine ? '<button data-do="edit">수정</button><button data-do="delete">삭제</button>' : ''}</small><span>${esc(c.content)}</span></div>`).join('')}
        ${member.on ? `<form id="commentForm" novalidate><div class="field"><label for="cmText">댓글 쓰기</label><textarea id="cmText" name="content" rows="3" required maxlength="2000"></textarea></div><p class="login-msg" role="alert" style="margin:0"></p><button class="btn btn-primary" type="submit">등록</button></form>`
          : `<p class="prose"><a href="/login/?next=${encodeURIComponent('/community/?post=' + post.id)}">로그인하고 댓글 쓰기 →</a></p>`}</section>` : ''}`;

    onSubmit($('#commentForm'), async data => {
      await api('POST', `/auth/boards/${post.id}/comments`, data);
      await showPost(id);
    });
    $('#postDelete')?.addEventListener('click', async () => {
      if (!confirm('글을 삭제하시겠습니까?')) return;
      await api('DELETE', '/auth/boards/' + post.id).then(() => (location.href = '?board=' + post.type), err => alert(err.message));
    });
    box.querySelectorAll('.comment button').forEach(button => button.addEventListener('click', async () => {
      const comment = button.closest('.comment'), path = '/auth/comments/' + comment.dataset.id;
      try {
        if (button.dataset.do === 'delete') {
          if (!confirm('댓글을 삭제하시겠습니까?')) return;
          await api('DELETE', path);
        } else {
          const content = prompt('댓글 수정', $('span', comment).textContent);
          if (!content?.trim()) return;
          await api('PUT', path, { content });
        }
        await showPost(id);
      } catch (err) { alert(err.message); }
    }));
  }

  async function showForm(type, id) {
    if (!member.on) return goLogin();
    const post = id ? await getPost(id) : { type, title: '', content: '' };
    box.innerHTML = `${tabs(post.type)}
      <form class="join-form" id="postForm" style="margin-top:var(--s-xl)" novalidate>
        <div class="field"><label for="ptTitle">제목</label><input id="ptTitle" name="title" required maxlength="200" value="${esc(post.title)}" /></div>
        <div class="field"><label for="ptText">내용</label><textarea id="ptText" name="content" rows="12" required maxlength="10000">${esc(toText(post.content))}</textarea>
          ${post.type === 'CONSULT' ? '<small>작성하신 분과 관리자만 볼 수 있습니다.</small>' : '<small>누구나 볼 수 있는 글입니다. 이름이나 연락처를 적지 마세요.</small>'}</div>
        <p class="join-msg" role="alert"></p>
        <button class="btn btn-primary join-submit" type="submit">${id ? '수정' : '등록'}</button>
      </form>`;
    onSubmit($('#postForm'), async data => {
      const body = { title: data.title, content: toHtml(data.content) };
      if (id) await api('PUT', '/auth/boards/' + id, body);
      else id = (await api('POST', '/auth/boards', { ...body, type: post.type })).data.id;
      location.href = '?post=' + id;
    });
  }

  const known = type => (BOARDS[type] ? type : 'STORY');
  const id = key => parseInt(params.get(key), 10);
  const view = id('post') ? showPost(id('post'))
    : id('edit') ? showForm(null, id('edit'))
    : WRITABLE.includes(params.get('write')) ? showForm(params.get('write'))
    : showList(known(params.get('board')));
  view.catch(err => (err.status === 401 ? goLogin() : (box.innerHTML = `${tabs()}<p class="prose">${esc(err.message)}</p>`)));
})();
