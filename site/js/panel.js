// The side panel: Trip (timeline), Reels (gallery), To do.
import { COUNTRY, REEL, money, day, plural, short } from './data.js';

const $ = (id) => document.getElementById(id);
export function h(tag, props = {}, ...kids) {
  const { class: cls, style, on, ...rest } = props, n = document.createElement(tag);
  if (cls) n.className = cls;
  if (style) for (const [k, v] of Object.entries(style)) n.style.setProperty(k, v);
  if (on) for (const [k, f] of Object.entries(on)) n.addEventListener(k, f);
  for (const [k, v] of Object.entries(rest)) if (v != null && v !== false) n.setAttribute(k, v === true ? '' : v);
  n.append(...kids.flat().filter((k) => k != null && k !== false && k !== ''));
  return n;
}
const link = (href, text) => href && h('a', { href, target: '_blank', rel: 'noopener' }, text);
const FIT = { Green: 'Day trip', Yellow: 'Needs a night', Red: 'Off the route' };
const bestSwap = (l) => (l.booked ? null : (l.swaps || []).filter((s) => s.saves > 0).sort((a, b) => b.saves - a.saves)[0]);

export function createPanel(D, S, act) {
  const view = $('view'), tabs = [...document.querySelectorAll('[role=tab]')];
  const recs = D.plan.recommendations?.length ? D.plan.recommendations
    : (D.plan.checks || []).map((c) => ({ kind: 'Fix', title: c.text, detail: '' }));
  const todo = {
    'Fix in the sheet': recs.filter((r) => r.kind === 'Dates' || r.kind === 'Fix'),
    'Decide': recs.filter((r) => r.kind === 'Option'),
    'Reels that would change the route': recs.filter((r) => r.kind === 'Idea'),
    'Good to know': recs.filter((r) => !['Dates', 'Fix', 'Option', 'Idea'].includes(r.kind)),
  };
  const count = (id, n) => { if (n) $(id).append(h('b', {}, String(n))); };
  count('tab-reels', D.groups.length); count('tab-todo', todo['Fix in the sheet'].length + todo.Decide.length);

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => act.tab(t.dataset.tab));
    t.addEventListener('keydown', (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length]; next.focus(); act.tab(next.dataset.tab); });
  });

  // ---- Trip ----
  function trip() {
    const cost = d3.sum(D.flights, (f) => f.cost || 0), booked = D.flights.filter((f) => f.booked).length;
    const priced = D.stops.filter((s) => s.hotel_price), stays = d3.sum(priced, (s) => s.hotel_price * s.nights);
    const unpriced = D.flights.filter((f) => f.cost == null).length;
    return [
      h('div', { class: 'sum' },
        h('strong', {}, money(cost)), h('span', {}, `flights each, ${booked} of ${D.flights.length} booked${unpriced ? `, ${unpriced} without a price` : ''}`),
        ...(stays ? [h('strong', {}, money(stays)), h('span', {}, `rooms, ${priced.length === D.stops.length ? 'every stop' : `${priced.length} of ${D.stops.length} stops`} priced`)] : [])),
      h('ol', { class: 'line' }, D.timeline.map(item)),
    ];
  }
  let colour = 'var(--line)';
  function item(x) {
    if (x.type === 'country') { colour = COUNTRY[x.name] || '#cfdde3'; return h('li', { class: 'country', style: { '--c': colour } }, h('h2', {}, x.name)); }
    if (x.type === 'gap') return h('li', { class: 'gap' }, `${plural(x.nights, 'night')} with no place yet, ${day(x.from)} to ${day(x.to)}`);
    if (x.type === 'stop') {
      const s = x.stop, near = D.groups.filter((g) => g.spots.some((r) => r.colour === 'Green' && r.fits.startsWith(`Day trip from ${s.name} `))).length;
      return h('li', { class: 'stop', style: { '--c': colour } }, h('button', { class: 'row', type: 'button', on: { click: () => act.stop(s) } },
        h('span', { class: 't' }, s.name), h('span', { class: 'r' }, plural(s.nights, 'night')),
        h('span', { class: 's' }, [`${day(s.check_in)} to ${day(s.check_out)}`, s.hotel_price && `room ${money(s.hotel_price)} a night`, near && `${plural(near, 'reel')} nearby`].filter(Boolean).join(', '))));
    }
    return leg(x.leg);
  }
  function leg(l) {
    const on = S.leg === l.id, swap = bestSwap(l), fly = l.kind === 'flight';
    const how = fly ? `Fly to ${l.to}` : `${l.modes[0]}${l.modes.slice(1).map((m) => ` or ${m.toLowerCase()}`).join('')} to ${l.to}`;
    const right = !fly ? `about ${plural(Math.round(l.hours), 'hr')}` : l.cost == null ? 'no price yet' : money(l.cost);
    return h('li', { class: `leg${fly ? ' fly' : ''}${l.booked ? ' is-booked' : ''}${on ? ' on' : ''}`, 'data-leg': l.id },
      h('button', { class: 'row', type: 'button', 'aria-expanded': String(on), on: { click: () => act.leg(on ? null : l.id) } },
        h('span', { class: 't' }, how), h('span', { class: 'r' }, l.verdict === 'BUY' && h('span', { class: 'buy' }, 'Buy now'), ' ', right),
        h('span', { class: 's' }, day(l.when), l.booked ? ', booked' : '', swap && !on ? [', ', h('span', { class: 'save' }, `could save ${money(swap.saves)}`)] : '')),
      on && h('div', { class: 'more' },
        h('p', { class: 'muted' }, [fly && l.no, l.detail?.replace(/ · /g, ', '), `${l.km.toLocaleString('en')} km${fly ? '' : ' by road'}`].filter(Boolean).join(', ')),
        l.reason && h('p', {}, l.reason.replace(/ — /g, ': ')),
        !l.booked && l.swaps?.length > 0 && h('ul', {}, l.swaps.map((s) => h('li', {}, h('span', {}, s.text),
          h('span', { class: s.saves > 0 ? 'save' : 'muted' }, s.saves > 0 ? `save ${money(s.saves)}` : `${money(-s.saves)} more`)))),
        link(l.link, 'Open in Google Flights')));
  }

  // ---- Reels ----
  function reels() {
    const n = d3.rollup(D.groups.flatMap((g) => [...new Set(g.spots.map((r) => r.colour))]), (v) => v.length, (c) => c);
    const chip = (key, text) => h('button', { type: 'button', 'aria-pressed': String(S.filter === key), on: { click: () => act.filter(key) } },
      key !== 'All' && h('span', { class: 'dot', style: { '--d': REEL[key] } }), text);
    const list = D.groups.filter((g) => S.filter === 'All' || g.spots.some((r) => r.colour === S.filter));
    return [
      h('div', { class: 'chips' }, chip('All', 'All'), Object.keys(FIT).filter((k) => n.get(k)).map((k) => chip(k, `${FIT[k]} ${n.get(k)}`))),
      list.length ? h('div', { class: 'reels' }, list.map((g) => h('button', { type: 'button', class: `reel${S.reel?.group === g ? ' on' : ''}`, on: { click: () => act.reel(g.spots[0]) } },
        h('span', { class: 'pic' }, g.photo ? h('img', { src: g.photo, alt: '', loading: 'lazy', decoding: 'async' }) : h('span', { class: 'none' }, 'Photo comes with the next check'),
          g.rating && h('span', { class: 'score' }, String(g.rating))),
        h('span', { class: 't' }, g.name),
        h('span', { class: 's' }, h('span', { class: 'dot', style: { '--d': REEL[g.colour] || REEL.Red } }),
          [g.area, g.spots.length > 1 && `${g.spots.length} spots`, g.sender].filter(Boolean).join(', ')))))
        : h('p', { class: 'muted' }, 'Send a reel to the trip Instagram account and it shows up here after the nightly check.'),
    ];
  }

  // ---- To do ----
  function todos() {
    const swaps = D.flights.map((l) => ({ l, s: bestSwap(l) })).filter((x) => x.s).sort((a, b) => b.s.saves - a.s.saves);
    const out = [];
    if (swaps.length) out.push(h('h2', {}, 'Cheaper ways to fly'), h('ul', { class: 'swaps' }, swaps.map(({ l, s }) => h('li', {},
      h('button', { class: 'row', type: 'button', on: { click: () => act.leg(l.id, true) } },
        h('span', { class: 't' }, s.text), h('span', { class: 'r save' }, `save ${money(s.saves)}`),
        h('span', { class: 's' }, `${l.from} to ${l.to}, ${money(s.price)} instead of ${money(l.cost)}`))))));
    for (const [title, list] of Object.entries(todo)) if (list.length)
      out.push(h('h2', {}, title), ...list.map((r) => h('details', {}, h('summary', {}, r.title), h('p', {}, r.detail.replace(/ — /g, ': ') || 'No details.'))));
    return [h('div', { class: 'todo' }, out.length ? out : h('p', { class: 'muted' }, 'Nothing to fix. The next check is on Sunday.'))];
  }

  // ---- the open reel, over the map ----
  function card() {
    const el = $('reel-card'), r = S.reel;
    el.hidden = !r; if (!r) return;
    const g = r.group;
    el.replaceChildren(h('button', { class: 'close', type: 'button', 'aria-label': 'Close', on: { click: () => act.reel(null) } }, '×'),
      ...(r.photo ? [h('img', { src: r.photo, alt: '' })] : []),
      h('div', { class: 'body' },
        h('h2', {}, r.name), g.about && h('p', {}, g.about),
        h('p', { class: 'muted' }, h('span', { class: 'dot', style: { '--d': REEL[r.colour] || REEL.Red } }), (r.fits || '').replace(/ — /g, ': ')),
        r.approx && h('p', { class: 'muted' }, 'Approximate pin: only its town was found.'),
        g.spots.length > 1 && h('div', { class: 'spots' }, g.spots.map((q) => h('button', { type: 'button', 'aria-pressed': String(q === r), on: { click: () => act.reel(q) } }, q.name))),
        h('p', {}, `${r.rating ? `${r.rating}/10` : 'Not rated yet'}${r.sender ? ` from ${r.sender}` : ''}. `, link(r.link, 'Watch the reel'))));
  }

  const VIEWS = { trip, reels, todo: todos };
  let shown = null;
  function draw() {
    tabs.forEach((t) => { const on = t.dataset.tab === S.tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    view.setAttribute('aria-labelledby', `tab-${S.tab}`);
    const focused = view.contains(document.activeElement) ? [...view.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    view.replaceChildren(...VIEWS[S.tab]());
    if (focused >= 0 && shown === S.tab) view.querySelectorAll('button')[focused]?.focus({ preventScroll: true });
    shown = S.tab; card();
  }
  const reveal = (id) => view.querySelector(`[data-leg="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  return { draw, reveal };
}
