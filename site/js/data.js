// Loads plan.json and turns it into what the map and the panel draw.
export const REEL = { Green: '#5fd39a', Yellow: '#f5c542', Red: '#ef6a5e' };
export const COUNTRY = { Japan: '#f792b4', Thailand: '#b9a1ff', Indonesia: '#46cfc6', Vietnam: '#72b1ff' };
export const LINE = { flight: '#ffbe5c', booked: '#ffffff', ground: '#9cb7c4', alt: '#ffbe5c' };
export const FONT = '"Fira Sans", system-ui, sans-serif';
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const money = (v) => (v == null ? '' : '$' + Math.round(v).toLocaleString('en'));
export const day = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const short = (place) => place.replace(/\s*\(.*$/, '');                                   // "Kotoku-in (Kamakura)" -> "Kotoku-in"
export const area = (place) => ((place.match(/\((.*)$/) || [])[1] || '').replace(/\)+/g, '').split(',')[0].trim();
export const web = (url) => (/^https?:\/\//.test(url || '') ? url : '');
const nightsBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export async function load() {
  const get = (u, opt) => fetch(u, opt).then((r) => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); });
  const [plan, world] = await Promise.all([get('plan.json'), get('countries.geo.json')]);
  return shape(plan, world);
}

function shape(plan, world) {
  const live = plan.source !== 'demo' && plan.source !== 'sheet';     // real prices from the weekly check
  const km = (a, b) => Math.round(d3.geoDistance([a[1], a[0]], [b[1], b[0]]) * 6371);

  const flights = plan.legs.map((l) => ({
    id: l.id, kind: 'flight', from: l.from, to: l.to, a: l.from_ll, b: l.to_ll, km: km(l.from_ll, l.to_ll), date: l.date,
    cost: live && l.price != null ? l.price : l.sheet_price, booked: l.booked, no: l.flight_no,
    ...(live ? { detail: l.detail, link: web(l.link), verdict: l.verdict, reason: l.booked ? '' : l.reason, swaps: l.suggestions || [] } : { swaps: [] }),
  })).sort((x, y) => x.date.localeCompare(y.date));

  // Two ways of doing the same overland trip (train or rental car) are one leg with a choice.
  const ground = [];
  for (const g of plan.ground || []) {
    const same = ground.find((x) => x.from === g.from && x.to === g.to && x.date === g.by);
    if (same) { if (!same.modes.includes(g.mode)) same.modes.push(g.mode); continue; }
    ground.push({ id: `g${ground.length}`, kind: 'ground', from: g.from, to: g.to, a: g.from_ll, b: g.to_ll, km: g.km, hours: g.hours, date: g.by, modes: [g.mode] });
  }
  const alts = (plan.alternatives || []).filter((x) => x.from_ll && x.to_ll).map((x, i) => {
    const [from, to] = x.route.split(' → ');
    return { id: `a${i}`, kind: 'alt', from, to, a: x.from_ll, b: x.to_ll, km: km(x.from_ll, x.to_ll), for_leg: x.leg };
  });

  const stops = plan.stops.filter((s) => s.nights >= 1).slice().sort((x, y) => x.check_in.localeCompare(y.check_in));
  const legs = [...flights, ...ground];
  const pins = [];
  for (const s of stops) if (!pins.some((p) => p.name === s.name)) pins.push({ name: s.name, country: s.country, lat: s.lat, lon: s.lon, nights: s.nights });
  for (const l of legs) for (const [name, ll] of [[l.from, l.a], [l.to, l.b]]) if (!pins.some((p) => p.name === name)) pins.push({ name, lat: ll[0], lon: ll[1], nights: 0 });

  // One entry per reel; `spots` are its pins on the map.
  const reels = (plan.reels || []).filter((r) => r.lat != null && r.lon != null)
    .map((r, i) => ({ ...r, id: `r${i}`, name: short(r.place), area: area(r.place), link: web(r.link) }));
  const groups = [...d3.group(reels, (r) => r.link || r.id).values()].map((spots) => ({ ...spots[0], spots }))
    .sort((a, b) => (b.rating || 0) - (a.rating || 0));
  reels.forEach((r) => { r.group = groups.find((g) => g.spots.includes(r)); });

  return { plan, world, live, flights, ground, alts, legs, stops, pins, reels, groups, timeline: timeline(stops, legs),
           daytripKm: plan.daytrip_km || 115 };
}

// The trip in order: country headings, stops, the legs between them, and nights nobody has planned yet.
function timeline(stops, legs) {
  const out = [], left = new Set(legs);
  const take = (test) => { const hit = [...left].filter(test); hit.forEach((l) => left.delete(l)); return hit; };
  stops.forEach((s, i) => {
    const prev = stops[i - 1];
    const into = prev ? take((l) => l.from === prev.name && l.to === s.name) : take((l) => l.to === s.name && l.date <= s.check_in);
    if (prev) {
      const free = nightsBetween(prev.check_out, s.check_in);
      if (free > 0) out.push({ type: 'gap', nights: free, from: prev.check_out, to: s.check_in });
    }
    into.forEach((leg) => { leg.when = leg.kind === 'flight' ? leg.date : s.check_in; out.push({ type: 'leg', leg }); });
    if (!prev || prev.country !== s.country) out.push({ type: 'country', name: s.country });
    out.push({ type: 'stop', stop: s });
  });
  for (const leg of left) {                         // legs that don't join two stops: slot them in by date
    leg.when = leg.date;
    let at = out.length;
    while (at > 0 && dateOf(out[at - 1]) > leg.date) at--;
    out.splice(at, 0, { type: 'leg', leg });
  }
  return out;
}
const dateOf = (x) => (x.type === 'stop' ? x.stop.check_in : x.type === 'leg' ? x.leg.when : x.type === 'gap' ? x.from : '9999');
