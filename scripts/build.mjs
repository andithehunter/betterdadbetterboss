// Static site builder for betterdadbetterboss.com
// No dependencies. Run: node scripts/build.mjs [--drafts]
//
// Reads approved day pages from content/days/*.md and writes the site to dist/.
// Only files with `status: approved` are published. With --drafts, files in
// content/drafts/ are included too (for local preview only, never deployed).

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist');
const WITH_DRAFTS = process.argv.includes('--drafts');
const site = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
const BUILD_DATE = new Date();

// ---------- helpers ----------
const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// minimal inline markdown: **bold**, *italic*
const inline = (s) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');

const paragraphs = (text) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${inline(p.replace(/\n/g, ' '))}</p>`)
    .join('\n');

// Spam protection without JavaScript: shown as "name [at] domain", every character as an HTML entity,
// no mailto link, so simple address harvesters find no address pattern in the source.
const protectEmail = (email = '') => {
  const [user, domain] = email.split('@');
  if (!domain) return esc(email);
  const ent = (t) => [...t].map((ch) => `&#${ch.codePointAt(0)};`).join('');
  return `<span class="email">${ent(user)} [at] ${ent(domain.replace(/\./g, ' . ')).replace(/&#32;&#46;&#32;/g, ' [dot] ')}</span>`;
};

const pad = (n) => String(n).padStart(3, '0');
const slug = (n) => `day-${pad(n)}`;
const dayUrl = (n) => `/days/${slug(n)}`;
const abs = (path) => site.url.replace(/\/$/, '') + path;

