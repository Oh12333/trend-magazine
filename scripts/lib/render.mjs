/**
 * 정적 매거진 HTML.
 *
 * 모든 동적 값은 escapeHtml 을 거치고, 링크는 https 만 남깁니다.
 * 자바스크립트는 한 줄도 쓰지 않습니다.
 */
import { escapeHtml, httpsUrl } from './text.mjs';
import { formatKoreanDate, kstDateString, kstTimeString } from './time.mjs';

const CATEGORY_LABEL = {
  general: '종합',
  politics: '정치',
  economy: '경제',
  tech: '기술',
  world: '세계',
  sports: '스포츠',
  culture: '문화',
  entertainment: '연예',
};

const STYLE = `
:root{
  --ink:#17150f; --ink-soft:#565044; --paper:#faf6ec; --card:#fffdf7;
  --line:#e3dccb; --accent:#b23a2b; --accent-soft:#f4e4d9; --gold:#8a6d3b;
  --shadow:0 1px 0 rgba(0,0,0,.03), 0 10px 30px -18px rgba(0,0,0,.25);
}
@media (prefers-color-scheme:dark){
  :root{
    --ink:#f1ebdd; --ink-soft:#b4ab99; --paper:#131210; --card:#1b1916;
    --line:#332f27; --accent:#e2795f; --accent-soft:#33231d; --gold:#c8a15f;
    --shadow:0 1px 0 rgba(255,255,255,.02), 0 10px 30px -18px rgba(0,0,0,.8);
  }
}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font-size:16px;line-height:1.62;
  font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic","Segoe UI",sans-serif;
  -webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
a:hover{text-decoration:underline;text-underline-offset:3px}
.wrap{max-width:720px;margin:0 auto;padding:0 20px}
.skip{position:absolute;left:-9999px}
.skip:focus{left:8px;top:8px;background:var(--card);padding:8px 12px;z-index:9}
.preview-banner{background:var(--accent-soft);color:var(--accent);text-align:center;
  font-size:12px;font-weight:700;letter-spacing:.04em;padding:8px 12px}
.masthead{padding:26px 0 0;border-bottom:3px double var(--line)}
.kicker{margin:0;font-size:11px;font-weight:800;letter-spacing:.2em;color:var(--accent);text-transform:uppercase}
.brand{font-family:"Nanum Myeongjo","Apple SD Gothic Neo","Noto Serif KR",serif;
  font-size:clamp(28px,7vw,38px);line-height:1.14;letter-spacing:-.02em;margin:8px 0 8px}
.brand a:hover{text-decoration:none}
.tagline{margin:0;color:var(--ink-soft);font-size:14px}
.dateline{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 16px;margin-top:16px;
  padding:9px 0 10px;border-top:1px solid var(--line);font-size:12.5px;color:var(--ink-soft);
  font-variant-numeric:tabular-nums}
main{padding:24px 0 44px}
.eyebrow{display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:11.5px;font-weight:800;
  letter-spacing:.16em;color:var(--accent);text-transform:uppercase}
.eyebrow::after{content:"";flex:1;height:1px;background:var(--line)}
.hero{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px 20px 18px;
  box-shadow:var(--shadow);margin-bottom:26px}
.hero h2{font-size:clamp(22px,5.6vw,28px);line-height:1.32;letter-spacing:-.015em;margin:0 0 10px}
.hero .lead{font-size:15.5px}
.lead{margin:0 0 12px;color:var(--ink-soft);font-size:15px}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:7px;font-size:12px;color:var(--ink-soft)}
.badge{display:inline-block;background:var(--accent-soft);color:var(--accent);border-radius:999px;
  padding:2px 9px;font-weight:700;letter-spacing:.02em}
.score{font-variant-numeric:tabular-nums;font-weight:700;color:var(--gold)}
.dot{width:3px;height:3px;border-radius:50%;background:var(--line)}
.sources{list-style:none;display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 0;padding:0}
.sources a,.sources span{display:inline-block;border:1px solid var(--line);border-radius:999px;
  padding:2px 10px;font-size:12px;color:var(--ink-soft);background:transparent}
.sources a:hover{border-color:var(--accent);color:var(--accent);text-decoration:none}
.section-title{margin:0 0 4px;font-size:12px;font-weight:800;letter-spacing:.16em;
  color:var(--ink-soft);text-transform:uppercase}
.stories{list-style:none;margin:0;padding:0;counter-reset:none}
.story{padding:18px 0;border-bottom:1px solid var(--line)}
.story:last-child{border-bottom:0}
.story .head{display:flex;gap:12px;align-items:baseline}
.rank{flex:0 0 34px;font-family:"Nanum Myeongjo",serif;font-size:16px;font-weight:800;color:var(--accent);
  font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.story h3{margin:0;font-size:18px;line-height:1.42;font-weight:700;letter-spacing:-.01em}
.story .lead{font-size:14.5px;margin:8px 0 10px;padding-left:46px}
.story .meta{padding-left:46px}
.story .sources{padding-left:46px}
.empty{background:var(--card);border:1px dashed var(--line);border-radius:14px;padding:26px;text-align:center;
  color:var(--ink-soft)}
footer{border-top:3px double var(--line);padding:22px 0 46px;font-size:12.5px;color:var(--ink-soft)}
footer p{margin:0 0 8px}
footer nav{margin:14px 0 0;font-size:13px}
footer nav a{font-weight:700;color:var(--ink)}
.fine{font-size:11.5px;color:var(--ink-soft);opacity:.85}
.archive{margin:0;padding:0;list-style:none}
.archive li{border-bottom:1px solid var(--line)}
.archive a{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;padding:14px 0}
.archive .date{font-weight:700}
.archive .count{color:var(--ink-soft);font-size:13px;font-variant-numeric:tabular-nums}
@media (max-width:520px){
  .story .lead,.story .meta,.story .sources{padding-left:0}
  .story .head{display:block}
  .rank{display:block;margin-bottom:2px}
  .hero{padding:18px 16px 16px;border-radius:14px}
}
@media print{
  .preview-banner,footer nav{display:none}
  body{background:#fff}
}
`;

