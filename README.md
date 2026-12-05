# 만물 트렌드 매거진 (자동 발행)

국내외 언론의 RSS를 **3시간마다** 모아 두고, **매일 아침 07:00(KST)** 여러 매체가 함께 다룬 순서로 정리해
정적 사이트(`docs/`)로 발행합니다. **AI가 문장을 쓰지 않습니다.** 기사 제목과 피드 설명을 그대로 쓰고,
겹치는 정도만 계산합니다. 외부 패키지도 없습니다 — Node.js 22의 기본 기능만 씁니다.

- 수집: `.github/workflows/collect.yml` — `0 */3 * * *` (KST 00·03·06·…·21시)
- 발행: `.github/workflows/publish.yml` — `0 22 * * *` (KST 07:00), `workflow_dispatch` 의 `date` 입력 지원
- 결과물: `docs/index.html`, `docs/posts/YYYY-MM-DD.html`, `docs/archive.html`, `docs/.nojekyll`
- 스냅샷: `data/snapshots/YYYY-MM-DD.json` (3시간 구간별로 어떤 기사를 언제 봤는지 기록)

---

## 1. 폴더 구조

```
trend-magazine-auto/
├─ config/
│  ├─ news-sources.json      수집 소스 (관리자 화면에서 켜고 끄는 그 파일)
│  └─ site.json              제목·주소·순위 개수 등 사이트 설정
├─ scripts/
│  ├─ collect.mjs            3시간 수집 CLI
│  ├─ publish.mjs            아침 발행 CLI
│  ├─ preview.mjs            예시 데이터로 미리보기 HTML 만들기
│  └─ lib/
│     ├─ xml.mjs             작은 XML 파서 (RSS/Atom)
│     ├─ feed.mjs            피드 읽기·인코딩·소스 수집
│     ├─ text.mjs            엔티티·태그 제거·이스케이프·토큰화
│     ├─ time.mjs            KST 날짜와 3시간 구간
│     ├─ config.mjs          설정 읽기·검증
│     ├─ snapshot.mjs        스냅샷 합치기·정리
│     ├─ edition.mjs         제목 묶기·점수·순위
│     ├─ render.mjs          정적 HTML
│     ├─ collector.mjs       수집 실행 (CLI와 미리보기가 함께 사용)
│     └─ publisher.mjs       발행 실행
├─ tests/
│  ├─ trend.test.mjs         node --test (25개)
│  └─ fixtures/              실제와 비슷한 예시 피드 10개 + windows.json
├─ data/snapshots/           하루치 JSON (Actions 가 커밋)
├─ docs/                     GitHub Pages 로 나가는 정적 사이트
└─ .github/workflows/
   ├─ collect.yml
   └─ publish.yml
```

---

## 2. 처음 올릴 때 (5분)

1. 이 폴더의 내용을 `Oh12333/trend-magazine` 저장소 루트에 그대로 올립니다.
   (기존 `docs/` 자리표시자는 덮어써도 됩니다.)
2. 저장소 → **Settings → Actions → General → Workflow permissions** 에서
   **Read and write permissions** 를 고릅니다. (스냅샷·docs 커밋에 필요)
3. 저장소 → **Settings → Pages** → Source: **Deploy from a branch**,
   Branch: **main**, Folder: **/docs** 로 저장합니다.
4. **Actions** 탭에서 `트렌드 수집 (3시간)` → **Run workflow** 를 한 번 눌러 스냅샷을 만듭니다.
   (지금 시각의 3시간 구간에 들어갑니다.)
5. `트렌드 매거진 발행` → **Run workflow** 를 실행합니다. 설치 직후에는 어제 스냅샷이 없으므로
   `date` 에 **오늘 날짜**(예: `2026-12-06`)를 넣으세요. 다음 날부터는 비워 두면 **어제(KST)** 호가 발행됩니다.
6. `https://oh12333.github.io/trend-magazine/` 가 열리는지 확인합니다.
   (`config/site.json` 의 `baseUrl` 은 이 주소로 맞춰 두었습니다. 도메인을 바꾸면 함께 고치세요.)

