# Graph Report - manmool-example-site  (2026-12-10)

## Corpus Check
- 31 files · ~72,296 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: .xml 1)

## Summary
- 186 nodes · 346 edges · 19 communities (16 shown, 3 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 13 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- janggi.js
- baduk.js
- graphify.yml
- yutnori.js
- omok.js
- calendar.js
- admin.js
- 만물 — 예시 사이트
- korean-date.js
- stamp.js
- map.js
- site-config.js
- dialect.js
- renderChips
- naming.js
- site.js

## God Nodes (most connected - your core abstractions)
1. `aiThrow()` - 9 edges
2. `draw()` - 9 edges
3. `throwSticks()` - 9 edges
4. `만물 — 예시 사이트` - 9 edges
5. `search()` - 8 edges
6. `neighbors()` - 8 edges
7. `render()` - 7 edges
8. `draw()` - 7 edges
9. `animateMove()` - 7 edges
10. `applyMove()` - 7 edges

## Surprising Connections (you probably didn't know these)
- None detected - all connections are within the same source files.

## Import Cycles
- None detected.

## Communities (19 total, 3 thin omitted)

### Community 0 - "janggi.js"
Cohesion: 0.22
Nodes (22): aiTurn(), allMoves(), applyMove(), count(), doMove(), evaluate(), generalsFacing(), glyph() (+14 more)

### Community 1 - "baduk.js"
Cohesion: 0.25
Nodes (19): aiTurn(), chooseMove(), draw(), drawStone(), endGame(), flash(), groupAt(), idx() (+11 more)

### Community 2 - "graphify.yml"
Cohesion: 0.10
Nodes (20): concurrency, cancel-in-progress, group, GRAPHIFY_BACKEND, env, name, runs-on, steps (+12 more)

### Community 3 - "yutnori.js"
Cohesion: 0.31
Nodes (19): aiChoose(), aiThrow(), animateMove(), applyMove(), bestRoute(), draw(), endTurn(), moveNode() (+11 more)

### Community 4 - "omok.js"
Cohesion: 0.36
Nodes (12): aiMove(), candidates(), clickPoint(), draw(), findWin(), inb(), lineInfo(), place() (+4 more)

### Community 5 - "calendar.js"
Cohesion: 0.45
Nodes (9): boot(), dateAt(), dayDiff(), fromISO(), renderHolidays(), renderMonth(), renderMonthChips(), renderTerms() (+1 more)

### Community 6 - "admin.js"
Cohesion: 0.47
Nodes (9): barHeights(), renderAds(), renderAll(), renderNoticePreview(), renderStats(), renderSummary(), save(), T() (+1 more)

### Community 7 - "만물 — 예시 사이트"
Cohesion: 0.20
Nodes (9): Graphify (선택), 관리자 화면 지우기, 광고 자리 (예시 광고), 로컬에서 보기, 만물 — 예시 사이트, 올리기, 자료 출처, 콘텐츠 고치기 (+1 more)

### Community 8 - "korean-date.js"
Cohesion: 0.43
Nodes (4): atNoon(), daysBetween(), nextHoliday(), nextTerm()

### Community 9 - "stamp.js"
Cohesion: 0.43
Nodes (4): bindChips(), draw(), isLatin(), shapePath()

### Community 10 - "map.js"
Cohesion: 0.67
Nodes (5): courseCard(), inRegion(), label(), render(), setRegion()

### Community 11 - "site-config.js"
Cohesion: 0.53
Nodes (4): clone(), merge(), read(), reset()

### Community 12 - "dialect.js"
Cohesion: 0.80
Nodes (4): card(), name(), render(), setRegion()

### Community 14 - "renderChips"
Cohesion: 0.83
Nodes (3): render(), renderChips(), src()

### Community 15 - "naming.js"
Cohesion: 0.83
Nodes (3): run(), score(), vibeLabel()

### Community 16 - "site.js"
Cohesion: 0.33
Nodes (5): adMarkup(), adOnlySection(), artSvg(), renderAds(), toggleSection()

## Knowledge Gaps
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Are the 2 inferred relationships involving `aiThrow()` (e.g. with `animateMove()` and `endTurn()`) actually correct?**
  _`aiThrow()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `graphify.yml` be split into smaller, more focused modules?**
  _Cohesion score 0.09523809523809523 - nodes in this community are weakly interconnected._