function write(rel, content) {
  const file = join(OUT, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

// ---------- parse day files ----------
const SECTION_KEYS = {
  quote: 'quote',
  interpretation: 'interpretation',
  message: 'message',
  'practicing questions': 'questions',
  questions: 'questions',
  exercise: 'exercise',
};

function parseDay(file) {
  const raw = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing front matter (--- ... ---)`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  const sections = {};
  let current = null;
  for (const line of m[2].split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) {
      current = SECTION_KEYS[h[1].toLowerCase()] || null;
      if (current) sections[current] = '';
      continue;
    }
    if (current) sections[current] += line + '\n';
  }
  for (const k of Object.keys(sections)) sections[k] = sections[k].trim();

  const day = Number(meta.day);
  const errors = [];
  if (!Number.isInteger(day) || day < 1 || day > 366) errors.push('day must be a number 1–366');
  for (const k of ['headline', 'author', 'phase', 'month', 'chapter', 'attribute'])
    if (!meta[k]) errors.push(`missing "${k}"`);
  for (const k of ['quote', 'interpretation', 'message', 'questions', 'exercise'])
    if (!sections[k]) errors.push(`missing section "${k}"`);
  if (errors.length) throw new Error(`${file}:\n  - ${errors.join('\n  - ')}`);

  const questions = sections.questions
    .split('\n')
    .map((q) => q.replace(/^\s*(→|->|[-*•])\s*/, '').trim())
    .filter(Boolean);

  const quote = sections.quote.replace(/^[“"„]+|[”"“]+$/g, '').trim();

  return {
    ...meta,
    day,
    status: (meta.status || '').toLowerCase(),
    published: meta.published || '',
    quote,
    interpretation: sections.interpretation,
    message: sections.message,
    questions,
    exercise: sections.exercise,
    file,
  };
}

function loadDays(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .map((f) => parseDay(join(dir, f)));
}

let days = loadDays(join(ROOT, 'content/days')).filter((d) => d.status === 'approved');
if (WITH_DRAFTS) days = days.concat(loadDays(join(ROOT, 'content/drafts')));
const seen = new Set();
for (const d of days) {
  if (seen.has(d.day)) throw new Error(`Day ${d.day} exists twice`);
  seen.add(d.day);
}
days.sort((a, b) => a.day - b.day);

// ---------- layout ----------
const FONT_PRELOAD = `<link rel="preload" href="/fonts/lato-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>`;

function layout({ title, description, path, body, bodyClass = '', ogTitle, ogType = 'website', extraHead = '' }) {
  const fullTitle = title ? `${title} · ${site.title}` : site.title;
  const desc = description || site.description;
  const url = abs(path);
  const linkedinLink = site.linkedin
    ? `<a href="${esc(site.linkedin)}" rel="me noopener">LinkedIn</a>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#000a14">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/img/cover-480.jpg">
<link rel="alternate" type="application/rss+xml" title="${esc(site.title)}" href="/feed.xml">
${FONT_PRELOAD}
<link rel="stylesheet" href="/style.css">
<meta property="og:site_name" content="${esc(site.title)}">
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${esc(ogTitle || fullTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${abs('/img/og-cover.jpg')}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Cover of the book Better Dad, Better Boss">
<meta name="twitter:card" content="summary_large_image">
${extraHead}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <a class="brand" href="/">Better Dad, <span>Better Boss</span></a>
  <nav aria-label="Main">
    <a href="/archive">Archive</a>
    <a href="/about">About</a>
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="footer-links">
    <a href="/archive">Archive</a>
    <a href="/about">About</a>
    <a href="/feed.xml">RSS</a>
    ${linkedinLink}
    <a href="/impressum">Impressum</a>
    <a href="/datenschutz">Datenschutz</a>
  </div>
  <p>© ${BUILD_DATE.getFullYear()} ${esc(site.curator)}. No cookies, no tracking.</p>
</footer>
</body>
</html>
`;
}

// ---------- pages ----------
function headerLine(d) {
  return `<p class="day-meta"><span>${esc(d.phase)} · ${esc(d.month)} · ${esc(d.chapter)}</span><span class="nw"><span class="sep">|</span> <span class="day-no">Day ${d.day}</span></span><span class="nw"><span class="sep">|</span> ${esc(d.attribute)}</span></p>`;
}

function dayPage(d, prev, next) {
  const url = abs(dayUrl(d.day));
  const share = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
  const description = `“${d.quote}” (${d.author}). Day ${d.day} of ${site.title}.`;
  const body = `
<article class="day">
  <header class="day-head">
    <div class="wrap">
      ${headerLine(d)}
      <h1>${inline(d.headline)}</h1>
      <figure class="quote">
        <blockquote><p>“${inline(d.quote)}”</p></blockquote>
        <figcaption>${esc(d.author)}</figcaption>
      </figure>
    </div>
  </header>
  <div class="day-body wrap">
    <section aria-labelledby="h-int">
      <h2 id="h-int">Interpretation</h2>
      ${paragraphs(d.interpretation)}
    </section>
    <section aria-labelledby="h-msg">
      <h2 id="h-msg">Message</h2>
      ${paragraphs(d.message)}
    </section>
    <section aria-labelledby="h-q">
      <h2 id="h-q">Practicing Questions</h2>
      <ul class="questions">
        ${d.questions.map((q) => `<li>${inline(q)}</li>`).join('\n        ')}
      </ul>
    </section>
    <section class="exercise" aria-labelledby="h-ex">
      <h2 id="h-ex">Exercise</h2>
      ${paragraphs(d.exercise)}
    </section>
    <div class="share">
      <a class="btn" href="${share}" target="_blank" rel="noopener">Share on LinkedIn</a>
    </div>
    <nav class="pager" aria-label="Day navigation">
      ${prev ? `<a class="prev" href="${dayUrl(prev.day)}" rel="prev"><span>← Day ${prev.day}</span>${esc(prev.headline)}</a>` : '<span></span>'}
      <a class="all" href="/archive">All days</a>
      ${next ? `<a class="next" href="${dayUrl(next.day)}" rel="next"><span>Day ${next.day} →</span>${esc(next.headline)}</a>` : '<span></span>'}
    </nav>
  </div>
</article>`;
  return layout({
    title: `Day ${d.day}: ${d.headline}`,
    ogTitle: `Day ${d.day}: ${d.headline}`,
    description,
    path: dayUrl(d.day),
    body,
    bodyClass: 'page-day',
    ogType: 'article',
    extraHead: d.published ? `<meta property="article:published_time" content="${esc(d.published)}">` : '',
  });
}

function homePage() {
  const latest = days[days.length - 1];
  const linkedinHint = site.linkedin
    ? `<a href="${esc(site.linkedin)}" rel="noopener">Follow on LinkedIn</a> to get each new page.`
    : `Follow along on LinkedIn to get each new page.`;
  const status = latest
    ? `<div class="latest">
        <p class="eyebrow">Latest page · Day ${latest.day}</p>
        <h2><a href="${dayUrl(latest.day)}">${inline(latest.headline)}</a></h2>
        <p class="latest-quote">“${inline(latest.quote)}”<br><span>${esc(latest.author)}</span></p>
        <p><a class="btn" href="${dayUrl(latest.day)}">Read today’s page</a> <a class="btn btn-ghost" href="/archive">All days</a></p>
      </div>`
    : `<div class="soon">
        <p class="eyebrow">Coming soon</p>
        <p>The first daily pages are on their way. ${linkedinHint}</p>
      </div>`;
  const body = `
<section class="hero">
  <img class="cover" src="/img/cover-800.jpg" srcset="/img/cover-480.jpg 480w, /img/cover-800.jpg 800w" sizes="(max-width: 600px) 78vw, 420px" width="800" height="1189" alt="Book cover: Better Dad, Better Boss. What fathers and leaders can learn from each other. Curated by Andreas Jäger.">
  <p class="tagline">${esc(site.tagline)}</p>
  ${status}
</section>`;
  return layout({ title: '', path: '/', body, bodyClass: 'page-home' });
}

function archivePage() {
  let list;
  if (!days.length) {
    list = `<p>No pages yet. The first daily pages are coming soon.</p>`;
  } else {
    const byMonth = [];
    for (const d of [...days].reverse()) {
      let g = byMonth.find((x) => x.month === d.month);
      if (!g) byMonth.push((g = { month: d.month, chapter: d.chapter, items: [] }));
      g.items.push(d);
    }
    list = byMonth
      .map(
        (g) => `<section class="month">
  <h2>${esc(g.month)} <span>${esc(g.chapter)}</span></h2>
  <ol class="day-list">
    ${g.items
      .map(
        (d) =>
          `<li><a href="${dayUrl(d.day)}"><span class="n">Day ${d.day}</span><span class="t">${inline(d.headline)}</span><span class="a">${esc(d.attribute)}</span></a></li>`,
      )
      .join('\n    ')}
  </ol>
</section>`,
      )
      .join('\n');
  }
  const body = `<div class="page wrap"><h1>Archive</h1>${list}</div>`;
  return layout({ title: 'Archive', path: '/archive', body, bodyClass: 'page-light' });
}

function staticPage(file, path, title, lang = 'en') {
  let html = readFileSync(join(ROOT, 'src', file), 'utf8');
  const im = site.imprint;
  const vars = {
    NAME: im.name,
    STREET: im.street,
    CITY: im.city,
    COUNTRY: im.country,
    EMAIL: im.email,
    CURATOR: site.curator,
    SITE_URL: site.url,
    DATE: BUILD_DATE.toISOString().slice(0, 10),
  };
  html = html.replace(/\{\{EMAIL\}\}/g, protectEmail(im.email));
  html = html.replace(/\{\{(\w+)\}\}/g, (_, k) => esc(vars[k] ?? ''));
  let out = layout({ title, path, body: `<div class="page wrap prose">${html}</div>`, bodyClass: 'page-light' });
  if (lang !== 'en') out = out.replace('<html lang="en">', `<html lang="${lang}">`);
  return out;
}

function rss() {
  const items = [...days]
    .reverse()
    .slice(0, 30)
    .map((d) => {
      const link = abs(dayUrl(d.day));
      const date = d.published ? new Date(d.published + 'T06:00:00+01:00') : BUILD_DATE;
      const html = `<p><em>“${esc(d.quote)}”</em> (${esc(d.author)})</p>${paragraphs(d.interpretation)}${paragraphs(d.message)}<ul>${d.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul><p><strong>Exercise:</strong> ${esc(d.exercise)}</p>`;
      return `<item>
  <title>${esc(`Day ${d.day}: ${d.headline}`)}</title>
  <link>${link}</link>
  <guid isPermaLink="true">${link}</guid>
  <pubDate>${date.toUTCString()}</pubDate>
  <description>${esc(html)}</description>
</item>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${esc(site.title)}</title>
  <link>${site.url}/</link>
  <atom:link href="${abs('/feed.xml')}" rel="self" type="application/rss+xml"/>
  <description>${esc(site.description)}</description>
  <language>en</language>
  <lastBuildDate>${BUILD_DATE.toUTCString()}</lastBuildDate>
${items}
</channel>
</rss>
`;
}

function sitemap() {
  const paths = ['/', '/archive', '/about', ...days.map((d) => dayUrl(d.day))];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${abs(p)}</loc></url>`).join('\n')}
</urlset>
`;
}

// ---------- build ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, 'static'), OUT, { recursive: true });

write('index.html', homePage());
days.forEach((d, i) => write(`days/${slug(d.day)}.html`, dayPage(d, days[i - 1], days[i + 1])));
write('archive.html', archivePage());
write('about.html', staticPage('about.html', '/about', 'About'));
write('impressum.html', staticPage('impressum.html', '/impressum', 'Impressum', 'de'));
write('datenschutz.html', staticPage('datenschutz.html', '/datenschutz', 'Datenschutz', 'de'));
write('404.html', staticPage('404.html', '/404', 'Page not found'));
write('feed.xml', rss());
write('sitemap.xml', sitemap());
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${abs('/sitemap.xml')}\n`);

console.log(`Built ${days.length} day page(s)${WITH_DRAFTS ? ' (drafts included, preview only)' : ''} → dist/`);
