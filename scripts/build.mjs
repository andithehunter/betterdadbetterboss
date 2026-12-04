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
    <a href="/introduction">Introduction</a>
    <a href="/year">The Year</a>
    <a href="/contents">Contents</a>
    <a href="/search">Search</a>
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
      <a class="all" href="/year/${esc(String(d.month).toLowerCase())}#day-${d.day}">${esc(d.month)}</a>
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
  const target = latest ? dayUrl(latest.day) : '/introduction';
  const linkedinHint = site.linkedin
    ? `<a href="${esc(site.linkedin)}" rel="noopener">Follow on LinkedIn</a> to get each new page.`
    : `Follow along on LinkedIn to get each new page.`;
  const status = latest
    ? `<div class="latest">
        <p class="eyebrow">Today · Day ${latest.day}</p>
        <h2><a href="${dayUrl(latest.day)}">${inline(latest.headline)}</a></h2>
        <p class="latest-quote">“${inline(latest.quote)}”<br><span>${esc(latest.author)}</span></p>
        <p><a class="btn" href="${dayUrl(latest.day)}">Read today’s page</a> <a class="btn btn-ghost" href="/contents">All 365 days</a></p>
      </div>`
    : `<div class="soon">
        <p class="eyebrow">Starting 1 January 2027</p>
        <p>One page every day. ${linkedinHint}</p>
      </div>`;
  const body = `
<section class="hero">
  <a href="${target}" class="cover-link" aria-label="${latest ? `Open today’s page: Day ${latest.day}` : 'Read the introduction'}"><img class="cover" src="/img/cover-800.jpg" srcset="/img/cover-480.jpg 480w, /img/cover-800.jpg 800w" sizes="(max-width: 600px) 78vw, 420px" width="800" height="1189" alt="Book cover: Better Dad, Better Boss. What fathers and leaders can learn from each other. Curated by Andreas Jäger."></a>
  ${status}
</section>
<section class="band band-light">
  <div class="wrap-wide">
    <p class="eyebrow">Introduction</p>
    <h2 class="band-h">Before you start</h2>
    <div class="cards">${INTRO.map(
      (s, i) => `<a class="card" href="/introduction/${s.id}">${s.img ? `<img src="${imgSrc(s.img)}" alt="" width="600" height="720" loading="lazy">` : `<div class="card-wheel">${wheelSvg({ size: 300 })}</div>`}<span class="card-n">Chapter ${i + 1}</span><strong>${esc(s.title)}</strong><span>${esc(s.short)}</span></a>`,
    ).join('')}</div>
  </div>
</section>
<section class="band band-dark">
  <div class="wrap-wide split">
    <figure class="wheel-fig dark">${wheelSvg({ size: 480 })}</figure>
    <div>
      <p class="eyebrow">The year</p>
      <h2 class="band-h">From inside, to outside, and back within</h2>
      <p>Four phases and twelve monthly chapters. You start with yourself, learn to master yourself, lead and connect with others, and finally let go and pass it on.</p>
      <p><a class="btn" href="/year">Explore the year</a> <a class="btn btn-ghost" href="/contents">All 365 days</a></p>
    </div>
  </div>
</section>
<section class="band band-light">
  <div class="wrap-wide">
    <p class="eyebrow">Four phases</p>
    <h2 class="band-h">One year, built step by step</h2>
    ${phaseBoxes()}
  </div>
</section>
<section class="band band-dark">
  <div class="wrap">
    <p class="eyebrow">Search</p>
    <h2 class="band-h">Looking for a topic?</h2>
    <form class="search" action="/search" method="get" role="search">
      <label for="hq" class="sr">Topic</label>
      <input id="hq" name="q" type="search" placeholder="e.g. anger, joy, Trauer, sleep">
      <button class="btn" type="submit">Search</button>
    </form>
  </div>
</section>
<section class="band band-light">
  <div class="wrap">
    <p class="eyebrow">One page, three minutes</p>
    <h2 class="band-h">How a daily page works</h2>
    <ol class="anatomy">
      <li><strong>Quote</strong>A short, checked quote from a thinker, leader or artist.</li>
      <li><strong>Interpretation</strong>What it means for your work and your family.</li>
      <li><strong>Message</strong>A short scene from the office and from home.</li>
      <li><strong>Three questions</strong>To think about on the way to work or before you sleep.</li>
      <li><strong>Exercise</strong>One small thing to do today.</li>
    </ol>
  </div>
</section>
<section class="band band-dark curator">
  <div class="wrap">
    <p class="eyebrow">The curator</p>
    <p>${esc(site.curator)} has spent more than twenty years leading change in industrial companies. He is a husband and father, and he curated the pages he needed himself.</p>
    <p><a class="btn btn-ghost" href="/about">About the book and the curator</a></p>
  </div>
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
  const paths = ['/', '/introduction', '/introduction/why', '/introduction/learn', '/introduction/use', '/introduction/grow', '/introduction/ai', '/year', '/contents', '/search', '/archive', '/about', ...book.months.map((m) => monthUrl(m.month)), ...days.map((d) => dayUrl(d.day))];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${abs(p)}</loc></url>`).join('\n')}
