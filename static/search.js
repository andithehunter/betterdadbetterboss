// Topic search for Better Dad, Better Boss. Runs in the browser. The search term and the
// number of results are logged anonymously (no IP, no cookie) to improve the search.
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

  var logged = {}, lt;
  function log(q, n) {
    clearTimeout(lt);
    lt = setTimeout(function () {
      if (logged[q]) return; logged[q] = 1;
      try { fetch('/api/search-log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: q, n: n }), keepalive: true }).catch(function () {}); } catch (e) {}
    }, 2000);
  }

  function run() {
    var q = norm(input.value).trim();
    if (q.length < 3) { clearTimeout(lt); out.innerHTML = ''; hint.hidden = false; return; }
    hint.hidden = true;
    var groups = q.split(/\s+/).filter(Boolean).map(expand);
    var hits = data.days.map(function (d) { return { d: d, s: score(d, groups) }; })
      .filter(function (h) { return h.s > 0; })
      .sort(function (a, b) { return b.s - a.s || a.d.d - b.d.d; });
    log(q, hits.length);
    if (!hits.length) { out.innerHTML = '<p class="search-none">Nothing found for “' + esc(input.value) + '”. Try another word, or browse the <a href="/contents">table of contents</a>.</p>'; return; }
    var html = '';
    html += '<h2 class="sec-h">' + hits.length + (hits.length === 1 ? ' day' : ' days') + '</h2><ol class="res-days">' + hits.slice(0, 40).map(function (h) {
      var d = h.d;
      return '<li><a href="' + d.u + '"><span class="n">Day ' + d.d + '</span><span class="t">' + esc(d.h || d.a) + '</span><span class="a">' + esc(d.p) + ' · ' + esc(d.m) + ': ' + esc(d.c) + (d.h ? '' : ' · coming soon') + '</span></a></li>';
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
