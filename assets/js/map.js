/* 팔도 지도 — SVG region filter for museums, festivals and day-trip courses */
(function () {
  var MM = window.MANMOOL;
  var listEl = document.getElementById('regionList');
  if (!listEl) return;

  var REGIONS = {
    all: { ko: '전국', en: 'Whole country' },
    sudogwon: { ko: '서울·경기', en: 'Seoul & Gyeonggi' },
    gangwon: { ko: '강원', en: 'Gangwon' },
    chungcheong: { ko: '충청', en: 'Chungcheong' },
    jeolla: { ko: '전라', en: 'Jeolla' },
    gyeongsang: { ko: '경상', en: 'Gyeongsang' },
    jeju: { ko: '제주', en: 'Jeju' }
  };
  var LABEL_POS = {
    sudogwon: [300, 168], gangwon: [492, 150], chungcheong: [300, 468],
    jeolla: [236, 828], gyeongsang: [566, 556], jeju: [180, 1128]
  };

  var state = { region: 'all', mode: 'museum' };
  var museums = [], festivals = [], courses = [];

  var frame = document.getElementById('mapFrame');
  var svg = frame ? frame.querySelector('svg') : null;
  var elTitle = document.getElementById('regionTitle');
  var elSub = document.getElementById('regionSub');
  var elCount = document.getElementById('regionCount');

  function label(key) { return REGIONS[key][MM.lang === 'en' ? 'en' : 'ko']; }

  /* ---------- map labels ---------- */
  if (svg) {
    Object.keys(LABEL_POS).forEach(function (key) {
      var t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t.setAttribute('x', LABEL_POS[key][0]);
      t.setAttribute('y', LABEL_POS[key][1]);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('class', 'map-label');
      t.setAttribute('data-label', key);
      t.textContent = label(key);
      t.style.cursor = 'pointer';
      t.addEventListener('click', function () { setRegion(key); });
      svg.appendChild(t);
    });
    svg.querySelectorAll('.map-region').forEach(function (p) {
      p.addEventListener('click', function () { setRegion(p.getAttribute('data-region')); });
      p.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setRegion(p.getAttribute('data-region')); }
      });
      p.setAttribute('tabindex', '0');
      p.setAttribute('role', 'button');
    });
  }

  function setRegion(r) {
    state.region = r;
    document.querySelectorAll('[data-region]').forEach(function (b) {
      if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', b.getAttribute('data-region') === r ? 'true' : 'false');
    });
    if (svg) {
      svg.classList.toggle('dim', r !== 'all');
      svg.querySelectorAll('.map-region').forEach(function (p) {
        p.classList.toggle('is-active', p.getAttribute('data-region') === r);
      });
      svg.querySelectorAll('.map-label').forEach(function (t) {
        t.classList.toggle('is-active', t.getAttribute('data-label') === r);
      });
    }
    render();
  }

  document.querySelectorAll('[data-mode]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-mode]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      state.mode = b.getAttribute('data-mode');
      render();
    });
  });
  document.querySelectorAll('.chips [data-region]').forEach(function (b) {
    b.addEventListener('click', function () { setRegion(b.getAttribute('data-region')); });
  });
  var reset = document.getElementById('mapReset');
  if (reset) reset.addEventListener('click', function () { setRegion('all'); });

  /* ---------- rendering ---------- */
  function inRegion(item) { return state.region === 'all' || item.region === state.region; }

  function render() {
    var regionName = label(state.region);
    var items;
    if (state.mode === 'museum') {
      items = museums.filter(inRegion);
    } else if (state.mode === 'festival') {
      items = festivals.filter(inRegion).slice().sort(function (a, b) { return a.month - b.month; });
    } else {
      items = courses.filter(inRegion);
    }
    if (elTitle) elTitle.textContent = regionName;
    if (elCount) elCount.textContent = String(items.length);
    if (elSub) {
      elSub.textContent = state.mode === 'museum'
        ? MM.t('국립박물관 ' + items.length + '곳 · 상설전시 무료', items.length + ' national museums · permanent exhibitions free')
        : state.mode === 'festival'
          ? MM.t('축제·전시 ' + items.length + '곳 · 일정은 해마다 달라요', items.length + ' festivals · dates change each year')
          : MM.t('나들이 코스 ' + items.length + '개', items.length + ' day-trip courses');
    }

    if (!items.length) {
      listEl.innerHTML = '<p class="note">' + MM.t('이 지역에는 아직 자료가 없습니다.', 'Nothing here for this province yet.') + '</p>';
      return;
    }

    listEl.innerHTML = items.map(function (it, i) {
      if (state.mode === 'museum') {
        var free = '<span class="pill free">' + MM.t('상설전시 무료', 'Free entry') + '</span>';
        var reg = '<span class="pill">' + label(it.region) + '</span>';
        return '<div class="museum-card">' +
          '<span class="m-num">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<div><h4>' + (MM.lang === 'en' ? it.en : it.ko) + '</h4>' +
          '<div class="m-meta">' + free + reg + '<span>' + (MM.lang === 'en' ? it.city_en : it.city) + '</span></div>' +
          '<p class="m-desc">' + (MM.lang === 'en' ? it.desc_en : it.desc) + '</p>' +
          '<div class="m-links"><a href="' + it.url + '" target="_blank" rel="noopener">' + MM.t('공식 안내', 'Official site') + ' ↗</a>' +
          '<span class="note" style="font-size:11.5px">' + (MM.lang === 'en' ? it.hours_en : it.hours) + '</span></div>' +
          '</div></div>';
      }
      if (state.mode === 'festival') {
        return '<div class="course-card">' +
          '<div class="cc-head"><div><h4 style="font-size:16px">' + (MM.lang === 'en' ? it.en : it.ko) + '</h4>' +
          '<p class="note" style="margin-top:4px">' + (MM.lang === 'en' ? it.place_en : it.place) + '</p></div>' +
          '<span class="pill lunar">' + it.month + MM.t('월', '') + ' · ' + label(it.region) + '</span></div>' +
          '<p class="note" style="margin-top:8px">' + (MM.lang === 'en' ? it.note_en : it.note) + '</p>' +
          '</div>';
      }
      return courseCard(it, i);
    }).join('');
  }

  function courseCard(c, i) {
    var steps = c.steps.map(function (s) { return '<li>' + (MM.lang === 'en' ? s.en : s.ko) + '</li>'; }).join('');
    return '<div class="course-card">' +
      '<div class="cc-head"><div><h4 style="font-size:17px">' + (MM.lang === 'en' ? c.en : c.ko) + '</h4>' +
      '<div class="m-meta" style="margin-top:6px"><span class="pill">' + label(c.region) + '</span>' +
      '<span class="pill">' + (c.time === 'half' ? MM.t('반나절', 'Half day') : MM.t('하루', 'Full day')) + '</span>' +
      '<span class="pill">' + (c.where.indexOf('indoor') >= 0 ? MM.t('실내', 'Indoors') : MM.t('야외', 'Outdoors')) + '</span></div></div>' +
      '<span class="m-num">' + String(i + 1).padStart(2, '0') + '</span></div>' +
      '<ol>' + steps + '</ol>' +
      '<p class="note" style="margin-top:10px">' + (MM.lang === 'en' ? c.note_en : c.note) + '</p>' +
      '</div>';
  }

  /* ---------- course picker ---------- */
  var pick = { who: null, where: null, time: null };
  var resultEl = document.getElementById('courseResult');
  document.querySelectorAll('[data-who]').forEach(function (b) {
    b.addEventListener('click', function () {
      pick.who = pick.who === b.getAttribute('data-who') ? null : b.getAttribute('data-who');
      b.setAttribute('aria-pressed', pick.who ? 'true' : 'false');
    });
  });
  document.querySelectorAll('[data-where]').forEach(function (b) {
    b.addEventListener('click', function () {
      pick.where = pick.where === b.getAttribute('data-where') ? null : b.getAttribute('data-where');
      b.setAttribute('aria-pressed', pick.where ? 'true' : 'false');
    });
  });
  document.querySelectorAll('[data-time]').forEach(function (b) {
    b.addEventListener('click', function () {
      pick.time = pick.time === b.getAttribute('data-time') ? null : b.getAttribute('data-time');
      b.setAttribute('aria-pressed', pick.time ? 'true' : 'false');
    });
  });

  var pickBtn = document.getElementById('coursePick');
  if (pickBtn) pickBtn.addEventListener('click', function () {
    var pool = courses.filter(function (c) {
      if (state.region !== 'all' && c.region !== state.region) return false;
      if (pick.who && c.who.indexOf(pick.who) < 0) return false;
      if (pick.where && c.where.indexOf(pick.where) < 0) return false;
      if (pick.time && c.time !== pick.time) return false;
      return true;
    });
    if (!pool.length) {
      resultEl.innerHTML = '<div class="course-card"><p class="note">' +
        MM.t('조건에 맞는 코스가 없습니다. 조건을 하나 풀어 보세요.', 'No course fits every condition — loosen one of them.') + '</p></div>';
      return;
    }
    var c = pool[Math.floor(Math.random() * pool.length)];
    resultEl.innerHTML = '<div class="course-picked">' +
      '<span class="pill hot">' + MM.t('오늘의 코스', 'Your course') + '</span>' +
      courseCard(c, 0) +
      '<button class="btn ghost sm" type="button" id="showRegion">' + MM.t('이 지역 지도에서 보기', 'Show this province on the map') + '</button>' +
      '</div>';
    var btn = document.getElementById('showRegion');
    if (btn) btn.addEventListener('click', function () {
      setRegion(c.region);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  /* ---------- boot ---------- */
  Promise.all([MM.loadJSON('museums.json'), MM.loadJSON('festivals.json'), MM.loadJSON('courses.json')])
    .then(function (r) {
      museums = r[0]; festivals = r[1]; courses = r[2];
      render();
      MM.map = { museums: museums.length, festivals: festivals.length, courses: courses.length, setRegion: setRegion };
    })
    .catch(function () {
      listEl.innerHTML = '<p class="note">' + MM.t('자료를 불러오지 못했습니다.', 'Could not load the data.') + '</p>';
    });
})();
