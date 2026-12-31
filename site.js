window.start = function () {
  var d = document, root = d.documentElement;
  var $ = function (s, x) { return (x || d).querySelector(s); }, all = function (s, x) { return [].slice.call((x || d).querySelectorAll(s)); };
  var calm = matchMedia('(prefers-reduced-motion:reduce)').matches, small = matchMedia('(max-width:63.99rem)'), rtl = root.dir === 'rtl';
  root.classList.add('js');
  var test = /[?&]date=(\d{4}-\d\d-\d\d)/.exec(location.search), now = test ? Date.parse(test[1] + 'T12:00:00Z') : Date.now();
  var state = now < Date.UTC(2000,0,1,23,0,0) ? 'open' : now < Date.UTC(2027,0,10,23,0,0) ? 'novisa' : now < Date.UTC(2027,1,7,23,0,0) ? 'closed' : 'over';
  all('[data-when]').forEach(function (x) { x.hidden = x.dataset.when.split(' ').indexOf(state) < 0; });
  if (state === 'closed' || state === 'over') {
    all('a.form-link').forEach(function (a) { a.replaceWith(a.textContent); });
    $('#visa-no').checked = true;
  }
  // the answer to the visa question stays in this tab when the language changes. It is in no link and disappears with the tab
  var ids = ['visa-no', 'visa-yes', 'visa-unknown'], said = null;
  try { said = sessionStorage.getItem('visa'); } catch (e) {}
  if (state === 'open' || state === 'novisa') {
    if (ids.indexOf(said) >= 0) $('#' + said).checked = true;
    d.addEventListener('change', function (e) { if (e.target.name === 'visa') try { sessionStorage.setItem('visa', e.target.id); } catch (x) {} });
  }
  // a person who needs a visa can no longer apply: the sentence takes the place of the buttons
  if (state === 'novisa') {
    var ways = all('.bar .btn,.stick .btn,.apply .btn'), notice = d.createElement('p'), answer = function () {
      var yes = $('#visa-yes').checked;
      ways.forEach(function (a) { a.hidden = yes; });
      notice.hidden = !yes;
    };
    notice.className = 'say-closed';
    notice.textContent = $('.if-yes .shut b').textContent;
    $('.stick').appendChild(notice);
    d.addEventListener('change', function (e) { if (e.target.name === 'visa') answer(); });
    answer();
  }
  var offer = $('.offer'), texts = $('#offers');
  if (offer && texts && !test) {
    var have = JSON.parse(texts.textContent), first = (navigator.languages && navigator.languages[0] || navigator.language || 'en').toLowerCase().split('-')[0];
    if (have[first] && first !== root.lang.split('-')[0]) {
      var a = $('a', offer);
      a.textContent = have[first][0]; a.href = have[first][1]; a.lang = first; a.hreflang = first;
      offer.dir = first === 'ar' ? 'rtl' : 'ltr';
      offer.hidden = false;
      $('button', offer).onclick = function () { offer.hidden = true; };
    }
  }
  window.onbeforeprint = function () { all('main details').forEach(function (x) { if (!x.open) { x.open = true; x.dataset.paper = 1; } }); };
  window.onafterprint = function () { all('[data-paper]').forEach(function (x) { x.open = false; x.removeAttribute('data-paper'); }); };
  var names = all('.page').map(function (p) { return p.id; }), title = d.title, place = {}, menus = all('.lang,.menu'), view = $('.view');
  var hash = function () { return (window.PART === undefined ? location.hash : window.PART).slice(1); };
  var named = function (h) { return /^day-\d$/.test(h) ? 'week' : /^topic-\d$/.test(h) ? 'topics' : /^agreement/.test(h) ? 'agreement' : names.indexOf(h) > -1 ? h : !h ? 'start' : here || 'start'; };
  function turn(to) {
    root.dataset.page = to;
    all('.bar ul a[href^="#"],.panes a').forEach(function (x) { if (x.getAttribute('href') === '#' + to) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    var name = $('#' + to + ' h1').textContent.replace(/[\u200b\u2060]/g, '');
    d.title = to === 'start' ? title : name + (/[?\uff1f\u061f]$/.test(name) ? ' ' : ': ') + $('.brand span').textContent;
    var m = $('meta[name=theme-color]');
    if (m) m.content = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (to !== 'start') view.classList.add('now');
    if (to === 'week' || to === 'topics') setTimeout(wake, 400);
    if (to === 'topics') setTimeout(function () { pick(chosen); });
  }
  var here = named(hash());
  function fly(a, b, colour) {
    var x = d.createElement('div');
    x.style.cssText = 'position:fixed;z-index:8;left:0;top:0;pointer-events:none;transform-origin:0 0;width:' + b.width + 'px;height:' + b.height + 'px;background:' + colour;
    d.body.appendChild(x);
    var way = function (q) { return 'translate(' + q.left + 'px,' + q.top + 'px) scale(' + q.width / b.width + ',' + q.height / b.height + ')'; };
    x.animate([{ transform: way(a), opacity: 1, easing: 'cubic-bezier(.3,.05,.1,1)' }, { transform: way(b), opacity: 1, offset: .75 }, { transform: way(b), opacity: 0 }], 480).onfinish = function () { x.remove(); };
  }
  function open(to, link, still) {
    var from = here, out = from === 'start', move = d.body.animate && !calm && !still;
    if (to === from) { if (link) scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); return; }
    var pane = $('main+.panes a[href="#' + (out ? to : from) + '"]'), band = $('#' + (out ? to : from) + ' .band'), head = !out && band.getBoundingClientRect(), old = out && pane && pane.getBoundingClientRect(), colour = !out && getComputedStyle(band).backgroundColor;
    place[from] = scrollY; here = to;
    turn(to);
    scrollTo(0, link && to !== 'start' ? 0 : place[to] || 0);
    if (link) $('#' + to + ' h1').focus({ preventScroll: true });
    if (!move) return;
    var seen = function (q) { return q.bottom > 80 && q.top < innerHeight - 60; }, late = [{ opacity: 0 }, { opacity: 0, offset: .74 }, { opacity: 1, offset: .75 }, { opacity: 1 }], did;
    if (out && link && link === pane && seen(old)) { did = band; fly(old, band.getBoundingClientRect(), getComputedStyle(band).backgroundColor); }
    if (to === 'start' && seen(head) && seen(pane.getBoundingClientRect())) { did = pane; fly(head, pane.getBoundingClientRect(), colour); }
    if (did) did.animate(late, 480);
    [].forEach.call($('#' + to).children, function (x) { if (x !== did && !x.matches('.band')) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: did ? 140 : 0, fill: 'backwards', easing: 'ease-out' }); });
  }
  try { history.scrollRestoration = 'manual'; } catch (e) {}
  window.onpopstate = window.onhashchange = function (e) { window.PART = undefined; open(named(hash()), null, e.hasUAVisualTransition); deep(); };
  // another language opens at the same place: the open day, the chosen topic or the chosen clauses
  var spot = function () {
    var chose = here === 'agreement' ? boxes.filter(function (x) { return x.checked && !x.disabled; }).map(function (x) { return x.value; }) : [];
    return chose.length ? 'agreement=' + chose.join('+') : here === 'week' && day > -1 ? 'day-' + day : here === 'topics' && chosen ? 'topic-' + chosen : here;
  };
  d.onclick = function (e) {
    if (!e.target.closest) return;
    var link = e.target.closest('a'), h = link && link.getAttribute('href') || '';
    menus.forEach(function (m) { if (m.open && (!m.contains(e.target) || link)) m.open = false; });
    if (h.charAt(0) === '#' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      if (h === '#main') { $('#main').focus(); return; }
      h = h.slice(1);
      window.PART = undefined;
      if (h !== here) try { history.pushState(null, '', h === 'start' ? location.pathname + location.search : '#' + h); } catch (x) {}
      open(named(h), link);
    } else if (link && link.closest('.lang,.offer') && /\.html(#|$)/.test(h)) link.href = h.split('#')[0] + (here === 'start' ? '' : '#' + spot());
  };
  d.onkeydown = function (e) {
    if (e.key !== 'Escape') return;
    menus.forEach(function (m) { if (m.open) { m.open = false; $('summary', m).focus(); } });
    if (day > -1 && here === 'week') show(day);
  };
  if (calm || here !== 'start') view.classList.add('now');
  else Promise.all(all('img', view).map(function (i) { return i.decode ? i.decode().catch(function () {}) : 0; })).then(function () { setTimeout(function () { view.classList.add('on'); }, 500); });
  var box = $('.skies'), sky = all('.sky'), row = all('.tabs li'), tab = all('.tabs button'), said = $('.said'), day = -1, over = -1, awake = false;
  function draw() {
    var i, x = 0, thin = small.matches ? 4.3 : 5.2;
    for (i = 0; i < 7; i++) {
      x += day > -1 ? (i === day ? 100 - 7 * thin : thin) : over > -1 ? (i === over ? 19 : 81 / 7) : 12.5;
      box.style.setProperty('--x' + (i + 1), x.toFixed(2) + '%');
    }
  }
  function load(i) {
    var s = sky[i], img = $('img', s), wide = $('source', s);
    if (s.dataset.asked) return;
    s.dataset.asked = 1;
    img.addEventListener('load', function () { (img.decode ? img.decode() : Promise.resolve()).catch(function () {}).then(function () { s.classList.add('ready'); s.classList.remove('early'); }); }, { once: true });
    wide.srcset = wide.dataset.srcset; img.src = img.dataset.src;
  }
  function wake() {
    var net = navigator.connection;
    if (awake || net && (net.saveData || /2g/.test(net.effectiveType || ''))) return;
    awake = true;
    sky.forEach(function (s, i) { load(i); });
  }
  function show(i) {
    day = i === day ? -1 : i;
    if (day > -1 && !sky[day].classList.contains('ready')) { sky[day].classList.add('early'); load(day); }
    tab.forEach(function (t, k) { t.setAttribute('aria-expanded', k === day); row[k].classList.toggle('open', k === day); });
    var h = $('h2', said), p = $('.lead', said);
    h.hidden = day < 0;
    h.textContent = day < 0 ? '' : tab[day].dataset.date; p.textContent = day < 0 ? '' : $('p', row[day]).textContent;
    $('#week').classList.toggle('one-day', day > -1);
    draw();
    if (day > -1 && small.matches) {
      var r = row[day].getBoundingClientRect(), low = innerHeight - 88, high = box.offsetHeight + 4;
      var move = r.bottom > low ? r.bottom - low : r.top < high ? r.top - high : 0;
      if (move) scrollBy({ top: move, behavior: calm ? 'auto' : 'smooth' });
    } else if (day > -1) {
      var end = said.getBoundingClientRect().bottom + 16 - innerHeight;
      if (end > 0) scrollBy({ top: end, behavior: calm ? 'auto' : 'smooth' });
    }
  }
  var x0 = null, swiped = false, fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  var hover = function (i) { if (fine && day < 0 && i !== over) { over = i; draw(); } };
  box.addEventListener('click', function (e) { var s = e.target.closest('.sky'); if (s && !swiped) show(+s.dataset.d); });
  box.addEventListener('mousemove', function (e) { var s = e.target.closest('.sky'); if (s) hover(+s.dataset.d); });
  box.addEventListener('mouseleave', function () { over = -1; draw(); });
  box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; swiped = false; }, { passive: true });
  box.addEventListener('touchend', function (e) {
    var k = e.changedTouches[0].clientX - x0;
    if (day > -1 && Math.abs(k) > 45) { swiped = true; k = (k < 0 ? 1 : -1) * (rtl ? -1 : 1); if (sky[day + k]) show(day + k); setTimeout(function () { swiped = false; }, 350); }
  });
  tab.forEach(function (t, i) {
    t.addEventListener('click', function () { show(i); });
    t.addEventListener('mouseenter', function () { hover(i); });
    t.addEventListener('mouseleave', function () { over = -1; draw(); });
    t.addEventListener('keydown', function (e) {
      var k = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (k && tab[i + k]) { tab[i + k].focus(); if (day > -1) show(i + k); e.preventDefault(); }
    });
  });
  var ask = $('.ask'), field = all('.fields button'), chosen = 0;
  var say = field.map(function (f, i) { var p = d.createElement('p'); p.textContent = $('p', f.parentNode).textContent; p.className = i ? '' : 'on'; return ask.appendChild(p); });
  function light(i) {
    var img = new Image(), old = all('img', ask), src = $(small.matches && innerHeight > innerWidth ? 'img' : 'source', sky[i]).dataset;
    img.alt = ''; img.src = src.src || src.srcset;
    (img.decode ? img.decode() : Promise.resolve()).then(function () {
      if (chosen !== i) return;
      ask.insertBefore(img, say[0]);
      if (!calm && img.animate) img.animate([{ opacity: 0 }, { opacity: 1 }], 450).onfinish = function () { old.forEach(function (x) { x.remove(); }); };
      else old.forEach(function (x) { x.remove(); });
    }).catch(function () {});
  }
  function pick(i) {
    if (i === chosen && $('img', ask)) return;
    chosen = i;
    field.forEach(function (f, k) { f.setAttribute('aria-pressed', k === i); say[k].className = k === i ? 'on' : ''; });
    ask.className = 'ask d' + i;
    light(i);
  }
  field.forEach(function (f, i) {
    f.addEventListener('click', function () { pick(i); });
    f.addEventListener('keydown', function (e) {
      var k = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
      if (k && field[i + k]) { field[i + k].focus(); pick(i + k); e.preventDefault(); }
    });
  });
  var from = null;
  ask.addEventListener('touchstart', function (e) { from = e.touches[0].clientX; }, { passive: true });
  ask.addEventListener('touchend', function (e) {
    var k = e.changedTouches[0].clientX - from;
    if (Math.abs(k) > 45) pick((chosen + ((k < 0) !== rtl ? 1 : 7)) % 8);
  });
  var game = $('.table'), boxes = all('input', game), people = all('.window li', game), score = $('.score', game), won = $('.won', game), voice = $('.voice', game), task = $('.task', game), first = task.textContent;
  var V = boxes.map(function (b) { return b.dataset.v.split(',').map(Number); }), SHORT = +game.dataset.shortest, SOLUTION = game.dataset.solution.split(','), before = null, busy = [];
  function line(where, bold, text) { where.innerHTML = '<b></b>'; where.firstChild.textContent = bold + game.dataset.colon.trimEnd(); where.appendChild(d.createTextNode(game.dataset.colon.slice(-1) === ' ' ? ' ' + text : text)); }
  function speak(i) { line(voice, $('b', people[i]).textContent, $(people[i].classList.contains('yes') ? '.y' : '.n', people[i]).textContent); }
  function mark(k) {
    people.forEach(function (p, i) { $('.mark', p).textContent = V[k][i] > 0 ? '+' : V[k][i] < 0 ? '\u2212' : ''; });
  }
  function explain(k) {
    var li = boxes[k].closest('li');
    line(small.matches ? voice : task, $('span', li).textContent, $('p', li).textContent);
    mark(k);
  }
  function begin() { task.textContent = first; if (small.matches) voice.textContent = first; mark(0); }
  function count() {
    var sum = [0, 0, 0, 0, 0, 0, 0, 0], n = 0, yes = 0, most = 2, best = 0;
    boxes.forEach(function (b, k) { if (b.checked) { n++; V[k].forEach(function (v, i) { sum[i] += v; }); } });
    people.forEach(function (p, i) {
      var y = sum[i] > 0;
      yes += y;
      p.classList.toggle('yes', y);
      if (before) { var w = ((before[i] > 0) !== y ? 10 : 0) + Math.abs(before[i] - sum[i]); if (w > best) { best = w; most = i; } }
    });
    before = sum;
    var full = yes === 8;
    score.textContent = full ? won.dataset.title : score.dataset.text.replace('{n}', yes);
    won.hidden = $('.share', game).hidden = !full; $('.solve', game).hidden = full;
    $('.won-text', won).textContent = won.dataset.text.replace('{n}', n) + (n === SHORT ? ' ' + won.dataset.shortest : '');
    $('.chosen', won).textContent = boxes.filter(function (b) { return b.checked; }).map(function (b) { return $('span', b.parentNode).textContent; }).join($('.chosen', won).dataset.and);
    if (full) people.forEach(function (p) { $('.mark', p).textContent = ''; });
    if (!small.matches) speak(most);
  }
  function set(list, slowly) {
    busy.forEach(clearTimeout); busy = [];
    boxes.forEach(function (b) { b.checked = b.disabled; });
    begin(); count();
    list.forEach(function (key, i) { busy.push(setTimeout(function () { boxes.forEach(function (b, k) { if (b.value === key) { b.checked = true; explain(k); } }); count(); }, slowly && !calm ? 600 + i * 900 : 0)); });
  }
  boxes.forEach(function (b, k) {
    b.addEventListener('change', function () { busy.forEach(clearTimeout); explain(k); count(); });
    b.parentNode.addEventListener(fine ? 'mouseenter' : 'click', function () { explain(k); });
    b.addEventListener('focus', function () { explain(k); });
  });
  people.forEach(function (p, i) { $('button', p).addEventListener('click', function () { speak(i); }); });
  $('.solve', game).addEventListener('click', function () { set(SOLUTION, true); });
  $('.reset', game).addEventListener('click', function () { set([]); });
  $('.share', game).addEventListener('click', function () {
    var b = this, url = (window.HOME || location.href).split('#')[0] + '#agreement=' + boxes.filter(function (x) { return x.checked && !x.disabled; }).map(function (x) { return x.value; }).join('+');
    var copy = function () {
      var done = function () { var old = b.textContent; b.textContent = b.dataset.done; setTimeout(function () { b.textContent = old; }, 2500); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt('', url); }); else prompt('', url);
    };
    if (navigator.share && small.matches) navigator.share({ title: d.title, text: b.dataset.text, url: url }).catch(function (e) { if (e.name !== 'AbortError') copy(); }); else copy();
  });
  begin(); count();
  function deep() {
    var h = hash(), one = /^day-([0-7])$/.exec(h), many = /^agreement=([a-z+]*)$/.exec(h), subject = /^topic-([0-7])$/.exec(h);
    if (one && day !== +one[1]) show(+one[1]);
    if (many) set(many[1].split('+'));
    if (subject) pick(+subject[1]);
  }
  turn(here);
  deep();
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.start); else window.start();
