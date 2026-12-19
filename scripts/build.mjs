// Writes dist/: the home page plus one pre-rendered HTML file per page (dist/<key>/index.html),
// so every page has its own address, title and description that search engines can read without JavaScript.
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { PAGES, COUNTRIES, pageHTML, postHTML } = createRequire(import.meta.url)('../pages.js');
const SITE = (process.env.URL || '').replace(/\/$/, ''); // Netlify sets URL to the site's primary address
const NOINDEX = new Set(['login', 'signup', 'find-account', 'password-reset', 'mypage', 'admin']);
const OG_IMAGE = 'https://images.unsplash.com/photo-1532712938310-34cb3982ef74?auto=format&fit=crop&w=1200&h=630&q=80';
// Backend address. A Netlify build without it fails, so the live site never ships forms that go nowhere.
assert(process.env.API_URL || !process.env.NETLIFY, 'API_URL is not set');
const API_URL = (process.env.API_URL || 'http://localhost:8080').replace(/\/$/, '');
// Without our own domain, Netlify passes /api/* on to the backend so the browser sees one site and keeps the login.
const API_PROXY = process.env.API_PROXY === 'true';
const redirects = API_PROXY ? [`/api/* ${API_URL}/:splat 200!`] : [];
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const src = readFileSync('index.html', 'utf8');
const homeTitle = src.match(/<title>([^<]*)<\/title>/)[1];
const homeDesc = src.match(/<meta name="description" content="([^"]*)"/)[1];

function swap(html, from, to) {
  assert(typeof from === 'string' ? html.includes(from) : from.test(html), `index.html is missing: ${from}`);
  return html.replace(from, () => to); // a function, so "$" in the text is kept as is
}

function render(path, title, desc, body, { noindex, image = OG_IMAGE, article } = {}) {
  let html = src;
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${attr(title)}</title>`);
  html = swap(html, /<meta name="description" content="[^"]*"/, `<meta name="description" content="${attr(desc)}"`);
  html = swap(html, '</head>', [
    `<link rel="canonical" href="${SITE}${path}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="ko_KR" />`,
    `<meta property="og:site_name" content="이화국제결혼" />`,
    `<meta property="og:title" content="${attr(title)}" />`,
    `<meta property="og:description" content="${attr(desc)}" />`,
    `<meta property="og:url" content="${SITE}${path}" />`,
    `<meta property="og:image" content="${attr(image)}" />`,
    article ? `<script type="application/ld+json">${JSON.stringify(article).replace(/</g, '\\u003c')}</script>` : '',
    noindex ? '<meta name="robots" content="noindex" />' : '',
    '</head>',
  ].filter(Boolean).join('\n'));
  if (body) {
    // Subpages carry only their own content, not a hidden copy of the home page.
    html = swap(html, /<main id="home">[\s\S]*?<\/main>\s*<main id="sub" hidden><\/main>/,
      `<main id="home" hidden></main>\n\n  <main id="sub">${body}</main>`);
  }
  return html;
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
writeFileSync('dist/index.html', render('/', homeTitle, homeDesc));
copyFileSync('pages.js', 'dist/pages.js');
writeFileSync('dist/app.js', readFileSync('app.js', 'utf8')
  .replace('__API_URL__', API_PROXY ? '/api' : API_URL)
  .replace('__TURNSTILE_SITE_KEY__', process.env.TURNSTILE_SITE_KEY || ''));

// FIREBASE_CONFIG: the web app config as JSON (Firebase console > Project settings). Unset = A/B test off.
const firebaseConfig = JSON.stringify(JSON.parse(process.env.FIREBASE_CONFIG || '{}')).replace(/</g, '\\u003c');
writeFileSync('dist/ab.js', readFileSync('ab.js', 'utf8').replace('__FIREBASE_CONFIG__', () => firebaseConfig));
copyFileSync('community.js', 'dist/community.js');
copyFileSync('admin.js', 'dist/admin.js');

// ---- Posts from the backend: one page each, so search engines can read them ----
async function get(path) {
  const res = await fetch(API_URL + path);
  assert(res.ok, `${path} answered ${res.status}`);
  return res.json();
}
async function getAll(path) {
  const items = [];
  for (let page = 0, more = true; more; page++) {
    const res = await get(`${path}${path.includes('?') ? '&' : '?'}size=100&page=${page}`);
    items.push(...res.data);
    more = res.pageInfo.hasNext;
  }
  return items;
}
const day = iso => new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });
const posts = []; // { path, lastmod } for the sitemap

