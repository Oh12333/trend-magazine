# 트렌드 데일리 (Trend Daily)

국내 포털·커뮤니티의 실시간/일간 트렌드를 모아 **하루 통합 Top 10**을 뽑고,
각 키워드마다 "왜 떴는지" 요약과 출처를 붙여 **매일 한 편의 매거진**으로 발행하는
정적 웹사이트입니다. 서버·DB 없이 GitHub Pages / Vercel / Cloudflare Pages 어디에나
올릴 수 있고, GitHub Actions가 매일 오전 7시(KST)에 자동으로 갱신합니다.

```
수집(4개 키워드 소스 + 2개 뉴스 헤드라인 소스)
   → 정규화·유사 키워드 병합
   → 가중 점수 합산으로 통합 1~10위
   → 키워드별 관련 보도 수집·요약 생성
   → data/posts/YYYY-MM-DD.json
   → 정적 사이트 빌드(site/) → 배포
```

## 빠른 시작

```bash
cd projects/trend-magazine

# 1) 오늘(KST) 수집 + 요약 (약 30초, 외부 의존성 없음: 파이썬 3.11+ 표준 라이브러리만 사용)
python3 scripts/collect_trends.py

# 2) 사이트 빌드
python3 scripts/build_site.py

# 3) 로컬 확인 (정적 파일이므로 아무 서버나 사용 가능)
python3 -m http.server 8000 --directory site
# → http://localhost:8000
```

특정 날짜를 다시 만들려면:

```bash
python3 scripts/collect_trends.py --date 2026-12-01
python3 scripts/build_site.py
```

## 폴더 구조

```
trend-magazine/
├─ config/
│  ├─ sources.json          # 소스 목록·가중치·분야 사전
│  └─ site.json             # 사이트 이름·설명·base_url
├─ scripts/
│  ├─ collect_trends.py     # 수집·병합·점수화·요약 생성
│  └─ build_site.py         # 정적 사이트 빌더
├─ assets/
│  ├─ style.css             # 에디토리얼 매거진 스타일 (라이트 기본, 다크 토글)
│  └─ app.js                # 테마 전환·검색
├─ data/
│  ├─ posts/2026-12-01.json # 날짜별 발행 데이터
│  └─ latest.json           # 최신 호 사본
├─ site/                    # 빌드 산출물 (그대로 배포)
│  ├─ index.html            # 오늘의 매거진
│  ├─ posts/{date}.html     # 날짜별 포스트
│  ├─ archive.html          # 아카이브
│  ├─ topics.html, topics/  # 분야별 모아보기
│  ├─ search.html           # 키워드 검색
│  ├─ method.html           # 수집·요약 방법론 + 소스 상태
│  ├─ data/search-index.json
│  └─ feed.xml, sitemap.xml, robots.txt
└─ .github/workflows/daily-publish.yml
```

## 수집 소스

| 소스 | 유형 | 엔드포인트 | 가중치 |
|---|---|---|---|
| 구글 트렌드 (한국) | 실시간 키워드 | `trends.google.com/trending/rss?geo=KR` | 1.00 |
| 다음 실시간 트렌드 | 실시간 키워드 | `www.daum.net` (REALTIME_TREND_TOP 슬롯) | 1.00 |
| 네이트 실시간 이슈 | 실시간 키워드 | `www.nate.com` (실시간 이슈 키워드) | 0.95 |
| 시그널 실시간 | 실시간 키워드 | `api.signal.bz/news/realtime` | 0.90 |
| 네이트 많이 본 뉴스 | 뉴스 헤드라인 | `news.nate.com/rank/interest?sc=all` | 0.50 |
| 구글 뉴스 헤드라인 | 뉴스 헤드라인 | `news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko` | 0.45 |

- 네이버·다음의 옛 "실시간 검색어" 서비스는 폐지되어 사용하지 않습니다.
- 네이트 홈의 이슈 키워드는 1~5위/6~10위 구간을 번갈아 노출하므로, 몇 초 간격으로
  최대 6회(약 20초) 요청해 두 구간을 합칩니다.
- 모든 소스는 HTTP 200과 파싱 성공을 확인한 뒤 사용하며, 실패한 소스는
  `data/posts/*.json`의 `sources[].status = "error"`로 남고 사이트 `method.html`에
  그대로 표시됩니다.

## 점수 계산

