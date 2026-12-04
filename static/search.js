// Topic search for Better Dad, Better Boss. Runs fully in the browser, no tracking.
(function () {
  var input = document.getElementById('q');
  var out = document.getElementById('results');
  var hint = document.getElementById('hint');
  if (!input || !out) return;
  var data = null;

  function norm(s) { return (s || '').toLowerCase().normalize('NFC'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function stem(w) { return w.length > 5 ? w.replace(/(ness|ing|ed|ful|less|ly|s)$/, '') : w; }

  function expand(term) {
    var terms = [term];
    var syn = data.syn;
    Object.keys(syn).forEach(function (k) {
      if (k === term || (term.length >= 4 && k.indexOf(term) === 0)) terms = terms.concat(syn[k].split(' '));
    });
    return terms.map(stem).filter(function (t, i, a) { return t.length > 2 && a.indexOf(t) === i; });
  }

  function score(day, groups) {
    var total = 0;
    var attr = norm(day.a), head = norm(day.h), meta = norm(day.w + ' ' + day.c);
    var words = norm(day.k).split(' ');
    for (var g = 0; g < groups.length; g++) {
      var best = 0;
      groups[g].forEach(function (t) {
        var s = 0;
        if (attr.indexOf(t) >= 0) s = 10;
        else if (head.indexOf(t) >= 0) s = 8;
        else if (meta.indexOf(t) >= 0) s = 5;
        else {
          for (var i = 0; i < words.length; i++) if (words[i].indexOf(t) === 0) { s = 2; break; }
        }
        if (s > best) best = s;
      });
      if (!best) return 0; // every word of the query must match
      total += best;
    }
    return total;
  }

  function run() {
    var q = norm(input.value).trim();
    if (q.length < 3) { out.innerHTML = ''; hint.hidden = false; return; }
    hint.hidden = true;
    var groups = q.split(/\s+/).filter(Boolean).map(expand);
    var hits = data.days.map(function (d) { return { d: d, s: score(d, groups) }; })
      .filter(function (h) { return h.s > 0; })
      .sort(function (a, b) { return b.s - a.s || a.d.d - b.d.d; });
    if (!hits.length) { out.innerHTML = '<p class="search-none">Nothing found for “' + esc(input.value) + '”. Try another word, or browse the <a href="/contents">table of contents</a>.</p>'; return; }
    var months = {};
    hits.forEach(function (h) { var k = h.d.m; months[k] = months[k] || { m: h.d.m, c: h.d.c, p: h.d.p, n: 0 }; months[k].n++; });
    var mlist = Object.keys(months).map(function (k) { return months[k]; }).sort(function (a, b) { return b.n - a.n; });
    var html = '<h2 class="sec-h">Chapters</h2><ul class="res-months">' + mlist.slice(0, 6).map(function (m) {
      return '<li><a href="/year/' + m.m.toLowerCase() + '"><strong>' + esc(m.m) + ': ' + esc(m.c) + '</strong><span>' + esc(m.p) + ' · ' + m.n + (m.n === 1 ? ' day' : ' days') + '</span></a></li>';
    }).join('') + '</ul>';
    html += '<h2 class="sec-h">Days (' + hits.length + ')</h2><ol class="res-days">' + hits.slice(0, 40).map(function (h) {
      var d = h.d;
      return '<li><a href="' + d.u + '"><span class="n">Day ' + d.d + '</span><span class="t">' + esc(d.h || d.a) + '</span><span class="a">' + esc(d.p) + ' · ' + esc(d.m) + ': ' + esc(d.c) + ' · Week: ' + esc(d.w) + (d.h ? '' : ' · coming soon') + '</span></a></li>';
    }).join('') + '</ol>';
    out.innerHTML = html;
  }

  var t;
  input.addEventListener('input', function () { clearTimeout(t); t = setTimeout(go, 150); });
  function go() {
    if (data) return run();
    fetch('/search-index.json').then(function (r) { return r.json(); }).then(function (j) { data = j; run(); });
  }
  var q0 = new URLSearchParams(location.search).get('q');
  if (q0) { input.value = q0; go(); }
  var f = input.form; if (f) f.addEventListener('submit', function (e) { e.preventDefault(); go(); });
  input.focus();
})();
