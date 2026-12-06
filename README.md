# 빛나는 이웃 — 운영 자동화 도구

매주 금요일 한 곳을 골라 소개하는 **빛나는 이웃**의 선정 과정을 자동화합니다.
공식 인증·수상 명단 수집 → 1차 온라인 스크리닝 → 점수·판정 시트 → 금요일 게시물 초안 → 분기 재점검까지
한 저장소에서 돌아가며, **외부 라이브러리 없이 Node 22 이상만** 있으면 됩니다.

> 이 도구는 운영자의 판단을 대신하지 않습니다. 결격 판단과 게시 결정은 사람이 합니다.
> 도구가 하는 일은 (1) 후보를 모으고 (2) 확인할 링크를 미리 만들어 두고 (3) 점수·판정 계산과 게시물 형식을 기계적으로 맞춰 주는 것입니다.

---

## 1. 요구사항

- Node.js **22 이상** (내장 `fetch`, `node:test`, `TextDecoder('euc-kr')` 사용)
- 인터넷 연결 (수집·스크리닝·재점검 시)
- 별도 패키지 설치 없음 — `npm install` 할 것이 없습니다.

```bash
node -v   # v22.x
npm test  # 137개 테스트
```

---

## 2. 폴더 구조

```
.
├─ data/
│  ├─ sources.json            # 19+ 공식 인증·수상 출처 (등급·주기·수집 방식·확인 기록)
│  ├─ candidates.json         # 후보 목록 (샘플 15곳이 들어 있음 — 실제 운영 시 삭제)
│  ├─ published.json          # 이미 소개한 대상 (재소개 금지)
│  ├─ candidates-sheet.csv    # 내보낸 시트 (Excel에서 바로 열림)
│  ├─ candidates-sheet.xlsx   # 수식이 살아 있는 시트 (후보 + 기준표)
│  ├─ crosscheck.json         # 게시 전 운영자 체크 (날짜 또는 후보 id별)
│  ├─ crosscheck.example.json # 작성 예시
│  ├─ collect-report.*        # 수집 결과
│  ├─ screen-report.*         # 1차 스크리닝 결과 + 확인 링크
│  ├─ investigate-report.*    # 분야별 1차 자동 조사 결과 (뉴스 위험·최근 활동 초안)
│  ├─ pick.json               # 이번 주 선정 결과
│  └─ recheck-YYYY-MM-DD.*    # 분기 재점검 결과
├─ posts/                     # 게시물 (YYYY-MM-DD.md / .json)
├─ scripts/
│  ├─ collect.mjs             # 공식 명단에서 후보 수집
│  ├─ screen.mjs              # URL 상태 + 결격 키워드 + 확인 링크
│  ├─ investigate.mjs         # 분야 하나만 골라 1차 자동 조사(공식 페이지·뉴스·투명성)
│  ├─ export-sheet.mjs        # CSV·XLSX 내보내기
│  ├─ pick-weekly.mjs         # 그 주 분야에서 최고 점수 후보 선택
│  ├─ generate-post.mjs       # Section 9 게시물 생성
│  ├─ recheck.mjs             # 분기 재점검
│  ├─ import-csv.mjs          # 수동 수집(공식 명단 CSV) 가져오기
│  └─ lib/                    # 점수·판정·회전·링크·시트·공식 주소 해석 등 순수 모듈
├─ tests/                     # node --test 단위 테스트
├─ workflows/                 # GitHub Actions 초안 (아래 7장 참고)
└─ AUDIT-AND-SOURCES.md       # 공식 주소 19곳 검증 결과와 방법론 점검 보고서
```

---

## 3. 빠른 시작 (처음 5분)

```bash
# 1) 샘플 후보로 전체 흐름 한 번 돌려 보기
npm run export-sheet        # data/candidates-sheet.xlsx 생성
npm run pick                # 이번 주(금요일) 분야·후보 확인
npm run post                # posts/YYYY-MM-DD.md 초안 생성

# 2) 실제 후보로 바꾸기
#    data/candidates.json 의 [샘플] 항목을 모두 지우고
npm run collect             # 공식 명단에서 자동 수집(가능한 출처만)
npm run import -- official-list.csv   # 나머지는 공식 명단 CSV로 보충
npm run screen              # URL·키워드 1차 확인 + 확인 링크 생성
npm run export-sheet        # 시트로 넘겨 점수·판정 확인
```