function categoryLabel(category) {
  return CATEGORY_LABEL[category] || '종합';
}
function canonicalUrl(site, relative) {
  const base = String(site?.baseUrl || '').trim().replace(/\/+$/u, '');
  if (!base) return '';
  return `${base}/${relative}`;
}

function renderMeta(story) {
  const parts = [
    `<span class="badge">${escapeHtml(categoryLabel(story.category))}</span>`,
    `<span>${story.sourceCount}개 매체</span>`,
    `<span class="dot" aria-hidden="true"></span>`,
    `<span>${story.windowCount}개 시간대</span>`,
    `<span class="dot" aria-hidden="true"></span>`,
    `<span class="score">점수 ${escapeHtml(story.score.toFixed(1))}</span>`,
  ];
  return `<div class="meta">${parts.join('')}</div>`;
}

function renderSources(story) {
  if (!story.sources?.length) return '';
  const chips = story.sources
    .map((source) => {
      const href = httpsUrl(source.url);
      const label = escapeHtml(source.name);
      return href
        ? `<li><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a></li>`
        : `<li><span>${label}</span></li>`;
    })
    .join('');
  return `<ul class="sources">${chips}</ul>`;
}

function renderHeadline(story, tag) {
  const href = httpsUrl(story.url);
  const headline = escapeHtml(story.headline);
  return href
    ? `<${tag}><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${headline}</a></${tag}>`
    : `<${tag}>${headline}</${tag}>`;
}

function renderHero(story) {
  return `<section class="hero" aria-labelledby="top-story">
  <p class="eyebrow">오늘의 첫 이야기</p>
  <div class="head" id="top-story">${renderHeadline(story, 'h2')}</div>
  ${story.lead ? `<p class="lead">${escapeHtml(story.lead)}</p>` : ''}
  ${renderMeta(story)}
  ${renderSources(story)}
</section>`;
}

function renderStory(story) {
  return `<li class="story">
  <div class="head">
    <span class="rank" aria-label="${story.rank}위">${String(story.rank).padStart(2, '0')}</span>
    ${renderHeadline(story, 'h3')}
  </div>
  ${story.lead ? `<p class="lead">${escapeHtml(story.lead)}</p>` : ''}
  ${renderMeta(story)}
  ${renderSources(story)}
</li>`;
}

function editionStatsLine(edition) {
  const stats = edition.stats || {};
  return `기사 ${stats.items || 0}건 · 이야기 ${stats.stories || 0}개 · 매체 ${stats.sources || 0}곳 · 시간대 ${
    stats.windows || 0
  }개`;
}

function generatedLine(edition) {
  const date = new Date(edition.generatedAt || Date.now());
  const when = Number.isNaN(date.getTime())
    ? ''
    : `${formatKoreanDate(kstDateString(date))} ${kstTimeString(date)} KST`;
  return when ? `${when} 생성` : '';
}

