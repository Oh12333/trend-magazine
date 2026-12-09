# 만물 — 예시 사이트

`manmool333.co.kr`에 그대로 올릴 수 있게 만든 정적 사이트입니다. 빌드 도구 없이 HTML·CSS·JS와 JSON 데이터만으로 동작합니다.

## 폴더

```
/                 첫 화면 (광고 없음)
/hwacheop/        화첩 · 한옥 3D (광고 없음)
/games/           전통 놀이 4종 (윷놀이 · 오목 · 장기 · 미니 바둑)
/stamp/           한국 도장(낙관) 만들기
/naming/          한국 이름 짓기
/map/             팔도 지도 — 국립박물관 · 축제 · 나들이 코스
/food/            한식 도감
/dialect/         팔도 사투리 도감
/calendar/        한국 달력 — 음력 · 24절기 · 명절
/words/           말 · 글 — 단어장 · 사자성어 · 속담
/morning/         아침 소식
/neighbors/       빛나는 이웃
/en/              같은 구조의 영문판
/admin/           예시용 관리자 화면 (실제 운영에서는 지웁니다)
/assets/          공용 CSS · JS · 이미지
/data/            콘텐츠 JSON (박물관 · 축제 · 코스 · 한식 · 사투리 · 이름 · 단어 · 소식)
```

## 로컬에서 보기

```bash
cd manmool-example-site
python3 -m http.server 8000
# http://localhost:8000
```

JSON 데이터를 `fetch`로 읽기 때문에 파일을 더블클릭해 여는 방식(`file://`)에서는 목록이 비어 보입니다. 로컬 서버나 호스팅 주소로 열어 주세요.

## 올리기

- **GitHub Pages**: 저장소에 이 폴더의 내용을 그대로 올리고 Settings → Pages에서 브랜치 루트를 지정합니다.
- **Cloudflare Pages / Firebase Hosting**: 빌드 명령 없이 이 폴더를 출력 폴더로 지정하면 됩니다.
- 커스텀 도메인을 쓴다면 저장소 루트에 `CNAME` 파일을 추가하세요.

모든 링크는 상대 경로라서 `https://아이디.github.io/저장소명/` 같은 하위 주소에서도 그대로 동작합니다.

## 관리자 화면 지우기

실제 운영에서는 `/admin/` 폴더만 지우면 됩니다.

- 푸터의 ‘관리자 예시’ 링크가 함께 사라집니다.
- 광고 슬롯은 `assets/js/site-config.js`의 기본값을 따릅니다.
- 공지 배너는 꺼진 상태가 됩니다.

광고 자리를 기본으로 끄려면 `site-config.js`의 `DEFAULTS.ads`에서 해당 코너를 `false`로 바꾸세요.

## 광고 자리 (예시 광고)

홈(`/`)과 화첩(`/hwacheop/`)은 광고가 없습니다. 나머지 코너에는 코너 주제에 맞춘 **예시 광고**가 들어 있습니다. 실제 광고가 아니라 배너의 모양과 자리를 보여 주기 위한 것이며, `AD` 표시와 작은 글씨로 예시임을 밝혀 두었습니다.

- 광고를 누르면 아래쪽에 짧은 안내가 뜨고, 클릭 수가 `localStorage`에 쌓입니다.
- 쌓인 수는 `/admin/`의 ‘광고 클릭’ 지표와 코너별 클릭 수에 그대로 나타납니다.
- `/admin/`에서 코너별 스위치를 끄면 그 코너의 광고만 사라집니다.
- 문구와 그림은 `assets/js/site.js`의 `ADS`·`ART`에 모여 있습니다. 실제 광고를 넣을 때는 이 자리에 애드센스 코드나 제휴 배너를 넣으면 됩니다.
- 영문판(`/en/`)은 같은 자리에 영어 광고가 나옵니다.

## 콘텐츠 고치기

`/data/*.json`만 고치면 화면이 따라옵니다. 국문·영문이 한 파일에 함께 들어 있습니다.

- `museums.json` — 국립박물관 14곳 (주소 · 관람시간 · 공식 링크)
- `festivals.json` — 축제 12곳
- `courses.json` — 나들이 코스 12개
- `foods.json` — 한식 16가지
- `dialect.json` — 팔도 사투리 36개
- `names.json` — 한국 이름 40개
- `words.json` — 단어 46개 · 사자성어 12개 · 속담 12개
- `trends.json` — 아침 소식 3호
- `korean-calendar.json` — 24절기 · 공휴일 · 월별 생활 정보
- `lunar-2026.json` — 2026년 음력 환산표

## Graphify (선택)

`.github/workflows/graphify.yml`은 저장소의 코드 지도를 AI 없이 다시 만드는 수동 실행 워크플로입니다.

1. 저장소 → **Actions** → **Graphify** → **Run workflow**
2. `GRAPHIFY_BACKEND=none` 상태로 `graphify update .`가 돌고, 결과가 `graphify-out/`에 커밋됩니다.
3. 보통 1~2분 걸립니다. 결과는 `graphify-out/graph.json`, `graph.html`, `GRAPH_REPORT.md`입니다.

이 패키지에는 미리 한 번 돌린 `graphify-out/`이 들어 있습니다. 사이트를 크게 고친 뒤에는 Actions에서 다시 실행해 주세요.

## 자료 출처

- 박물관 주소·관람시간: 각 박물관 공식 안내 (2026년 12월 확인)
- 24절기·명절 날짜: 한국천문연구원 2026년 달력자료
- 박물관 사진을 쓰실 때는 e뮤지엄(`emuseum.go.kr`)의 **공공누리 제1유형** 표시가 있는 자료만 골라 출처를 적어 주세요.

© 2026 만물 · Manmool