> 첫 발행 전에는 `docs/index.html` 이 없어도 됩니다. 발행 단계가 만들고, `.nojekyll` 도 함께 씁니다.

---

## 3. 만물 관리자 Worker 2단계와 연결

`projects/manmool-admin-worker` 의 **뉴스** 탭과 같은 파일·같은 입력을 씁니다. 워커 쪽 `wrangler.toml`:

```toml
GITHUB_REPO = "Oh12333/trend-magazine"
NEWS_WORKFLOW_ID = "publish.yml"          # .github/workflows/publish.yml
NEWS_WORKFLOW_REF = "main"
NEWS_WORKFLOW_DATE_INPUT = "date"         # publish.yml 의 workflow_dispatch inputs 키
NEWS_SOURCES_PATH = "config/news-sources.json"
MIN_NEWS_SOURCES = "3"
```

- 관리자 화면의 **지금 다시 발행** → `publish.yml` 을 `workflow_dispatch` 로 부르고 `date` 를 넘깁니다.
  날짜를 비우면 **어제 KST** 호를 발행합니다.
- 관리자 화면의 소스 **켜기/끄기** → `config/news-sources.json` 을 그대로 커밋합니다.
  이 프로젝트의 수집기는 `enabled: true` 인 소스만 읽으므로, 관리자 화면에서 끄면 다음 수집부터 빠집니다.
- 소스 파일은 워커가 지원하는 모양(`배열`, `{ "sources": [ … ] }`)을 그대로 씁니다.
  항목의 `id`, `name`, `url`, `category`, `weight`, `enabled` 는 워커가 보존하고,
  이 프로젝트가 추가로 쓰는 `feed`(RSS 주소)도 함께 보존됩니다.

### 소스 파일 항목

```json
{
  "id": "yna",
  "name": "연합뉴스",
  "url": "https://www.yna.co.kr/",
  "feed": "https://www.yna.co.kr/rss/news.xml",
  "category": "general",
  "weight": 1.4,
  "enabled": true
}
```

| 필드 | 뜻 |
|---|---|
| `id` | 영문·숫자·`-`·`_` 1~40자, 중복 불가 |
| `name` | 화면에 보이는 매체 이름 |
| `url` | 매체 홈페이지 (워커가 쓰는 값) |
| `feed` | **실제 RSS/Atom 주소** (없으면 `url` 로 시도) |
| `category` | `general`·`economy`·`tech`·`world` 등. 기사 묶음의 대표 분류에 쓰임 |
| `weight` | 0.5~5. 매체 가중치. 기본 1 |
| `enabled` | `false` 면 수집하지 않음 |

기본으로 들어 있는 10곳(2026-12-06 확인):

연합뉴스 · 한겨레 · 경향신문 · 조선일보 · 한국경제 · 바이라인네트워크 · AI타임스 · 긱뉴스(Atom) · The Verge(Atom) · BBC News

> 피드를 제공하지 않거나 Cloudflare 로 막는 매체(예: 매일경제·TechCrunch)는 넣지 않았습니다.
> `enabled` 를 켜 두어도 403/차단이면 그 소스만 실패로 기록되고 나머지는 정상 수집됩니다.

---

## 4. 수집은 어떻게 동작하나

`node scripts/collect.mjs`

1. `config/news-sources.json` 을 읽고 `enabled: true` 인 소스만 고릅니다.
2. 소스별로 15초 제한(`--timeout`), 최대 4개 동시 요청, 일시 오류는 1회 재시도.
   한 소스가 실패해도 실행 전체는 계속되고, 실패 이유가 스냅샷에 남습니다.
3. RSS 2.0 · Atom · RSS 1.0 을 읽고, EUC-KR 피드도 인코딩을 보고 해독합니다.
4. 제목·설명에서 HTML 을 지우고 엔티티를 풉니다. `4.1조`, `3.5%`, `25.2도` 같은 소수는 그대로 둡니다.
5. KST 기준 날짜와 구간(`00`~`21`)을 정해 `data/snapshots/YYYY-MM-DD.json` 에 합칩니다.
   같은 기사(추적 파라미터를 뗀 URL 기준)가 다시 보이면 **`windows` 에 구간만 추가**합니다.
