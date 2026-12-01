/* 트렌드 데일리 — 인터랙션 (테마 · 검색 · 공유) */
(function () {
  "use strict";

  var root = document.documentElement;

  /* ---------------------------------------------------------------- theme */
  function applyTheme(theme) {
    if (theme === "dark") {
      root.setAttribute("data-theme", "dark");
    } else {
      root.removeAttribute("data-theme");
    }
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
      btn.textContent = theme === "dark" ? "라이트" : "다크";
    });
  }

  var stored = null;
  try {
    stored = localStorage.getItem("td-theme");
  } catch (e) {}
  applyTheme(stored || "light");

  document.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-theme-toggle]");
    if (!btn) return;
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("td-theme", next);
    } catch (e) {}
    applyTheme(next);
  });

  /* --------------------------------------------------------------- search */
  var searchRoot = document.querySelector("[data-search]");
  if (!searchRoot) return;

  var input = searchRoot.querySelector("input[type='search']");
  var listEl = searchRoot.querySelector("[data-results]");
  var countEl = searchRoot.querySelector("[data-count]");
  var filters = Array.prototype.slice.call(searchRoot.querySelectorAll("[data-filter]"));
  var state = { q: "", cat: "all", data: [] };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function row(item) {
    var href = item.u;
    return (
      '<article class="result-row">' +
      '<div class="r-date">' +
      esc(item.d) +
      " · " +
      item.r +
      "위</div>" +
      "<div>" +
      '<a class="r-kw" href="' +
      href +
      '">' +
      esc(item.k) +
      "</a>" +
      '<div class="r-sum">' +
      esc(item.s || "") +
      "</div>" +
      "</div>" +
      "</article>"
    );
  }

  function render() {
    var q = state.q.trim().toLowerCase();
    var rows = state.data.filter(function (item) {
      if (state.cat !== "all" && item.c !== state.cat) return false;
      if (!q) return true;
      return (
        item.k.toLowerCase().indexOf(q) !== -1 ||
        (item.s || "").toLowerCase().indexOf(q) !== -1 ||
        (item.d || "").indexOf(q) !== -1
      );
    });

    rows.sort(function (a, b) {
      if (a.d === b.d) return a.r - b.r;
      return a.d < b.d ? 1 : -1;
    });

    if (countEl) countEl.textContent = rows.length + "건";
    if (!rows.length) {
      listEl.innerHTML =
        '<div class="result-empty">조건에 맞는 키워드가 없습니다. 다른 검색어를 입력해 보세요.</div>';
      return;
    }
    listEl.innerHTML = rows.slice(0, 120).map(row).join("");
    var url = new URL(window.location.href);
    if (q) url.searchParams.set("q", state.q.trim());
    else url.searchParams.delete("q");
    window.history.replaceState({}, "", url);
  }

  fetch(searchRoot.getAttribute("data-search"), { cache: "no-store" })
    .then(function (r) {
      return r.json();
    })
    .then(function (data) {
      state.data = data.items || [];
      var params = new URLSearchParams(window.location.search);
      if (params.get("q") && input) {
        input.value = params.get("q");
        state.q = params.get("q");
      }
      render();
    })
    .catch(function () {
      listEl.innerHTML =
        '<div class="result-empty">검색 인덱스를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>';
    });

  if (input) {
    input.addEventListener("input", function () {
      state.q = input.value;
      render();
    });
  }

  filters.forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.cat = btn.getAttribute("data-filter");
      filters.forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      render();
    });
  });

  /* share */
  document.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-copy]");
    if (!btn) return;
    ev.preventDefault();
    var text = window.location.origin + window.location.pathname + btn.getAttribute("data-copy");
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(function () {
        var old = btn.textContent;
        btn.textContent = "복사됨";
        setTimeout(function () {
          btn.textContent = old;
        }, 1400);
      });
    }
  });
})();
