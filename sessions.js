/* The private list of sessions. This file has no names and no data: everything comes from the list after signing in. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, API = root.dataset.api;
  const $ = (s, x) => (x || doc).querySelector(s), $$ = (s, x) => [...(x || doc).querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

  /* ---------- small helpers ---------- */

  // an element with attributes and content. Text always goes in as text, so nobody can put code into the page
  const el = (tag, at, ...kids) => {
    const n = doc.createElement(tag);
    for (const k in at || {}) {
      const v = at[k];
      if (v == null || v === false) continue;
      if (k === 'on') for (const e in v) n.addEventListener(e, v[e]);
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.flat(9).filter(x => x != null && x !== false && x !== ''));
    return n;
  };
  const button = (text, cls, click, more) => el('button', { type: 'button', class: cls, on: { click }, ...more }, text);

  // what this device remembers. Some browsers refuse: then the page works until it is closed
  const memory = {}, NAME = 'winter-residency-2027.';
  const box = {
    get(k) { try { const v = localStorage.getItem(NAME + k); if (v != null) return JSON.parse(v); } catch (e) { /* not possible here */ } return k in memory ? memory[k] : null; },
    set(k, v) { memory[k] = v; try { localStorage.setItem(NAME + k, JSON.stringify(v)); } catch (e) { /* not possible here */ } },
    drop(...ks) { for (const k of ks) { delete memory[k]; try { localStorage.removeItem(NAME + k); } catch (e) { /* not possible here */ } } }
  };

  /* ---------- the connection to the list ---------- */

  const call = async q => {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 40000);
    let text, a;
    try {
      const r = await fetch(API, { method: 'POST', body: JSON.stringify(q), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', cache: 'no-store', keepalive: q.do === 'say', referrerPolicy: 'no-referrer', signal: stop.signal });
      text = await r.text();
      a = JSON.parse(text);
    } catch (e) { throw { no: 'net' }; } finally { clearTimeout(timer); }
    if (a.no) throw a;
    return a;
  };

  let db = null, tok = null, skew = 0, view = 'all', since = 0, offline = false, sending = false, wait = {}, timer = 0;
  const opened = new Set(), more = new Set();

  const take = a => {
    if (a.t) { tok = a.t; box.set('token', tok); delete a.t; }
    if (a.now) skew = a.now - Date.now() / 1000;
    offline = false;
    if (!a.same) db = a;
    db.stamp = Date.now(); db.skew = skew;
    box.set('list', db);
  };

  /* ---------- days and times ---------- */

  const test = /[?&]date=(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d))?/.exec(location.search);
  const now = () => test ? Date.parse(test[1] + 'T' + (test[2] || '12:00') + ':00Z') / 1000 - 3600 : Date.now() / 1000 + skew;
  const date = d => new Date(Date.parse(db.first + 'T12:00:00Z') + d * 864e5);
  const word = (d, o) => date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
  const weekday = d => word(d, { weekday: 'long' }), number = d => date(d).getUTCDate(), month = d => word(d, { month: 'long' });
  const full = d => `${weekday(d)} ${number(d)} ${month(d)}`;
  const at = (d, c) => Date.parse(db.first + 'T' + c + ':00Z') / 1000 + d * 86400 - 3600;      // the week is in winter: one hour ahead of UTC
  const h = c => c.replace(/^0/, ''), span = x => `${h(x.from)} to ${h(x.to)}`;
  const min = c => +c.slice(0, 2) * 60 + +c.slice(3), clock = m => String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const over = x => at(x.day, x.to) <= now();
  const today = () => { const d = Math.floor((now() + 3600 - Date.parse(db.first + 'T00:00:00Z') / 1000) / 86400); return d >= 0 && d < db.days ? d : -1; };
  const meets = (a, b) => a.day === b.day && a.from < b.to && b.from < a.to;

  const isSession = s => (s.kind === 's' || s.kind === 'p') && !s.soon;
  const own = s => !!s.host && s.host === db.me.id;
  const mine = s => own(s) ? 'h' : s.id in wait ? wait[s.id] : s.my || '';
  const order = (a, b) => a.day - b.day || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0) || (isSession(a) - isSession(b)) || (a.made || 0) - (b.made || 0);
  const list = () => [...db.list].sort(order);
  const names = ids => { const o = ids.filter(i => i !== db.me.id).map(i => db.names[i]).filter(Boolean); return (ids.includes(db.me.id) ? ['you'] : []).concat(o); };
  const host = s => own(s) ? 'you' : s.host ? db.names[s.host] : s.by || '';
  const said = s => { const v = mine(s), y = s.yes.filter(i => i !== db.me.id), m = s.maybe.filter(i => i !== db.me.id), me = [db.me.id]; return { yes: v === 'y' ? me.concat(y) : y, maybe: v === 'm' ? me.concat(m) : m }; };
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1);

  // free times of a day between two clock times. "hard" counts only what blocks a new session
  const gaps = (d, a, b, hard, skip) => {
    const taken = db.list.filter(x => x.day === d && !x.off && x.id !== skip && (hard ? x.kind === 'f' || x.kind === 'p' : true)).map(x => [min(x.from), min(x.to)]).sort((x, y) => x[0] - y[0]);
    const out = []; let t = min(a);
    for (const [x, y] of taken.concat([[min(b), min(b)]])) { if (Math.min(x, min(b)) > t) out.push([t, Math.min(x, min(b))]); t = Math.max(t, y); }
    return out;
  };

  /* ---------- words for problems ---------- */

  const TEAM = 'team@10billion.org';
  const problem = e => {
    const w = e.what || {}, that = w.title ? `“${w.title}”` : 'a session of the official programme', time = w.from ? `, ${h(w.from)} to ${h(w.to)}` : '';
    return {
      net: 'There is no connection to the list. Please try again.', wait: 'Someone else is saving at this moment. Please try again.', error: 'Something went wrong. Please try again.',
      key: 'This link doesn’t work any more. Please open the newest link from our email.', slow: 'Too many wrong addresses. Please try again in ten minutes.',
      mail: `We don’t know this address. Is there a typing mistake? Please use the address where you get our emails or write to ${TEAM}.`, team: 'You are one of the organisers. Please open the link for organisers.', other: 'This link is only for organisers. Please open the link from our email.',
      who: 'Please sign in again.', title: 'Please write a title.', place: 'Please choose a place.', day: 'Please choose a day.', time: 'Please choose a start and an end.',
      late: `Sessions take place between ${h(db ? db.from : '07:00')} and ${db ? db.until : '22:00'} and last four hours at most.`, past: 'This time is over. Please choose another time.',
      busy: `At this time, we have ${that}${time}. Please choose another time.`, taken: `This place is taken: ${that}${time}. Please choose another time or place.`,
      full: 'This session is full. You can still choose “Maybe”.', off: 'This session is cancelled.', gone: 'This session isn’t on the list any more.', yours: 'Only the host and the organisers can do this.',
      many: 'The list is full. Please cancel an old session or write to the organisers.', long: 'This text is too long.',
      name: 'Please write a first name.', address: 'Please write an email address.', twice: `This address is already on the list: ${w.title || ''}.`, same: 'This name is already on the list. Please add the first letter of the surname.', self: 'You can’t take away your own rights. Another organiser can do it.'
    }[e.no] || 'Something went wrong. Please try again.';
  };

  /* ---------- short messages at the bottom ---------- */

  const toast = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  let hide = 0;
  const say = (text, name, act) => {
    clearTimeout(hide);
    toast.replaceChildren(el('p', {}, text), name ? button(name, 'link', () => { toast.classList.remove('on'); act(); }) : '');
    toast.classList.add('on');
    hide = setTimeout(() => toast.classList.remove('on'), name ? 9000 : 4500);
  };

  /* ---------- the door ---------- */

  const house = () => el('picture', { style: 'display:contents' }, el('source', { media: '(min-width:40rem)', srcset: 'day-0-wide.webp' }), el('img', { class: 'house', src: 'day-0-tall.webp', alt: '', width: 1080, height: 1306 }));
  const link = () => { let t = location.hash.slice(1); try { t = decodeURIComponent(t); } catch (e) { /* a damaged link */ } return t.trim().split('/').map(x => x.replace(/[^A-Za-z0-9].*$/, '')); };          // some apps add a full stop to a link
  const main = $('#main'), who = $('#who'), stick = $('.stick');

  const door = note => {
    const key = link()[0] || box.get('key');
    root.dataset.state = 'door';
    who.replaceChildren(); stick.hidden = true;
    if (!API) return closed('This page isn’t open yet.', 'You will get the link by email.');
    if (!key) return closed('This page is only for people who take part in the residency.', 'Please open the link from our email. It is also in the WhatsApp group.');
    const err = el('p', { class: 'err', id: 'err', role: 'alert' }, note || ''), go = el('button', { class: 'btn' }, 'Open the sessions');
    const mail = el('input', { type: 'email', id: 'mail', name: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', required: true, 'aria-describedby': 'hint err' });
    const enter = async e => {
      e.preventDefault();
      if (!/^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/.test(mail.value)) { err.textContent = 'Please type your email address.'; mail.setAttribute('aria-invalid', 'true'); mail.focus(); return; }
      go.disabled = true; go.textContent = 'One moment …'; err.textContent = '';
      try {
        const a = await call({ do: 'in', key, mail: mail.value });
        if (!a.link && key.length > 12) throw { no: 'other' };                                  // the organisers' key must never get into a message to the group
        box.drop('wait', 'visit'); wait = {};
        take(a);
        box.set('key', db.link || key);
        if (db.link) history.replaceState(null, '', location.pathname + location.search + '#' + db.link);      // the link for organisers doesn't stay in the address
        open();
        $('h1').focus({ preventScroll: true });
      } catch (x) {
        if (!x.no) throw x;
        err.textContent = problem(x); mail.setAttribute('aria-invalid', String(x.no === 'mail'));
        go.disabled = false; go.textContent = 'Open the sessions'; mail.focus();
      }
    };
    main.replaceChildren(el('section', { class: 'door wrap' },
      el('h1', { tabindex: '-1' }, 'Sessions'),
      el('p', { class: 'lead' }, 'Propose a session for the week, or say which ones you will join.'),
      el('form', { novalidate: true, on: { submit: enter } },
        el('label', { for: 'mail' }, 'Your email address'), el('p', { id: 'hint' }, 'Please use the address where you get our emails. This device then remembers you.'), mail, err, go)), house());
    if (matchMedia('(hover:hover)').matches) mail.focus();
  };

  const closed = (a, b) => main.replaceChildren(el('section', { class: 'door wrap' }, el('h1', { tabindex: '-1' }, 'Sessions'), el('p', { class: 'lead' }, a), el('p', {}, b), el('p', {}, el('a', { class: 'ghost', href: '/' }, 'Go to the first page'))), house());

  /* The link stays if someone only has to sign in again. The button in the menu also deletes the link, because the next person at this device may be a stranger. */
  const leave = note => { box.drop('token', 'list', 'wait', 'visit', 'told'); tok = db = null; wait = {}; clearTimeout(timer); door(note); scrollTo(0, 0); };

  /* ---------- the page ---------- */

  const strip = el('nav', { class: 'strip', 'aria-label': 'Days' }), show = el('div', { class: 'show wrap', role: 'group', 'aria-label': 'Which sessions' }), days = el('div', { class: 'list' }), lead = el('p'), notice = el('div', { class: 'notice wrap', role: 'status' });

  const open = () => {
    root.dataset.state = 'open';
    main.replaceChildren(
      el('section', { class: 'band wrap' }, el('h1', { tabindex: '-1' }, 'Sessions'), lead, button('Propose a session', 'btn add', () => form({}))),
      strip, notice, show, days);
    stick.hidden = false;
    const t = Math.floor(Date.now() / 1000 + skew), v = box.get('visit') || {};
    if (t - (v.last || 0) > 1800) v.before = v.last || 0;                    // a new visit starts after half an hour
    v.last = t; box.set('visit', v); since = v.before || 0;
    draw();
    const id = link()[1], d = today();
    if (id && $('#' + CSS.escape(id))) reveal(id);
    else if (d > 0) $('#day-' + d).scrollIntoView();
    else scrollTo(0, 0);
    plan(60);
  };

  let drawn = '', here = -1;
  const draw = () => {
    const focus = doc.activeElement && doc.activeElement.dataset && doc.activeElement.dataset.k, menu = $('details', who), top = $$('.times>li[id],.day', days).find(x => x.getBoundingClientRect().bottom > 130), y = top && drawn === view ? top.getBoundingClientRect().top : null;
    const all = list(), sessions = all.filter(isSession), my = sessions.filter(s => /[hym]/.test(mine(s)) && mine(s) !== ''), ask = sessions.filter(s => !mine(s) && !s.off && !over(s));

    lead.textContent = 'Propose a talk, a question for the group or a walk. ' + (sessions.length ? 'Say which sessions you will join.' : 'You can be the first.');

    // name and menu
    const item = (t, f) => el('li', {}, button(t, '', () => { $('details', who).open = false; f(); }));
    who.replaceChildren(el('details', { class: 'lang', open: !!menu && menu.open }, el('summary', { 'aria-label': 'Menu of ' + db.me.name }, db.me.name),
      el('ul', {}, item('My sessions as a calendar file', () => calendar(my.filter(s => !s.off))), db.me.team ? item('For organisers', team) : '', item('Sign out on this device', () => { box.drop('key'); history.replaceState(null, '', location.pathname); leave(); }))));

    // the week: every session is a window. It has light if I go there
    strip.replaceChildren(...Array.from({ length: db.days }, (_, d) => {
      const all = sessions.filter(s => s.day === d && !s.off), lit = all.filter(s => /[hy]/.test(mine(s))).length;
      return el('button', { type: 'button', class: 'd' + d + (d === here ? ' here' : ''), 'data-k': 'strip' + d, 'data-day': d, 'aria-current': d === today() ? 'date' : null, on: { click: () => jump(d) } },
        el('span', { class: 'n' }, el('span', { class: 'long' }, weekday(d)), el('span', { class: 'short' }, weekday(d).slice(0, 3)), ' ', el('b', {}, number(d)), el('span', { class: 'vh' }, ` (${all.length === 1 ? '1 session' : all.length + ' sessions'}${lit ? `, you are going to ${lit}` : ''})`)),
        el('span', { class: 'wins', 'aria-hidden': 'true' }, all.slice(0, 8).map(s => el('i', { class: 'w' + mine(s) }))));
    }));

    // which sessions
    const tab = (v, t, n) => button(n == null ? t : `${t} (${n})`, 'tab', () => { view = v; draw(); }, { 'aria-pressed': String(view === v), 'data-k': 'tab' + v });
    show.replaceChildren(tab('all', 'All'), tab('mine', 'Mine', my.length), tab('ask', 'To answer', ask.length));

    // connection
    const n = Object.keys(wait).length;
    notice.replaceChildren(offline ? el('p', {}, el('b', {}, 'No connection. '), `This is the list from ${new Date(db.stamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. `, n ? 'We send your answers when the connection is back. ' : '', button('Try again', 'link', () => { send(); load(); })) : '');

    // days
    const rows = view === 'all' ? all : view === 'mine' ? my : ask;
    const parts = Array.from({ length: db.days }, (_, d) => {
      const r = rows.filter(x => x.day === d);
      if (view !== 'all' && !r.length) return null;
      if (view === 'all' && d > 0 && d < db.days - 1) for (const [a, b] of gaps(d, '14:00', db.until)) if (b - a >= 45 && at(d, clock(b)) > now()) r.push({ free: true, day: d, from: clock(a), to: clock(b) });
      r.sort(order);
      const past = view === 'all' && d < db.days && at(d, '23:59') < now() && !opened.has(d), count = r.filter(isSession).length;
      return el('section', { class: `day d${d}`, id: 'day-' + d, 'aria-labelledby': 'h-' + d },
        el('div', { class: 'head' }, el('h2', { id: 'h-' + d, tabindex: '-1' }, weekday(d), ' ', el('span', {}, `${number(d)} ${month(d)}`)), el('div', { class: 'art', 'aria-hidden': 'true' })),
        past ? el('p', { class: 'past' }, count === 1 ? '1 session. ' : `${count} sessions. `, button('Show this day', 'link', () => { opened.add(d); draw(); }, { 'data-k': 'open' + d })) : el('ol', { class: 'times' }, r.map(row)));
    }).filter(Boolean);
    days.replaceChildren(...(parts.length ? parts : [el('div', { class: 'none wrap' }, el('p', { class: 'lead' }, !sessions.length ? 'There are no sessions yet.' : view === 'mine' ? 'You haven’t chosen a session yet.' : 'You have answered everything.'), button('Show the whole week', 'ghost', () => { view = 'all'; draw(); }))]));
    if (focus) { const f = $(`[data-k="${CSS.escape(focus)}"]`); if (f && f !== doc.activeElement) f.focus({ preventScroll: true }); }
    if (y != null && scrollY > 0) { const x = $('#' + CSS.escape(top.id)); if (x) scrollBy({ top: x.getBoundingClientRect().top - y, behavior: 'instant' }); }
    drawn = view;
    watch();
  };

  const time = x => el('div', { class: 't' }, el('b', {}, h(x.from)), ' ', el('span', {}, 'to ' + h(x.to)));

  const row = x => {
    if (x.free) return el('li', { class: 'free' }, el('div', { class: 't' }, el('b', {}, h(x.from))), el('p', {}, `Free until ${h(x.to)}`, button('Propose', 'link', () => form({ day: x.day, from: x.from }), { 'aria-label': `Propose a session on ${full(x.day)} at ${h(x.from)}`, 'data-k': 'free' + x.day + x.from })));
    if (!isSession(x)) {
      const text = x.soon ? `Official programme, until ${h(x.to)}. The title follows.` : x.kind === 'f' ? x.title + (/[?!.]$/.test(x.title) ? ' Until ' : ', until ') + h(x.to) : x.title;
      return el('li', { class: 'fix' }, el('div', { class: 't' }, el('b', {}, h(x.from))), el('p', {}, el('span', {}, text), db.me.team && !x.soon ? [button('Change', 'link', () => form(x), { 'aria-label': `Change ${x.title}, ${full(x.day)}`, 'data-k': 'edit' + x.id })] : ''));
    }
    return card(x);
  };

  // links in a text become links. Everything else stays text
  const linked = t => t.split(/(https?:\/\/[^\s<>"“”]+[^\s<>"“”.,;:!?)\]’'])/).map((p, i) => i % 2 ? el('a', { href: p, target: '_blank', rel: 'noopener noreferrer nofollow' }, p.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')) : p);

  const card = s => {
    const v = mine(s), a = said(s), k = s.id, done = over(s), team = db.me.team, rule = team || own(s) && s.kind === 's', title = el('h3', { id: 't-' + k }, s.title);
    const people = (word, ids, of) => ids.length || of ? el('p', {}, el('b', {}, `${word} (${ids.length}${of ? ' of ' + of : ''})${ids.length ? ': ' : ''}`), cap(names(ids).join(', '))) : '';
    const full = s.max && a.yes.filter(i => i !== db.me.id).length >= s.max;
    const both = !s.off && !done && v !== 'n' && db.list.find(o => o.id !== k && isSession(o) && !o.off && /[hy]/.test(mine(o)) && meets(o, s));
    const long = s.text.length > 230 || s.text.split('\n').length > 4;
    const answer = (x, t) => button(t, x, () => reply(s, v === x ? '' : x), { 'aria-pressed': String(v === x), 'data-k': x + k, disabled: x === 'y' && full && v !== 'y' });
    return el('li', { class: `card w${v}${s.off ? ' off' : ''}${done ? ' done' : ''}`, id: k },
      time(s),
      el('article', { 'aria-labelledby': 't-' + k },
        el('p', { class: 'tags' }, s.off ? el('b', { class: 'tag' }, 'Cancelled') : '', s.kind === 'p' ? el('b', { class: 'tag' }, 'Official programme') : '', team && s.kind === 'p' && !db.show ? el('b', { class: 'tag' }, 'Only organisers see this title') : '', !s.off && since && s.made > since && !own(s) ? el('b', { class: 'tag new' }, 'New') : ''),
        title,
        el('dl', {}, host(s) ? [el('dt', {}, 'Host'), el('dd', {}, own(s) ? 'You' : host(s))] : '', s.place ? [el('dt', {}, 'Place'), el('dd', {}, s.place)] : ''),
        s.text && v !== 'n' ? el('p', { class: 'text' + (long && !more.has(k) ? ' cut' : '') }, linked(s.text)) : '',
        s.text && v !== 'n' && long ? button(more.has(k) ? 'Show less' : 'Read more', 'link', () => { more.has(k) ? more.delete(k) : more.add(k); draw(); }, { 'data-k': 'more' + k, 'aria-expanded': String(more.has(k)) }) : '',
        v !== 'n' || team ? el('div', { class: 'folk' }, people('Going', a.yes, s.max), people('Maybe', a.maybe), s.cant && s.cant.length ? el('p', {}, el('b', {}, `Can’t go (${s.cant.length}): `), cap(names(s.cant).join(', '))) : '') : '',
        s.moved && s.at && s.moved > s.at && !(k in wait) && v !== 'n' && !s.off ? el('p', { class: 'hint' }, 'The time or the place has changed since your answer. Are you still coming?') : '',
        both ? el('p', { class: 'hint' }, own(both) ? `Your own session “${both.title}” is at the same time.` : `At the same time as “${both.title}”. You are going there.`) : '',
        !own(s) && !s.off && !done ? el('div', { class: 'say' + (k in wait && !offline ? ' busy' : ''), role: 'group', 'aria-label': 'Your answer: ' + s.title }, answer('y', full && v !== 'y' ? 'Full' : 'Going'), answer('m', 'Maybe'), answer('n', 'Can’t go')) : '',
        k in wait && offline ? el('p', { class: 'state' }, 'Not sent yet') : '',
        el('p', { class: 'tools' },
          (own(s) || team) && !s.off ? [button('Change', 'link', () => form(s), { 'data-k': 'edit' + k, 'aria-label': 'Change ' + s.title }), done ? '' : button('Tell the group', 'link', () => tell(s), { 'data-k': 'tell' + k })] : '',
          !s.off && !done && /[hym]/.test(v) && v ? button('Add to my calendar', 'link', () => calendar([s]), { 'data-k': 'cal' + k }) : '',
          rule && !s.off && !done ? button('Cancel the session', 'link', () => stop(s), { 'data-k': 'stop' + k }) : '',
          rule && s.off ? button('Put it back on the list', 'link', () => off(s, 0), { 'data-k': 'back' + k }) : '')));
  };

  const jump = d => { if (view !== 'all') { view = 'all'; draw(); } opened.add(d); draw(); const x = $('#day-' + d); x.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); $('h2', x).focus({ preventScroll: true }); };
  const reveal = id => { const s = db.list.find(x => x.id === id); if (!s) return; view = 'all'; opened.add(s.day); draw(); const x = $('#' + CSS.escape(id)); if (!x) return; x.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); x.classList.add('look'); setTimeout(() => x.classList.remove('look'), 2400); };

  // the day that is on the screen gets a line in the week
  let eye;
  const watch = () => {
    if (eye) eye.disconnect();
    eye = new IntersectionObserver(es => es.forEach(e => { const b = $(`.strip [data-day="${e.target.id.slice(4)}"]`); if (b) { b.classList.toggle('here', e.isIntersecting); if (e.isIntersecting) here = +b.dataset.day; else if (here === +b.dataset.day) here = -1; } }), { rootMargin: '-30% 0px -69% 0px' });
    $$('.day', days).forEach(x => eye.observe(x));
  };

  /* ---------- answers. They stay on this device until the list has them ---------- */

  const reply = (s, v) => {
    wait[s.id] = v; box.set('wait', wait);
    draw();
    if (v === 'n' && !box.get('told')) { box.set('told', 1); say('Only the host and the organisers see that you can’t go.'); }      // once on each device
    send();
  };

  const send = async () => {
    if (sending) return;
    sending = true;
    let again = false;
    try {
      let id;
      while ((id = Object.keys(wait)[0]) !== undefined) {
        const v = wait[id];
        try { take(await call({ do: 'say', t: tok, id, v })); if (wait[id] === v) delete wait[id]; }
        catch (e) {
          if (!e.no) throw e;
          if (e.no === 'who') return leave(problem(e));
          if (/^(net|wait|error)$/.test(e.no)) { offline = true; draw(); plan(12); return; }
          delete wait[id];
          again = true;
          say(problem(e));
        }
        box.set('wait', wait);
        draw();
      }
    } finally { sending = false; }
    if (again) load();
  };

  /* ---------- looking for news ---------- */

  const load = async () => {
    if (!tok) return;
    if (sending) return plan(20);
    try {
      const rev = db && db.rev, a = await call({ do: 'get', t: tok, rev }), was = offline;
      if (sending) return;                                                 // an answer is on its way and brings the newest list
      take(a);
      if (db.end && now() > db.end) return leave();                        // the list doesn't exist any more
      if (root.dataset.state !== 'open') open(); else if (!a.same || was) draw();
      if (Object.keys(wait).length) send();
    } catch (e) {
      if (!e.no) throw e;
      if (e.no === 'who') return leave(problem(e));
      if (!db) return door(problem(e));
      offline = true; draw();
    } finally { plan(offline ? 15 : 60); }
  };
  const plan = s => { clearTimeout(timer); timer = setTimeout(() => { if (doc.visibilityState === 'visible') load(); else plan(s); }, s * 1000); };
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible' && tok && db && Date.now() - db.stamp > 15000) load(); });
  addEventListener('online', () => { if (tok && db) load(); });

  /* ---------- dialogs ---------- */

  const sheet = (title, ...body) => {
    const back = doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.k : null, id = 'dialog';
    const d = el('dialog', { class: 'dlg', 'aria-labelledby': id }, el('div', { class: 'top' }, el('h2', { id, tabindex: '-1' }, title), button('×', 'x', () => d.close(), { 'aria-label': 'Close' })), el('div', { class: 'in' }, ...body));
    d.addEventListener('close', () => { d.remove(); root.classList.remove('still'); const f = back && $(`[data-k="${CSS.escape(back)}"]`); if (f) f.focus({ preventScroll: true }); });
    d.addEventListener('click', e => { if (e.target === d && !$('form.keep', d)) d.close(); });
    doc.body.append(d); root.classList.add('still'); d.showModal(); $('h2', d).focus();
    return d;
  };
  const fill = (d, title, ...body) => { $('h2', d).textContent = title; $('.in', d).replaceChildren(...body.filter(Boolean)); $('.in', d).scrollTop = 0; $('h2', d).focus(); };

  // sends a change and shows the answer. Says what is wrong if the list refuses
  const change = async (q, b, err) => {
    const t = b && b.textContent;
    if (b) { b.disabled = true; b.textContent = 'Saving …'; }
    if (err) err.textContent = '';
    try { const a = await call({ ...q, t: tok }), id = a.id; take(a); draw(); if (Object.keys(wait).length) send(); return { ok: true, id }; }
    catch (e) {
      if (!e.no) throw e;
      if (e.no === 'who') { $$('dialog').forEach(x => x.close()); leave(problem(e)); return {}; }
      if (err) err.textContent = problem(e); else say(problem(e));
      return { no: e.no, what: e.what };
    } finally { if (b) { b.disabled = false; b.textContent = t; } }
  };

  /* ---------- propose or change a session ---------- */

  const option = (v, t, on, no) => el('option', { value: v, selected: on, disabled: no }, t);

  let draft = null;
  const form = s => {
    const old = !!s.id, team = !!db.me.team, once = Math.random().toString(36).slice(2) + Date.now().toString(36), speaker = old && s.kind === 'p' && !team;
    const free = d => gaps(d, db.from, db.until, true, s.id).some(([a, b]) => b - a >= 15 && at(d, clock(b)) > now());
    const seen = $('.strip .here'), t = today();
    let day = s.day != null ? s.day : seen ? +seen.dataset.day : t > 0 ? t : 1, kind = s.kind || 's';          // the day on the screen, today or the first full day
    if (!old && !free(day)) day = Array.from({ length: db.days }, (_, i) => i).find(i => i > 0 && free(i)) || 0;

    const title = el('input', { id: 'f-title', maxlength: 90, value: s.title || (!old && draft ? draft.title : ''), autocomplete: 'off', required: true });
    const text = el('textarea', { id: 'f-text', rows: 4, maxlength: 700 }); text.value = s.text || (!old && draft ? draft.text : '');
    const from = el('select', { id: 'f-from' }), to = el('select', { id: 'f-to' }), place = el('select', { id: 'f-place' }), other = el('input', { id: 'f-other', maxlength: 60, autocomplete: 'off' });
    const max = el('select', { id: 'f-max' }, option('', 'No limit', !s.max), [2, 3, 4, 5, 6, 8, 10, 12, 15, 20].concat(s.max && ![2, 3, 4, 5, 6, 8, 10, 12, 15, 20].includes(s.max) ? [s.max] : []).map(n => option(n, `${n} people`, s.max === n)));
    const err = el('p', { class: 'err', role: 'alert' }), go = el('button', { class: 'btn' }, old ? 'Save the changes' : 'Propose the session');
    const known = !s.place || db.places.some(p => p.toLowerCase() === s.place.toLowerCase());
    if (!known) other.value = s.place;

    const starts = keep => {
      const fixed = kind !== 's', g = fixed ? [[360, 1425]] : gaps(day, db.from, db.until, true, s.id), opts = [];
      for (const [a, b] of g) for (let m = Math.ceil(a / 15) * 15; m + 15 <= b; m += 15) if (fixed || at(day, clock(m + 15)) > now()) opts.push(m);
      const wish = keep != null ? keep : min(s.from || '17:15'), best = opts.includes(wish) ? wish : opts.find(m => m >= wish) ?? opts[opts.length - 1];
      if (keep == null && old && !opts.includes(wish)) opts.push(wish), opts.sort((x, y) => x - y);
      const group = (t, a, b) => { const o = opts.filter(m => m >= a && m < b); return o.length ? el('optgroup', { label: t }, o.map(m => option(m, h(clock(m)), m === (old && keep == null ? wish : best)))) : ''; };
      from.replaceChildren(...[group('Morning', 0, 720), group('Afternoon', 720, 1080), group('Evening', 1080, 1440)].filter(Boolean));
      ends(old && keep == null ? min(s.to) - min(s.from) : null);
    };
    const ends = len => {
      const a = +from.value, had = len || (to.value ? +to.value - (+to.dataset.from || a) : 45), g = kind !== 's' ? [360, 1439] : gaps(day, db.from, db.until, true, s.id).find(([x, y]) => x <= a && a < y) || [a, a + had];
      const o = []; for (let m = a + 15; m <= Math.min(g[1], a + (kind !== 's' ? 720 : 240)); m += 15) o.push(m);
      if (len && !o.includes(a + len)) o.push(a + len);
      const want = o.includes(a + had) ? a + had : o.filter(m => m <= a + had).pop() || o[0], last = m => [m >= 60 ? `${m / 60 | 0} h` : '', m % 60 ? `${m % 60} min` : ''].filter(Boolean).join(' ');
      to.replaceChildren(...o.map(m => option(m, `${h(clock(m))} (${last(m - a)})`, m === want)));
      to.dataset.from = a;
      evening();
      spots();
    };
    const spots = () => {
      const x = { day, from: clock(+from.value || 0), to: clock(+to.value || 0) }, was = place.value || (known ? s.place || '' : '*');
      place.replaceChildren(option('', 'Please choose', !was), ...db.places.map(p => {
        const t = kind === 's' && db.list.find(o => o.kind === 's' && !o.off && o.id !== s.id && o.place && o.place.toLowerCase() === p.toLowerCase() && meets(o, x));
        return option(p, t ? `${p} (taken by “${t.title.length > 24 ? t.title.slice(0, 22) + '…' : t.title}”)` : p, !t && p.toLowerCase() === was.toLowerCase(), !!t);
      }), option('*', 'Another place', was === '*'));
      more();
    };
    const more = () => { where.hidden = place.value !== '*'; };
    const late = el('p', { class: 'help', role: 'status' }), evening = () => { late.textContent = kind === 's' && +from.value >= 1140 ? 'After dinner, the evening is relaxed: games, music or a conversation by the fire. Please choose the afternoon for a talk.' : ''; };
    const field = (l, i, hint) => { if (hint) i.setAttribute('aria-describedby', i.id + '-h'); return el('div', { class: 'field' }, el('label', { for: i.id }, l), hint ? el('p', { class: 'help', id: i.id + '-h' }, hint) : '', i); }, where = field('Which place?', other);
    from.addEventListener('change', () => ends()); to.addEventListener('change', spots); place.addEventListener('change', () => { more(); if (place.value === '*') other.focus(); });

    const tiles = el('div', { class: 'tiles' }, Array.from({ length: db.days }, (_, d) => el('label', { class: 'd' + d }, el('input', { type: 'radio', name: 'day', value: d, checked: d === day, disabled: kind === 's' && !free(d) && d !== day, on: { change: () => { day = d; starts(+from.value || null); } } }), el('span', {}, weekday(d).slice(0, 3), ' ', el('b', {}, number(d))))));
    tiles.setAttribute('role', 'radiogroup'); tiles.setAttribute('aria-labelledby', 'f-day');

    const hosts = team && el('select', { id: 'f-host' }, db.people.slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => option(p.id, p.name, (s.host || (old ? '' : db.me.id)) === p.id)), option('', 'Another person or nobody', old && !s.host));
    const by = team && el('input', { id: 'f-by', maxlength: 60, value: s.by || '', autocomplete: 'off' }), byField = team && field('Name of the host', by, 'Leave this empty if there is no host.');
    const kinds = team && el('select', { id: 'f-kind' }, option('s', 'Session by a participant', kind === 's'), option('p', 'Official programme, no other sessions at this time', kind === 'p'), option('f', 'Fixed time without answers, no other sessions', kind === 'f'), option('n', 'Note without answers', kind === 'n'));
    if (team) {
      hosts.addEventListener('change', () => { byField.hidden = !!hosts.value; }); byField.hidden = !!hosts.value;
      kinds.addEventListener('change', () => { kind = kinds.value; $$('input', tiles).forEach(i => { i.disabled = kind === 's' && !free(+i.value); }); starts(+from.value); });
    }

    const save = async e => {
      e.preventDefault();
      const x = { id: s.id, title: title.value, text: text.value };
      if (title.value.trim().length < 3) { err.textContent = problem({ no: 'title' }); title.focus(); return; }
      if (!speaker) {
        Object.assign(x, { day, from: clock(+from.value), to: clock(+to.value), place: place.value === '*' ? other.value : place.value, max: max.value });
        if (!x.place.trim() && kind === 's') { err.textContent = problem({ no: 'place' }); (place.value === '*' ? other : place).focus(); return; }
        if (team) Object.assign(x, { kind, host: hosts.value, by: by.value });
      }
      const r = await change({ do: 'put', s: x, once }, go, err);
      if (!r.ok) { if (r.no === 'busy' || r.no === 'taken') { const m = err.textContent; await load(); starts(+from.value); err.textContent = m; } return; }
      if (!old) { draft = null; title.value = text.value = ''; }
      if (kind !== 's' || old) { d.close(); say('Saved.'); reveal(r.id); return; }
      const made = db.list.find(q => q.id === r.id);
      fill(d, 'Your session is on the list', el('p', {}, 'Everyone who takes part can see it now. Please tell the group. This page sends no emails.'), message(made), el('p', { class: 'row' }, share(made), button('Close', 'ghost', () => { d.close(); reveal(r.id); })));
    };

    const body = el('form', { novalidate: true, class: 'keep', on: { submit: save } },
      field('Title', title, old ? '' : 'For example “A walk after lunch” or “How I write a policy brief”.'), field('What will you do together?', text, 'Two or three sentences are enough. You can leave this empty.'),
      speaker ? el('p', { class: 'help' }, `${full(s.day)}, ${span(s)}. The organisers decide the time and the place of the official programme.`) : [
        el('div', { class: 'field' }, el('p', { class: 'label', id: 'f-day' }, 'Day'), tiles),
        el('div', { class: 'two' }, field('Start', from), field('End', to)),
        el('p', { class: 'help' }, 'You see only free times. We keep the mornings for writing.'), late,
        field('Place', place), where, field('How many people can join?', max)],
      team ? el('fieldset', {}, el('legend', {}, 'Only for organisers'), field('Host', hosts), byField, field('Kind', kinds)) : '',
      err, el('p', { class: 'row' }, go, old && kind !== 's' && team ? button('Delete this time', 'ghost', async () => { const r = await change({ do: 'off', id: s.id, off: 1 }, null, err); if (r.ok) { d.close(); say('Deleted.', 'Undo', () => off(s, 0)); } }) : ''));
    if (!speaker) starts(null);
    const d = sheet(old ? 'Change the session' : 'Propose a session', body);
    if (!old) { setTimeout(() => title.focus(), 50); d.addEventListener('close', () => { draft = title.value.trim() || text.value.trim() ? { title: title.value, text: text.value } : null; }); }
  };

  /* ---------- cancel ---------- */

  const off = async (s, v) => { const r = await change({ do: 'off', id: s.id, off: v }); if (r.ok) say(v ? 'The session is cancelled.' : 'The session takes place.', v ? 'Undo' : '', () => off(s, 0)); };
  const stop = s => {
    const err = el('p', { class: 'err', role: 'alert' }), yes = button('Cancel the session', 'btn', async () => { const r = await change({ do: 'off', id: s.id, off: 1 }, yes, err); if (r.ok) { d.close(); say('The session is cancelled.', 'Undo', () => off(s, 0)); } });
    const n = said(s).yes.length + said(s).maybe.length, d = sheet('Cancel this session?', el('p', {}, el('b', {}, s.title), el('br'), `${full(s.day)}, ${span(s)}`), el('p', {}, n ? `${n === 1 ? 'One person' : n + ' people'} answered “Going” or “Maybe”. They will see that the session is cancelled.` : 'Nobody has answered “Going” or “Maybe” yet.'), err, el('p', { class: 'row' }, yes, button('Keep it', 'ghost', () => d.close())));
  };

  /* ---------- a message for the group ---------- */

  const words = s => `${s.kind === 'p' ? 'Session' : 'New session'}: ${s.title}\n${full(s.day)}, ${span(s)}${s.place ? '\nPlace: ' + s.place : ''}${s.host || s.by ? '\nHost: ' + (s.host ? db.names[s.host] : s.by) : ''}\n\nAre you coming? ${location.origin}${location.pathname.replace(/\.html$/, '')}#${box.get('key')}/${s.id}`;
  const message = s => el('pre', { class: 'msg' }, words(s));
  const copy = async (t, b) => {
    let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch (e) {
      const x = el('textarea', { class: 'vh' }); x.value = t; (b.closest('dialog') || doc.body).append(x); x.select(); try { ok = doc.execCommand('copy'); } catch (y) { /* not possible */ } x.remove(); b.focus();
    }
    const was = b.textContent; b.textContent = ok ? 'Copied' : 'Please select and copy the text'; setTimeout(() => { b.textContent = was; }, 2500);
  };
  const share = s => {
    const b = button(navigator.share && matchMedia('(pointer:coarse)').matches ? 'Send it to the group' : 'Copy the message', 'btn', async () => {
      if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ text: words(s) }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      copy(words(s), b);
    });
    return b;
  };
  const tell = s => { const d = sheet('Tell the group', message(s), el('p', { class: 'row' }, share(s), button('Close', 'ghost', () => d.close()))); };

  /* ---------- calendar file ---------- */

  const calendar = ss => {
    if (!ss.length) { say('You haven’t chosen a session yet.'); return; }
    const e = t => String(t).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1'), z = x => new Date(x * 1000).toISOString().replace(/[-:]|\.\d+/g, '');
    const fold = l => { let o = '', n = 0; for (const c of l) { const b = new TextEncoder().encode(c).length; if (n + b > 74) { o += '\r\n '; n = 1; } o += c; n += b; } return o; };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hostacov Winter Residency//Sessions//EN', 'CALSCALE:GREGORIAN', ...ss.flatMap(s => ['BEGIN:VEVENT', `UID:${s.id}@winterresidency.org`, `DTSTAMP:${z(Date.now() / 1000)}`, `DTSTART:${z(at(s.day, s.from))}`, `DTEND:${z(at(s.day, s.to))}`,
      `SUMMARY:${e((mine(s) === 'm' ? 'Maybe: ' : '') + s.title)}`, `LOCATION:${e((s.place ? s.place + ', ' : '') + 'Château Hostačov')}`, `DESCRIPTION:${e([host(s) && 'Host: ' + (own(s) ? db.me.name : host(s)), s.text].filter(Boolean).join('\n'))}`, 'END:VEVENT']), 'END:VCALENDAR'];
    file(lines.map(fold).join('\r\n') + '\r\n', 'text/calendar;charset=utf-8', ss.length === 1 ? 'Session.ics' : 'My_sessions.ics');
  };
  const file = (t, type, name) => { const a = el('a', { href: URL.createObjectURL(new Blob([t], { type })), download: name }); doc.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };

  /* ---------- organisers ---------- */

  const KINDS = { f: 'fixed', n: 'note', p: 'programme' };
  const line = x => [`${weekday(x.day).slice(0, 3)} ${number(x.day)}`, `${h(x.from)}-${h(x.to)}`, KINDS[x.kind], x.title, x.host ? db.names[x.host] : x.by || '', x.place || '', (x.text || '').replace(/\n/g, ' / ')].join(' | ').replace(/( \| )+$/, '');
  const unline = (t, i) => {
    const [d, c, k, title, by, place, text] = t.split('|').map(x => x.trim()), n = /(\d+)/.exec(d || ''), day = n ? Array.from({ length: db.days }, (_, j) => number(j)).indexOf(+n[1]) : -1, m = /^(\d\d?:\d\d)\s*(?:-|–|to)\s*(\d\d?:\d\d)$/.exec(c || ''), kind = Object.keys(KINDS).find(q => KINDS[q] === (k || '').toLowerCase());
    if (day < 0 || !m || !kind || !title) throw { line: i + 1 };
    return { day, from: m[1], to: m[2], kind, title, who: by || '', place: place || '', text: (text || '').replace(/ \/ /g, '\n') };
  };

  const team = () => {
    const err = () => el('p', { class: 'err', role: 'alert' }), d = sheet('For organisers');
    const paint = part => {
      const e1 = err(), e2 = err(), e3 = err(), e4 = err(), link = `${location.origin}${location.pathname.replace(/\.html$/, '')}#${db.link}`;
      const box2 = (id, t, ...k) => el('details', { class: 'part', open: part === id }, el('summary', {}, t), ...k);
      const person = p => {
        const li = el('li', {}, el('p', {}, el('b', {}, p.name), p.team ? ' (organiser)' : '', el('br'), p.mail, el('br'), p.seen ? 'Has opened the page' : 'Hasn’t opened the page yet'), el('p', {}, button('Change', 'link', () => li.replaceChildren(edit(p)), { 'aria-label': 'Change ' + p.name }), p.id === db.me.id ? '' : button('Remove', 'link', () => {
          li.replaceChildren(el('p', {}, `Remove ${p.name}? This deletes the address and all answers. Own sessions are cancelled.`), el('p', {}, button('Remove', 'link', async ev => { const r = await change({ do: 'gone', id: p.id }, ev.target, e1); if (r.ok) paint('people'); }), button('Keep', 'link', () => paint('people'))));
        }, { 'aria-label': 'Remove ' + p.name })));
        return li;
      };
      const edit = p => {
        const u = p ? p.id : 'new', a = el('input', { id: 'n-' + u, maxlength: 40, value: p ? p.name : '', autocomplete: 'off' }), b = el('input', { id: 'm-' + u, type: 'email', maxlength: 120, value: p ? p.mail : '', autocomplete: 'off', autocapitalize: 'none' }), c = el('input', { id: 'o-' + u, type: 'checkbox', checked: !!(p && p.team) }), go = el('button', { class: 'ghost' }, p ? 'Save' : 'Add this person'), e = err();
        return el('form', { novalidate: true, class: 'person', on: { submit: async ev => { ev.preventDefault(); const r = await change({ do: 'person', p: { id: p && p.id, name: a.value, mail: b.value, team: c.checked } }, go, e); if (r.ok) paint('people'); } } },
          el('div', { class: 'two' }, el('div', { class: 'field' }, el('label', { for: a.id }, 'First name'), a), el('div', { class: 'field' }, el('label', { for: b.id }, 'Email address'), b)), el('label', { class: 'check' }, c, el('span', {}, 'Organiser: can change everything and sees all addresses')), e, el('p', {}, go));
      };
      const places = el('textarea', { id: 'places', rows: Math.max(4, db.places.length + 1) }); places.value = db.places.join('\n');
      const plan = el('textarea', { id: 'plan', rows: 14, wrap: 'off', spellcheck: 'false' }); plan.value = list().filter(x => x.kind !== 's' && !x.off).map(line).join('\n');
      const savePlaces = button('Save the places', 'ghost', async () => { const r = await change({ do: 'set', places: places.value.split('\n') }, savePlaces, e2); if (r.ok) { paint('places'); say('Saved.'); } });
      const savePlan = button('Save the timetable', 'ghost', async () => {
        let x; try { x = plan.value.split('\n').filter(t => t.trim()).map(unline); } catch (q) { if (!q.line) throw q; e3.textContent = `Line ${q.line} isn’t complete. It needs a day, a time, a kind and a title.`; return; }
        const r = await change({ do: 'plan', plan: x }, savePlan, e3); if (r.ok) { paint('plan'); say('Saved.'); } else if (r.what && r.what.line) e3.textContent = `Line ${r.what.line}: ${problem(r)}`;
      });
      const vis = button(db.show ? 'Hide the official programme' : 'Show the official programme to everyone', db.show ? 'ghost' : 'btn', async () => { const r = await change({ do: 'set', show: db.show ? 0 : 1 }, vis, e3); if (r.ok) paint('plan'); });
      const invite = button('Copy the link', 'ghost', () => copy(link, invite));
      fill(d, 'For organisers',
        box2('people', `People (${db.people.length})`, el('p', {}, 'Only these people can open the page. The link is the same for everyone:'), el('p', { class: 'link-text' }, link), el('p', {}, invite), el('h3', {}, 'New person'), edit(null), el('h3', {}, 'On the list'), e1, el('ul', { class: 'people' }, db.people.slice().sort((a, b) => a.name.localeCompare(b.name)).map(person))),
        box2('plan', 'Timetable and official programme', el('p', {}, db.show ? 'Everyone sees the titles of the official programme and can answer.' : 'The titles of the official programme are hidden. Participants only see that these times are taken.'), el('p', {}, vis), el('label', { for: 'plan' }, 'All fixed times, one line each'), el('p', { class: 'help' }, 'Day | time | fixed, note or programme | title | host | place | text'), plan, e3, el('p', {}, savePlan)),
        box2('places', 'Places', el('label', { for: 'places' }, 'One place in each line'), places, e2, el('p', {}, savePlaces)),
        box2('table', 'Table of all sessions', el('p', {}, 'For Excel, Numbers or Google Sheets, with everyone’s answers.'), e4, el('p', {}, button('Download the table', 'ghost', table))));
    };
    paint('people');
  };

  const table = () => {
    const q = x => { let t = String(x == null ? '' : x); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; }, n = ids => (ids || []).map(i => db.names[i]).join(', ');
    const rows = [['Day', 'Start', 'End', 'Title', 'Host', 'Place', 'Kind', 'Going', 'Maybe', 'Can’t go', 'Number going', 'Maximum', 'Cancelled', 'Text']].concat(list().filter(isSession).map(s => [full(s.day), h(s.from), h(s.to), s.title, s.host ? db.names[s.host] : s.by || '', s.place, s.kind === 'p' ? 'Official programme' : 'Session', n(s.yes), n(s.maybe), n(s.cant), s.yes.length, s.max || '', s.off ? 'yes' : '', s.text]));
    file('\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'Sessions.csv');
  };

  /* ---------- start ---------- */

  stick.replaceChildren(button('Propose a session', 'btn', () => form({})));
  doc.body.append(toast);
  addEventListener('hashchange', () => { const [k, id] = link(); if (!db) start(); else if (id) reveal(id); else if (k && k !== box.get('key')) start(); });
  doc.addEventListener('click', e => { $$('details.lang[open]').forEach(x => { if (!x.contains(e.target)) x.open = false; }); });
  doc.addEventListener('keydown', e => { if (e.key === 'Escape') $$('details.lang[open]').forEach(x => { x.open = false; $('summary', x).focus(); }); });

  const start = () => {
    const k = link()[0];
    tok = box.get('token'); wait = box.get('wait') || {}; db = box.get('list');
    if (!API || !tok || (k && k !== box.get('key'))) { db = null; tok = null; return door(); }
    if (db) { skew = db.skew || 0; open(); } else { root.dataset.state = 'door'; main.replaceChildren(el('section', { class: 'door wrap' }, el('h1', { tabindex: '-1' }, 'Sessions'), el('p', { class: 'lead', role: 'status' }, 'One moment …'))); }
    load();
  };
  start();
})();