6. 워크플로가 바뀐 스냅샷만 커밋·푸시합니다. (바뀐 게 없으면 커밋하지 않음)
7. 90일이 지난 스냅샷은 지웁니다 (`config/site.json` 의 `retentionDays`).

### 스냅샷 모양

```json
{
  "date": "2026-12-05",
  "timezone": "Asia/Seoul",
  "windows": ["09", "12"],
  "items": [
    {
      "id": "0f3c…",
      "title": "삼성전자 3분기 영업이익 4.1조…반도체 회복",
      "url": "https://www.yna.co.kr/view/…",
      "sourceId": "yna",
      "sourceName": "연합뉴스",
      "category": "general",
      "weight": 1.4,
      "publishedAt": "2026-12-04T23:12:00.000Z",
      "summary": "삼성전자가 3분기 영업이익 4.1조원을 기록했다고 5일 밝혔다.",
      "windows": ["09", "12"],
      "firstSeen": "2026-12-05T09:02:00+09:00",
      "lastSeen": "2026-12-05T12:03:00+09:00"
    }
  ],
  "sources": {
    "yna": { "name": "연합뉴스", "ok": true, "items": 25, "error": "", "fetchedAt": "…" }
  }
}
```

---

## 5. 발행은 어떻게 동작하나

`node scripts/publish.mjs` — 날짜를 비우면 **어제 KST**, `--date=YYYY-MM-DD` 로 지정할 수 있습니다.

1. 그날 스냅샷을 읽습니다. 없으면 실패로 끝나고(종료 코드 1) 사이트를 건드리지 않습니다.
2. 제목을 토큰으로 나눠 **자카드 유사도 / 겹침 비율**로 같은 사건을 묶습니다.
   - 기본값: 겹친 토큰 2개 이상 + (자카드 ≥ 0.30 또는 겹침 ≥ 0.55)
   - `config/site.json` 의 `cluster` 에서 조정할 수 있습니다.
3. 묶음마다 점수를 냅니다.

   ```
   점수 = 매체 수 × 10 + 등장 구간 수 × 6 + 매체 가중치 합 × 4 + 보강 폭(최대 6)
   ```

   - 매체 수: 서로 다른 `sourceId` 수 (같은 매체 기사 여러 개는 1)
   - 등장 구간 수: 그 묶음 기사들이 보인 3시간 구간 수
   - 매체 가중치 합: 매체별 `weight` 중 최댓값의 합
4. 대표 제목은 가중치가 가장 높은 매체의 기사, 리드는 묶음 안에서 가장 읽기 좋은 피드 설명의 **앞 1~2문장**입니다.
   `(서울=연합뉴스) 홍길동 기자 =` 같은 머리말은 떼어 냅니다.
5. `docs/` 에 씁니다.
   - `index.html` — 가장 최근 호. **더 과거 호를 다시 발행해도 첫 화면은 최신 호를 유지합니다.**
   - `posts/YYYY-MM-DD.html` — 그날의 호
   - `archive.html` — 지난 호 목록 (최신순)
   - `editions.json` — 목록을 만들기 위한 기록
   - `.nojekyll` — GitHub Pages 가 파일을 그대로 올리도록
6. 워크플로가 `docs/` 를 커밋·푸시합니다.

### 안전장치

- 모든 동적 텍스트는 `escapeHtml` 을 거칩니다. 제목에 `<script>` 가 있어도 글자로만 보입니다.
- 링크는 **https 만** 남깁니다. `javascript:`, `data:`, `http://` 는 앵커를 만들지 않습니다.
- 모든 외부 링크에 `rel="noopener noreferrer"` `target="_blank"`.
- 자바스크립트 0줄, 바깥 폰트·이미지 요청 0건. CSP 메타 태그를 함께 넣습니다.
- 피드 설명의 HTML 은 절대 그대로 넣지 않고 태그를 지운 평문만 씁니다.

---

## 6. 로컬에서 해 보기

