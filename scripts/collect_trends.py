#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
일간 통합 트렌드 수집기 / Daily unified trend collector
=====================================================

국내 포털·커뮤니티의 실시간/일간 트렌드 소스를 수집하여
하나의 통합 순위(1~10위)로 병합하고, 각 키워드마다
"왜 떴는지" 요약과 출처 태그를 붙여 JSON으로 저장한다.

사용법:
    python3 scripts/collect_trends.py                 # 오늘(KST) 수집
    python3 scripts/collect_trends.py --date 2026-12-01
    python3 scripts/collect_trends.py --no-enrich      # 뉴스 요약 수집 생략(테스트)
    python3 scripts/collect_trends.py --top 10

출력:
    data/posts/{date}.json   — 해당 날짜의 통합 Top 10 + 소스 상태
    data/latest.json         — 최신 호 사본
    .cache/                  — 원본 응답 캐시(디버깅용, git 제외)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import math
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import quote
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT / "config" / "sources.json"
DATA_DIR = ROOT / "data" / "posts"
CACHE_DIR = ROOT / ".cache"
KST = ZoneInfo("Asia/Seoul")

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
)

WEEKDAYS_KR = ["월", "화", "수", "목", "금", "토", "일"]

# 병합 유사도 계산에서 무시하는 범용 토큰
GENERIC_TOKENS = {
    "관련", "논란", "사건", "소식", "발표", "공개", "화제", "근황", "인터뷰",
    "오늘", "내일", "속보", "종합", "단독", "영상", "사진", "현장", "확인",
    "입장", "반응", "이슈", "검색", "키워드", "뉴스", "기사", "정리", "이유",
    "무슨", "왜", "어디", "누구", "언제", "어떻게", "때문", "라며", "대해",
}

STOP_TOKENS = GENERIC_TOKENS | {
    "그리고", "하지만", "그러나", "이번", "지난", "최근", "현재", "다시",
    "모두", "함께", "대한", "위한", "통해", "따라", "대해", "있는", "없는",
    "한다", "했다", "된다", "됐다", "이다", "아니다", "것으로", "것이다",
    "밝혀", "밝혔다", "전했다", "말했다", "전망", "가능", "필요", "예정",
    "오전", "오후", "기자", "사진", "제공", "자료", "연합뉴스", "뉴시스",
    "속보", "종합", "단독", "인터뷰", "포토", "영상", "라이브",
}


# --------------------------------------------------------------------------
# HTTP
# --------------------------------------------------------------------------
def fetch(url: str, timeout: int = 20, retries: int = 3) -> bytes:
    """GET 요청. 재시도 후 실패하면 예외를 올린다."""
    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": UA,
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.6",
                    "Cache-Control": "no-cache",
                },
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status != 200:
                    raise urllib.error.HTTPError(url, resp.status, "non-200", resp.headers, None)
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if attempt < retries:
                time.sleep(1.2 * attempt)
    raise RuntimeError(f"fetch failed: {url} ({last_err})")