```
순위 점수 = 100 × (목록 길이 − 순위 + 1) / 목록 길이
소스 기여 = 순위 점수 × 소스 가중치
교차 가산 = (소스 수 − 1) × 18 + (2개 이상 소스에서 Top 3일 때) × 8
헤드라인 가산 = 일치 제목당 4 (소스당 최대 12)
HEAT = 그날 최고 점수를 100으로 둔 상대 지수
```

키워드 병합은 조사·수식어를 제거한 토큰 집합의 자카드 유사도(≥0.5),
포함 관계, 그리고 핵심 토큰 2개 이상 공유(비율 ≥0.6) 규칙으로 이뤄집니다.
예: `남경주 탄원서 논란` ↔ `남경주 탄원서 사과`,
`대전 30대 흉기` ↔ `대전 여성 흉기 피습 사망` → 하나의 이슈로 통합.

## 요약("왜 떴는지") 생성 방식

1. 구글 트렌드 RSS가 키워드별로 묶어 준 당일 보도
2. 구글 뉴스 검색 RSS(`news.google.com/rss/search`)의 최근 보도 (정확 구문 → 일반 검색 → 직책 제거 검색 순)

두 결과를 합쳐 최근 3일 이내 보도를 우선 정렬하고, 상위 4건으로 문단을 조립합니다.

- 1문단: 통합 순위 · 동시 포착 소스 · 신규/상승 여부 · 검색량
- 2문단: 대표 보도 제목과 언론사
- 3문단: 함께 확인된 보도, 헤드라인 근거, 유사 표현
- 최신 보도가 없으면 "최신 보도는 확인되지 않는다"고 명시

**생성형 AI가 사실을 창작하지 않습니다.** 모든 문장은 수집된 순위와 실제 기사
제목을 조합한 것이며, 기사 원문 링크를 함께 제공합니다.

## 배포

### GitHub Pages (권장)

1. 이 폴더를 저장소 루트로 push
2. 저장소 **Settings → Pages → Build and deployment → Source: GitHub Actions**
3. `.github/workflows/daily-publish.yml` 이 매일 22:00 UTC(07:00 KST)에 실행되어
   `data/`, `site/`를 커밋하고 Pages에 배포합니다.
4. 저장소 이름이 `<owner>.github.io`가 아니면 `https://<owner>.github.io/<repo>/`
   로 자동 계산되어 `--base-url`에 전달됩니다.

수동 실행: **Actions → 일간 트렌드 매거진 자동 발행 → Run workflow** (날짜 지정 가능)

### Vercel

```bash
vercel --prod
```

`vercel.json` 이 빌드 명령(`collect → build`)과 출력 폴더(`site`)를 지정합니다.
`base_url`은 `$VERCEL_URL`로 자동 주입됩니다.

### Cloudflare Pages

- Build command: `python3 scripts/collect_trends.py && python3 scripts/build_site.py`
- Build output directory: `site`
- (선택) 환경 변수 없이 동작합니다. 고정 도메인을 쓰면 `config/site.json`의
  `base_url`을 실제 주소로 바꿔 주세요.

### Netlify

- Build command: `python3 scripts/collect_trends.py && python3 scripts/build_site.py`
- Publish directory: `site`

## 설정

- `config/sources.json` — 소스 추가/중지(`enabled`), 가중치, 분야 사전(카테고리 단어)
- `config/site.json` — 사이트 이름, 태그라인, 설명, `base_url`(RSS·사이트맵·OG의 절대 주소 기준).
  배포 전 실제 주소로 바꾸거나, GitHub Actions/Vercel처럼 빌드 시 `--base-url`로 넘기세요.
- 수집 개수·요약 대상 수: `python3 scripts/collect_trends.py --top 10 --max-enrich 12`

## 주의

- 포털의 실시간 목록은 수 분 단위로 바뀝니다. 이 매거진은 수집 시점의 스냅숏입니다.
- 각 사이트의 robots.txt·이용약관을 확인하고, 과도한 요청을 피하도록 간격을 두고
  호출하세요(기본 0.45초, 네이트는 약 3.8초 간격).
- 뉴스 저작권은 각 언론사에 있습니다. 이 사이트는 제목과 링크만 인용하며, 본문을
  전재하지 않습니다.
- 병합·분류는 규칙 기반이므로 다른 사건이 묶이거나 같은 사건이 나뉠 수 있습니다.