---

## 4. 명령어

| 명령 | 하는 일 | 주요 옵션 |
|---|---|---|
| `npm run collect` | `sources.json` 중 이번 달 수집 대상에서 후보를 모은다. 이미 소개한 대상은 건너뛴다. | `--dry-run`, `--limit 5`, `--source id1,id2`, `--category 기업` |
| `npm run screen` | 후보의 공식 URL 응답·제목을 확인하고, 결격 키워드(종교·확률형·유해 등)를 표시하며, 뉴스·공시 확인 링크를 만든다. | `--limit 10`, `--dry-run` |
| `npm run investigate` | **한 분야만** 골라 1차 자동 조사한다. 공식 페이지 생존·최근 연도 신호, 최근 90일 뉴스 건수와 결격 위험 키워드 적중, 투명성 표기(공시·결산·ESG 등)를 후보의 `investigation` 에 쌓는다. 공식 주소가 비었거나 목록 주소면 공식 창구에서 개별 홈페이지를 찾아 HTTP 200 을 확인한 뒤 채택한다. | `--category 기업`, `--limit 10`, `--all`, `--dry-run`, `--force`, `--apply`, `--no-resolve-urls`, `--resolve-urls` |
| `npm run export-sheet` | CSV(UTF-8 BOM)와 XLSX(수식 포함, 탭 8개)를 만든다. | `--csv` (CSV만), `--out 경로` |
| `npm run pick` | 그 주 금요일의 순환 분야에서 `후보` 판정 최고 점수를 고른다. 비면 다음 분야로 넘어간다. | `--date 2026-12-11`, `--category 단체`, `--today` |
| `npm run post` | 게시물 Markdown·JSON을 만든다. 크로스 체크가 다 차면 `ready`, 아니면 `draft`. | `--date`, `--crosscheck 파일`, `--publish`, `--dry-run` |
| `npm run recheck` | 소개한 대상의 인증 만료·URL 상태를 점검하고 새 뉴스 링크를 만든다. | `--date`, `--dry-run` |
| `npm run import -- 파일.csv` | 공식 명단 CSV를 후보로 합친다. | `--category`, `--date` |
| `npm test` | 점수·판정·회전·중복·시트·게시물 형식 테스트 | |

`--dry-run` 은 화면에만 보여 주고 파일을 바꾸지 않습니다.
`npm run post -- --publish` 는 `ready` 게시물을 `published.json` 에 자동으로 기록해 다음 주에 다시 뽑히지 않게 합니다(초안에는 적용되지 않음).

### 분야별 1차 자동 조사 (`investigate`) — 계획서 4장의 20~30분 조사를 기계가 절반쯤 해 둔다

```bash
npm run investigate -- --category 단체 --limit 30
npm run investigate -- --category 단체 --limit 5 --dry-run   # 파일 안 쓰고 결과만
npm run investigate -- --all --limit 100                     # 분야 구분 없이
npm run investigate -- --category 단체 --limit 10 --no-resolve-urls   # 주소 해석 없이
```

후보 1곳마다 세 가지를 확인합니다.

| 확인 | 내용 | 후보에 쌓이는 값 |
|---|---|---|
| 공식 페이지 | HTTP 상태·제목·최종 주소, 본문의 `2026`/`2025` 표기와 날짜, RSS 피드 | `official`, `yearSignals`, `dateSignals`, `feeds` |
| 뉴스 | 구글 뉴스 RSS(네이버 키가 있으면 네이버 뉴스 API)에서 최근 90일 기사 수, 최신 기사 날짜, 결격 위험 키워드(사기·횡령·배임·압수수색·과징금·뒷광고·폐업·파산·성범죄·폭행·고발·기소·불법) 적중 기사 | `news.recentCount`, `news.latestDate`, `news.riskNewsCount`, `news.riskSamples` |
| 투명성 | 공식 페이지의 `공시`·`사업보고`·`결산`·`기부금`·`투명성`·`ESG`·`사회공헌`·`지속가능` 표기 | `transparencyHints` |