def decode(raw: bytes, fallback: str = "utf-8") -> str:
    """인코딩 추정. 엄격한 UTF-8 디코딩이 성공하면 UTF-8로 본다.

    일부 국내 포털은 meta에 euc-kr을 선언하면서 실제로는 UTF-8을 내려주므로,
    선언보다 실제 바이트를 우선한다.
    """
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        pass
    head = raw[:4096].lower()
    if b"charset=euc-kr" in head or b"charset=cp949" in head:
        return raw.decode("euc-kr", errors="replace")
    for enc in (fallback, "utf-8", "euc-kr"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def cache_write(source_id: str, raw: bytes) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(KST).strftime("%Y%m%d-%H%M%S")
    (CACHE_DIR / f"{stamp}-{source_id}.raw").write_bytes(raw)
    # 최근 5개만 유지
    files = sorted(CACHE_DIR.glob(f"*-{source_id}.raw"))
    for old in files[:-5]:
        old.unlink(missing_ok=True)


def log(msg: str) -> None:
    print(f"[{datetime.now(KST).strftime('%H:%M:%S')}] {msg}", flush=True)


# --------------------------------------------------------------------------
# 텍스트 정규화
# --------------------------------------------------------------------------
BRACKET_RE = re.compile(r"\[[^\]]{0,20}\]|\([^)]{0,20}\)|【[^】]*】")
# 어절 끝 조사. '이/가'는 '스파이'처럼 단어 자체의 끝과 겹치므로 따로 다룬다(strip_iga 참고).
JOSA_RE = re.compile(r"(은|는|을|를|의|에|에서|와|과|도|만|으로|로)$")
# 서술어·인용 꼬리는 키워드가 아니므로 토큰에서 버린다. (예: '아니라고', '한다더라')
PREDICATE_RE = re.compile(
    r"(라고|이라고|라는|이라는|라며|라면|한다|했다|된다|됐다|이다|아니다|입니다|인가|하며|하던)$"
)
# 단어 구분자로 쓰이는 기호(하트·플러스·별 등)는 공백으로 끊는다. (예: '강균성♥유하진')
SYMBOL_RE = re.compile(r"[♥♡♠♣★☆■□●○◆◇▶◀♪※＋+✚]+")
# 문장부호는 공백으로 바꾸되, 숫자 사이의 소수점('4.1조')은 남긴다.
PUNCT_RE = re.compile(r"[·…,!?~]")
DOT_RE = re.compile(r"(?<!\d)\.|\.(?!\d)")
SPACE_RE = re.compile(r"\s+")
# 받침 있는 어간 뒤에 붙어 있지만 '이'가 조사가 아닌 낱말 (조사 제거 예외)
I_WORDS = {"고양이", "호랑이", "종이", "아이"}


def clean_text(text: str) -> str:
    text = BRACKET_RE.sub(" ", text or "")
    text = text.replace("&quot;", '"').replace("&amp;", "&").replace("&#39;", "'")
    text = re.sub(r"[“”\"'‘’<>《》]", " ", text)
    text = SYMBOL_RE.sub(" ", text)
    text = PUNCT_RE.sub(" ", text)
    # 소수점만 보존: '4.1조' → '4.1조', '삼성전자.' → '삼성전자 ', '3.5%' → '3.5%'
    text = DOT_RE.sub(" ", text)
    return SPACE_RE.sub(" ", text).strip()


def norm_keyword(text: str) -> str:
    text = clean_text(text)
    text = text.strip(" -·|:;")
    return SPACE_RE.sub(" ", text).strip()


def _has_jong(char: str) -> bool:
    """한글 음절의 받침 유무."""
    code = ord(char)
    if 0xAC00 <= code <= 0xD7A3:
        return (code - 0xAC00) % 28 != 0
    return False


def strip_iga(t: str) -> str:
    """주격 조사 '이/가'를 문법에 맞을 때만 떼어 낸다.

    '이'는 받침 있는 어간 뒤에, '가'는 받침 없는 어간 뒤에만 조사로 붙는다.
    그래서 '스파이'(어간 '스파'는 받침 없음)는 '이'를 떼지 않고,
    '경찰이'(어간 '경찰'은 받침 있음)는 '경찰'로 정규화한다.
    """
    if len(t) < 3 or t in I_WORDS:
        return t
    last, stem = t[-1], t[:-1]
    if last == "이" and _has_jong(stem[-1]):
        return stem
    if last == "가" and not _has_jong(stem[-1]):
        return stem
    return t


def tokens(text: str) -> list[str]:
    """키워드/제목을 비교 가능한 토큰 목록으로."""
    cleaned = norm_keyword(text)
    out = []
    for tok in cleaned.split(" "):
        t = tok.strip()
        if not t:
            continue
        t = JOSA_RE.sub("", t) if len(t) > 2 else t
        t = strip_iga(t)
        if PREDICATE_RE.search(t):
            continue
        t = t.lower()
        if len(t) <= 1:
            continue
        if t in STOP_TOKENS:
            continue
        out.append(t)
    return out


def token_similarity(a: list[str], b: list[str]) -> float:
    if not a or not b:
        return 0.0
    sa, sb = set(a), set(b)
    inter = len(sa & sb)
    union = len(sa | sb)
    jaccard = inter / union if union else 0.0
    if sa == sb:
        return 1.0
    if sa <= sb or sb <= sa:
        small, large = (sa, sb) if len(sa) <= len(sb) else (sb, sa)
        containment = 0.6 + 0.4 * (len(small) / len(large))
        jaccard = max(jaccard, containment)
    # 같은 사건을 다른 각도로 지칭한 경우(예: '대전 30대 흉기' / '대전 여성 흉기 피습 사망')
    if len(sa) >= 2 and len(sb) >= 2 and inter >= 2:
        ratio = inter / min(len(sa), len(sb))
        if ratio >= 0.6:
            jaccard = max(jaccard, 0.55)
    return jaccard


JOSA_PAIRS = [("으로", "로"), ("은", "는"), ("이", "가"), ("을", "를"), ("과", "와")]


def polish_keyword(keyword: str) -> str:
    """소스가 사진 캡션식으로 내놓은 표현을 다듬는다. (예: '지시하는 강성형 감독' → '강성형 감독')"""
    parts = keyword.split()
    if len(parts) >= 2 and re.search(r"(하는|되는|했던|하던|됐던)$", parts[0]):
        return " ".join(parts[1:])
    return keyword


def josa(word: str, pair: tuple[str, str]) -> str:
    """받침 유무에 따라 조사를 고른다. pair=(받침있을때, 없을때)."""
    if not word:
        return pair[1]
    ch = word.strip()[-1]
    code = ord(ch)
    if 0xAC00 <= code <= 0xD7A3:
        has_jong = (code - 0xAC00) % 28 != 0
        return pair[0] if has_jong else pair[1]
    return pair[1]


def korean_date(d: datetime) -> str:
    return f"{d.year}년 {d.month}월 {d.day}일 {WEEKDAYS_KR[d.weekday()]}요일"


def short_date(iso: str) -> str:
    try:
        dt = datetime.fromisoformat(iso)
        return f"{dt.month}/{dt.day} {dt.hour:02d}:{dt.minute:02d}"
    except Exception:  # noqa: BLE001
        return ""


def parse_pubdate(value: str | None) -> str | None:
    if not value:
        return None
    try:
        dt = parsedate_to_datetime(value)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=KST)
        return dt.astimezone(KST).isoformat(timespec="seconds")
    except Exception:  # noqa: BLE001
        return None