function writePost(dir, parent, post, view) {
  assert(!/[/\\]|^\.+$/.test(post.slug), `bad slug: ${post.slug}`);
  const path = `/${dir}/${encodeURIComponent(post.slug)}/`;
  const lastmod = post.updatedAt > post.publishedAt ? post.updatedAt : post.publishedAt;
  const article = {
    '@context': 'https://schema.org', '@type': 'Article', headline: post.title, description: post.metaDescription,
    datePublished: post.publishedAt, dateModified: lastmod, image: post.ogImage || undefined,
    mainEntityOfPage: SITE + path, publisher: { '@type': 'Organization', name: '이화국제결혼' },
  };
  mkdirSync(`dist/${dir}/${post.slug}`, { recursive: true });
  writeFileSync(`dist/${dir}/${post.slug}/index.html`, render(path, `${post.metaTitle} | 이화국제결혼`, post.metaDescription,
    postHTML({ parent, title: post.title, date: day(post.publishedAt), html: post.content, ...view }),
    { image: post.ogImage || undefined, article }));
  posts.push({ path, lastmod });
  return path;
}

async function buildPosts() {
  const list = (key, type) => PAGES[key].sections.find(s => s.type === type).items;
  for (const { slug } of await getAll('/showcases')) {
    const { data } = await get(`/showcases/${encodeURIComponent(slug)}`);
    const [dir, parent] = data.type === 'CASE' ? ['cases', 'story'] : ['couples', 'couples'];
    const href = writePost(dir, parent, data, { lead: data.summary, images: data.images });
    const tags = [data.visaType, data.country !== 'UNDECIDED' && COUNTRIES[data.country]].filter(Boolean);
    list(parent, 'showcases').push({ href, tags, title: data.title, summary: data.summary, result: data.result, image: data.images[0] });
  }
  for (const { slug, id } of (await getAll('/boards')).filter(b => b.slug)) {
    const { data } = await get(`/boards/slugs/${encodeURIComponent(slug)}`);
    const files = data.files.length ? `<div data-board-files="${id}"></div>` : '';
    if (data.type === 'NOTICE') {
      const href = writePost('notice', 'notice', data, { footer: files });
      list('notice', 'posts').push({ href, title: data.title, date: day(data.publishedAt) });
    } else {
      writePost('community', 'community', data, { footer: `${files}<div class="post-nav"><a class="btn btn-tertiary" href="/community/?post=${id}">댓글 ${data.comments.length}개 보기</a></div>` });
    }
  }
  redirects.push(...(await get('/redirects')).data.map(r => `${r.from} ${r.to} 301`));
}
try {
  await buildPosts();
} catch (err) {
  if (process.env.NETLIFY) throw err; // keep the previous deploy rather than publishing a site without posts
  console.warn(`Built without posts: ${err.cause?.code || err.message}`);
}

if (redirects.length) writeFileSync('dist/_redirects', redirects.map(r => r + '\n').join(''));

const keys = Object.keys(PAGES);
for (const key of keys) {
  const p = PAGES[key];
  const html = render(`/${key}/`, `${p.title} | 이화국제결혼`, p.lead, pageHTML(key), { noindex: NOINDEX.has(key) });
  assert(html.includes('<h1>') && !html.includes('id="home">'), `page ${key} did not render`);
  mkdirSync(`dist/${key}`, { recursive: true });
  writeFileSync(`dist/${key}/index.html`, html);
}

const listed = ['/', ...keys.filter(k => !NOINDEX.has(k)).map(k => `/${k}/`)];
writeFileSync('dist/sitemap.xml', [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...listed.map(path => `  <url><loc>${SITE}${path}</loc></url>`),
  ...posts.map(p => `  <url><loc>${SITE}${p.path}</loc><lastmod>${p.lastmod}</lastmod></url>`),
  '</urlset>',
  '',
].join('\n'));
writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\n${SITE ? `Sitemap: ${SITE}/sitemap.xml\n` : ''}`);

console.log(`Built ${keys.length + 1} pages and ${posts.length} posts into dist/ (${listed.length} in sitemap)${SITE ? ` for ${SITE}` : ' — set URL for absolute links'}`);