Node.js 22 이상만 있으면 됩니다. `npm install` 은 필요 없습니다.

```bash
node --test tests/trend.test.mjs        # 테스트 25개
node scripts/collect.mjs                # 지금 3시간 구간 수집 (실제 네트워크)
node scripts/publish.mjs --date=2026-12-05
node scripts/preview.mjs                # 예시 데이터로 미리보기 HTML
```

`scripts/preview.mjs` 는 `tests/fixtures` 의 예시 피드로 **실제 수집·집계 코드를 그대로** 돌린 뒤
`downloads/trend-magazine-preview.html` 한 장을 만듭니다. (사이트 설정의 `baseUrl` 은 비워서 만듭니다.)

### 유용한 옵션

```bash
# 네트워크 없이 예시 피드로 수집
node scripts/collect.mjs --fixtures=tests/fixtures/feeds --now=2026-12-05T12:05:00+09:00

# 특정 소스만
node scripts/collect.mjs --only=yna,khan

# 다른 폴더에 만들기
node scripts/collect.mjs --root=/tmp/trend-copy
```

종료 코드: `0` 성공 / `1` 모든 소스 실패·스냅샷 없음 / `2` 설정·날짜 오류.

---

## 7. 자주 겪는 문제

| 증상 | 원인 / 해결 |
|---|---|
| 발행이 `data/snapshots/…json 이 없습니다` 로 실패 | 그날 수집이 아직 없습니다. `collect.yml` 을 먼저 돌리거나 `date` 를 수집이 있는 날로 지정하세요. |
| 특정 소스만 계속 `http_403` | 매체가 봇/해외 IP 를 막는 경우입니다. `enabled: false` 로 끄거나 `feed` 주소를 바꾸세요. |
| 아침 발행이 07:00보다 늦게 돎 | GitHub Actions 의 cron 은 몇 분~수십 분 늦을 수 있습니다. 코드는 **실행 시각의 KST 날짜**로 계산하므로 날짜는 밀리지 않습니다. |
| 첫 화면이 안 바뀜 | 더 과거 날짜를 발행하면 첫 화면은 최신 호를 유지합니다(의도). 최신 날짜로 발행하세요. |
| 한 기사가 여러 묶음으로 나뉨 | 제목 표현이 너무 다르면 묶이지 않습니다. `config/site.json` 의 `cluster.jaccard` 를 낮춰 보세요(예: 0.26). 반대로 너무 많이 묶이면 올리세요. |
| 영어 기사와 한국어 기사가 같이 안 묶임 | 제목 토큰이 언어별로 다르기 때문입니다. 같은 언어끼리만 묶입니다. |
| Pages 에서 404 | Settings → Pages 가 `main` / `/docs` 인지, `.nojekyll` 이 커밋됐는지 확인하세요. |

---

## 8. 지켜야 할 선

- 이 매거진은 **제목과 짧은 피드 설명, 원문 링크**만 보여 줍니다. 기사 본문을 복제하지 않습니다.
- 순위는 자동 계산이며, 어떤 기사도 사람이나 AI가 새로 쓴 문장이 아닙니다.
- 피드가 제공하는 범위 안에서만 읽습니다. 과도한 요청을 하지 않도록 3시간에 한 번, 소스당 1회만 부릅니다.
- 매체 이름과 원문 링크를 항상 함께 표시합니다.

---

## 9. 확인 목록 (배포 전)

- [ ] `config/site.json` 의 `baseUrl` 이 실제 Pages 주소인가
- [ ] `config/news-sources.json` 에서 켜 둔 소스가 3곳 이상인가 (관리자 화면 경고 기준)
- [ ] Actions 권한이 **Read and write** 인가
- [ ] Pages 가 `main` / `/docs` 로 설정됐는가
- [ ] `collect.yml` 을 한 번 수동 실행해 `data/snapshots/` 에 파일이 생겼는가
- [ ] `publish.yml` 을 실행해 `docs/index.html` 이 생겼는가
- [ ] 워커의 `NEWS_WORKFLOW_ID=publish.yml`, `NEWS_WORKFLOW_DATE_INPUT=date` 인가