</urlset>
`;
}

// ---------- book structure ----------
const book = JSON.parse(readFileSync(join(ROOT, 'data/structure.json'), 'utf8'));
const phaseTexts = JSON.parse(readFileSync(join(ROOT, 'data/phases.json'), 'utf8'));
const PHASES = [
  { n: 'I', name: 'Know Yourself', dir: 'Inside to inside', months: ['January', 'February', 'March'] },
  { n: 'II', name: 'Master Yourself', dir: 'Inside to outside', months: ['April', 'May', 'June'] },
  { n: 'III', name: 'Lead & Connect', dir: 'Outside to outside', months: ['July', 'August', 'September'] },
  { n: 'IV', name: 'Release & Pass On', dir: 'Outside to inside', months: ['October', 'November', 'December'] },
].map((p, i) => ({ ...p, sub: phaseTexts[i].sub, text: phaseTexts[i].text }));
const monthSlug = (m) => m.toLowerCase();
const monthUrl = (m) => `/year/${monthSlug(m)}`;
const published = new Map(days.map((d) => [d.day, d]));
const phaseOf = (month) => PHASES.find((x) => x.months.includes(month));
const dayLink = (n, month) => (published.has(n) ? dayUrl(n) : `${monthUrl(month)}#day-${n}`);

const INTRO = [
  { id: 'why', title: 'Why should you read this book?', short: 'Work and family are not two competing worlds.', img: 'office', alt: 'A man reading in his office at dusk' },
  { id: 'learn', title: 'What will you learn?', short: 'Three questions that run through the whole year.', img: 'home', alt: 'A father reading on the floor while his child plays' },
  { id: 'use', title: 'How should you use this book?', short: 'One page, three minutes, morning or evening.', img: 'bed', alt: 'A man reading in bed by lamplight' },
  { id: 'grow', title: 'How will it help you grow?', short: 'From inside, to outside, and back within.', img: null },
  { id: 'ai', title: 'Is this an AI book?', short: 'Yes and no. How AI helps, and who decides.', img: 'cover', alt: 'Book cover of Better Dad, Better Boss' },
];
const imgSrc = (img) => (img === 'cover' ? '/img/cover-800.jpg' : `/img/scenes/${img}.svg`);