지키는 선:

- **사람이 채운 값을 덮어쓰지 않습니다.** `recentActivity`·`ageRating`·`basicConditions` 는 그대로 두고, 결과는 `investigation` 객체에만 쌓습니다.
  조사에서 최근 활동 근거가 확인된 후보를 실제로 `recentActivity: true` 로 반영하려면 `--apply` 를 줍니다.
- **근거가 없으면 `false` 로 단정하지 않습니다.** 최근 활동 초안은 근거가 있을 때만 `Y`, 없으면 `미확인`(`null`)입니다.
- **공식 주소는 확인된 것만 채택합니다.** 아래 “공식 주소 자동 해석” 참고. 해석하지 못하면 목록 주소·실패 사실을 그대로 적고 사람에게 넘깁니다(`--no-resolve-urls` 로 해석 자체를 끌 수 있음).
- `--force` 는 이미 조사한 후보를 다시 조사합니다. 아직 조사 안 한 후보가 먼저 돌기 때문에 `--limit 10` 씩 여러 번 돌리면 분야를 끝까지 훑습니다.
- 위험 키워드는 오탐 낱말을 거릅니다(`경기소방`·`자기소개` 속의 '기소', `사기 진작`·`사기 충전` 속의 '사기' 등). 그래도 걸린 기사는 `data/investigate-report.md` 에 제목·링크로 남기고 사람이 엽니다.

결과는 `data/investigate-report.json` 과 `data/investigate-report.md` 에 정리됨·유망·확인 필요로 나눠 쌓입니다(같은 후보는 최신 결과로 교체, 분야별 실행 기록 누적).
시트에서는 `1차 조사일`·`최근 활동(초안)`·`위험 뉴스 건수`·`투명성 힌트`·`조사 메모` 열과 `전체 요약` 탭으로 보입니다.

> 알아 둘 점: 지금 명단 상당수(단체 120곳·기업 113곳 등)의 `officialUrl` 이 **수상 명단 페이지**를 가리킵니다. 개별 사이트가 확인된 곳은 이미 개별 주소로 바뀌어 있고, 나머지는 공식 주소 자동 해석이 시도됩니다. 해석되지 않은 곳은 `조사 메모` 에 `공식 주소가 후보 N곳이 함께 쓰는 목록 페이지` 또는 `공식 주소 자동 해석 실패: …` 로 남습니다. 개별 사이트 주소를 알면 `candidates.json` 의 `officialUrl` 을 고쳐 주세요 — 그때부터 투명성·연도 신호가 의미를 갖습니다.

### 공식 주소 자동 해석 (`scripts/lib/resolve-url.mjs`)

후보의 `officialUrl` 이 **비었거나**, **공용 목록 주소**이거나, **후보 두 곳 이상이 같은 주소를 쓰는데 아직 해석된 적이 없을 때** 개별 홈페이지를 찾아봅니다. `investigate` 를 돌리면 기본으로 켜지고, `--no-resolve-urls` 로 끄며 `--resolve-urls` 로 (주소가 멀쩡해도) 강제로 다시 찾습니다. `--dry-run` 은 찾아보기만 하고 `candidates.json` 은 바꾸지 않습니다.

| 출처 | 찾는 곳 | 채택 조건 |
|---|---|---|
| `guidestar-star` | 가이드스타 검색 API → 법인 상세 API 의 `homepage` | 법인명 일치 + 홈페이지 HTTP 200 |
| 기업 인증(`bcorp-kr`·`good-company-gg`·`social-enterprise`·`family-friendly`) | 사람인 기업정보 JSON-LD `sameAs` | 기업명 일치 + 홈페이지 HTTP 200 |
| `gplay-best` | 구글 플레이 검색 → 앱 상세 `og:title` | 상세 페이지 앱 이름이 후보 이름과 **같을 것**(비슷한 다른 앱 배제) |

