/* 만물 — Korean date helpers (2026 lunar table, 24 solar terms, holidays). */
(function () {
  var MM = window.MANMOOL = window.MANMOOL || {};
  var cache = null;

  function atNoon(y, m, d) { return new Date(y, m - 1, d, 12, 0, 0); }
  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function daysBetween(a, b) {
    var x = atNoon(a.getFullYear(), a.getMonth() + 1, a.getDate());
    var y = atNoon(b.getFullYear(), b.getMonth() + 1, b.getDate());
    return Math.round((y - x) / 86400000);
  }

  function load() {
    if (cache) return Promise.resolve(cache);
    return Promise.all([MM.loadJSON('korean-calendar.json'), MM.loadJSON('lunar-2026.json')])
      .then(function (r) {
        cache = { cal: r[0], lunar: r[1] };
        return cache;
      });
  }

  function nextTerm(cal, today) {
    var list = cal.jeolgi;
    for (var i = 0; i < list.length; i++) {
      if (atNoon.apply(null, list[i].date.split('-').map(Number)) >= atNoon(today.getFullYear(), today.getMonth() + 1, today.getDate())) {
        return { term: list[i], index: i };
      }
    }
    return { term: list[0], index: 0, wrap: true };
  }

  function nextHoliday(cal, today) {
    var t = atNoon(today.getFullYear(), today.getMonth() + 1, today.getDate());
    for (var i = 0; i < cal.holidays.length; i++) {
      var d = atNoon.apply(null, cal.holidays[i].date.split('-').map(Number));
      if (d >= t) return cal.holidays[i];
    }
    return null;
  }

  MM.kdate = {
    load: load,
    today: function () { return new Date(); },
    iso: iso,
    daysUntil: function (dateStr, today) {
      var d = atNoon.apply(null, dateStr.split('-').map(Number));
      return daysBetween(today || new Date(), d);
    },
    nextTerm: nextTerm,
    nextHoliday: nextHoliday,
    lunarOf: function (date) {
      if (!cache) return null;
      var v = cache.lunar[iso(date)];
      if (!v) return null;
      var p = v.split('-');
      return { year: +p[0], month: +p[1], day: +p[2] };
    },
    termName: function (term) { return MM.lang === 'en' ? (term.en || term.name) : term.name; },
    holidayName: function (h) { return MM.lang === 'en' ? h.en : h.ko; }
  };
})();