function wheelSvg({ size = 560, current } = {}) {
  const c = 300, R = 292, r1 = 196, r2 = 128;
  const pt = (rad, deg) => [c + rad * Math.cos((deg * Math.PI) / 180), c + rad * Math.sin((deg * Math.PI) / 180)];
  const arc = (ro, ri, a0, a1) => {
    const [x0, y0] = pt(ro, a0), [x1, y1] = pt(ro, a1), [x2, y2] = pt(ri, a1), [x3, y3] = pt(ri, a0);
    return `M${x0.toFixed(1)},${y0.toFixed(1)} A${ro},${ro} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} A${ri},${ri} 0 0 0 ${x3.toFixed(1)},${y3.toFixed(1)}Z`;
  };
  let s = '';
  book.months.forEach((m, i) => {
    const a0 = -135 + i * 30, a1 = a0 + 30, mid = a0 + 15;
    const [tx, ty] = pt((R + r1) / 2, mid);
    const [c1, c2] = m.chapter.split(' & ');
    s += `<a href="${monthUrl(m.month)}" class="wm${current === m.month ? ' on' : ''}"><title>${esc(m.month)}: ${esc(m.chapter)}</title><path d="${arc(R, r1, a0, a1)}"/><text x="${tx.toFixed(1)}" y="${(ty - 6).toFixed(1)}" class="wm-m">${esc(m.month)}</text><text x="${tx.toFixed(1)}" y="${(ty + 12).toFixed(1)}" class="wm-c">${esc(c1)} &amp;</text><text x="${tx.toFixed(1)}" y="${(ty + 26).toFixed(1)}" class="wm-c">${esc(c2 || '')}</text></a>`;
  });
  PHASES.forEach((p, i) => {
    const a0 = -135 + i * 90, a1 = a0 + 90, mid = a0 + 45;
    const [tx, ty] = pt((r1 + r2) / 2, mid);
    const rot = i === 1 ? 90 : i === 3 ? -90 : 0;
    s += `<g class="wp"><path d="${arc(r1, r2, a0, a1)}"/><g transform="rotate(${rot} ${tx.toFixed(1)} ${ty.toFixed(1)})"><text x="${tx.toFixed(1)}" y="${(ty - 4).toFixed(1)}" class="wp-n">${p.n}</text><text x="${tx.toFixed(1)}" y="${(ty + 13).toFixed(1)}" class="wp-t">${esc(p.name.toUpperCase())}</text></g></g>`;
  });
  s += `<circle cx="${c}" cy="${c}" r="${r2 - 6}" class="wc"/><text x="${c}" y="${c - 22}" class="wc-t">FROM INSIDE</text><text x="${c}" y="${c}" class="wc-t">TO OUTSIDE</text><text x="${c}" y="${c + 22}" class="wc-t">AND BACK WITHIN</text>`;
  return `<svg class="wheel" viewBox="0 0 600 600" width="${size}" height="${size}" role="img" aria-label="The year in four phases and twelve months">${s}</svg>`;
}

function phaseBoxes({ full = false } = {}) {
  return `<div class="phase-boxes">${PHASES.map(
    (p) => `<div class="pbox">
  <p class="pbox-n">Phase ${p.n}</p>
  <h3>${esc(p.name)}</h3>
  <p class="pbox-sub">${esc(p.sub)}</p>
  ${full ? p.text.map((t) => `<p>${esc(t)}</p>`).join('') : ''}
  <ul class="pbox-months">${p.months
    .map((m) => {
      const mm = book.months.find((x) => x.month === m);
      return `<li><a href="${monthUrl(m)}"><strong>${m}</strong>${esc(mm.chapter)}</a></li>`;
    })
    .join('')}</ul>
</div>`,
  ).join('')}</div>`;
}

function introNav(active) {
  return `<nav class="intro-nav" aria-label="Introduction chapters">${INTRO.map(
    (s, i) => `<a href="/introduction/${s.id}"${s.id === active ? ' aria-current="page"' : ''}><span>${i + 1}</span>${esc(s.title)}</a>`,
  ).join('')}</nav>`;
}

function introIndexPage() {
  const body = `
<header class="month-head"><div class="wrap-wide"><p class="eyebrow">Introduction</p><h1>Before you start</h1><p class="month-chapter">Five short chapters about why this book exists and how to use it.</p></div></header>
<div class="wrap-wide page">
  <div class="cards">${INTRO.map(
    (s, i) => `<a class="card" href="/introduction/${s.id}">${s.img ? `<img src="${imgSrc(s.img)}" alt="" width="600" height="720" loading="lazy">` : `<div class="card-wheel">${wheelSvg({ size: 300 })}</div>`}<span class="card-n">Chapter ${i + 1}</span><strong>${esc(s.title)}</strong><span>${esc(s.short)}</span></a>`,
  ).join('')}</div>
</div>`;
  return layout({ title: 'Introduction', path: '/introduction', body, bodyClass: 'page-light' });
}