function renderShell({ site, title, description, canonical, body, preview, relativeRoot = '', archiveNav = true }) {
  const css = STYLE;
  const csp =
    "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'";
  return `<!doctype html>
<html lang="${escapeHtml(site?.language || 'ko')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ''}
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="robots" content="index,follow">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${escapeHtml(site?.title || '')}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}">` : ''}
<style>${css}</style>
</head>
<body>
${preview ? '<p class="preview-banner">미리보기 · 예시 데이터로 만든 화면입니다</p>' : ''}
<a class="skip" href="#main">본문으로</a>
<header class="masthead"><div class="wrap">
  <p class="kicker">Trend Magazine · 매일 아침</p>
  <p class="brand">${
    preview
      ? escapeHtml(site?.title || '트렌드 매거진')
      : `<a href="${relativeRoot}index.html">${escapeHtml(site?.title || '트렌드 매거진')}</a>`
  }</p>
  <p class="tagline">${escapeHtml(site?.tagline || '')}</p>
  <div class="dateline">${body.dateline}</div>
</div></header>
<main id="main"><div class="wrap">
${body.main}
</div></main>
<footer><div class="wrap">
  <p>${body.footerNote}</p>
  <p>${body.footerStats}</p>
  ${preview || !archiveNav ? '' : `<nav><a href="${relativeRoot}archive.html">지난 호 보기 →</a></nav>`}
  <p class="fine">${body.footerFine}</p>
</div></footer>
</body>
</html>
`;
}

/** 발행호 한 장 (첫 화면 또는 지난 호 페이지) */
export function renderEditionPage({ edition, site, mode = 'index', preview = false }) {
  const relativeRoot = mode === 'post' ? '../' : '';
  const dateLabel = formatKoreanDate(edition.date);
  const stories = edition.stories || [];
  const [top, ...rest] = stories;
  const description = `${dateLabel} 트렌드 매거진 — ${stories.length}개 이야기, ${edition.stats?.items || 0}건의 기사`;
  const canonical = canonicalUrl(site, mode === 'post' ? `posts/${edition.date}.html` : '');

  const list = rest.length
    ? `<h2 class="section-title">이어지는 이야기</h2><ol class="stories">${rest.map(renderStory).join('')}</ol>`
    : '';
  const main = top
    ? `${renderHero(top)}${list}`
    : `<div class="empty"><p>이 날은 모인 기사가 없습니다.</p></div>`;

  return renderShell({
    site,
    title: `${dateLabel} — ${site?.title || '트렌드 매거진'}`,
    description,
    canonical,
    preview,
    relativeRoot,
    body: {
      dateline: `<time datetime="${escapeHtml(edition.date)}">${escapeHtml(dateLabel)}</time><span>자동 수집·집계 · AI 요약 없음</span>`,
      main,
      footerNote:
        '여러 언론의 RSS 제목과 설명을 그대로 모으고, 같은 이야기를 다룬 매체 수와 시간대, 매체 가중치로 순위를 매깁니다. 문장은 AI가 쓰지 않습니다.',
      footerStats: editionStatsLine(edition),
      footerFine: [generatedLine(edition), 'GitHub Actions 자동 발행'].filter(Boolean).join(' · '),
    },
  });
}

/** 지난 호 목록 */
export function renderArchivePage({ editions = [], site, generatedAt = new Date().toISOString() }) {
  const sorted = [...editions]
    .filter((entry) => entry?.date)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const items = sorted
    .map(
      (entry) => `<li><a href="posts/${escapeHtml(entry.date)}.html">
  <span class="date"><time datetime="${escapeHtml(entry.date)}">${escapeHtml(formatKoreanDate(entry.date))}</time></span>
  <span class="count">이야기 ${Number(entry.stories) || 0}개 · 기사 ${Number(entry.items) || 0}건 · 매체 ${
    Number(entry.sources) || 0
  }곳</span>
</a></li>`,
    )
    .join('');
  const main = sorted.length
    ? `<h2 class="section-title">지난 호</h2><ul class="archive">${items}</ul>`
    : `<div class="empty"><p>아직 발행된 호가 없습니다. 첫 수집과 발행을 기다리는 중입니다.</p></div>`;
  const description = `${site?.title || '트렌드 매거진'} 지난 호 목록`;

  return renderShell({
    site,
    title: `지난 호 — ${site?.title || '트렌드 매거진'}`,
    description,
    canonical: canonicalUrl(site, 'archive.html'),
    preview: false,
    relativeRoot: '',
    archiveNav: false,
    body: {
      dateline: `<span>아카이브</span><span>${sorted.length}호</span>`,
      main,
      footerNote: '매일 아침 07:00(KST) 전날의 수집 기록으로 한 호를 발행합니다.',
      footerStats: `발행된 호 ${sorted.length}개`,
      footerFine: `${formatKoreanDate(kstDateString(new Date(generatedAt)))} ${kstTimeString(
        new Date(generatedAt),
      )} KST 갱신`,
    },
  });
}
