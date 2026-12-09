/* 홈 — 오늘의 한 장 (날짜·절기·음력·명절) */
(function () {
  var MM = window.MANMOOL;
  if (!document.querySelector('[data-today-card]')) return;
  var L = MM.lang === 'en';

  function set(sel, text) {
    var el = document.querySelector(sel);
    if (el && text) el.textContent = text;
  }

  MM.kdate.load().then(function (c) {
    var cal = c.cal;
    var today = new Date();
    var wdKo = ['일', '월', '화', '수', '목', '금', '토'][today.getDay()];
    set('[data-today-date]', L
      ? today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
      : (today.getMonth() + 1) + '월 ' + today.getDate() + '일 ' + wdKo + '요일');

    var lunar = MM.kdate.lunarOf(today);
    if (lunar) {
      set('[data-today-lunar]', L ? 'Lunar ' + lunar.month + '/' + lunar.day : '음력 ' + lunar.month + '월 ' + lunar.day + '일');
    }

    var nt = MM.kdate.nextTerm(cal, today);
    if (nt && nt.term) {
      var t = nt.term;
      var d = MM.kdate.daysUntil(t.date, today);
      var dateKo = (Number(t.date.slice(5, 7))) + '월 ' + Number(t.date.slice(8)) + '일';
      var dateEn = new Date(t.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      set('[data-today-term]', (L ? (t.en || t.name).split(' · ')[0] : t.name) + ' · ' + (L ? dateEn : dateKo));
      var line = L
        ? d + ' days to ' + (t.en || t.name).split(' · ')[0] + ' — ' + (d <= 1 ? 'it is almost here.' : 'the next turn of the year.')
        : t.name + '까지 ' + d + '일. ' + (t.name === '동지' ? '밤이 가장 긴 날을 앞두고 있습니다.' : '다음 절기를 앞두고 있습니다.');
      set('[data-today-line]', line);
    }

    var h = MM.kdate.nextHoliday(cal, today);
    if (h && nt && nt.term && h.date === nt.term.date) {
      var idx = cal.holidays.indexOf(h);
      h = cal.holidays.slice(idx + 1).filter(function (x) { return MM.kdate.daysUntil(x.date, today) >= 0; })[0] || h;
    }
    if (h) {
      var hd = MM.kdate.daysUntil(h.date, today);
      var hDate = L
        ? new Date(h.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
        : (Number(h.date.slice(5, 7))) + '월 ' + Number(h.date.slice(8)) + '일';
      set('[data-today-holiday]', (L ? h.en : h.ko) + ' · ' + hDate + ' (D-' + hd + ')');
    }
  }).catch(function () { /* keep the static fallback text */ });
})();
