/* 팔도 사투리 도감 — region filter with mini map */
(function () {
  var MM = window.MANMOOL;
  var listEl = document.getElementById('dialectList');
  if (!listEl) return;
  var data = [];
  var region = 'all';
  var REG = {
    ko: { all: '팔도 사투리', sudogwon: '서울·경기', gangwon: '강원', chungcheong: '충청', jeolla: '전라', gyeongsang: '경상', jeju: '제주' },
    en: { all: 'Eight provinces of speech', sudogwon: 'Seoul & Gyeonggi', gangwon: 'Gangwon', chungcheong: 'Chungcheong', jeolla: 'Jeolla', gyeongsang: 'Gyeongsang', jeju: 'Jeju' }
  };
  var ORDER = ['sudogwon', 'gangwon', 'chungcheong', 'jeolla', 'gyeongsang', 'jeju'];
  var LABEL_POS = {
    sudogwon: [300, 168], gangwon: [492, 150], chungcheong: [300, 468],
    jeolla: [236, 828], gyeongsang: [566, 556], jeju: [180, 1128]
  };
  var frame = document.getElementById('dialectMap');
  var svg = frame ? frame.querySelector('svg') : null;
  var elTitle = document.getElementById('dialectTitle');
  var elSub = document.getElementById('dialectSub');
  var elCount = document.getElementById('dialectCount');

  function name(r) { return REG[MM.lang === 'en' ? 'en' : 'ko'][r]; }

  if (svg) {
    Object.keys(LABEL_POS).forEach(function (key) {
      var t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t.setAttribute('x', LABEL_POS[key][0]);
      t.setAttribute('y', LABEL_POS[key][1]);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('class', 'map-label');
      t.setAttribute('data-dlabel', key);
      t.style.cursor = 'pointer';
      t.textContent = name(key);
      t.addEventListener('click', function () { setRegion(key); });
      svg.appendChild(t);
    });
    svg.querySelectorAll('.map-region').forEach(function (p) {
      p.addEventListener('click', function () { setRegion(p.getAttribute('data-region')); });
      p.setAttribute('tabindex', '0');
      p.setAttribute('role', 'button');
    });
  }

  function setRegion(r) {
    region = r;
    document.querySelectorAll('[data-dregion]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-dregion') === r ? 'true' : 'false');
    });
    if (svg) {
      svg.classList.toggle('dim', r !== 'all');
      svg.querySelectorAll('.map-region').forEach(function (p) { p.classList.toggle('is-active', p.getAttribute('data-region') === r); });
      svg.querySelectorAll('[data-dlabel]').forEach(function (t) { t.classList.toggle('is-active', t.getAttribute('data-dlabel') === r); });
    }
    render();
  }

  function card(d) {
    return '<div class="dialect-card">' +
      '<div class="d-top"><b>' + d.dialect + '</b><span class="pill">' + name(d.region) + '</span></div>' +
      '<p class="d-std">' + MM.t('표준말', 'Standard') + ' · ' + d.std + '</p>' +
      '<p class="d-en">' + d.en + '</p>' +
      '<p class="note">' + (MM.lang === 'en' ? (d.note_en || d.note) : d.note) + '</p>' +
      '</div>';
  }

  function render() {
    var list = region === 'all' ? data : data.filter(function (d) { return d.region === region; });
    if (elTitle) elTitle.textContent = name(region);
    if (elCount) elCount.textContent = String(list.length);
    if (elSub) elSub.textContent = region === 'all'
      ? MM.t('지방을 고르면 그 지역 표현만 모아 보여 드립니다.', 'Choose a province to see only its phrases.')
      : MM.t(name(region) + '에서 자주 쓰는 표현 ' + list.length + '가지', list.length + ' phrases from ' + name(region));

    if (region === 'all') {
      listEl.innerHTML = ORDER.map(function (r) {
        var items = list.filter(function (d) { return d.region === r; });
        if (!items.length) return '';
        return '<h3 class="d-region-head">' + name(r) + ' <span>' + items.length + '</span></h3>' +
          '<div class="dialect-grid">' + items.map(card).join('') + '</div>';
      }).join('');
    } else {
      listEl.innerHTML = '<div class="dialect-grid">' + list.map(card).join('') + '</div>';
    }
    MM.dialect = { count: list.length };
  }

  document.querySelectorAll('[data-dregion]').forEach(function (b) {
    b.addEventListener('click', function () { setRegion(b.getAttribute('data-dregion')); });
  });
  var reset = document.getElementById('dialectReset');
  if (reset) reset.addEventListener('click', function () { setRegion('all'); });

  MM.loadJSON('dialect.json').then(function (d) {
    data = d;
    render();
  }).catch(function () {
    listEl.innerHTML = '<p class="note">' + MM.t('자료를 불러오지 못했습니다.', 'Could not load the data.') + '</p>';
  });
})();
