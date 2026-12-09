/* /admin/ — example control panel. Reads and writes MANMOOL config (localStorage). */
(function () {
  var MM = window.MANMOOL;
  if (!document.getElementById('adsList')) return;
  var AD_KEYS = [
    ['words', '말 · 글', 'Words', 'words/'],
    ['map', '팔도 지도', 'Map of Korea', 'map/'],
    ['food', '한식 도감', 'Korean food', 'food/'],
    ['dialect', '사투리 도감', 'Dialects', 'dialect/'],
    ['calendar', '한국 달력', 'Korean calendar', 'calendar/'],
    ['morning', '아침 소식', 'Morning Brief', 'morning/'],
    ['neighbors', '빛나는 이웃', 'Shining Neighbour', 'neighbors/'],
    ['stamp', '도장 만들기', 'Seal maker', 'stamp/'],
    ['naming', '한국 이름 짓기', 'Korean name finder', 'naming/'],
    ['games', '전통 놀이', 'Traditional games', 'games/']
  ];
  var cfg = MM.config();
  var toastTimer = null;

  function T(ko, en) { return MM.lang === 'en' ? en : ko; }

  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function save(msg) {
    MM.saveConfig(cfg);
    renderSummary();
    if (msg) toast(msg);
  }

  /* ---------- ads ---------- */
  function renderAds() {
    var wrap = document.getElementById('adsList');
    wrap.innerHTML = AD_KEYS.map(function (k) {
      var on = !!cfg.ads[k[0]];
      var clicks = Number((cfg.adClicks && cfg.adClicks[k[0]]) || 0);
      return '<div class="ad-row ' + (on ? '' : 'off') + '" data-key="' + k[0] + '">' +
        '<div class="ar-main"><div class="ar-name">' + T(k[1], k[2]) + '</div><div class="ar-path">/' + k[3] + '</div></div>' +
        '<div class="ar-clicks" title="' + T('예시 광고 클릭 수', 'Mock ad clicks') + '"><b>' + clicks + '</b>' + T('클릭', 'clicks') + '</div>' +
        '<label class="switch"><input type="checkbox" data-adkey="' + k[0] + '"' + (on ? ' checked' : '') + '><span></span></label>' +
        '</div>';
    }).join('');
    wrap.querySelectorAll('[data-adkey]').forEach(function (input) {
      input.addEventListener('change', function () {
        cfg.ads[input.getAttribute('data-adkey')] = input.checked;
        input.closest('.ad-row').classList.toggle('off', !input.checked);
        save(T('광고 슬롯을 저장했습니다.', 'Ad slot saved.'));
      });
    });
  }

  document.getElementById('adsAllOn').addEventListener('click', function () {
    AD_KEYS.forEach(function (k) { cfg.ads[k[0]] = true; });
    renderAds(); save(T('모든 광고 슬롯을 켰습니다.', 'All ad slots on.'));
  });
  document.getElementById('adsAllOff').addEventListener('click', function () {
    AD_KEYS.forEach(function (k) { cfg.ads[k[0]] = false; });
    renderAds(); save(T('모든 광고 슬롯을 껐습니다.', 'All ad slots off.'));
  });

  /* ---------- notice ---------- */
  var noticeOn = document.getElementById('noticeOn');
  var noticeText = document.getElementById('noticeText');
  var noticeCount = document.getElementById('noticeCount');
  var noticePreview = document.getElementById('noticePreview');

  function renderNoticePreview() {
    var on = cfg.notice.on;
    noticeOn.checked = on;
    noticeText.value = cfg.notice.text || '';
    noticeCount.textContent = String((cfg.notice.text || '').length);
    noticePreview.classList.toggle('off', !on);
    noticePreview.innerHTML = '<div class="np-inner">' +
      '<span class="np-badge">' + T('공지', 'NOTICE') + '</span>' +
      '<span>' + (on ? (MM.escape(cfg.notice.text) || T('내용을 입력하세요.', 'Type a message.')) : T('공지가 꺼져 있습니다.', 'Notice is off.')) + '</span>' +
      '</div>';
  }

  noticeOn.addEventListener('change', function () {
    cfg.notice.on = noticeOn.checked;
    renderNoticePreview();
    save(T('공지를 ' + (cfg.notice.on ? '켰습니다.' : '껐습니다.'), 'Notice ' + (cfg.notice.on ? 'on.' : 'off.')));
  });
  noticeText.addEventListener('input', function () {
    cfg.notice.text = noticeText.value;
    noticeCount.textContent = String(noticeText.value.length);
    renderNoticePreview();
  });
  document.getElementById('noticeSave').addEventListener('click', function () {
    cfg.notice.text = noticeText.value;
    save(T('공지를 저장했습니다.', 'Notice saved.'));
  });

  /* ---------- stats ---------- */
  function barHeights(seed) {
    var out = [];
    var x = seed % 97 + 11;
    for (var i = 0; i < 12; i++) {
      x = (x * 37 + 17) % 100;
      out.push(28 + x * 0.62);
    }
    return out;
  }

  function renderStats() {
    var s = cfg.stats || { visitors: 0, clicks: 0 };
    document.getElementById('statVisitors').textContent = Number(s.visitors).toLocaleString();
    document.getElementById('statClicks').textContent = Number(s.clicks).toLocaleString();
    var rate = s.visitors ? (s.clicks / s.visitors * 100).toFixed(1) : '0.0';
    document.querySelector('#statClicks + i').textContent = T('클릭률 ' + rate + '%', rate + '% click rate');
    var bars = barHeights(Number(s.visitors) + Number(s.clicks));
    var chart = document.getElementById('statChart');
    chart.innerHTML = bars.map(function (h, i) {
      return '<span class="bar ' + (i === bars.length - 1 ? 'on' : '') + '" style="height:' + h + '%"></span>';
    }).join('');
  }
  document.getElementById('statRefresh').addEventListener('click', function () {
    cfg.stats = {
      visitors: 900 + Math.floor(Math.random() * 900),
      clicks: 60 + Math.floor(Math.random() * 80),
      since: cfg.stats && cfg.stats.since ? cfg.stats.since : '2026-11-01'
    };
    renderStats();
    save(T('예시 지표를 새로 만들었습니다.', 'New example figures.'));
  });

  /* ---------- summary ---------- */
  function renderSummary() {
    var on = AD_KEYS.filter(function (k) { return cfg.ads[k[0]]; }).length;
    var total = AD_KEYS.reduce(function (n, k) { return n + Number((cfg.adClicks && cfg.adClicks[k[0]]) || 0); }, 0);
    var el = document.getElementById('summary');
    if (!el) return;
    el.innerHTML =
      '<li><span>' + T('켜진 광고 슬롯', 'Ad slots on') + '</span><b>' + on + ' / ' + AD_KEYS.length + '</b></li>' +
      '<li><span>' + T('예시 광고 클릭', 'Mock ad clicks') + '</span><b id="summaryClicks">' + total + '</b></li>' +
      '<li><span>' + T('공지 배너', 'Notice banner') + '</span><b>' + (cfg.notice.on ? T('표시', 'On') : T('숨김', 'Off')) + '</b></li>' +
      '<li><span>' + T('마지막 저장', 'Last saved') + '</span><b>' + (cfg.updated ? cfg.updated.slice(0, 10) : '—') + '</b></li>' +
      '<li><span>' + T('저장 위치', 'Stored in') + '</span><b>localStorage</b></li>';
  }

  /* ---------- reset ---------- */
  var resetBtn = document.getElementById('resetBtn');
  var armed = false;
  resetBtn.addEventListener('click', function () {
    if (!armed) {
      armed = true;
      resetBtn.textContent = T('한 번 더 누르면 되돌립니다', 'Click again to reset');
      resetBtn.classList.remove('ghost');
      setTimeout(function () {
        if (!armed) return;
        armed = false;
        resetBtn.textContent = T('기본값으로 되돌리기', 'Reset to defaults');
        resetBtn.classList.add('ghost');
      }, 4000);
      return;
    }
    armed = false;
    cfg = MM.resetConfig();
    resetBtn.textContent = T('기본값으로 되돌리기', 'Reset to defaults');
    resetBtn.classList.add('ghost');
    renderAll();
    toast(T('기본값으로 되돌렸습니다.', 'Reset to defaults.'));
  });

  function renderAll() {
    renderAds();
    renderNoticePreview();
    renderStats();
    renderSummary();
  }

  renderAll();
  MM.admin = { config: cfg, save: save };
})();