공용 목록 주소로 보는 곳: `guidestar.or.kr/web/star/list`, `ffsb.kr`, `gg.go.kr`, `mois.go.kr`, `mohw.go.kr`, `kosaf.go.kr`, `sanghun.go.kr`, `korea.kr/briefing`, `blog.google`(플레이 수상 공지), `mpm.go.kr`, `v1365.or.kr/honor`.

지키는 선:

- **이름이 맞아야 합니다.** 법인 격자·괄호 별칭을 걷어낸 뒤 정확히 같거나, 짧은 쪽이 4글자 이상이면서 긴 이름의 75% 이상일 때만 채택합니다(`푸디스트` ↔ `사조푸디스트` 같은 계열사 혼동 방지).
- **플레이는 한국어 이름으로 검색된 앱만 봅니다.** 영어 별칭만으로 찾으면 `Save.`·`E-Score` 처럼 철자가 같은 외국 앱이 걸리고, 상세 페이지 이름이 후보 이름과 같아도 채택하지 않습니다(가까운 후보만 실패 기록에 남김).
- **HTTP 200(2xx·3xx) + HTML 만 채택합니다.** https 가 막히면 http 로 한 번 더 봅니다. 403(봇 차단)·죽은 도메인은 `조사 메모` 에 실패로 남기고 사람이 브라우저로 확인합니다.
- **같은 호스트는 간격을 두고(rate limit), 동시 3곳까지만 요청합니다.**
- 채택하면 `officialUrl`·`officialUrlSource`(guidestar·saramin·play-store)·`officialUrlCheckedAt` 을 남기고, **그 실행에서 바로 새 주소로** 공식 페이지 확인을 이어갑니다.
- 이미 해석해 둔 주소(`officialUrlSource` 있음)는 같은 주소를 쓰는 후보가 있어도 다시 찾지 않습니다.

결과는 보고서 첫머리에 `공식 주소 자동 해석: 새로 찾음 N곳 (가이드스타 a · 사람인 b) · 시도 X · 실패 Y` 로, 아래에 `## 공식 주소를 새로 찾은 후보` 표로 남습니다. 실패는 `lastRun.urlResolution.failures`(`data/investigate-report.json`)에 이유와 함께 최대 20건 기록됩니다.

---

## 5. 주간 루틴 (권장)

### 목요일 — 후보 준비 (30~60분)

```bash
npm run collect          # 이번 달 공개된 공식 명단 수집
npm run import -- 이번달_명단.csv   # 자동 수집이 막힌 사이트는 CSV로
npm run screen           # URL·키워드 1차 확인
npm run investigate -- --category 단체 --limit 30   # 이번 주 분야만 1차 자동 조사
npm run export-sheet     # 시트에서 점수·판정 확인
```

시트에서 `판정 = 후보` 인 곳 중 **2~3곳**을 골라 두고, 각 후보의 확인 링크(네이버·구글 뉴스 3년, DART, 국세청 공익공시, 가이드스타)를 열어 결격 9개 항목을 판단합니다.
시트의 `결격 해당`, `15세 이하`, `최근 3개월 활동`, `기본 조건` 을 채우면 판정이 다시 계산됩니다.

### 금요일 — 게시 (30분)

```bash
npm run pick -- --date 2026-12-11     # 그 주 분야·후보 확인
npm run post -- --date 2026-12-11     # 초안 생성(크로스 체크 전이면 draft)
```

`data/crosscheck.json` 에 그 날짜(또는 후보 id)를 키로 확인 항목을 `true` 로 채운 뒤 다시 실행하면 `ready` 가 됩니다.

```json
{
  "2026-12-11": {
    "officialList": true,
    "twoSources": true,
    "disqualifierDecisions": true,
    "ageAndActivity": true,
    "religion": true,
    "postRules": true
  }
}
```

- `단체`·`기업` 은 `religion`, `인물` 은 `publicFigure` 가 추가로 필요합니다.
- 게시 후 `data/published.json` 에 그 대상을 추가하면 다시 뽑히지 않습니다(수동 추가 또는 아래처럼).

