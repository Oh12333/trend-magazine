/* 한국 도장(낙관) 만들기 — canvas renderer with transparent PNG export */
(function () {
  var MM = window.MANMOOL;
  var cvs = document.getElementById('stampCanvas');
  if (!cvs) return;
  var ctx = cvs.getContext('2d');
  var SIZE = 512;
  var state = { name: '한별', sub: '', shape: 'square', style: 'yang', grain: 1 };

  var elName = document.getElementById('stName');
  var elSub = document.getElementById('stSub');

  function qs(k, v) {
    var m = new RegExp('[?&]' + k + '=([^&]*)').exec(location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : v;
  }

  /* ---------- shape ---------- */
  function shapePath(inset) {
    var i = inset || 0;
    var w = SIZE - i * 2, h = SIZE - i * 2, x = i, y = i;
    ctx.beginPath();
    if (state.shape === 'square') {
      var r = 20;
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    } else if (state.shape === 'circle') {
      ctx.arc(SIZE / 2, SIZE / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
    } else {
      ctx.ellipse(SIZE / 2, SIZE / 2, w * .40, h * .47, 0, 0, Math.PI * 2);
    }
  }

  function isLatin(s) { return /^[\x20-\x7E]+$/.test(s); }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    var RED = '#AE3B2C';
    var name = (state.name || '').trim();
    var chars = Array.from(name);

    ctx.save();
    shapePath(10);

    if (state.style === 'yang') {
      var g = ctx.createLinearGradient(0, 0, SIZE, SIZE);
      g.addColorStop(0, '#B84534');
      g.addColorStop(.55, '#A93628');
      g.addColorStop(1, '#94291E');
      ctx.fillStyle = g;
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(174,59,44,.055)';
      ctx.fill();
      ctx.lineWidth = 22;
      ctx.strokeStyle = RED;
      ctx.stroke();
    }
    ctx.clip();

    /* stone grain */
    if (state.grain > 0) {
      var n = state.grain * 1600;
      for (var k = 0; k < n; k++) {
        var x = Math.random() * SIZE, y = Math.random() * SIZE;
        var a = Math.random() * .07;
        ctx.fillStyle = Math.random() < .5 ? 'rgba(0,0,0,' + a + ')' : 'rgba(255,255,255,' + (a * .8) + ')';
        ctx.fillRect(x, y, Math.random() * 2 + .6, Math.random() * 2 + .6);
      }
      // mottling
      for (var m = 0; m < 5; m++) {
        var cx = Math.random() * SIZE, cy = Math.random() * SIZE, rr = 60 + Math.random() * 120;
        var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
        rg.addColorStop(0, 'rgba(0,0,0,.05)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, SIZE, SIZE);
      }
    }

    /* letters */
    var ink = state.style === 'yang' ? '#FFF7EA' : RED;
    var shadow = state.style === 'yang' ? 'rgba(60,10,6,.45)' : 'rgba(255,255,255,.55)';

    if (name) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (isLatin(name)) {
        var size = Math.min(120, (SIZE * .72) / Math.max(name.length * .62, 1));
        var font = '600 ' + size + 'px "Noto Serif KR", "Noto Serif CJK KR", Georgia, serif';
        ctx.font = font;
        ctx.fillStyle = shadow;
        ctx.fillText(name, SIZE / 2 + 3, SIZE / 2 + 4);
        ctx.fillStyle = ink;
        ctx.fillText(name, SIZE / 2, SIZE / 2);
      } else {
        var cols = chars.length > 4 ? Math.ceil(chars.length / 2) : chars.length;
        var perCol = Math.ceil(chars.length / (chars.length > 4 ? 2 : 1));
        var fs;
        if (chars.length === 1) fs = SIZE * .46;
        else if (chars.length === 2) fs = SIZE * .38;
        else if (chars.length === 3) fs = SIZE * .34;
        else if (chars.length === 4) fs = SIZE * .29;
        else fs = SIZE * .26;
        var gap = fs * 1.04;
        ctx.font = '600 ' + fs + 'px "Noto Serif KR", "Noto Serif CJK KR", serif';
        var colStep = fs * .96;
        var startX = SIZE / 2 + ((cols - 1) * colStep) / 2;
        for (var c = 0; c < cols; c++) {
          var slice = chars.slice(c * perCol, c * perCol + perCol);
          var colH = (slice.length - 1) * gap;
          for (var r = 0; r < slice.length; r++) {
            var px = startX - c * colStep;
            var py = SIZE / 2 - colH / 2 + r * gap + (state.sub ? -SIZE * .015 : 0);
            ctx.fillStyle = shadow;
            ctx.fillText(slice[r], px + 2.5, py + 3);
            ctx.fillStyle = ink;
            ctx.fillText(slice[r], px, py);
          }
        }
      }
    }

    /* small text along the bottom */
    if (state.sub) {
      ctx.font = '500 ' + (SIZE * .052) + 'px "Noto Sans KR", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.globalAlpha = .92;
      ctx.fillText(state.sub, SIZE / 2, SIZE - SIZE * .105);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    /* inner hairline for yang-gak */
    if (state.style === 'yang') {
      ctx.save();
      shapePath(24);
      ctx.strokeStyle = 'rgba(255,247,234,.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    /* worn edges */
    if (state.grain > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (var e = 0; e < 90 * state.grain; e++) {
        var ang = Math.random() * Math.PI * 2;
        var rad;
        if (state.shape === 'square') {
          var t = Math.random() * 4, pos;
          if (t < 1) pos = [10 + Math.random() * (SIZE - 20), 10 + Math.random() * 8];
          else if (t < 2) pos = [SIZE - 18 + Math.random() * 8, 10 + Math.random() * (SIZE - 20)];
          else if (t < 3) pos = [10 + Math.random() * (SIZE - 20), SIZE - 18 + Math.random() * 8];
          else pos = [10 + Math.random() * 8, 10 + Math.random() * (SIZE - 20)];
          ctx.beginPath(); ctx.arc(pos[0], pos[1], Math.random() * 2.4, 0, Math.PI * 2); ctx.fill();
        } else {
          var cx = SIZE / 2, cy = SIZE / 2;
          var rx = (state.shape === 'circle' ? (SIZE / 2 - 10) : (SIZE - 20) * .40);
          var ry = (state.shape === 'circle' ? (SIZE / 2 - 10) : (SIZE - 20) * .47);
          ctx.beginPath();
          ctx.ellipse(cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, Math.random() * 2.4, Math.random() * 2.4, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    cvs.dataset.rendered = String(Date.now());
    cvs.dataset.name = name;
  }

  /* ---------- controls ---------- */
  function bindChips(attr, key, parse) {
    document.querySelectorAll('[data-' + attr + ']').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('[data-' + attr + ']').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        state[key] = parse(b.getAttribute('data-' + attr));
        draw();
      });
    });
  }
  bindChips('shape', 'shape', String);
  bindChips('style', 'style', String);
  bindChips('grain', 'grain', Number);

  elName.addEventListener('input', function () { state.name = elName.value; draw(); });
  elSub.addEventListener('input', function () { state.sub = elSub.value; draw(); });

  document.getElementById('btnRandom').addEventListener('click', function () {
    var names = ['한별', '도윤', '서연', '가온', '라온', '보람', '슬기'];
    state.name = names[Math.floor(Math.random() * names.length)];
    elName.value = state.name;
    draw();
  });

  document.getElementById('btnDownload').addEventListener('click', function () {
    cvs.toBlob(function (blob) {
      if (!blast(blob)) return;
    }, 'image/png');
  });

  function blast(blob) {
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = '낙관-' + (state.name || 'seal') + '.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    return true;
  }

  /* ---------- boot ---------- */
  var q = qs('name', '');
  if (q) { state.name = q; }
  var qs_style = qs('style', '');
  if (qs_style === 'eum' || qs_style === 'yang') state.style = qs_style;
  var qshape = qs('shape', '');
  if (['square', 'circle', 'oval'].indexOf(qshape) >= 0) state.shape = qshape;
  elName.value = state.name;
  document.querySelectorAll('[data-style]').forEach(function (b) {
    b.setAttribute('aria-pressed', b.getAttribute('data-style') === state.style ? 'true' : 'false');
  });
  document.querySelectorAll('[data-shape]').forEach(function (b) {
    b.setAttribute('aria-pressed', b.getAttribute('data-shape') === state.shape ? 'true' : 'false');
  });
  draw();

  // expose for tests and for the naming page
  MM.stamp = { draw: draw, state: state };
})();
