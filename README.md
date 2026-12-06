# 빛나는 이웃 🌟

**공식 인증과 공개 기록으로 확인한 좋은 기업·단체·사이트·크리에이터 아카이브** — [oh12333.github.io/trend-magazine](https://oh12333.github.io/trend-magazine/)

도덕적으로 올바르고 전 연령이 관심을 가져도 좋은 **기업 · 단체 · 사이트·앱 · 개인 방송인**을 골라 소개합니다.
왜 골랐는지 선정 기준 체크리스트와 결격 사유, 공식 근거를 카드마다 그대로 공개합니다.

- 모든 카드에 **확인한 항목 · 결격 사유 점검 · 공식 출처 · 최종 확인일**이 붙습니다.
- 참고한 공인 기관 12곳의 선정 기준과 결격 기준을 페이지 안에 그대로 공개합니다.
- 서버·로그인·수집 없이 정적 파일만으로 동작합니다. 정정 제보는 GitHub Issues 로 받습니다.

이 저장소는 이전의 *트렌드 매거진* 자동 발행 사이트를 대체합니다. (RSS 수집·발행 스크립트는 제거되었습니다.)

---

## 1. 폴더 구조

```
docs/                     ← GitHub Pages 로 배포되는 폴더 (이 폴더만 고치면 됩니다)
├─ index.html             메인 페이지 (표제 · 이웃 목록 · 선정 기준)
├─ 404.html               없는 주소로 들어왔을 때
├─ favicon.svg            해 아이콘
├─ site.webmanifest       홈 화면에 추가할 때 쓰는 정보
├─ robots.txt · sitemap.xml
├─ data/
│  ├─ site.json           사이트 소개 문구·분야 목록·최종 기준 정비일
│  ├─ neighbors.json      ★ 소개하는 이웃 목록 (새 이웃은 여기에 추가)
│  └─ criteria.json       참고 공인 기관 12곳의 선정·결격 기준
└─ assets/
   ├─ css/style.css       스타일 (토큰은 맨 위 :root 에 모여 있음)
   ├─ js/app.js           데이터를 읽어 목록·기준·상세 모달을 그림
   └─ img/                OG 이미지, 터치 아이콘
```

빌드 도구도, npm 설치도, 외부 CDN도 쓰지 않습니다. HTML/CSS/JS/JSON 파일을 고치면 그대로 배포됩니다.
(웹폰트만 Google Fonts 를 씁니다 — 실패해도 시스템 한글 폰트로 보입니다.)

---

## 2. 새 이웃을 1분 만에 추가하기

`docs/data/neighbors.json` 을 열고 `"items": [` 안에 아래 덩어리를 하나 붙여 넣으면 끝입니다.

```json
{
  "id": "my-neighbor-2026-12-13",
  "category": "단체",
  "name": "○○사회적협동조합",
  "tagline": "한 줄 소개 (카드에 보이는 문장)",
  "badge": "근거가 되는 인증·수상 이름",
  "ageNote": "전 연령 (아동·나눔)",
  "verifiedDate": "2026-12-13",
  "sourceName": "공식 인증 목록",
  "sourceUrl": "https://...",
  "checklist": [
    "실제로 확인한 것 1",
    "실제로 확인한 것 2",
    "결격 사유가 없음을 확인한 방법"
  ],
  "disqualifyNote": "결격 사유 점검 결과 한 줄"
}
```

지켜야 할 것만 기억하면 됩니다.

1. **`id` 는 겹치면 안 됩니다.** 영문 소문자·숫자·하이픈으로 (예: `treeplanet-2026`).
2. **`category` 는 정확히** `기업` / `단체` / `사이트·앱` / `개인 방송인` 중 하나.
3. 문장 안에 `"` 를 쓰려면 `\"` 로. JSON 은 마지막 항목 뒤에 쉼표를 남기면 오류가 납니다.
4. `sourceUrl` 은 **로그인 없이 열리는 공개 주소**만 넣습니다.

> 저장하면 분야 탭의 숫자, 카드, 상세 모달, 검색 결과가 모두 자동으로 따라옵니다.
> 소개를 잠시 내리고 싶으면 해당 항목을 `items` 밖으로 옮겨 두면 됩니다.

### 새 기관·기준을 추가하려면

`docs/data/criteria.json` 에 같은 형식으로 한 덩어리 추가:

```json
{ "category": "기업", "org": "기관 이름", "cycle": "연 1회", "target": "대상",
  "criteria": "선정 기준", "disqualify": "결격·보류 기준", "url": "https://..." }
```

`"url": ""` 로 두면 링크 대신 "지자체별 공고문 참고" 문구가 나옵니다.

### 사이트 문구·분야

`docs/data/site.json`

| 키 | 무엇을 바꾸나 |
| --- | --- |
| `site.lastReviewed` | 표제·푸터의 "최종 확인" 날짜 |
| `site.tagline` / `site.description` | 표제 아래 한 줄 소개와 메타 설명 |
| `categories` | 분야 탭의 순서와 아이콘 (`building` / `heart-handshake` / `globe` / `tv`) |

---

## 3. 로컬에서 미리 보기

JSON 을 `fetch()` 로 읽기 때문에 **파일을 더블클릭해서 열면 목록이 비어 보입니다.** 폴더에서 서버를 띄워 확인하세요.

```bash
cd docs
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000
```

Node 가 있다면 `npx serve docs` 도 됩니다.

---

## 4. 배포

`main` 브랜치에 푸시하면 GitHub Pages(`main` → `/docs`)가 1분 안에 자동 반영합니다.

```bash
git add -A && git commit -m "feat: 새 이웃 추가" && git push
```

배포 상태는 **Settings → Pages** 또는 `gh run list --workflow=pages-build-deployment` 로 확인할 수 있습니다.

---

## 5. 정정·제보는 GitHub Issues 로

서버도 폼 전송도 없는 정적 사이트라, 사이트 안에는 제보 폼을 두지 않았습니다.
푸터의 **정정 제보** 링크로 **[Issues](https://github.com/Oh12333/trend-magazine/issues)** 를 안내합니다.

- 새 이웃 추천: 근거 URL(공식 인증 목록·공시·보도)과 함께 이슈로
- 정정 요청: 어떤 카드의 어떤 문장이 틀렸는지 + 근거 링크
- 이슈 제목 예: `[제보] ○○사회적협동조합` / `[정정] 트리플래닛 인증 문구`

확인 후 `docs/data/neighbors.json` 을 고치면 사이트에 바로 반영됩니다.