```json
{ "slug": "2026-12-11", "name": "대상 이름", "category": "단체", "officialUrl": "https://…",
  "publishedAt": "2026-12-11", "status": "active",
  "evidence": [{ "sourceId": "guidestar-star", "type": "수상", "tier": 1, "awardedAt": "2026-05-29",
                 "expiresAt": null, "note": "2026년 명단 확인" }] }
```

### 분기 — 재점검 (1시간)

```bash
npm run recheck
```

`data/recheck-YYYY-MM-DD.md` 에서 `확인 필요` 가 붙은 대상을 봅니다.
인증이 만료됐으면 게시물을 내리고(`운영 기준에 따라 소개를 마쳤습니다`), `published.json` 의 `status` 를 `archived` 로 바꿉니다.

---

## 6. 점수와 판정 (계획서 5·8장 그대로)

### 점수

| 구분 | 규칙 | 점수 |
|---|---|---|
| 인증 | 주 인증·수상 등급 | 1등급 50 · 2등급 35 · 3등급 20 |
| 인증 | 추가 인증·수상은 그 등급 점수의 절반 | 인증 합계 **최대 70** |
| 인증 | 3회 이상 연속 선정 또는 연간 최고상 | +10 |
| 최신성 | 유효기간이 확인된 인증 / 1년 안에 받은 수상(수상일 확인) | 30 |
| 최신성 | 수상일이 확인된 3년 안의 수상 | 15 |
| 최신성 | 기간 미확인(자동 수집만 된 근거 등) | 0 (유효 근거로는 쓰되 최신성 없음) |
| 최신성 | 만료된 인증, 3년 넘은 수상 | 0 (유효 근거로도 쓰지 않음) |
| 합계 | 인증 70 + 최신성 30 | **최대 100** |

### 판정 순서

```
1. 결격 해당        → 제외(결격)
2. 15세 초과        → 제외(15세 초과)
3. 유효 근거 없음    → 보류(유효 근거 없음)
4. 최근 활동 미확인  → 보류(최근 활동 확인)
5. 기본 조건 미확인  → 보류(기본 조건 확인)
6. 모두 통과        → 후보
```

동점이면 ① 이번 주 시의성 ② 확인일 최신 ③ 이름 순으로 정합니다(항상 같은 결과가 나오도록).

> **15세 등급이 비어 있으면** 5단계에서 보류합니다. 계획서 8장의 6단계에는 이 경우가 없지만, 4장의 "전 연령 적합"이 기본 조건이므로 확인 전에는 후보로 올리지 않는 쪽을 택했습니다. 자세한 근거는 `AUDIT-AND-SOURCES.md` 3장.

### 시트의 수식

`data/candidates-sheet.xlsx` 는 **탭 8개**입니다.

| 탭 | 내용 |
|---|---|
| `전체 요약` | 분야별 후보 수·1차 조사 수·위험 0건·확인 필요·판정 보류/후보·최고 점수·상위 3곳, 그리고 분야별 상위 후보 표(샘플 제외) |
| `전체 후보` | 441곳 전부 + 조사 열(1차 조사일·최근 활동(초안)·위험 뉴스 건수·투명성 힌트·조사 메모) |
| `기업` · `단체` · `사이트·앱` · `방송·콘텐츠` · `인물` | 그 분야 후보만 (수식 그대로) |
| `출처·기준표` | 인증·수상 28곳의 분야·등급·점수 |

후보 시트는 모두 `출처·기준표` 시트를 `VLOOKUP` 으로 참조합니다.
`주 인증·수상` 칸에 `출처·기준표` 의 이름을 그대로 넣으면 `인증 점수·최신성·총점·판정` 이 자동 계산됩니다.
(파일을 열면 Excel이 수식을 다시 계산합니다. Numbers·구글시트에서도 바로 보이도록 계산값을 함께 넣어둡니다.)

`근거 시점` 은 `유효 중` · `1년 이내` · `3년 이내` · `기간 확인 필요` · `만료·3년 넘음` 중에서 고릅니다.
`기간 확인 필요` 는 근거는 있지만 유효기간·수상일을 아직 못 채운 상태이며, 최신성 0점으로 계산됩니다.

탭 8개·수식·분야 분리가 온전한지 확인하려면(선택, `pip install openpyxl` 필요):

