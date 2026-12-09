/* 한국 이름 짓기 — initial / mood matching against data/names.json */
(function () {
  var MM = window.MANMOOL;
  var grid = document.getElementById('nmResults');
  if (!grid) return;
  var names = [];
  var vibe = '';
  var query = '';
  var elInput = document.getElementById('nmInput');
  var elTitle = document.getElementById('nmTitle');
  var elSub = document.getElementById('nmSub');
  var elCount = document.getElementById('nmCount');
  var elEmpty = document.getElementById('nmEmpty');

  var VIBE = {
    ko: { clear: '맑음', wisdom: '지혜', warm: '따뜻함', traditional: '전통' },
    en: { clear: 'Clear', wisdom: 'Wise', warm: 'Warm', traditional: 'Traditional' }
  };

  MM.loadJSON('names.json').then(function (data) {
    names = data;
    run(true);
  }).catch(function () {
    grid.innerHTML = '<p class="note">' + MM.t('이름 목록을 불러오지 못했습니다.', 'Could not load the name list.') + '</p>';
  });

  function vibeLabel(v) { return VIBE[MM.lang === 'en' ? 'en' : 'ko'][v] || v; }

  function score(n, q, v) {
    if (v && n.vibe.indexOf(v) < 0) return -1;
    var s = Math.random() * 1.5 + (v ? 4 : 0);
    var letters = (q || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (!q) return s + 4;
    if (!letters) {
      return n.kr.indexOf(q) >= 0 ? s + 20 : -1;
    }
    var hasDots = /[.\s-]/.test(q);
    if (hasDots && letters.length >= 2) {
      for (var i = 0; i < letters.length; i++) {
        if (n.ini[i] === letters[i]) s += 9;
        else if (n.ini.indexOf(letters[i]) >= 0) s += 4;
      }
      return s;
    }
    if (n.ini[0] === letters[0]) s += 12;
    if (n.roman.toUpperCase().indexOf(letters) === 0) s += 10;
    if (n.ini[0] !== letters[0] && n.roman.toUpperCase().indexOf(letters) < 0) return -1;
    return s;
  }

  function run(first) {
    var q = (query || '').trim();
    var list = names.map(function (n) { return { n: n, s: score(n, q, vibe) }; })
      .filter(function (x) { return x.s > 0; })
      .sort(function (a, b) { return b.s - a.s; });

    var limit = q || vibe ? 6 : 6;
    var out = list.slice(0, limit);

    if (elTitle) {
      elTitle.textContent = q
        ? (MM.lang === 'en' ? 'Names that fit “' + q + '”' : '‘' + q + '’에 어울리는 이름')
        : (vibe ? vibeLabel(vibe) + (MM.lang === 'en' ? ' names' : ' 결의 이름') : (MM.lang === 'en' ? 'Six names for today' : '오늘의 이름 여섯'));
    }
    if (elSub) {
      elSub.textContent = q
        ? (MM.lang === 'en' ? 'Matched by initial sound and mood.' : '첫소리와 분위기를 함께 맞춰 골랐습니다.')
        : (MM.lang === 'en' ? 'Pick a mood to narrow the list.' : '분위기를 고르면 그 결에 맞는 이름만 모아 보여 드립니다.');
    }
    if (elCount) elCount.textContent = String(out.length);
    if (elEmpty) elEmpty.hidden = out.length > 0;

    grid.innerHTML = out.map(function (x) {
      var n = x.n;
      var hanja = n.hanja ? n.hanja : n.kr;
      var meaning = MM.lang === 'en' ? (n.meaning_en || n.meaning) : n.meaning;
      var vibes = n.vibe.map(vibeLabel).join(' · ');
      var stampName = n.hanja || n.kr;
      return '<div class="name-card">' +
        '<div><span class="name-hanja">' + hanja + '</span> <span class="name-kr">' + (n.hanja ? n.kr : '') + '</span></div>' +
        '<div class="name-meaning">' + MM.escape(meaning) + '</div>' +
        '<div class="name-foot">' +
        '<span class="roman">' + n.roman.toUpperCase() + ' · <span class="vibe">' + vibes + '</span></span>' +
        '<a class="btn ghost sm" href="../stamp/?name=' + encodeURIComponent(stampName) + '">' + MM.t('이 이름으로 도장 찍기', 'Carve this name') + ' →</a>' +
        '</div></div>';
    }).join('');

    if (first) {
      // expose for the test harness
      MM.naming = { count: out.length, run: run };
    }
  }

  document.getElementById('nmGo').addEventListener('click', function () {
    query = elInput.value;
    run();
  });
  elInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { query = elInput.value; run(); }
  });
  elInput.addEventListener('input', function () {
    if (!elInput.value) { query = ''; run(); }
  });
  document.querySelectorAll('[data-vibe]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-vibe]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      vibe = b.getAttribute('data-vibe');
      query = elInput.value;
      run();
    });
  });
})();
