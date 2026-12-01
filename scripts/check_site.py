#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
사이트 검증 스크립트 / Site checker
==================================

빌드된 site/ 를 점검한다.
  - 필수 페이지·데이터 파일 존재
  - 모든 내부 링크(href/src)가 실제 파일을 가리키는지
  - XML(피드·사이트맵) 파싱 가능 여부
  - JSON(발행 데이터·검색 인덱스) 파싱 및 필수 필드
  - 각 호의 Top N 키워드 구조

사용법:
    python3 scripts/check_site.py
    python3 scripts/check_site.py --site site
"""
from __future__ import annotations

import argparse
import json
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[1]

REQUIRED = [
    "index.html",
    "archive.html",
    "topics.html",
    "search.html",
    "method.html",
    "404.html",
    "feed.xml",
    "sitemap.xml",
    "robots.txt",
    "assets/style.css",
    "assets/app.js",
    "data/search-index.json",
]


class LinkCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.links: list[tuple[str, str]] = []
        self.ids: set[str] = set()

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if "id" in d:
            self.ids.add(d["id"])
        if tag in ("a", "link") and d.get("href"):
            self.links.append((tag, d["href"]))
        if tag in ("script", "img") and d.get("src"):
            self.links.append((tag, d["src"]))


def check(site_dir: Path) -> int:
    errors: list[str] = []
    warnings: list[str] = []

    for rel in REQUIRED:
        if not (site_dir / rel).exists():
            errors.append(f"필수 파일 없음: {rel}")

    pages = sorted(site_dir.rglob("*.html"))
    if not pages:
        errors.append("HTML 페이지가 없습니다.")

    ids_by_page: dict[Path, set[str]] = {}
    link_data: list[tuple[Path, str]] = []

    for page in pages:
        parser = LinkCollector()
        try:
            parser.feed(page.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{page.relative_to(site_dir)} 파싱 실패: {exc}")
            continue
        ids_by_page[page] = parser.ids
        for tag, href in parser.links:
            link_data.append((page, href))

    internal = external = anchors = 0
    for page, href in link_data:
        if href.startswith(("http://", "https://", "mailto:", "data:")):
            external += 1
            continue
        if href.startswith("#"):
            anchors += 1
            target = href[1:]
            if target and target not in ids_by_page.get(page, set()):
                errors.append(f"{page.relative_to(site_dir)}: 앵커 없음 #{target}")
            continue
        internal += 1
        path_part = urlparse(href)
        target_rel = unquote(path_part.path)
        if not target_rel:
            continue
        target_path = (page.parent / target_rel).resolve()
        if not target_path.exists():
            errors.append(f"{page.relative_to(site_dir)}: 끊어진 링크 {href}")
            continue
        if path_part.fragment and target_path.suffix == ".html":
            frag = unquote(path_part.fragment)
            if target_path in ids_by_page and frag not in ids_by_page[target_path]:
                errors.append(f"{page.relative_to(site_dir)}: {href} 앵커 없음")

    # JSON
    search_index = site_dir / "data" / "search-index.json"
    if search_index.exists():
        try:
            data = json.loads(search_index.read_text(encoding="utf-8"))
            items = data.get("items", [])
            if not items:
                warnings.append("검색 인덱스가 비어 있습니다.")
            for item in items[:1000]:
                missing = {"d", "r", "k", "c", "u"} - set(item)
                if missing:
                    errors.append(f"검색 인덱스 필드 누락 {missing}: {item.get('k')}")
        except json.JSONDecodeError as exc:
            errors.append(f"검색 인덱스 JSON 오류: {exc}")

    posts_dir = site_dir / "data" / "posts"
    post_files = sorted(posts_dir.glob("*.json")) if posts_dir.exists() else []
    if not post_files:
        errors.append("data/posts 에 발행 데이터가 없습니다.")
    for path in post_files:
        try:
            post = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"{path.name} JSON 오류: {exc}")
            continue
        for key in ("date", "date_label", "generated_at", "sources", "top"):
            if key not in post:
                errors.append(f"{path.name}: 필드 누락 {key}")
        top = post.get("top", [])
        if len(top) != 10:
            warnings.append(f"{path.name}: 키워드 {len(top)}개 (10개 아님)")
        ranks = [t.get("rank") for t in top]
        if ranks != list(range(1, len(top) + 1)):
            errors.append(f"{path.name}: 순위가 1..N 연속이 아님 {ranks}")
        for entry in top:
            for key in ("rank", "keyword", "heat", "category", "sources", "summary", "headlines"):
                if key not in entry:
                    errors.append(f"{path.name}: {entry.get('keyword')} 필드 누락 {key}")
            if not entry.get("summary"):
                errors.append(f"{path.name}: {entry.get('keyword')} 요약 없음")
            for src in entry.get("sources", []):
                if not src.get("id") or not src.get("name"):
                    errors.append(f"{path.name}: {entry.get('keyword')} 소스 정보 불완전")

    # XML
    for name in ("feed.xml", "sitemap.xml"):
        path = site_dir / name
        if not path.exists():
            continue
        try:
            ET.parse(path)
        except ET.ParseError as exc:
            errors.append(f"{name} XML 오류: {exc}")

    # 결과
    print(f"페이지 {len(pages)}개 · 내부 링크 {internal}개 · 외부 링크 {external}개 · 앵커 {anchors}개")
    print(f"발행 데이터 {len(post_files)}개")
    for w in warnings:
        print(f"  ⚠ {w}")
    if errors:
        print(f"\n오류 {len(errors)}건")
        for e in errors[:40]:
            print(f"  ✗ {e}")
        return 1
    print("\n✓ 검증 통과")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default="site")
    args = ap.parse_args()
    site_dir = (ROOT / args.site).resolve()
    if not site_dir.exists():
        print(f"사이트 폴더가 없습니다: {site_dir}")
        return 1
    return check(site_dir)


if __name__ == "__main__":
    sys.exit(main())