```bash
python3 scripts/verify-sheet.py data/candidates-sheet.xlsx
```

---

## 7. GitHub Actions

`workflows/` 에 세 개의 초안이 있습니다.

- `collect.yml` — 매월 1일 09:00(KST) 수집·스크리닝·시트 갱신 후 커밋
- `investigate.yml` — **손으로 실행**(Actions → investigate → Run workflow). 분야와 후보 수를 고르면 그 분야만 1차 자동 조사하고 시트를 갱신한 뒤 커밋
- `quarterly-recheck.yml` — 1·4·7·10월 1일 분기 재점검 후 커밋

`investigate.yml` 입력:

| 입력 | 값 |
|---|---|
| `category` | `기업` · `단체` · `사이트·앱` · `방송·콘텐츠` · `인물` 중 하나(필수) |
| `limit` | 이번에 조사할 최대 후보 수(기본 `30`) |
| `resolve_urls` | 공식 주소 자동 해석 `켜기`/`끄기`(기본 켜기). 끄면 `--no-resolve-urls` 로 돕니다 |

네이버 뉴스 API 를 쓰고 싶으면 저장소 Settings → Secrets 에 `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` 을 넣습니다. 없으면 구글 뉴스 RSS 로 돌아갑니다.

저장소에 `.github/workflows/` 로 올리면 자동 실행됩니다.
토큰 권한(`workflows` scope) 때문에 푸시가 거부되면 GitHub 웹 UI에서
`Add file → Create new file` 로 `.github/workflows/collect.yml` 을 붙여 넣으면 됩니다.
워크플로 없이도 모든 명령은 로컬에서 그대로 돌아갑니다.

---

## 8. 데이터 형식

### 후보 (`data/candidates.json`)

```json
{
  "id": "candidate-abc123",
  "name": "대상 이름",
  "category": "기업 | 단체 | 사이트·앱 | 방송·콘텐츠 | 인물",
  "officialUrl": "https://…",
  "officialUrlSource": "guidestar | saramin | play-store",
  "officialUrlCheckedAt": "2026-12-07",
  "sourceUrl": "https://…(수집해 온 명단의 링크)",
  "summary": "한 줄 설명(캡션형 출처에서 받은 경우)",
  "evidence": [
    { "sourceId": "bcorp-kr", "tier": 1, "type": "인증", "primary": true,
      "status": "valid", "awardedAt": "2025-05-01", "expiresAt": "2028-05-01" }
  ],
  "consecutive": false,
  "ageRating": 15,
  "recentActivity": true,
  "basicConditions": true,
  "disqualified": false,
  "disqualifyReason": "",
  "timely": false,
  "verifiedDate": "2026-12-06",
  "reason": [{ "type": "사회 기여", "text": "…" }],
  "disqualifierNotes": { "legal": true, "controversy": true, "religion": true },
  "memo": "",
  "investigation": {
    "investigatedAt": "2026-12-06",
    "official": { "url": "https://…", "status": 200, "ok": true, "title": "…", "thin": false, "sharedBy": 1 },
    "activityDraft": true,
    "activityBasis": ["최근 90일 뉴스 8건(최신 2026-12-03)"],
    "news": { "query": "\"이름\" when:90d", "source": "google-news-rss", "recentCount": 8, "latestDate": "2026-12-03",
              "riskNewsCount": 0, "riskKeywords": {}, "riskSamples": [] },
    "transparencyHints": [{ "word": "공시", "count": 3 }],
    "status": "clean",
    "memo": "공식 페이지 HTTP 200 …"
  }
}
```

- `investigation` 은 `npm run investigate` 만 쓰는 자리입니다. 사람이 채운 `recentActivity`·`ageRating`·`basicConditions` 와 섮이지 않습니다.
- `investigation.status` 는 `clean`(위험 0건 + 최근 활동 근거) · `promising`(위험 0건, 근거 없음) · `flagged`(위험 뉴스 또는 공식 페이지 실패) 중 하나입니다.

