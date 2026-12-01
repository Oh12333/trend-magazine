#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
정적 사이트 빌더 / Static site builder
======================================

data/posts/*.json 을 읽어 GitHub Pages · Vercel · Cloudflare Pages 어디에나
바로 배포할 수 있는 정적 사이트를 site/ 에 생성한다.

사용법:
    python3 scripts/build_site.py
    python3 scripts/build_site.py --out site --base-url https://example.com

생성물:
    site/index.html                 최신 호 (매거진 표지)
    site/posts/{date}.html          날짜별 포스트
    site/archive.html               아카이브
    site/topics.html, topics/*.html 토픽별 모아보기
    site/search.html                키워드 검색
    site/method.html                수집·요약 방법론 및 소스 상태
    site/feed.xml, sitemap.xml, robots.txt, 404.html
    site/data/search-index.json     클라이언트 검색 인덱스
"""
from __future__ import annotations

import argparse
import html
import json
import shutil
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data" / "posts"
CONFIG_PATH = ROOT / "config" / "sources.json"
SITE_CONFIG_PATH = ROOT / "config" / "site.json"
ASSETS_DIR = ROOT / "assets"
KST = ZoneInfo("Asia/Seoul")

CAT_COLORS = {
    "politics": ("#eef1f8", "#3c4a76"),
    "society": ("#f8ece7", "#8c3b28"),
    "economy": ("#eef2e7", "#3e6234"),
    "entertainment": ("#f8ecf2", "#8a3560"),
    "sports": ("#e9f2f4", "#2f5f6b"),
    "world": ("#f4efe4", "#6d5a2e"),
    "tech": ("#eceefa", "#3f4a8a"),
    "life": ("#f2f0e6", "#5f5a3a"),
    "general": ("#f2efe7", "#57534a"),
}

MOMENTUM_LABEL = {
    "new": "신규",
    "rising": "상승",
    "falling": "하락",
    "steady": "",
}
MOMENTUM_CLASS = {
    "new": "chip-new",
    "rising": "chip-new",
    "falling": "",
    "steady": "",
}


def h(value) -> str:
    return html.escape(str(value or ""))


def load_config() -> dict:
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def load_site() -> dict:
    if SITE_CONFIG_PATH.exists():
        return json.loads(SITE_CONFIG_PATH.read_text(encoding="utf-8"))
    return {}


def load_posts() -> list[dict]:
    posts = []
    for path in sorted(DATA_DIR.glob("*.json")):
        try:
            posts.append(json.loads(path.read_text(encoding="utf-8")))
        except json.JSONDecodeError:
            print(f"  ! 건너뜀 (JSON 오류): {path.name}")
    posts.sort(key=lambda p: p["date"], reverse=True)
    return posts


def pretty_date(date_str: str) -> str:
    d = datetime.strptime(date_str, "%Y-%m-%d")
    weekday = "월화수목금토일"[d.weekday()]
    return f"{d.year}.{d.month:02d}.{d.day:02d} {weekday}"


def short_label(post: dict) -> str:
    y, m, d = post["date"].split("-")
    return f"{int(m)}월 {int(d)}일"


# ---------------------------------------------------------------------------
# 공통 조각
# ---------------------------------------------------------------------------
def header(depth: str, site: dict, active: str, latest: dict | None) -> str:
    nav = [
        ("index.html", "오늘의 매거진", "home"),
        ("archive.html", "아카이브", "archive"),
        ("topics.html", "토픽", "topics"),
        ("method.html", "수집 방법", "method"),
        ("search.html", "검색", "search"),
    ]
    links = "".join(
        f'<a href="{depth}{href}"{" aria-current=\"page\"" if key == active else ""}>{label}</a>'
        for href, label, key in nav
    )
    today = datetime.now(KST)
    if latest:
        y, m, d = latest["date"].split("-")
        today_label = f"{int(m)}월 {int(d)}일"
    else:
        today_label = f"{today.month}월 {today.day}일"
    return f"""
<header class="topbar">
  <div class="shell topbar-inner">
    <span class="today">{h(today_label)} · 서울</span>
    <nav>{links}</nav>
    <div class="topbar-tools">
      <button class="icon-btn" data-theme-toggle aria-pressed="false">다크</button>
    </div>
  </div>
</header>
<div class="shell">
  <div class="masthead">
    <div class="kicker">{h(site.get("kicker", "KOREA TREND DAILY"))}</div>
    <a href="{depth}index.html" class="wordmark">{h(site.get("name", "트렌드 데일리"))}<span class="dot">.</span></a>
    <p class="tagline">{h(site.get("tagline", "국내 포털과 커뮤니티의 오늘을 한 장으로"))}</p>
  </div>
</div>
"""


def footer(depth: str, site: dict, latest: dict | None) -> str:
    stamp = latest["generated_at"][11:16] if latest else "-"
    return f"""
<footer class="site">
  <div class="shell">
    <div class="footer-grid">
      <div>
        <div class="brand">{h(site.get("name", "트렌드 데일리"))}</div>
        <p>{h(site.get("description", "국내 포털·커뮤니티의 실시간 트렌드를 하루 한 편의 매거진으로 정리합니다."))}</p>
        <p>매일 오전 7시(KST)에 자동으로 수집·발행됩니다.</p>
      </div>
      <div>
        <h4>둘러보기</h4>
        <a href="{depth}index.html">오늘의 매거진</a>
        <a href="{depth}archive.html">아카이브</a>
        <a href="{depth}topics.html">토픽</a>
        <a href="{depth}search.html">키워드 검색</a>
      </div>
      <div>
        <h4>안내</h4>
        <a href="{depth}method.html">수집·요약 방법</a>
        <a href="{depth}method.html#sources">소스 상태</a>
        <a href="{depth}feed.xml">RSS 구독</a>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© {datetime.now(KST).year} {h(site.get("name", "트렌드 데일리"))} · 자동 발행 매거진</span>
      <span>최근 수집 {h(stamp)} KST · 모든 요약은 공개 보도 제목을 조합해 생성됩니다.</span>
    </div>
  </div>
</footer>
<script src="{depth}assets/app.js" defer></script>
"""


def page(
    *,
    depth: str,
    site: dict,
    title: str,
    description: str,
    body: str,
    active: str,
    latest: dict | None,
    canonical: str,
    body_class: str = "",
) -> str:
    full_title = f"{title} — {site.get('name', '트렌드 데일리')}" if title else site.get("name", "트렌드 데일리")
    base = site.get("base_url", "").rstrip("/")
    og_url = f"{base}/{canonical}" if base else canonical
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{h(full_title)}</title>
<meta name="description" content="{h(description)}">
<meta name="theme-color" content="#fcfbf7">
<meta property="og:type" content="article">
<meta property="og:title" content="{h(full_title)}">
<meta property="og:description" content="{h(description)}">
<meta property="og:url" content="{h(og_url)}">
<meta property="og:site_name" content="{h(site.get("name", "트렌드 데일리"))}">
<meta name="twitter:card" content="summary">
<link rel="canonical" href="{h(og_url)}">
<link rel="alternate" type="application/rss+xml" title="{h(site.get("name", "트렌드 데일리"))}" href="{depth}feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@400;600;700;900&family=Noto+Sans+KR:wght@400;500;700&display=swap">
<link rel="stylesheet" href="{depth}assets/style.css">
</head>
<body class="{body_class}">
{header(depth, site, active, latest)}
{body}
{footer(depth, site, latest)}
</body>
</html>
"""


def cat_chip(cat: dict, extra: str = "") -> str:
    key = cat.get("key", "general")
    bg, fg = CAT_COLORS.get(key, CAT_COLORS["general"])
    return (
        f'<span class="chip chip-cat" style="background:{bg};color:{fg};border-color:{bg}">'
        f'{h(cat.get("label", "종합"))}</span>{extra}'
    )


def source_chip(src: dict) -> str:
    rank = src.get("rank")
    is_match = src.get("kind") == "headline"
    label = h(src.get("name", ""))
    if is_match:
        return f'<span class="chip chip-src is-match" title="뉴스 헤드라인에서 관련 표현 확인">{label} · 헤드라인</span>'
    rank_txt = f'<span class="rank">{rank}위</span>' if rank else ""
    return f'<span class="chip chip-src">{label} {rank_txt}</span>'


def heat_meter(entry: dict) -> str:
    heat = int(entry.get("heat", 0))
    score = entry.get("score")
    title = f' title="가중 점수 {score}점 · HEAT {heat}"' if score else f' title="HEAT {heat}"'
    return (
        f'<span class="heat"{title}>'
        f'<span class="heat-track"><span class="heat-fill" style="width:{max(3, heat)}%"></span></span>'
        f'<span class="heat-num">{heat}</span>'
        "<span>HEAT</span></span>"
    )


def headline_block(entry: dict, label: str | None = None) -> str:
    heads = entry.get("headlines") or []
    if not heads:
        return ""
    label = label or f"관련 보도 {len(heads)}건"
    items = []
    for item in heads:
        title = h(item.get("title", ""))
        src = h(item.get("source", ""))
        pub = (item.get("published") or "")[:10].replace("-", ".")
        link = item.get("link") or ""
        head = f'<a href="{h(link)}" target="_blank" rel="noopener noreferrer">{title}</a>' if link else title
        meta = " · ".join([x for x in [src, pub] if x])
        items.append(f'<li>{head}<span class="src">{meta}</span></li>')
    return f"""
<details class="headlines">
  <summary>{h(label)}</summary>
  <ul class="headline-list">{''.join(items)}</ul>
</details>"""


def details_block(entry: dict, rest_html: str = "") -> str:
    """남은 설명 문단과 관련 보도를 하나의 접이식 블록으로 묶는다."""
    heads = entry.get("headlines") or []
    parts = []
    if rest_html:
        parts.append("설명 더 보기")
    if heads:
        parts.append(f"관련 보도 {len(heads)}건")
    if not parts:
        return rest_html
    body = rest_html
    if heads:
        items = []
        for item in heads:
            title = h(item.get("title", ""))
            src = h(item.get("source", ""))
            pub = (item.get("published") or "")[:10].replace("-", ".")
            link = item.get("link") or ""
            head = (
                f'<a href="{h(link)}" target="_blank" rel="noopener noreferrer">{title}</a>'
                if link
                else title
            )
            meta = " · ".join([x for x in [src, pub] if x])
            items.append(f'<li>{head}<span class="src">{meta}</span></li>')
        body += f'<ul class="headline-list">{"".join(items)}</ul>'
    return f"""
<details class="headlines">
  <summary>{h(' · '.join(parts))}</summary>
  {body}
</details>"""


def meta_row(entry: dict, show_cat: bool = True) -> str:
    parts = [cat_chip(entry["category"])] if show_cat else []
    momentum = entry.get("momentum")
    if momentum in ("new", "rising") and MOMENTUM_LABEL[momentum]:
        parts.append(f'<span class="chip {MOMENTUM_CLASS[momentum]}">{MOMENTUM_LABEL[momentum]}</span>')
    if entry.get("traffic"):
        parts.append(f'<span class="chip">검색량 {h(entry["traffic"])}</span>')
    for src in entry.get("sources", []):
        parts.append(source_chip(src))
    parts.append(heat_meter(entry))
    return '<div class="meta-row">' + "".join(parts) + "</div>"


def variants_line(values: list[str]) -> str:
    if not values:
        return ""
    joined = " · ".join(f"‘{h(v)}’" for v in values[:3])
    return f'<div class="variants"><b>같이 검색된 표현</b> {joined}</div>'


# ---------------------------------------------------------------------------
# 매거진(포스트) 페이지
# ---------------------------------------------------------------------------
def render_lead(entry: dict) -> str:
    paras = entry.get("summary") or []
    lead_paras = "".join(f"<p>{h(p)}</p>" for p in paras[:2])
    rest = "".join(f"<p>{h(p)}</p>" for p in paras[2:])
    short = entry.get("summary_short") or ""
    dek = f'<p class="lead-dek">{h(short)}</p>' if short else ""
    return f"""
<article class="lead" id="k{entry['rank']}">
  <div class="lead-top">
    <span class="rank-num">{entry['rank']:02d}</span>
    {cat_chip(entry['category'])}
  </div>
  <h1>{h(entry['keyword'])}</h1>
  {dek}
  <div class="lead-body">
    <div class="why-label">왜 떴나</div>
    {lead_paras}
    {details_block(entry, rest)}
  </div>
  {meta_row(entry, show_cat=False)}
  {variants_line(entry.get('variants') or [])}
</article>"""


def render_entry(entry: dict) -> str:
    paras = entry.get("summary") or []
    body = f"<p>{h(paras[0])}</p>" if paras else ""
    rest = "".join(f"<p>{h(p)}</p>" for p in paras[1:])
    short = entry.get("summary_short") or ""
    dek = f'<p class="entry-dek">{h(short)}</p>' if short else ""
    return f"""
<article class="entry" id="k{entry['rank']}">
  <div class="entry-rank">{entry['rank']:02d}</div>
  <div class="entry-body">
    <h3><a href="#k{entry['rank']}">{h(entry['keyword'])}</a></h3>
    {dek}
    {body}
    {meta_row(entry)}
    {variants_line(entry.get('variants') or [])}
    {details_block(entry, rest)}
  </div>
</article>"""


def render_rail(post: dict, prev_post: dict | None, posts: list[dict], depth: str = "", prev_pattern: str = "{date}.html") -> str:
    mini = "".join(
        f'<li><a href="#k{e["rank"]}"><span class="n">{e["rank"]:02d}</span>'
        f'<span class="k">{h(e["keyword"])}</span><span class="h">{e["heat"]}</span></a></li>'
        for e in post["top"][1:]
    )
    status_items = []
    for s in post.get("sources", []):
        dot = "" if s.get("status") == "ok" else "dot-warn"
        count = s.get("items", 0)
        err = h(s.get("error") or "")[:60]
        status_items.append(
            f'<li><span class="dot-ok {dot}"></span><span class="name">{h(s["name"])}</span>'
            f'<span class="n">{count if s.get("status") == "ok" else "실패"}</span></li>'
            + (f'<li style="font-size:11px;color:var(--muted);padding-left:16px">{err}</li>' if err else "")
        )
    prev_list = [p for p in posts if p["date"] < post["date"]][:5]
    prev_html = "".join(
        f'<li><a href="{prev_pattern.format(date=p["date"])}" style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px dotted var(--rule)">'
        f'<span style="font-family:var(--serif);font-size:13.5px">{p["date"][5:].replace("-", ".")}</span>'
        f'<span style="font-size:11px;color:var(--muted)">{h((p["top"][0]["keyword"] if p["top"] else "")[:14])}</span></a></li>'
        for p in prev_list
    )
    return f"""
<aside class="rail">
  <div class="rail-box">
    <h2>이번 호 순위</h2>
    <ol class="mini-list">{mini}</ol>
    <p class="rail-note">번호를 누르면 해당 키워드 설명으로 이동합니다. HEAT는 소스 순위·동시 포착·헤드라인 근거를 합산한 상대 지수입니다.</p>
  </div>
  <div class="rail-box">
    <h2>수집 소스 · {post.get("source_ok", 0)}/{post.get("source_total", 0)}</h2>
    <ul class="source-status">{''.join(status_items)}</ul>
    <p class="rail-note"><a href="{depth}method.html#sources">소스별 수집 방식 보기 →</a></p>
  </div>
  <div class="rail-box">
    <h2>지난 호</h2>
    <ul style="list-style:none;margin:0;padding:0">{prev_html or '<li style="font-size:12.5px;color:var(--muted)">첫 발행 호입니다.</li>'}</ul>
    <p class="rail-note"><a href="{depth}archive.html">아카이브 전체 보기 →</a></p>
  </div>
</aside>"""


def stat_strip(post: dict) -> str:
    top = post.get("top", [])
    if not top:
        return ""
    new_count = sum(1 for t in top if t.get("momentum") in ("new", "rising"))
    cats: dict[str, int] = {}
    for t in top:
        cats[t["category"]["label"]] = cats.get(t["category"]["label"], 0) + 1
    top_cat = max(cats.items(), key=lambda kv: kv[1]) if cats else ("-", 0)
    max_src = max((t.get("source_count", 0) for t in top), default=0)
    multi = sum(1 for t in top if t.get("source_count", 0) >= 2)
    heads = sum(len(t.get("headlines", [])) for t in top)
    cells = [
        (f"{len(top)}", "키워드"),
        (f"{new_count}", "신규·상승"),
        (f"{top_cat[1]}", top_cat[0]),
        (f"{multi}", "2개 이상 소스"),
        (f"{max_src}", "최다 동시 포착"),
        (f"{heads}", "확인된 보도"),
    ]
    return (
        '<div class="stat-strip">'
        + "".join(f'<div><b>{v}</b><span>{h(k)}</span></div>' for v, k in cells)
        + "</div>"
    )


def edition_bar(post: dict, edition: int, depth: str = "") -> str:
    ok = post.get("source_ok", 0)
    total = post.get("source_total", 0)
    dot = "" if ok == total and total else "dot-warn"
    return f"""
<div class="edition-bar">
  <span class="ed">제 {edition}호</span>
  <span>{h(post["date_label"])}</span>
  <span class="sep"></span>
  <span>통합 트렌드 Top {len(post.get('top', []))}</span>
  <span class="sep"></span>
  <span>{h(post["generated_at"][11:16])} KST 기준</span>
  <span class="src-ok"><span class="dot-ok {dot}"></span>{ok}/{total} 소스 정상</span>
</div>"""


def render_post_page(post: dict, edition: int, site: dict, posts: list[dict], index_of: dict) -> str:
    top = post.get("top", [])
    if not top:
        body = '<div class="shell"><p>이 호에는 아직 데이터가 없습니다.</p></div>'
        return page(depth="../", site=site, title="빈 호", description="", body=body,
                    active="home", latest=posts[0] if posts else None, canonical=f"posts/{post['date']}.html")

    lead, rest = top[0], top[1:]
    prev_post = next((p for p in posts if p["date"] < post["date"]), None)
    next_post = next((p for p in reversed(posts) if p["date"] > post["date"]), None)

    pager = '<div class="pager">'
    if prev_post:
        pager += (
            f'<a href="{prev_post["date"]}.html"><span class="dir">이전 호</span>'
            f'<span class="t">{h(short_label(prev_post))} · {h(prev_post["top"][0]["keyword"])}</span></a>'
        )
    else:
        pager += "<span></span>"
    if next_post:
        pager += (
            f'<a class="next" href="{next_post["date"]}.html"><span class="dir">다음 호</span>'
            f'<span class="t">{h(short_label(next_post))} · {h(next_post["top"][0]["keyword"])}</span></a>'
        )
    pager += "</div>"

    entries = "".join(render_entry(e) for e in rest)
    body = f"""
<div class="shell">
  {edition_bar(post, edition)}
  <div class="layout">
    <main>
      {stat_strip(post)}
      {render_lead(lead)}
      <div class="section-head">
        <h2>02 — {len(top):02d}</h2>
        <span class="count">오늘의 나머지 키워드</span>
      </div>
      {entries}
      {pager}
    </main>
    {render_rail(post, prev_post, posts, depth="../", prev_pattern="{date}.html")}
  </div>
</div>"""
    desc = f"{post['date_label']} 국내 포털·커뮤니티 통합 트렌드 Top {len(top)}. " + ", ".join(
        e["keyword"] for e in top[:4]
    )
    return page(
        depth="../",
        site=site,
        title=post.get("title", post["date"]),
        description=desc,
        body=body,
        active="home",
        latest=posts[0],
        canonical=f"posts/{post['date']}.html",
    )


def render_home(post: dict, edition: int, site: dict, posts: list[dict]) -> str:
    top = post.get("top", [])
    if not top:
        return page(depth="", site=site, title="준비 중", description="", body='<div class="shell"><p>데이터를 준비하고 있습니다.</p></div>',
                    active="home", latest=post, canonical="index.html")
    lead, rest = top[0], top[1:]
    entries = "".join(render_entry(e) for e in rest)
    body = f"""
<div class="shell">
  {edition_bar(post, edition)}
  <div class="layout">
    <main>
      {stat_strip(post)}
      {render_lead(lead)}
      <div class="section-head">
        <h2>02 — {len(top):02d}</h2>
        <span class="count">오늘의 나머지 키워드</span>
      </div>
      {entries}
      <div class="pager">
        <a href="posts/{post["date"]}.html"><span class="dir">이 호의 고정 주소</span><span class="t">{h(post["date_label"])} 매거진 보기</span></a>
        <a class="next" href="archive.html"><span class="dir">지난 호</span><span class="t">아카이브 전체 보기</span></a>
      </div>
    </main>
    {render_rail(post, None, posts, depth="", prev_pattern="posts/{date}.html")}
  </div>
</div>"""
    desc = f"{post['date_label']} 국내 포털·커뮤니티 통합 트렌드 Top {len(top)}. " + ", ".join(
        e["keyword"] for e in top[:4]
    )
    return page(depth="", site=site, title=post.get("title", "오늘의 매거진"), description=desc,
                body=body, active="home", latest=post, canonical="index.html")


# ---------------------------------------------------------------------------
# 아카이브 · 토픽 · 검색 · 방법론
# ---------------------------------------------------------------------------
def render_archive(site: dict, posts: list[dict], editions: dict) -> str:
    if not posts:
        body = '<div class="shell"><div class="page-head"><h1>아카이브</h1></div><p>아직 발행된 호가 없습니다.</p></div>'
        return page(depth="", site=site, title="아카이브", description="", body=body, active="archive", latest=None, canonical="archive.html")

    groups: dict[str, list[dict]] = {}
    for p in posts:
        month = p["date"][:7]
        groups.setdefault(month, []).append(p)

    blocks = []
    for month in sorted(groups, reverse=True):
        y, m = month.split("-")
        rows = []
        for p in groups[month]:
            d = datetime.strptime(p["date"], "%Y-%m-%d")
            kws = "".join(
                f'<span class="kw"><b>{e["rank"]:02d}</b>{h(e["keyword"])}</span>'
                for e in p["top"][:4]
            )
            rows.append(
                f'<a class="archive-row" href="posts/{p["date"]}.html">'
                f'<span class="archive-date">{d.month}.{d.day:02d} {("월화수목금토일"[d.weekday()])}요일'
                f'<small>제 {editions[p["date"]]}호 · Top {len(p["top"])}</small></span>'
                f'<span class="archive-keywords">{kws}</span>'
                f'<span class="archive-arrow">→</span></a>'
            )
        blocks.append(
            f'<section class="month-block"><h2>{y}년 {int(m)}월</h2>' + "".join(rows) + "</section>"
        )

    body = f"""
<div class="shell">
  <div class="page-head">
    <div class="eyebrow">ARCHIVE</div>
    <h1>지난 호 아카이브</h1>
    <p>매일 아침, 국내 포털과 커뮤니티의 통합 트렌드 Top 10을 한 편씩 쌓아 둡니다. 날짜를 누르면 그날의 매거진을 볼 수 있습니다.</p>
  </div>
  {''.join(blocks)}
</div>"""
    return page(depth="", site=site, title="아카이브", description="일간 통합 트렌드 매거진 지난 호 모음",
                body=body, active="archive", latest=posts[0], canonical="archive.html")


def topic_slug(key: str) -> str:
    return key


def render_topics(site: dict, posts: list[dict], config: dict) -> str:
    by_cat: dict[str, list[dict]] = {}
    for p in posts:
        for e in p["top"]:
            by_cat.setdefault(e["category"]["key"], []).append(e)
    cards = []
    for cat in config["categories"] + [{"key": "general", "label": "종합"}]:
        key = cat["key"]
        items = by_cat.get(key, [])
        if not items:
            continue
        top_kw = sorted(items, key=lambda e: -e.get("heat", 0))[:2]
        top_txt = " · ".join(e["keyword"] for e in top_kw)
        bg, fg = CAT_COLORS.get(key, CAT_COLORS["general"])
        cards.append(
            f'<a class="topic-card" href="topics/{topic_slug(key)}.html">'
            f'<div class="t-label" style="color:{fg}">{h(cat["label"])}</div>'
            f'<div class="t-count">{len(items)}개 키워드</div>'
            f'<div class="t-top">{h(top_txt)}</div></a>'
        )
    body = f"""
<div class="shell">
  <div class="page-head">
    <div class="eyebrow">TOPICS</div>
    <h1>오늘의 관심사 지도</h1>
    <p>수집된 키워드를 분야별로 묶었습니다. 같은 분야의 키워드가 여러 날 반복된다면, 그 이슈가 오래 머무는 흐름이라는 뜻입니다.</p>
  </div>
  <div class="topic-grid">{''.join(cards)}</div>
</div>"""
    return page(depth="", site=site, title="토픽", description="정치·경제·사회·연예·스포츠 등 분야별 트렌드 키워드",
                body=body, active="topics", latest=posts[0] if posts else None, canonical="topics.html")


def render_topic(site: dict, posts: list[dict], config: dict, cat: dict) -> str:
    key = cat["key"]
    rows = []
    for p in posts:
        for e in p["top"]:
            if e["category"]["key"] != key:
                continue
            rows.append(
                f'<a class="archive-row" href="../posts/{p["date"]}.html#k{e["rank"]}">'
                f'<span class="archive-date">{p["date"][5:].replace("-", ".")}'
                f'<small>{p["date"][:4]} · {e["rank"]}위</small></span>'
                f'<span><span class="archive-keywords"><span class="kw" style="font-size:16px;font-weight:600">{h(e["keyword"])}</span></span>'
                f'<div class="r-sum" style="font-size:13px;color:var(--muted);margin-top:4px">{h(e.get("summary_short", ""))}</div></span>'
                f'<span class="archive-arrow">→</span></a>'
            )
    body = f"""
<div class="shell">
  <div class="page-head">
    <div class="eyebrow">TOPIC</div>
    <h1>{h(cat['label'])}</h1>
    <p>이 분야로 분류된 키워드 {len(rows)}건입니다. 날짜와 순위를 함께 표시합니다.</p>
  </div>
  {''.join(rows) if rows else '<p style="padding:40px 0;color:var(--muted)">아직 이 분야의 키워드가 없습니다.</p>'}
  <div class="pager"><a href="../topics.html"><span class="dir">돌아가기</span><span class="t">토픽 전체</span></a><span></span></div>
</div>"""
    return page(depth="../", site=site, title=f"{cat['label']} 트렌드", description=f"{cat['label']} 분야의 일간 트렌드 키워드 모음",
                body=body, active="topics", latest=posts[0] if posts else None, canonical=f"topics/{key}.html")


def render_search(site: dict, posts: list[dict], config: dict) -> str:
    chips = ['<button class="filter-btn active" data-filter="all">전체</button>']
    for cat in config["categories"] + [{"key": "general", "label": "종합"}]:
        chips.append(f'<button class="filter-btn" data-filter="{cat["key"]}">{h(cat["label"])}</button>')
    body = f"""
<div class="shell">
  <div class="page-head">
    <div class="eyebrow">SEARCH</div>
    <h1>키워드 검색</h1>
    <p>지금까지 발행된 모든 호의 키워드와 요약을 한 번에 검색합니다.</p>
  </div>
  <div class="search-wrap" data-search="data/search-index.json">
    <input class="search-input" type="search" placeholder="예: 구속영장, 아파트, 컴백…" aria-label="키워드 검색" autocomplete="off">
    <div class="search-hint">검색 결과 <b data-count>—</b> · 입력하는 즉시 필터링됩니다.</div>
    <div class="search-filters">{''.join(chips)}</div>
    <div class="result-list" data-results>
      <div class="result-empty">검색어를 입력해 주세요.</div>
    </div>
  </div>
</div>"""
    return page(depth="", site=site, title="검색", description="통합 트렌드 키워드 검색",
                body=body, active="search", latest=posts[0] if posts else None, canonical="search.html")


def render_method(site: dict, posts: list[dict], config: dict) -> str:
    latest = posts[0] if posts else None
    rows = []
    if latest:
        for s in latest.get("sources", []):
            status = (
                '<span class="status-pill ok">● 정상</span>'
                if s.get("status") == "ok"
                else f'<span class="status-pill err">● 실패</span><div style="font-size:11.5px;color:var(--muted)">{h(s.get("error"))}</div>'
            )
            rows.append(
                f'<tr><td><b>{h(s["name"])}</b><div style="font-size:11.5px;color:var(--muted)">{h(s.get("url"))}</div></td>'
                f'<td>{"실시간 키워드" if s.get("kind") == "keyword" else "뉴스 헤드라인"}</td>'
                f'<td>{s.get("weight")}</td><td>{s.get("items")}</td><td>{status}</td>'
                f'<td>{h(s.get("note"))}</td></tr>'
            )
    sources_table = (
        '<table class="table"><thead><tr><th>소스</th><th>유형</th><th>가중치</th><th>수집량</th><th>상태</th><th>비고</th></tr></thead>'
        f'<tbody>{"".join(rows)}</tbody></table>'
        if rows
        else "<p>아직 수집 기록이 없습니다.</p>"
    )
    body = f"""
<div class="shell">
  <div class="page-head">
    <div class="eyebrow">METHOD</div>
    <h1>어떻게 만들었나</h1>
    <p>포털이 공개한 실시간 목록과 뉴스 헤드라인만으로 순위를 계산합니다. 문장은 사람이 쓴 것처럼 다듬지 않고, 실제 보도 제목과 수집된 순위를 조합해 만듭니다.</p>
  </div>
  <div class="prose">
    <h2>1. 수집</h2>
    <p>매일 오전 7시(KST)에 네 개의 실시간 키워드 소스와 두 개의 뉴스 헤드라인 소스를 동시에 확인합니다. 소스마다 공개 목록의 형태가 달라, RSS·JSON·HTML을 각각 파싱합니다.</p>
    <h2>2. 정규화와 병합</h2>
    <p>같은 사건을 가리키는 표현을 하나로 묶습니다. 예를 들어 ‘남경주 탄원서 논란’과 ‘남경주 탄원서 사과’, ‘대전 30대 흉기’와 ‘대전 여성 흉기 피습 사망’은 하나의 이슈로 통합됩니다. 비교는 조사와 수식어를 제거한 토큰 집합의 자카드 유사도와 포함 관계로 합니다.</p>
    <h2>3. 점수 계산</h2>
    <p>각 소스의 순위를 100점 만점으로 환산한 뒤 소스 가중치를 곱합니다. 서로 다른 소스에서 동시에 포착되면 가산점을 주고, 상위 3위 안에 여러 번 오르면 추가 가산합니다. 뉴스 헤드라인에서 관련 표현이 확인되면 근거 점수를 더합니다.</p>
    <ul>
      <li>순위 점수 = <code>100 × (목록 길이 − 순위 + 1) ÷ 목록 길이 × 소스 가중치</code></li>
      <li>교차 가산 = 소스가 늘어날 때마다 <code>+18</code>, 2개 이상 소스에서 Top 3일 때 <code>+8</code></li>
      <li>헤드라인 근거 = 일치 제목당 <code>+4</code> (소스당 최대 12)</li>
      <li>HEAT = 그날 최고 점수를 100으로 둔 상대 지수</li>
    </ul>
    <h2>4. 요약 생성</h2>
    <p>각 키워드마다 구글 트렌드가 묶어 준 당일 보도와 구글 뉴스 검색 결과를 모아, 최근 3일 이내 보도를 우선합니다. 요약문은 ① 통합 순위와 수집 근거 ② 대표 보도 제목 ③ 함께 확인된 보도 ④ 확산 경위 순으로 조립합니다. 생성형 AI가 사실을 새로 만들어 넣지 않으며, 최신 보도가 없으면 ‘최신 보도는 확인되지 않는다’고 표시합니다.</p>
    <h2>5. 한계</h2>
    <ul>
      <li>포털의 실시간 목록은 수 분 단위로 바뀝니다. 이 매거진은 수집 시점의 스냅숏입니다.</li>
      <li>키워드 병합은 규칙 기반이라, 다른 사건이 하나로 묶이거나 같은 사건이 나뉠 수 있습니다.</li>
      <li>요약은 보도 제목을 조합한 것이므로, 기사 본문의 맥락까지 반영하지는 않습니다.</li>
      <li>소스가 차단되거나 구조가 바뀌면 해당 소스는 ‘실패’로 표시되고 나머지로 순위를 계산합니다.</li>
    </ul>
    <h2 id="sources">오늘의 소스 상태</h2>
    {sources_table}
    <p style="font-size:12.5px;color:var(--muted)">가중치는 편집 방침에 따라 조정할 수 있습니다. 설정 파일: <code>config/sources.json</code></p>
  </div>
</div>"""
    return page(depth="", site=site, title="수집 방법", description="통합 트렌드 순위와 요약이 만들어지는 방식, 소스 상태",
                body=body, active="method", latest=latest, canonical="method.html")


def render_404(site: dict, latest: dict | None) -> str:
    body = """
<div class="shell">
  <div class="page-head">
    <div class="eyebrow">404</div>
    <h1>찾는 페이지가 없습니다</h1>
    <p>주소가 바뀌었거나 아직 발행되지 않은 호일 수 있습니다. 아래에서 오늘의 매거진으로 돌아가세요.</p>
  </div>
  <div class="pager"><a href="index.html"><span class="dir">돌아가기</span><span class="t">오늘의 매거진</span></a><a class="next" href="archive.html"><span class="dir">지난 호</span><span class="t">아카이브</span></a></div>
</div>"""
    return page(depth="", site=site, title="페이지 없음", description="", body=body, active="", latest=latest, canonical="404.html")


# ---------------------------------------------------------------------------
# 피드 · 사이트맵
# ---------------------------------------------------------------------------
def render_feed(site: dict, posts: list[dict]) -> str:
    base = site.get("base_url", "").rstrip("/")
    items = []
    for p in posts[:20]:
        link = f"{base}/posts/{p['date']}.html"
        kws = ", ".join(e["keyword"] for e in p["top"][:10])
        desc = f"{p['date_label']} 통합 트렌드 Top {len(p['top'])} — {kws}"
        items.append(
            "<item>"
            f"<title>{h(p.get('title', p['date']))}</title>"
            f"<link>{h(link)}</link>"
            f"<guid isPermaLink=\"true\">{h(link)}</guid>"
            f"<pubDate>{datetime.fromisoformat(p['generated_at']).strftime('%a, %d %b %Y %H:%M:%S %z')}</pubDate>"
            f"<description>{h(desc)}</description>"
            "</item>"
        )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>{h(site.get('name', '트렌드 데일리'))}</title>
<link>{h(base)}/</link>
<description>{h(site.get('description', '국내 포털·커뮤니티 통합 트렌드 매거진'))}</description>
<language>ko</language>
<lastBuildDate>{datetime.now(KST).strftime('%a, %d %b %Y %H:%M:%S %z')}</lastBuildDate>
{''.join(items)}
</channel></rss>"""


def render_sitemap(site: dict, pages: list[str]) -> str:
    base = site.get("base_url", "").rstrip("/")
    today = datetime.now(KST).strftime("%Y-%m-%d")
    urls = "".join(
        f"<url><loc>{h(base)}/{p}</loc><lastmod>{today}</lastmod></url>" for p in pages
    )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>"""


# ---------------------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="site")
    ap.add_argument("--base-url", default=None)
    args = ap.parse_args()

    site = load_site()
    if args.base_url:
        site["base_url"] = args.base_url
    config = load_config()
    posts = load_posts()
    if not posts:
        print("data/posts 에 발행된 호가 없습니다. 먼저 collect_trends.py 를 실행하세요.")
        return 1

    out = ROOT / args.out
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    editions = {p["date"]: i for i, p in enumerate(sorted(posts, key=lambda x: x["date"]), start=1)}
    latest = posts[0]

    # 자산
    shutil.copytree(ASSETS_DIR, out / "assets")

    # 데이터 사본 (정적 API)
    (out / "data" / "posts").mkdir(parents=True)
    for p in posts:
        (out / "data" / "posts" / f"{p['date']}.json").write_text(
            json.dumps(p, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    # 검색 인덱스
    items = []
    for p in posts:
        for e in p["top"]:
            items.append(
                {
                    "d": p["date"],
                    "r": e["rank"],
                    "k": e["keyword"],
                    "c": e["category"]["key"],
                    "s": e.get("summary_short", ""),
                    "u": f"posts/{p['date']}.html#k{e['rank']}",
                }
            )
    (out / "data" / "search-index.json").write_text(
        json.dumps({"generated_at": latest["generated_at"], "items": items}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )

    # 페이지
    (out / "index.html").write_text(render_home(latest, editions[latest["date"]], site, posts), encoding="utf-8")
    (out / "archive.html").write_text(render_archive(site, posts, editions), encoding="utf-8")
    (out / "topics.html").write_text(render_topics(site, posts, config), encoding="utf-8")
    (out / "search.html").write_text(render_search(site, posts, config), encoding="utf-8")
    (out / "method.html").write_text(render_method(site, posts, config), encoding="utf-8")
    (out / "404.html").write_text(render_404(site, latest), encoding="utf-8")

    (out / "posts").mkdir(exist_ok=True)
    for p in posts:
        (out / "posts" / f"{p['date']}.html").write_text(
            render_post_page(p, editions[p["date"]], site, posts, editions), encoding="utf-8"
        )

    (out / "topics").mkdir(exist_ok=True)
    used_cats = {e["category"]["key"] for p in posts for e in p["top"]}
    cat_defs = {c["key"]: c for c in config["categories"]}
    cat_defs.setdefault("general", {"key": "general", "label": "종합"})
    for key in used_cats:
        cat = cat_defs.get(key, {"key": key, "label": key})
        (out / "topics" / f"{key}.html").write_text(
            render_topic(site, posts, config, cat), encoding="utf-8"
        )

    (out / "feed.xml").write_text(render_feed(site, posts), encoding="utf-8")

    pages = ["index.html", "archive.html", "topics.html", "search.html", "method.html"]
    pages += [f"posts/{p['date']}.html" for p in posts]
    pages += [f"topics/{key}.html" for key in sorted(used_cats)]
    (out / "sitemap.xml").write_text(render_sitemap(site, pages), encoding="utf-8")
    base = site.get("base_url", "").rstrip("/")
    (out / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {base}/sitemap.xml\n", encoding="utf-8"
    )
    (out / ".nojekyll").write_text("", encoding="utf-8")

    total = sum(1 for _ in out.rglob("*") if _.is_file())
    print(f"빌드 완료 · {total}개 파일 → {out.relative_to(ROOT)}/")
    print(f"  · 호 {len(posts)}개 (최신 {latest['date']}) · 키워드 {len(items)}개 · 토픽 {len(used_cats)}개")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