function introSectionPage(s, i) {
  let html = readFileSync(join(ROOT, `src/intro/${s.id}.html`), 'utf8');
  html = html.replace(/<h2 id="\w+">.*?<\/h2>/, '').replace(/\{\{CURATOR\}\}/g, esc(site.curator));
  const wide = !s.img;
  html = html.replace('{{PHASEBOXES}}', '').replace('{{WHEEL}}', '');
  const prev = INTRO[i - 1], next = INTRO[i + 1];
  const body = `
<header class="month-head"><div class="wrap-wide"><p class="eyebrow">Introduction · Chapter ${i + 1} of ${INTRO.length}</p><h1 class="h-intro">${esc(s.title)}</h1></div></header>
<div class="wrap-wide page">
  ${introNav(s.id)}
  <div class="${wide ? 'intro-wide' : 'intro-split'}">
    <div class="prose intro-text">${html}</div>
    ${s.img ? `<figure class="intro-img"><img src="${imgSrc(s.img)}" alt="${esc(s.alt)}" width="600" height="720"></figure>` : `<figure class="wheel-fig dark intro-wheel">${wheelSvg({ size: 520 })}</figure>`}
  </div>
  ${wide ? `<h2 class="sec-h">The four phases</h2>${phaseBoxes({ full: true })}` : ''}
  <nav class="pager" aria-label="Introduction navigation">
    ${prev ? `<a class="prev" href="/introduction/${prev.id}"><span>← Chapter ${i}</span>${esc(prev.title)}</a>` : '<a class="prev" href="/introduction"><span>← Overview</span>Introduction</a>'}
    <span></span>
    ${next ? `<a class="next" href="/introduction/${next.id}"><span>Chapter ${i + 2} →</span>${esc(next.title)}</a>` : '<a class="next" href="/year"><span>Next →</span>The year</a>'}
  </nav>
</div>`;
  return layout({ title: s.title, path: `/introduction/${s.id}`, body, bodyClass: 'page-light' });
}

function yearPage() {
  const body = `
<section class="year-head">
  <div class="wrap-wide">
    <p class="eyebrow">The year at a glance</p>
    <h1>Four phases. Twelve months. 365 days.</h1>
    <figure class="wheel-fig dark">${wheelSvg({ size: 560 })}</figure>
    <p class="center-note">Click a month in the wheel, or choose below.</p>
  </div>
</section>
<section class="band band-light"><div class="wrap-wide">
  ${phaseBoxes()}
  <p class="center-note"><a class="btn btn-ghost" href="/contents">Full table of contents</a></p>
</div></section>`;
  return layout({ title: 'The Year', path: '/year', body, bodyClass: 'page-year' });
}

function weeksOf(month) {
  const weeks = [];
  for (const d of book.days.filter((x) => x.month === month)) {
    let w = weeks[weeks.length - 1];
    if (!w || w.name !== d.week) weeks.push((w = { name: d.week, items: [] }));
    w.items.push(d);
  }
  return weeks;
}

function dayRow(d) {
  const pub = published.get(d.day);
  const inner = `<span class="n">Day ${d.day}</span><span class="t">${esc(pub ? pub.headline : d.attribute)}</span><span class="a">${pub ? esc(d.attribute) : 'Coming soon'}</span>`;
  return `<li id="day-${d.day}" class="${pub ? 'live' : 'later'}">${pub ? `<a href="${dayUrl(d.day)}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
}

function monthPage(m, i) {
  const p = phaseOf(m.month);
  const weeks = weeksOf(m.month);
  const all = weeks.flatMap((w) => w.items);
  const prev = book.months[i - 1], next = book.months[i + 1];
  const body = `
<header class="month-head">
  <div class="wrap">
    <p class="eyebrow">Phase ${p.n} · ${esc(p.name)}</p>
    <h1>${esc(m.month)}</h1>
    <p class="month-chapter">${esc(m.chapter)}</p>
    <p class="month-range">Days ${all[0].day} to ${all[all.length - 1].day}</p>
  </div>
</header>
<div class="wrap day-body">
  <section>
    <h2>Guiding questions for this month</h2>
    <ul class="questions">${m.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
  </section>
  ${weeks.map((w, wi) => `<section class="week"><h2>Week ${wi + 1} · ${esc(w.name)}</h2><ol class="day-list">${w.items.map(dayRow).join('')}</ol></section>`).join('')}
  <nav class="pager" aria-label="Month navigation">
    ${prev ? `<a class="prev" href="${monthUrl(prev.month)}"><span>← ${prev.month}</span>${esc(prev.chapter)}</a>` : '<span></span>'}
    <a class="all" href="/year">The year</a>
    ${next ? `<a class="next" href="${monthUrl(next.month)}"><span>${next.month} →</span>${esc(next.chapter)}</a>` : '<span></span>'}
  </nav>
</div>`;
  return layout({ title: `${m.month}: ${m.chapter}`, path: monthUrl(m.month), body, bodyClass: 'page-day' });
}

