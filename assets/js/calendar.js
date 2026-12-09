/* 한국 달력 — today's lunar date, 24 solar terms, holidays and monthly notes */
(function () {
  var MM = window.MANMOOL;
  if (!document.getElementById('calDay')) return;
  var cal = null;
  var today = new Date();

  function pad(n) { return String(n).padStart(2, '0'); }
  function dateAt(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0); }
  function fromISO(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12, 0, 0); }
  function dayDiff(a, b) { return Math.round((dateAt(b) - dateAt(a)) / 86400000); }

  function boot() {
    MM.kdate.load().then(function (c) {
      cal = c.cal;
      renderToday();
      renderTerms();
      renderHolidays();
      renderMonth(today.getFullYear() === 2026 ? today.getMonth() + 1 : 12);
      renderMonthChips();
      MM.calendar = { ready: true, terms: cal.jeolgi.length, holidays: cal.holidays.length };
    }).catch(function () {
      MM.calendar = { ready: false };
    });
  }

  function renderToday() {
    var lunar = MM.kdate.lunarOf(today);
    var wd = ['일', '월', '화', '수', '목', '금', '토'][today.getDay()];
    document.getElementById('calDay').textContent = String(today.getDate());
    document.getElementById('calMonth').textContent = MM.lang === 'en'
      ? today.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
      : today.getFullYear() + '년 ' + (today.getMonth() + 1) + '월';
    document.getElementById('calWeek').textContent = MM.lang === 'en'
      ? today.toLocaleDateString('en-GB', { weekday: 'long' })
      : wd + '요일';
    if (lunar) {
      document.getElementById('calLunar').textContent = MM.lang === 'en'
        ? 'Lunar ' + lunar.month + '/' + lunar.day
        : '음력 ' + lunar.month + '월 ' + lunar.day + '일';
    }
    var start = new Date(today.getFullYear(), 0, 1);
    var doy = dayDiff(start, today) + 1;
    document.getElementById('calDoy').textContent = MM.lang === 'en'
      ? 'Day ' + doy + ' of the year'
      : '올해의 ' + doy + '일째';

    // current / next term
    var list = cal.jeolgi;
    var current = null, next = null;
    for (var i = 0; i < list.length; i++) {
      var d = fromISO(list[i].date);
      if (d <= dateAt(today)) current = list[i];
      if (!next && d > dateAt(today)) next = list[i];
    }
    if (!next) next = list[0];
    var el = document.getElementById('calTermNow');
    if (el) {
      el.textContent = current
        ? (MM.lang === 'en'
          ? 'After ' + (current.en || current.name).split(' · ')[0] + ' (' + current.name + ')'
          : current.name + '(' + current.hanja + ') 지난 뒤')
        : (MM.lang === 'en' ? 'Before the first solar term' : '첫 절기 전');
    }
  }

  function renderTerms() {
    var list = cal.jeolgi;
    var nextIdx = 0;
    for (var i = 0; i < list.length; i++) {
      if (fromISO(list[i].date) > dateAt(today)) { nextIdx = i; break; }
    }
    var curIdx = nextIdx - 1;
    var next = list[nextIdx];
    var current = curIdx >= 0 ? list[curIdx] : null;
    var elN = document.getElementById('jcNext');
    var elC = document.getElementById('jcCount');
    var termLabel = function (t) { return MM.lang === 'en' ? (t.en || t.name) : t.name + ' · ' + t.hanja; };
    if (elN) elN.textContent = (MM.lang === 'en' ? 'Next: ' : '다음 절기 · ') + termLabel(next);
    var target = fromISO(next.date);
    var tparts = (next.time || '00:00').split(':').map(Number);
    target.setHours(tparts[0], tparts[1], 0, 0);
    var now = new Date();
    var ms = target - now;
    if (ms < 0) ms = 0;
    var days = Math.floor(ms / 86400000);
    var hours = Math.floor((ms % 86400000) / 3600000);
    if (elC) {
      elC.textContent = MM.lang === 'en'
        ? days + ' days ' + hours + ' hours to ' + (next.en || next.name).split(' · ')[0]
        : next.name + '까지 ' + days + '일 ' + hours + '시간';
    }
    var wrap = document.getElementById('jcList');
    if (!wrap) return;
    var start = Math.max(0, Math.min(nextIdx - 3, list.length - 8));
    var slice = list.slice(start, start + 9);
    wrap.innerHTML = slice.map(function (t) {
      var idx = list.indexOf(t);
      return '<div class="jc-item ' + (idx === nextIdx ? 'next' : (idx === curIdx ? 'current' : '')) + '">' +
        '<b>' + (MM.lang === 'en' ? (t.en || t.name).split(' · ')[0] : t.name) + '</b>' +
        '<span>' + (MM.lang === 'en' ? (new Date(t.date).getMonth() + 1) + '/' + new Date(t.date).getDate() : (t.date.slice(5, 7).replace(/^0/, '') + '월 ' + t.date.slice(8).replace(/^0/, '') + '일')) + '</span>' +
        '</div>';
    }).join('');
  }

  function renderHolidays() {
    var wrap = document.getElementById('holidayList');
    if (!wrap) return;
    var list = cal.holidays.filter(function (h) { return fromISO(h.date) >= dateAt(today); });
    if (!list.length) list = cal.holidays.slice(0, 6);
    wrap.innerHTML = list.slice(0, 7).map(function (h) {
      var d = fromISO(h.date);
      var diff = dayDiff(today, d);
      var dday = diff === 0 ? (MM.lang === 'en' ? 'Today' : '오늘') : (MM.lang === 'en' ? 'D-' + diff : 'D-' + diff);
      var dateTxt = MM.lang === 'en'
        ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
        : (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
      return '<div class="holiday-row">' +
        '<span class="h-date">' + dateTxt + '</span>' +
        '<span class="h-name">' + (MM.lang === 'en' ? h.en : h.ko) + (h.kind === 'major' ? ' <span class="pill hot">' + MM.t('명절', 'Major') + '</span>' : '') + '</span>' +
        '<span class="h-dday">' + dday + '</span></div>';
    }).join('');
  }

  function renderMonthChips() {
    var wrap = document.getElementById('monthChips');
    if (!wrap) return;
    var current = today.getFullYear() === 2026 ? today.getMonth() + 1 : 12;
    wrap.innerHTML = Object.keys(cal.monthNotes).map(function (m) {
      return '<button class="chip mini" type="button" data-month="' + m + '" aria-pressed="' + (Number(m) === current ? 'true' : 'false') + '">' + m + MM.t('월', '') + '</button>';
    }).join('');
    wrap.querySelectorAll('[data-month]').forEach(function (b) {
      b.addEventListener('click', function () {
        wrap.querySelectorAll('[data-month]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        renderMonth(Number(b.getAttribute('data-month')));
      });
    });
  }

  function renderMonth(m) {
    var wrap = document.getElementById('monthNotes');
    if (!wrap) return;
    var items = cal.monthNotes[String(m)] || [];
    wrap.innerHTML = items.map(function (it) {
      return '<div class="month-item"><span class="mi-day">' + (MM.lang === 'en' ? (it.d_en || it.d) : it.d) + '</span>' +
        '<div><h4>' + (MM.lang === 'en' ? it.t_en : it.t) + '</h4>' +
        '<p>' + (MM.lang === 'en' ? it.b_en : it.b) + '</p></div></div>';
    }).join('');
  }

  boot();
})();