# --------------------------------------------------------------------------
# 소스 어댑터
# --------------------------------------------------------------------------
def collect_google_trends(src: dict) -> dict:
    raw = fetch(src["url"])
    cache_write(src["id"], raw)
    text = raw.decode("utf-8", errors="replace")
    ns = {"ht": "https://trends.google.com/trending/rss"}
    root = ET.fromstring(text)
    items = []
    for idx, item in enumerate(root.iter("item"), start=1):
        title = norm_keyword(item.findtext("title") or "")
        if not title:
            continue
        news = []
        for n in item.findall("ht:news_item", ns):
            news.append(
                {
                    "title": clean_text(n.findtext("ht:news_item_title", default="", namespaces=ns)),
                    "url": (n.findtext("ht:news_item_url", default="", namespaces=ns) or "").strip(),
                    "source": clean_text(n.findtext("ht:news_item_source", default="", namespaces=ns)),
                }
            )
        items.append(
            {
                "keyword": title,
                "rank": idx,
                "status": None,
                "traffic": (item.findtext("ht:approx_traffic", default="", namespaces=ns) or "").strip(),
                "link": "https://trends.google.com/trending?geo=KR",
                "news": news[:3],
            }
        )
    return {"items": items, "note": f"{len(items)}개 급상승 검색어"}


def collect_daum_trend(src: dict) -> dict:
    raw = fetch(src["url"])
    cache_write(src["id"], raw)
    text = decode(raw)
    marker = text.find('"REALTIME_TREND_TOP"')
    if marker < 0:
        raise RuntimeError("다음 실시간 트렌드 슬롯을 찾지 못함")
    kpos = text.find('"keywords":[', marker)
    if kpos < 0:
        raise RuntimeError("다음 실시간 트렌드 키워드 배열을 찾지 못함")
    arr_start = text.index("[", kpos)
    depth, end, in_str, esc = 0, -1, False, False
    for i in range(arr_start, min(len(text), arr_start + 200_000)):
        ch = text[i]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                end = i + 1
                break
    if end < 0:
        raise RuntimeError("다음 실시간 트렌드 JSON 파싱 실패")
    data = json.loads(text[arr_start:end])
    updated = re.search(r'"updatedAt":"([^"]+)"', text[marker : marker + 400])
    items = []
    for row in data:
        kw = norm_keyword(row.get("keyword") or "")
        if not kw:
            continue
        rank = row.get("displayRank") or row.get("rank") or len(items) + 1
        items.append(
            {
                "keyword": kw,
                "rank": int(rank),
                "status": str(row.get("status") or ""),
                "link": "https://search.daum.net/search?w=tot&DA=RT1&q=" + quote(kw),
                "news": [],
            }
        )
    items.sort(key=lambda x: x["rank"])
    for i, it in enumerate(items, start=1):
        it["rank"] = i
    return {
        "items": items,
        "note": f"{len(items)}개 키워드"
        + (f" (갱신 {updated.group(1)[11:16]})" if updated else ""),
    }


def collect_nate_issue(src: dict) -> dict:
    """네이트 홈의 실시간 이슈 키워드.

    홈페이지는 1~5위 / 6~10위를 번갈아 노출하므로, 몇 초 간격으로 여러 번
    요청해 두 구간을 합친다(최대 6회, 약 20초).
    """
    found: dict[int, dict] = {}
    attempts = 0
    for attempt in range(6):
        attempts += 1
        raw = fetch(src["url"])
        if attempt == 0:
            cache_write(src["id"], raw)
        text = decode(raw)
        for li in re.findall(r"<li>\s*<div class=\"slide-content\">(.*?)</div>\s*</li>", text, re.S):
            rank_m = re.search(r'class="num_rank">(\d+)</span>', li)
            kw_m = re.search(r'class="txt_rank">([^<]+)</span>', li)
            if not (rank_m and kw_m):
                continue
            kw = norm_keyword(kw_m.group(1))
            rank = int(rank_m.group(1))
            if not kw or rank in found:
                continue
            state = None
            if 'class="fc new"' in li:
                state = "new"
            elif 'class="fc up"' in li:
                state = "up"
            elif 'class="fc down"' in li:
                state = "down"
            found[rank] = {
                "keyword": kw,
                "rank": rank,
                "status": state,
                "link": "https://news.nate.com/search?q=" + quote(kw),
                "news": [],
            }
        if len(found) >= 8:
            break
        time.sleep(3.8)

    items = [found[r] for r in sorted(found)]
    if not items:
        raise RuntimeError("네이트 실시간 이슈 파싱 결과 없음")
    return {
        "items": items,
        "list_size": 10,
        "note": f"{len(items)}개 이슈 키워드 (확인 {attempts}회)",
    }


def collect_signal_realtime(src: dict) -> dict:
    raw = fetch(src["url"])
    cache_write(src["id"], raw)
    data = json.loads(raw.decode("utf-8", errors="replace"))
    top = data.get("top10") or []
    items = []
    for row in top:
        kw = norm_keyword(row.get("keyword") or "")
        if not kw:
            continue
        state = row.get("state")
        items.append(
            {
                "keyword": kw,
                "rank": int(row.get("rank") or len(items) + 1),
                "status": {"+": "up", "-": "down", "n": "new"}.get(state, None),
                "link": "https://signal.bz/",
                "news": [],
                "summary_url": row.get("summary"),
            }
        )
    items.sort(key=lambda x: x["rank"])
    if not items:
        raise RuntimeError("시그널 Top10 없음")
    now = data.get("now")
    note = f"{len(items)}개 키워드"
    if isinstance(now, (int, float)):
        note += " (기준 " + datetime.fromtimestamp(now / 1000, KST).strftime("%H:%M") + ")"
    return {"items": items, "note": note}


