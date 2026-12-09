/* 아침 소식 — daily issues with an archive switcher */
(function () {
  var MM = window.MANMOOL;
  var body = document.getElementById('issueBody');
  if (!body) return;
  var issues = [];
  var current = 0;
  var SRC_EN = {
    '기상청 날씨누리': 'Korea Meteorological Administration',
    'KAMIS 농산물유통정보': 'KAMIS agricultural prices',
    '한국천문연구원': 'Korea Astronomy and Space Science Institute',
    '국세청 홈택스': 'National Tax Service (Hometax)',
    '한국관광공사': 'Korea Tourism Organization',
    '서울시 문화본부': 'Seoul Metropolitan Government',
    '질병관리청': 'Korea Disease Control and Prevention Agency',
    '고용노동부': 'Ministry of Employment and Labour',
    '한국가스안전공사': 'Korea Gas Safety Corporation',
    '한국전력 사이버지점': 'KEPCO online branch',
    '소상공인시장진흥공단': 'Semas (small business agency)',
    '국립공원공단': 'Korea National Park Service',
    '농림축산식품부': 'Ministry of Agriculture, Food and Rural Affairs',
    '국립중앙도서관': 'National Library of Korea',
    '제주특별자치도': 'Jeju Special Self-Governing Province',
    '서울시 교통정보': 'Seoul transport information (TOPIS)',
    '한국에너지공단': 'Korea Energy Agency',
    '문화체육관광부': 'Ministry of Culture, Sports and Tourism',
    '산림청': 'Korea Forest Service',
    '식품의약품안전처': 'Ministry of Food and Drug Safety',
    '서울시': 'Seoul Metropolitan Government',
    '우정사업본부': 'Korea Post'
  };
  function src(name) { return MM.lang === 'en' ? (SRC_EN[name] || name) : name; }

  function renderChips() {
    var wrap = document.getElementById('issueChips');
    if (!wrap) return;
    wrap.innerHTML = issues.map(function (it, i) {
      var label = MM.lang === 'en' ? it.label_en : it.label;
      return '<button class="chip" type="button" data-issue="' + i + '" aria-pressed="' + (i === current ? 'true' : 'false') + '">' + label + '</button>';
    }).join('');
    wrap.querySelectorAll('[data-issue]').forEach(function (b) {
      b.addEventListener('click', function () {
        current = Number(b.getAttribute('data-issue'));
        renderChips(); render();
      });
    });
  }

  function render() {
    var it = issues[current];
    if (!it) return;
    var lead = it.items[0];
    var rest = it.items.slice(1);
    body.innerHTML =
      '<div class="issue-head"><span class="kicker">' + (MM.lang === 'en' ? 'ISSUE · ' : '발행호 · ') + (MM.lang === 'en' ? it.date : it.date.replace(/-/g, '.')) + '</span>' +
      '<h2 style="margin-top:6px">' + (MM.lang === 'en' ? it.label_en : it.label) + '</h2></div>' +
      '<div class="trend-lead" style="margin-top:16px">' +
      '<span class="t-rank">01</span>' +
      '<div><h3 style="font-size:20px">' + (MM.lang === 'en' ? lead.title_en : lead.title) + '</h3>' +
      '<p class="note" style="margin-top:6px;font-size:13.5px">' + (MM.lang === 'en' ? lead.why_en : lead.why) + '</p>' +
      '<p class="source-line" style="margin-top:8px"><a href="' + lead.url + '" target="_blank" rel="noopener">' + src(lead.source) + ' ↗</a></p>' +
      '</div></div>' +
      '<div class="trend-list" style="margin-top:14px">' +
      rest.map(function (x) {
        var d = x.delta === 'new' ? (MM.lang === 'en' ? 'new' : '새로') : x.delta;
        var cls = x.delta === 'new' ? 'new' : (x.delta.indexOf('▲') === 0 ? 'up' : '');
        return '<div class="trend-row">' +
          '<span class="rank">' + String(x.rank).padStart(2, '0') + '</span>' +
          '<div><h4>' + (MM.lang === 'en' ? x.title_en : x.title) + '</h4>' +
          '<p>' + (MM.lang === 'en' ? x.why_en : x.why) + '</p></div>' +
          '<div style="text-align:right"><span class="delta ' + cls + '">' + d + '</span><br>' +
          '<a class="note" style="font-size:11px;text-decoration:underline;text-underline-offset:2px" href="' + x.url + '" target="_blank" rel="noopener">' + src(x.source) + '</a></div>' +
          '</div>';
      }).join('') + '</div>';
    MM.morning = { issue: it.date, items: it.items.length };
  }

  MM.loadJSON('trends.json').then(function (d) {
    issues = d;
    renderChips();
    render();
  }).catch(function () {
    body.innerHTML = '<p class="note">' + MM.t('자료를 불러오지 못했습니다.', 'Could not load the data.') + '</p>';
  });
})();