- `ageRating` · `recentActivity` · `basicConditions` 는 **모르면 `null`** 로 둡니다(확인 전).
- `evidence[].sourceId` 는 `sources.json` 의 id 입니다.
- `type` 은 `sources.json` 값을 따르므로 생략해도 됩니다.
- `summary` 는 캡션형 출처에서 이름과 함께 받은 한 줄 설명입니다. **이름에는 붙이지 않습니다.**
- 자동 수집된 근거에는 유효기간(`expiresAt`)·수상일(`awardedAt`)이 없으므로 최신성 0점입니다.
  시트의 `근거 시점` 을 채우면 점수가 올라갑니다.

### 공식 명단 CSV (`npm run import`)

```csv
이름,분야,주 인증·수상,추가 인증·수상,근거 시점,확인일,공식 주소,메모,결격,연속
예시기업,기업,비랩 코리아 — 비콥(B Corp) 인증,,유효 중,2026-12-06,https://example.kr,2026 명단 확인,N,N
```

`주 인증·수상` 은 `sources.json` 의 **이름과 같아야** 합니다(점수표 조회 키).

---

## 9. 안전장치

- **자동 제외 없음**: 스크리닝의 종교·확률형 키워드는 `참고 표시`일 뿐, `disqualified` 를 자동으로 켜지 않습니다. 이름에 '교회'가 들어간 문화재단처럼 오탐이 흔합니다.
- **점수 비공개**: 게시물 생성기는 점수·등급 숫자를 넣지 않습니다(테스트로 강제).
- **로고·사진 금지**: 게시물은 글자와 공식 링크만 씁니다.
- **표현**: "논란 없음" 대신 "확인된 ~ 없음".
- **재소개 금지**: 이름 표기 차이(`(주)`, `재단법인`, `닷 (Dot)` 같은 괄호 별칭), `aliases`, 공식 주소 도메인을 함께 보고 같은 대상으로 봅니다.
- **메뉴 링크 제외**: 수집할 때 `본문 바로가기`·`마이페이지`·`로그아웃`·`자주 묻는 질문`·`글쓰기`·`개인정보처리방침`·`이용약관`·`다음`·`이전`·`위로` 같은 메뉴·안내 링크와 `#` 안의 이동 링크, 자바스크립트 템플릿 조각(`' + label + '`)을 먼저 걷어낸 뒤에 `maxItems` 를 적용합니다.
- **수집 0건은 숨기지 않음**: HTTP 200인데 뽑힌 항목이 0건이면 보고서에 `js_rendered_or_empty` 경고(`수집 0건 — JS 렌더링 또는 구조 변경 의심`)를 남깁니다.
- **실패해도 멈추지 않음**: 사이트가 403·타임아웃·자바스크립트 렌더링이면 보고서에 남기고 다음으로 넘어갑니다.

---

## 10. 자주 막히는 곳

| 증상 | 원인 | 대처 |
|---|---|---|
| `collect` 가 `found 0` | 목록이 자바스크립트로 그려짐 | 보고서의 `⚠ js_rendered_or_empty` 경고 확인 → `sources.json` 의 `strategy.kind` 를 `manual` 로 두고 CSV로 가져오기 |
| `403` | 봇 차단(경기도경제과학진흥원 등) | 사람이 브라우저로 열어 명단 CSV 저장 → `npm run import` |
| 글자가 깨짐 | EUC-KR 페이지 | 도구가 자동 감지하지만, PDF·HWP 첨부는 직접 변환 |
| 인증 만료가 안 잡힘 | `expiresAt` 미기록 | `published.json`·후보의 `evidence` 에 만료일 채우기 |
| `pick` 이 후보 없음 | 후보 부족 또는 전부 보류 | `screen`·시트에서 `보류` 사유 확인, 다음 분기 명단 보충 |

---

## 11. 참고

- 공식 주소 검증 결과와 방법론 점검: [`AUDIT-AND-SOURCES.md`](./AUDIT-AND-SOURCES.md)
- 선정 기준 원문: 빛나는 이웃 계획서 2026-12-06 정리본 (저장소 밖)
- 이 도구는 공개 자료만 조회합니다. 로그인·결제·현장 방문은 하지 않습니다.