def collect_nate_news_rank(src: dict) -> dict:
    raw = fetch(src["url"])
    cache_write(src["id"], raw)
    text = decode(raw)
    titles = []
    for m in re.finditer(
        r'<h2 class="tit">(.*?)</h2>.*?<span class="medium">(.*?)<em>([\d-]+)</em></span>',
        text,
        re.S,
    ):
        title = clean_text(re.sub(r"<[^>]+>", "", m.group(1)))
        source = clean_text(re.sub(r"<[^>]+>", "", m.group(2)))
        if title:
            titles.append({"title": title, "source": source, "date": m.group(3)})
    if not titles:
        # 폴백: 제목만
        for m in re.finditer(r'<h2 class="tit">(.*?)</h2>', text, re.S):
            title = clean_text(re.sub(r"<[^>]+>", "", m.group(1)))
            if title:
                titles.append({"title": title, "source": "", "date": ""})
    if not titles:
        raise RuntimeError("네이트 랭킹 헤드라인 파싱 실패")
    return {"items": [], "headlines": titles, "note": f"헤드라인 {len(titles)}건"}


def collect_google_news_top(src: dict) -> dict:
    raw = fetch(src["url"])
    cache_write(src["id"], raw)
    text = raw.decode("utf-8", errors="replace")
    titles = []
    for m in re.finditer(r"<item>(.*?)</item>", text, re.S):
        block = m.group(1)
        t = re.search(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", block, re.S)
        s = re.search(r'<source url="[^"]*">(.*?)</source>', block, re.S)
        p = re.search(r"<pubDate>(.*?)</pubDate>", block, re.S)
        if not t:
            continue
        title = clean_text(t.group(1))
        if title:
            titles.append(
                {
                    "title": title,
                    "source": clean_text(s.group(1)) if s else "",
                    "published": parse_pubdate(p.group(1) if p else None),
                }
            )
    if not titles:
        raise RuntimeError("구글 뉴스 헤드라인 없음")
    return {"items": [], "headlines": titles, "note": f"헤드라인 {len(titles)}건"}


ADAPTERS = {
    "google_trends": collect_google_trends,
    "daum_trend": collect_daum_trend,
    "nate_issue": collect_nate_issue,
    "signal_realtime": collect_signal_realtime,
    "nate_news_rank": collect_nate_news_rank,
    "google_news_top": collect_google_news_top,
}


# --------------------------------------------------------------------------
# 헤드라인에서 키워드 추출 (headline 소스용)
# --------------------------------------------------------------------------
TOKEN_RE = re.compile(r"[가-힣]{2,}|[A-Za-z][A-Za-z0-9&+\-]{1,}|\d{2,}")


def headline_tokens(title: str) -> list[str]:
    out = []
    for raw in TOKEN_RE.findall(title):
        t = raw.lower()
        if t in STOP_TOKENS:
            continue
        out.append(t)
    return out


def extract_from_headlines(headlines: list[dict], src: dict, max_items: int = 12) -> dict:
    """헤드라인 제목에서 반복 등장하는 2~3어절 표현을 키워드 후보로 뽑는다."""
    df: Counter[str] = Counter()
    surface: dict[str, str] = {}
    for h in headlines:
        toks = headline_tokens(h["title"])
        grams = set()
        for n in (2, 3):
            for i in range(len(toks) - n + 1):
                gram = toks[i : i + n]
                if gram[0] in STOP_TOKENS or gram[-1] in STOP_TOKENS:
                    continue
                key = " ".join(gram)
                grams.add(key)
                if key not in surface:
                    surface[key] = " ".join(
                        [w for w in h["title"].split() if w.lower().startswith(gram[-1][:1])][:0]
                    ) or key
        for g in grams:
            df[g] += 1
    ranked = [(g, c) for g, c in df.items() if c >= 3]
    ranked.sort(key=lambda x: (-x[1], -len(x[0])))
    # 긴 표현이 짧은 표현을 포함하면 긴 쪽만 남긴다
    picked: list[tuple[str, int]] = []
    for g, c in ranked:
        if any(g in p and c <= pc for p, pc in picked):
            continue
        picked.append((g, c))
        if len(picked) >= max_items:
            break
    items = []
    for i, (g, c) in enumerate(picked, start=1):
        items.append(
            {
                "keyword": g,
                "rank": i,
                "status": None,
                "link": src["home"],
                "news": [],
                "mentions": c,
                "derived": "headline",
            }
        )
    return {"items": items, "headlines": headlines, "note": f"헤드라인 {len(headlines)}건"}


# --------------------------------------------------------------------------
# 병합 · 점수화
# --------------------------------------------------------------------------
def build_clusters(entries: list[dict]) -> list[dict]:
    """(소스, 키워드) 엔트리를 유사도 기반으로 병합해 클러스터 생성."""
    ordered = sorted(entries, key=lambda e: -e["strength"])
    clusters: list[dict] = []
    for entry in ordered:
        toks = tokens(entry["keyword"])
        if not toks:
            continue
        best, best_sim = None, 0.0
        for cl in clusters:
            sim = max(token_similarity(toks, m["tokens"]) for m in cl["members"])
            if sim > best_sim:
                best, best_sim = cl, sim
        if best is not None and best_sim >= 0.5:
            best["members"].append({**entry, "tokens": toks})
        else:
            clusters.append({"members": [{**entry, "tokens": toks}]})
    return clusters


def score_cluster(cluster: dict, max_possible: float) -> dict:
    by_source: dict[str, list[dict]] = defaultdict(list)
    for m in cluster["members"]:
        by_source[m["source_id"]].append(m)

    score = 0.0
    top3_sources = 0
    for sid, members in by_source.items():
        members.sort(key=lambda m: -m["strength"])
        score += members[0]["strength"]
        score += 0.25 * sum(m["strength"] for m in members[1:])
        if members[0]["rank"] <= 3:
            top3_sources += 1
    n_src = len(by_source)
    score += 18.0 * (n_src - 1)
    score += 8.0 * max(0, min(3, top3_sources) - 1)

    # 대표 표기: 가장 강한 소스의 핵심어를 모두 담은 더 구체적인 표기가 있으면 그것을 쓴다
    flat = sorted(cluster["members"], key=lambda m: (-m["strength"], m.get("derived") == "headline"))
    rep = flat[0]
    keyword = rep["keyword"]
    rep_tokens = set(tokens(rep["keyword"]))
    supersets = [
        m
        for m in flat[:8]
        if not m.get("derived")
        and rep_tokens
        and rep_tokens <= set(tokens(m["keyword"]))
        and m["strength"] >= rep["strength"] * 0.5
        and len(m["keyword"].split()) <= 7
    ]
    if supersets:
        keyword = max(supersets, key=lambda m: (len(m["keyword"].split()), m["strength"]))["keyword"]
    keyword = polish_keyword(keyword)

    statuses = {m.get("status") for m in cluster["members"]}
    if "new" in statuses:
        momentum = "new"
    elif "up" in statuses:
        momentum = "rising"
    elif "down" in statuses:
        momentum = "falling"
    else:
        momentum = "steady"

    traffic = next((m.get("traffic") for m in cluster["members"] if m.get("traffic")), "")

    sources = []
    for sid, members in sorted(by_source.items(), key=lambda kv: -max(m["strength"] for m in kv[1])):
        best = max(members, key=lambda m: m["strength"])
        sources.append(
            {
                "id": sid,
                "name": best["source_name"],
                "rank": best["rank"],
                "link": best.get("link") or "",
            }
        )

    variants = []
    for m in flat:
        kw = m["keyword"]
        if kw != keyword and kw not in variants and len(variants) < 4:
            variants.append(kw)

    return {
        "keyword": keyword,
        "score": round(score, 1),
        "score_ratio": score / max_possible if max_possible else 0,
        "momentum": momentum,
        "traffic": traffic,
        "sources": sources,
        "source_count": n_src,
        "variants": variants,
        "members": cluster["members"],
    }


def reinforce_with_headlines(clusters: list[dict], headline_pool: list[dict]) -> list[dict]:
    """헤드라인 소스에서 키워드와 겹치는 제목이 확인되면 추가 근거로 반영한다."""
    by_src: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for h in headline_pool:
        by_src[(h["source_id"], h["source_name"])].append(h)

    for cl in clusters:
        kt = set(tokens(cl["keyword"]))
        threshold = max(1, math.ceil(len(kt) * 0.6)) if kt else 9
        hits_total = 0
        for (sid, sname), heads in by_src.items():
            if any(s["id"] == sid for s in cl["sources"]):
                continue
            matches = [h for h in heads if len(kt & set(tokens(h["title"]))) >= threshold]
            if not matches:
                continue
            cl["sources"].append(
                {
                    "id": sid,
                    "name": sname,
                    "rank": None,
                    "kind": "headline",
                    "matches": len(matches),
                    "link": "",
                }
            )
            cl["source_count"] += 1
            cl["score"] += min(12.0, 4.0 * len(matches))
            hits_total += len(matches)
        cl["headline_hits"] = hits_total
    return clusters


# --------------------------------------------------------------------------
# 뉴스 요약 ("왜 떴는지")
# --------------------------------------------------------------------------
CATEGORY_ORDER = ["politics", "society", "economy", "entertainment", "sports", "world", "tech", "life"]
LATIN_WORD_RE = re.compile(r"^[A-Za-z][A-Za-z0-9&+\-]*$")


def classify(config: dict, keyword: str, headlines: list[dict]) -> tuple[str, str]:
    """키워드 자체와 대표 헤드라인을 사전과 대조해 분야를 정한다."""
    cats = {c["key"]: c for c in config["categories"]}
    kw_text = keyword.lower()
    head_texts = [(h.get("title") or "").lower() for h in headlines[:3]]
    weights = [4.0, 2.0, 1.0, 0.5]
    scores: Counter[str] = Counter()
    matched_words: Counter[str] = Counter()

    def hit(text: str, word: str) -> bool:
        w = word.lower()
        if LATIN_WORD_RE.match(w):
            return re.search(rf"(?<![a-z0-9]){re.escape(w)}(?![a-z0-9])", text) is not None
        return w in text

    for key, cat in cats.items():
        for w in cat["words"]:
            if hit(kw_text, w):
                scores[key] += weights[0]
                matched_words[key] += 1
            for i, text in enumerate(head_texts):
                if hit(text, w):
                    scores[key] += weights[min(i + 1, len(weights) - 1)]
                    matched_words[key] += 1
                    break
    if not scores or max(scores.values()) < 2:
        return "general", "종합"
    best = max(scores.items(), key=lambda kv: (kv[1], matched_words[kv[0]]))[0]
    return best, cats[best]["label"]


def _parse_news_feed(text: str, key_tokens: set[str]) -> list[dict]:
    out = []
    for m in re.finditer(r"<item>(.*?)</item>", text, re.S):
        block = m.group(1)

        def pick(tag):
            mm = re.search(rf"<{tag}>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</{tag}>", block, re.S)
            return mm.group(1) if mm else ""

        title_raw = pick("title")
        link = pick("link")
        pub = pick("pubDate")
        src_m = re.search(r'<source url="[^"]*">(.*?)</source>', block, re.S)
        source = clean_text(src_m.group(1)) if src_m else ""
        title = (
            clean_text(re.sub(rf"\s*-\s*{re.escape(source)}$", "", title_raw))
            if source
            else clean_text(title_raw)
        )
        if not title or title.startswith("Google 뉴스"):
            continue
        overlap = len(key_tokens & set(tokens(title)))
        if key_tokens and overlap == 0:
            continue
        out.append(
            {
                "title": title,
                "source": source,
                "link": link,
                "published": parse_pubdate(pub),
                "overlap": overlap,
            }
        )
    return out


ROLE_TOKENS = {
    "배우", "가수", "감독", "선수", "국회의원", "의원", "작가", "교수", "변호사",
    "의사", "대표", "회장", "사장", "전", "현", "단독", "오늘", "내일",
}


def google_news_search(keyword: str, limit: int = 6, reference: datetime | None = None) -> list[dict]:
    """구글 뉴스 검색 RSS로 키워드 관련 최신 보도를 모은다.

    - 따옴표 정확 구문 검색 → 결과가 적으면 일반 검색으로 재시도
    - 직책·수식어를 뺀 핵심어로도 한 번 더 시도
    - 기준 시각 대비 최근 보도를 우선하고, 오래된 기사는 뒤로 밀어낸다
    """
    key_tokens = set(tokens(keyword))
    ref = reference or datetime.now(KST)
    simplified = " ".join([t for t in keyword.split() if t not in ROLE_TOKENS]).strip()
    queries = [f'"{keyword}"', keyword]
    if simplified and simplified != keyword:
        queries.append(f'"{simplified}"')
        queries.append(simplified)

    collected: list[dict] = []
    for q in queries:
        url = (
            "https://news.google.com/rss/search?q="
            + quote(q)
            + "&hl=ko&gl=KR&ceid=KR:ko"
        )
        try:
            raw = fetch(url, timeout=20, retries=2)
        except Exception as exc:  # noqa: BLE001
            log(f"  · 뉴스 검색 실패 ({keyword}): {exc}")
            continue
        items = _parse_news_feed(raw.decode("utf-8", errors="replace"), key_tokens)
        collected.extend(items)
        if len(items) >= 3:
            break
        time.sleep(0.3)

    # 같은 제목 중복 제거
    seen, uniq = set(), []
    for item in collected:
        k = item["title"][:40]
        if k in seen:
            continue
        seen.add(k)
        uniq.append(item)

    def age_days(item: dict) -> float:
        if not item.get("published"):
            return 3.0
        try:
            return (ref - datetime.fromisoformat(item["published"])).total_seconds() / 86400
        except Exception:  # noqa: BLE001
            return 3.0

    def ts(item: dict) -> float:
        try:
            return datetime.fromisoformat(item["published"]).timestamp() if item.get("published") else 0.0
        except Exception:  # noqa: BLE001
            return 0.0

    def bucket(item: dict) -> int:
        age = age_days(item)
        # 3일 이내 최우선, 2주 이내 차선, 그 외 후순
        return 0 if age <= 3 else (1 if age <= 14 else 2)

    uniq.sort(key=lambda h: (bucket(h), -h["overlap"], -ts(h)))
    return uniq[:limit]


def compose_summary(
    cluster: dict,
    rank: int,
    date: datetime,
    category_label: str,
    headlines: list[dict],
    source_names: list[str],
) -> tuple[list[str], str]:
    kw = cluster["keyword"]
    eun = josa(kw, ("은", "는"))
    seed = int(hashlib.md5(kw.encode("utf-8")).hexdigest()[:6], 16)
    paras: list[str] = []

    # 1) 통합 순위와 수집 근거
    n_src = len(source_names)
    if n_src <= 1:
        src_phrase = f"{source_names[0]}에서 포착됐다" if source_names else "여러 소스의 목록에 올랐다"
    elif n_src == 2:
        joiner = josa(source_names[0], ("과", "와"))
        src_phrase = f"{source_names[0]}{joiner} {source_names[1]}에서 동시에 포착됐다"
    else:
        src_phrase = f"{source_names[0]}·{source_names[1]}·{source_names[2]} 등 {n_src}개 소스에서 동시에 포착됐다"

    lead = f"{kw}{eun} {korean_date(date)} "
    opening = [
        "국내 포털·커뮤니티 트렌드를 통합한 결과 {rank}위에 올랐다",
        "국내 포털·커뮤니티의 하루 통합 순위에서 {rank}위를 기록했다",
        "포털과 커뮤니티의 실시간 목록을 합산한 통합 순위 {rank}위에 이름을 올렸다",
    ][seed % 3].format(rank=rank)
    lead += opening + ". " + src_phrase + "."
    momentum_note = {
        "new": " 오늘 순위에 처음 진입한 신규 키워드다.",
        "rising": " 전날보다 순위가 올라 상승세를 보였다.",
        "falling": " 순위는 전날보다 소폭 내렸다.",
        "steady": "",
    }[cluster["momentum"]]
    lead += momentum_note
    if cluster.get("traffic"):
        lead += f" 구글 트렌드 기준 24시간 검색량은 {cluster['traffic']} 수준이다."
    paras.append(lead)

    # 2) 보도 맥락
    if headlines:
        h1 = headlines[0]
        line = f"{['대표 보도는', '가장 눈에 띄는 보도는', '핵심 보도는'][seed % 3]} 「{h1['title']}」"
        if h1.get("source"):
            line += f"({h1['source']})"
        line += "다."
        paras.append(line)
        if len(headlines) > 1:
            h2 = headlines[1]
            line2 = "관련 보도로는 "
            if h2.get("source"):
                line2 += f"「{h2['title']}」({h2['source']})"
            else:
                line2 += f"「{h2['title']}」"
            line2 += " 등이 함께 확인된다."
            paras.append(line2)
    else:
        if cluster.get("stale_headlines"):
            old = cluster["stale_headlines"][0]
            line = f"이날 기준 최신 보도는 확인되지 않는다. 검색되는 가장 최근 기사는 「{old['title']}」"
            if old.get("source"):
                line += f"({old['source']})"
            line += "다."
            paras.append(line)
        else:
            paras.append("관련 보도가 아직 충분히 수집되지 않아, 소스 목록에서의 등장만 확인된 상태다.")

    # 3) 확산 경위
    if cluster.get("headline_hits"):
        paras.append(
            f"이날 주요 뉴스 헤드라인에서도 관련 표현이 {cluster['headline_hits']}건 포착되며 이슈가 뒷받침됐다."
        )
    if cluster.get("variants"):
        var = ", ".join(f"'{v}'" for v in cluster["variants"][:3])
        paras.append(f"같은 이슈가 {var} 등 비슷한 표현으로도 함께 검색됐다.")

    kw_norm = norm_keyword(kw)
    pick = next((h for h in headlines if norm_keyword(h["title"]) != kw_norm), None)
    short_source = pick or (headlines[0] if headlines else None)
    short = short_source["title"] if short_source else f"{category_label} 이슈로 순위권에 오른 키워드"
    if len(short) > 80:
        short = short[:78].rstrip() + "…"
    return paras, short


# --------------------------------------------------------------------------
# 메인 파이프라인
# --------------------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", help="발행 날짜 YYYY-MM-DD (기본: 오늘 KST)")
    ap.add_argument("--top", type=int, default=10)
    ap.add_argument("--no-enrich", action="store_true", help="뉴스 요약 수집 생략")
    ap.add_argument("--max-enrich", type=int, default=12, help="요약을 수집할 후보 수")
    args = ap.parse_args()

    now = datetime.now(KST)
    if args.date:
        date = datetime.strptime(args.date, "%Y-%m-%d").replace(tzinfo=KST, hour=now.hour, minute=now.minute)
    else:
        date = now
    date_key = date.strftime("%Y-%m-%d")

    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    sources = [s for s in config["sources"] if s.get("enabled", True)]
    log(f"수집 시작 · {date_key} · 소스 {len(sources)}개")

    statuses = []
    entries: list[dict] = []
    headline_pool: list[dict] = []

    for src in sources:
        adapter = ADAPTERS.get(src["id"])
        started = time.time()
        status = {
            "id": src["id"],
            "name": src["name"],
            "kind": src["kind"],
            "url": src["url"],
            "home": src.get("home", src["url"]),
            "weight": src["weight"],
            "status": "ok",
            "items": 0,
            "note": "",
            "error": None,
            "elapsed_ms": 0,
        }
        try:
            result = adapter(src)
            if src["kind"] == "headline":
                heads = result.get("headlines") or []
                status["items"] = len(heads)
                headline_pool.extend([{**h, "source_name": src["name"], "source_id": src["id"]} for h in heads])
                extracted = extract_from_headlines(heads, src)
                extra = (
                    f" · 추출 키워드 {len(extracted['items'])}개"
                    if extracted["items"]
                    else " · 통합 순위 보강에 사용"
                )
                status["note"] = extracted["note"] + extra
                items = extracted["items"]
                list_size = 12
            else:
                items = result["items"]
                status["items"] = len(items)
                status["note"] = result.get("note", "")
                list_size = result.get("list_size", len(items))
            status["elapsed_ms"] = int((time.time() - started) * 1000)

            n = max(len(items), list_size) or 1
            for it in items:
                rank_score = 100.0 * max(0, n - it["rank"] + 1) / n
                entries.append(
                    {
                        "keyword": it["keyword"],
                        "rank": it["rank"],
                        "status": it.get("status"),
                        "traffic": it.get("traffic", ""),
                        "link": it.get("link", ""),
                        "news": it.get("news", []) or [],
                        "derived": it.get("derived"),
                        "mentions": it.get("mentions"),
                        "source_id": src["id"],
                        "source_name": src["name"],
                        "weight": src["weight"],
                        "strength": rank_score * src["weight"],
                    }
                )
            log(f"  ✓ {src['name']}: {status['items']}건 ({status['elapsed_ms']}ms)")
        except Exception as exc:  # noqa: BLE001
            status["status"] = "error"
            status["error"] = str(exc)[:300]
            status["elapsed_ms"] = int((time.time() - started) * 1000)
            log(f"  ✗ {src['name']}: {exc}")
        statuses.append(status)

    ok = [s for s in statuses if s["status"] == "ok"]
    if len([s for s in ok if s["kind"] == "keyword"]) < 2:
        log("키워드 소스가 2개 미만이라 통합 순위를 만들 수 없습니다.")
        return 1

    clusters = build_clusters(entries)
    max_possible = 100.0 * 1.0 + 0.0
    scored = [score_cluster(c, max_possible) for c in clusters]
    scored = reinforce_with_headlines(scored, headline_pool)
    scored.sort(key=lambda c: -c["score"])
    log(f"후보 {len(entries)}건 → 클러스터 {len(scored)}개")

    # 상위 후보 (요약 수집 대상)
    candidates = scored[: max(args.top, args.max_enrich) if not args.no_enrich else args.top]

    # 요약용 뉴스 수집
    for cl in candidates:
        if args.no_enrich:
            cl["headlines"] = []
            continue
        trend_news = []
        for m in cl["members"]:
            for n in m.get("news") or []:
                if n.get("title"):
                    trend_news.append(
                        {
                            "title": n["title"],
                            "source": n.get("source", ""),
                            "link": n.get("url", ""),
                            "published": None,
                            "overlap": 9,
                        }
                    )
        searched = google_news_search(cl["keyword"], limit=5, reference=date)
        time.sleep(0.45)
        merged, seen = [], set()
        kw_norm = norm_keyword(cl["keyword"])
        for item in trend_news + searched:
            title = item.get("title", "").strip()
            if not title or title[:40] in seen:
                continue
            # 키워드 자체가 제목인 보도(검색 결과 목록형)는 요약에 쓰지 않는다
            if norm_keyword(title) == kw_norm:
                continue
            seen.add(title[:40])
            merged.append(item)
        merged.sort(key=lambda h: h.get("published") or "", reverse=True)
        merged.sort(key=lambda h: -h.get("overlap", 0))

        # 오래된 기사만 걸러지면 최신성 문제를 숨기지 않고 그대로 표시한다
        def is_fresh(h: dict) -> bool:
            if not h.get("published"):
                return True  # 구글 트렌드가 묶어준 당일 보도
            try:
                return (date - datetime.fromisoformat(h["published"])).days <= 14
            except Exception:  # noqa: BLE001
                return True

        fresh = [h for h in merged if is_fresh(h)]
        cl["headlines"] = fresh[:4]
        cl["stale_headlines"] = [] if fresh else merged[:1]
        log(f"  · 요약: {cl['keyword']} ← 보도 {len(cl['headlines'])}건" + (" (최신 보도 없음)" if not fresh else ""))

    top = []
    max_score = max((c["score"] for c in candidates), default=1.0)
    for i, cl in enumerate(scored[: args.top], start=1):
        cat_key, cat_label = classify(config, cl["keyword"], cl.get("headlines", []))
        source_names = [s["name"] for s in cl["sources"] if s.get("kind") != "headline"]
        summary, short = compose_summary(cl, i, date, cat_label, cl.get("headlines", []), source_names)
        heat = round(100 * cl["score"] / max_score) if max_score else 0
        heat = max(heat, 15)
        top.append(
            {
                "rank": i,
                "keyword": cl["keyword"],
                "heat": min(heat, 100),
                "score": cl["score"],
                "momentum": cl["momentum"],
                "category": {"key": cat_key, "label": cat_label},
                "traffic": cl.get("traffic", ""),
                "source_count": cl["source_count"],
                "sources": cl["sources"],
                "headline_hits": cl.get("headline_hits", 0),
                "variants": cl["variants"],
                "summary": summary,
                "summary_short": short,
                "headlines": [
                    {
                        "title": h["title"],
                        "source": h.get("source", ""),
                        "link": h.get("link", ""),
                        "published": h.get("published"),
                    }
                    for h in cl.get("headlines", [])
                ],
            }
        )

    payload = {
        "date": date_key,
        "weekday": WEEKDAYS_KR[date.weekday()],
        "date_label": korean_date(date),
        "generated_at": now.isoformat(timespec="seconds"),
        "timezone": "Asia/Seoul",
        "title": f"{date.month}월 {date.day}일 통합 트렌드 Top {len(top)}",
        "sources": statuses,
        "source_ok": len(ok),
        "source_total": len(statuses),
        "stats": {
            "candidates": len(entries),
            "clusters": len(scored),
            "headline_pool": len(headline_pool),
        },
        "top": top,
    }

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    out_path = DATA_DIR / f"{date_key}.json"
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "data" / "latest.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    log(f"저장 완료 → {out_path.relative_to(ROOT)}")

    print()
    for row in top:
        srcs = "/".join(s["id"] for s in row["sources"])
        print(f"{row['rank']:2d}. {row['keyword']}  [{row['category']['label']}] heat={row['heat']} ({srcs})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