function contentsPage() {
  const body = `
<header class="month-head"><div class="wrap-wide"><p class="eyebrow">Table of contents</p><h1>All 365 days</h1><p class="month-chapter">Four phases, twelve months, one theme for every day.</p></div></header>
<div class="wrap-wide page">
  <nav class="toc-jump" aria-label="Jump to month">${book.months.map((m) => `<a href="#${monthSlug(m.month)}">${m.month.slice(0, 3)}</a>`).join('')}</nav>
  <p class="toc-intro"><a href="/introduction">Introduction</a>: ${INTRO.map((s) => `<a href="/introduction/${s.id}">${esc(s.title)}</a>`).join(' · ')}</p>
  ${PHASES.map(
    (p) => `<section class="toc-phase"><h2 class="toc-ph">Phase ${p.n} · ${esc(p.name)}</h2>
    <div class="toc-months">${p.months
      .map((mn) => {
        const m = book.months.find((x) => x.month === mn);
        return `<section class="toc-month" id="${monthSlug(mn)}"><h3><a href="${monthUrl(mn)}">${mn}</a> <span>${esc(m.chapter)}</span></h3>${weeksOf(mn)
          .map(
            (w) => `<h4>${esc(w.name)}</h4><ol class="toc-days">${w.items
              .map((d) => `<li${published.has(d.day) ? ' class="live"' : ''}><a href="${dayLink(d.day, mn)}"><span>${d.day}</span>${esc(d.attribute)}</a></li>`)
              .join('')}</ol>`,
          )
          .join('')}</section>`;
      })
      .join('')}</div></section>`,
  ).join('')}
</div>`;
  return layout({ title: 'Contents', path: '/contents', body, bodyClass: 'page-light' });
}

function searchPage() {
  const body = `
<header class="month-head"><div class="wrap"><p class="eyebrow">Search</p><h1 class="h-intro">Find a topic</h1><p class="month-chapter">Joy, anger, sleep, trust, letting go… English or German.</p></div></header>
<div class="wrap page">
  <form class="search" role="search" action="/search">
    <label for="q" class="sr">Topic</label>
    <input id="q" name="q" type="search" placeholder="e.g. anger, Freude, Trauer, sleep" autocomplete="off">
  </form>
  <p class="search-hint" id="hint">Type a topic to see which phase, month, week and day deal with it.</p>
  <div id="results" aria-live="polite"></div>
  <noscript><p>Search needs JavaScript. You can also browse the <a href="/contents">table of contents</a>.</p></noscript>
</div>
<script src="/search.js" defer></script>`;
  return layout({ title: 'Search', path: '/search', body, bodyClass: 'page-light' });
}

function searchIndex() {
  const kw = JSON.parse(readFileSync(join(ROOT, 'data/keywords.json'), 'utf8'));
  const syn = JSON.parse(readFileSync(join(ROOT, 'data/synonyms-de.json'), 'utf8'));
  return JSON.stringify({
    syn,
    days: book.days.map((d) => {
      const p = phaseOf(d.month);
      const pub = published.get(d.day);
      return { d: d.day, a: d.attribute, w: d.week, m: d.month, c: d.chapter, p: `Phase ${p.n} · ${p.name}`, h: pub ? pub.headline : '', u: dayLink(d.day, d.month), k: kw[d.day] || '' };
    }),
  });
}

// ---------- build ----------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, 'static'), OUT, { recursive: true });

write('index.html', homePage());
days.forEach((d, i) => write(`days/${slug(d.day)}.html`, dayPage(d, days[i - 1], days[i + 1])));
write('archive.html', archivePage());
write('introduction.html', introIndexPage());
INTRO.forEach((x, i) => write(`introduction/${x.id}.html`, introSectionPage(x, i)));
write('contents.html', contentsPage());
write('search.html', searchPage());
write('search-index.json', searchIndex());
write('year.html', yearPage());
book.months.forEach((m, i) => write(`year/${monthSlug(m.month)}.html`, monthPage(m, i)));
write('about.html', staticPage('about.html', '/about', 'About'));
write('impressum.html', staticPage('impressum.html', '/impressum', 'Impressum', 'de'));
write('datenschutz.html', staticPage('datenschutz.html', '/datenschutz', 'Datenschutz', 'de'));
write('404.html', staticPage('404.html', '/404', 'Page not found'));
write('feed.xml', rss());
write('sitemap.xml', sitemap());
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${abs('/sitemap.xml')}\n`);

console.log(`Built ${days.length} day page(s)${WITH_DRAFTS ? ' (drafts included, preview only)' : ''} → dist/`);
