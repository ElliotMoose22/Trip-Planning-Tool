// The globe. Drawn only when something changes; the little plane flies on its own light layer above it.
import { COUNTRY, FONT, LINE, REEL, day, money, plural, reduceMotion } from './data.js';

export const GLOBE_MAX = 14;
const RAD = Math.PI / 180, DPR = () => Math.min(2, window.devicePixelRatio || 1);

// Shared by the globe and the flat street map: overlapping reels become one bubble.
export function cluster(pts, dist) {
  const groups = [];
  for (const q of pts) {
    const g = groups.find((c) => Math.hypot(c.x - q.x, c.y - q.y) < dist);
    if (!g) { groups.push({ x: q.x, y: q.y, items: [q] }); continue; }
    g.items.push(q); const n = g.items.length; g.x += (q.x - g.x) / n; g.y += (q.y - g.y) / n;
  }
  return groups;
}
export function bubble(ctx, g, rad) {
  const n = g.items.length; let a0 = -Math.PI / 2;
  for (const [c, k] of d3.rollup(g.items, (v) => v.length, (q) => q.R.colour)) {
    const a1 = a0 + 2 * Math.PI * k / n; ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.arc(g.x, g.y, rad, a0, a1); ctx.closePath(); ctx.fillStyle = REEL[c] || REEL.Red; ctx.fill(); a0 = a1; }
  ctx.beginPath(); ctx.arc(g.x, g.y, rad - 3.5, 0, 2 * Math.PI); ctx.fillStyle = '#0b2230'; ctx.fill();
  ctx.font = `600 12px ${FONT}`; ctx.fillStyle = '#eef5f6'; ctx.textAlign = 'center'; ctx.fillText(n, g.x, g.y + 0.5); ctx.textAlign = 'left';
}
// A count bubble sitting on a city pin hides both: slide it off to the side it's already on (or up and left).
export function nudge(g, pin, gap) {
  const dx = g.x - pin.x, dy = g.y - pin.y, d = Math.hypot(dx, dy); if (d >= gap) return;
  const [ux, uy] = d > 3 ? [dx / d, dy / d] : [-0.7, -0.7]; g.x = pin.x + ux * gap; g.y = pin.y + uy * gap;
}
export function reelDot(ctx, x, y, R, on) {
  const r = on ? 7 : 5;
  if (on) { ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 2 * Math.PI); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = REEL[R.colour] || REEL.Red; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#071a26'; ctx.stroke();
}
// Remembers where labels went so the next one doesn't land on top.
export function labeller(ctx) {
  const boxes = [];
  return {
    block: (x, y, w, hh) => boxes.push([x, y - hh / 2, x + w, y + hh / 2]),
    put(text, spots, { force = false, h = 18, color = '#eef5f6' } = {}) {
      const w = ctx.measureText(text).width, at = ([x, y, left]) => [left ? x - w : x, y];
      const free = ([x, y]) => !boxes.some((b) => x - 4 < b[2] && x + w + 4 > b[0] && y - h / 2 < b[3] && y + h / 2 > b[1]);
      const spot = spots.map(at).find(free) || (force ? at(spots[0]) : null); if (!spot) return;
      const [x, y] = spot; boxes.push([x - 4, y - h / 2, x + w + 4, y + h / 2]);
      ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(6,22,33,.85)'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
    },
  };
}

export function createGlobe(D, S, act) {
  const el = document.getElementById('globe'), base = document.createElement('canvas'), fly = document.createElement('canvas'), tip = document.createElement('div');
  fly.className = 'fly'; tip.className = 'tip'; tip.hidden = true; el.append(base, fly, tip);
  const ctx = base.getContext('2d'), fx = fly.getContext('2d');
  const G = { rot: [-112, -14, 0], k: 1, w: 0, h: 0, hover: null, hits: [], cover: false };

  // ---- shapes, worked out once ----
  const land = D.world.features.filter((f) => f.geometry).map((f) => {
    if (d3.geoArea(f) <= 2 * Math.PI) return f;                 // rings wound the wrong way cover the whole globe: flip them
    const flip = (rings) => rings.map((r) => r.slice().reverse()), g = f.geometry;
    return { ...f, geometry: { ...g, coordinates: g.type === 'Polygon' ? flip(g.coordinates) : g.coordinates.map(flip) } };
  });
  const tint = (f) => COUNTRY[f.properties.name];
  const visited = land.filter((f) => tint(f) && D.stops.some((s) => s.country === f.properties.name));
  const plain = { type: 'FeatureCollection', features: land.filter((f) => !visited.includes(f)) };
  const grid = d3.geoGraticule10();
  const rings = D.pins.filter((p) => p.nights).map((p) => d3.geoCircle().center([p.lon, p.lat]).radius(D.daytripKm / 111.2).precision(6)());
  const arc = (r) => {
    const a = [r.a[1], r.a[0]], b = [r.b[1], r.b[0]], ip = d3.geoInterpolate(a, b), ang = d3.geoDistance(a, b);
    const lift = r.kind === 'ground' ? 0 : 0.05 + 0.36 * ang / Math.PI, n = Math.max(24, Math.round(ang * 90));
    return d3.range(n + 1).map((i) => { const [lon, lat] = ip(i / n); return [lon, lat, lift * Math.sin(Math.PI * i / n)]; });
  };
  const lines = [...D.legs, ...D.alts].map((r) => ({ row: r, pts: arc(r), scr: [] }));
  const altOn = (r) => r.kind !== 'alt' || r.for_leg === S.leg;  // "fly instead" routes show only with their leg

  let turn = null;
  const screen = (lon, lat, up = 0) => {
    const [l, p] = turn([lon, lat]), cp = Math.cos(p * RAD), x = cp * Math.sin(l * RAD), y = Math.sin(p * RAD), z = cp * Math.cos(l * RAD), R = G.R * (1 + up);
    return { x: G.cx + R * x, y: G.cy - R * y, z, vis: z > 0 || Math.hypot(x, y) * (1 + up) > 1 };
  };
  const trace = (c, pts) => { c.beginPath(); let pen = false; for (const s of pts) { if (s.vis) { pen ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); pen = true; } else pen = false; } };

  // ---- drawing ----
  let queued = false;
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } };
  function size() {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    G.w = w; G.h = h;
    for (const [c, x] of [[base, ctx], [fly, fx]]) { c.width = w * DPR(); c.height = h * DPR(); c.style.width = w + 'px'; c.style.height = h + 'px'; x.setTransform(DPR(), 0, 0, DPR(), 0, 0); }
    paint();
  }
  function paint() {
    const { w, h } = G; if (!w || G.cover) return;
    G.cx = w / 2; G.cy = h / 2 + (w > 600 ? 10 : 0); G.R = Math.min(w, h) * 0.44 * G.k; turn = d3.geoRotation(G.rot);
    const path = d3.geoPath(d3.geoOrthographic().rotate(G.rot).translate([G.cx, G.cy]).scale(G.R).clipAngle(90).precision(0.6), ctx);
    const shape = (f) => { ctx.beginPath(); path(f); };
    ctx.clearRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(G.cx, G.cy, G.R * 0.96, G.cx, G.cy, G.R * 1.16);
    glow.addColorStop(0, 'rgba(90,180,205,.34)'); glow.addColorStop(1, 'rgba(90,180,205,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(G.cx, G.cy, G.R * 1.16, 0, 2 * Math.PI); ctx.fill();
    const sea = ctx.createRadialGradient(G.cx - G.R * 0.3, G.cy - G.R * 0.4, G.R * 0.1, G.cx, G.cy, G.R);
    sea.addColorStop(0, '#12445a'); sea.addColorStop(0.65, '#0c2f41'); sea.addColorStop(1, '#092231');
    ctx.fillStyle = sea; ctx.beginPath(); ctx.arc(G.cx, G.cy, G.R, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(160,210,225,.07)'; ctx.lineWidth = 0.7; shape(grid); ctx.stroke();
    ctx.lineJoin = 'round';
    shape(plain); ctx.fillStyle = '#234a5a'; ctx.fill(); ctx.strokeStyle = 'rgba(9,34,49,.9)'; ctx.lineWidth = 0.8; ctx.stroke();
    for (const f of visited) { shape(f); ctx.fillStyle = tint(f); ctx.globalAlpha = 0.72; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = tint(f); ctx.lineWidth = 1; ctx.stroke(); }

    const withReels = S.tab === 'reels' || S.reel || G.k > 3;
    if (withReels) {                                               // how far a day trip reaches from each stop
      ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(238,245,246,.5)'; ctx.fillStyle = 'rgba(238,245,246,.06)';
      for (const r of rings) { shape(r); ctx.fill(); ctx.stroke(); }
      ctx.setLineDash([]);
    }

    const rank = (L) => (L.row.id === S.leg ? 2 : L.row.id === G.hover ? 1 : 0);
    for (const L of lines.filter((q) => altOn(q.row)).sort((a, b) => rank(a) - rank(b))) {
      const r = L.row, on = r.id === S.leg, hot = on || r.id === G.hover;
      L.scr = L.pts.map(([lon, lat, up]) => screen(lon, lat, up));
      if (r.kind !== 'ground') { trace(ctx, L.pts.map(([lon, lat]) => { const s = screen(lon, lat); s.vis = s.z > 0; return s; })); ctx.strokeStyle = 'rgba(3,14,22,.4)'; ctx.lineWidth = 2.5; ctx.stroke(); }
      trace(ctx, L.scr); ctx.lineCap = 'round';
      ctx.strokeStyle = r.booked ? LINE.booked : LINE[r.kind];
      if (hot) { ctx.globalAlpha = 0.3; ctx.lineWidth = 11; ctx.stroke(); ctx.globalAlpha = 1; }
      ctx.setLineDash(r.kind === 'ground' ? [0.5, 6] : r.kind === 'alt' ? [7, 7] : []);
      ctx.globalAlpha = S.leg && !hot ? 0.45 : 1; ctx.lineWidth = r.kind === 'ground' ? 3.4 : on ? 3.6 : 2.4; ctx.stroke(); ctx.globalAlpha = 1; ctx.setLineDash([]);
    }

    // pins first (so labels can avoid them all), then reels, then names
    ctx.textBaseline = 'middle'; G.hits = [];
    const labels = labeller(ctx), pins = D.pins.map((p) => ({ p, ...screen(p.lon, p.lat) })).filter((q) => q.z > 0.05);
    let groups = [];
    if (withReels) {
      groups = cluster(act.reels().map((R) => ({ R, ...screen(R.lon, R.lat) })).filter((q) => q.z > 0.05), 18);
      for (const g of groups) {
        const many = g.items.length > 1, rad = many ? 11 + Math.min(7, g.items.length / 2) : 7;
        for (let pass = 0; many && pass < 2; pass++) for (const q of pins) nudge(g, q, rad + 8);
        if (many) bubble(ctx, g, rad); else reelDot(ctx, g.x, g.y, g.items[0].R, S.reel === g.items[0].R);
        G.hits.push({ x: g.x, y: g.y, r: rad + 3, ...(many ? { group: g } : { reel: g.items[0].R }) }); labels.block(g.x - rad, g.y, rad * 2, rad * 2);
      }
    }
    for (const q of pins) {
      ctx.beginPath(); ctx.arc(q.x, q.y, q.p.nights ? 5.5 : 4, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#071a26'; ctx.stroke();
      labels.block(q.x - 6, q.y, 12, 12);
    }
    ctx.font = `600 14px ${FONT}`;
    for (const q of pins.sort((a, b) => b.p.nights - a.p.nights)) labels.put(q.p.name,
      [[q.x + 11, q.y], [q.x - 11, q.y, 1], [q.x + 9, q.y + 16], [q.x - 9, q.y + 16, 1], [q.x + 9, q.y - 16], [q.x - 9, q.y - 16, 1], [q.x + 24, q.y], [q.x - 24, q.y, 1]], { force: !!q.p.nights });
    if (withReels && G.k > 4) { ctx.font = `400 12px ${FONT}`; for (const g of groups) if (g.items.length === 1) labels.put(g.items[0].R.name, [[g.x + 11, g.y], [g.x - 11, g.y, 1], [g.x + 9, g.y + 14]]); }
    if (!P.on) drawPlane();
  }

  // ---- the plane: idles along the route, or leads the way when you press Play ----
  const journey = D.timeline.filter((x) => x.type === 'leg').map((x) => lines.find((L) => L.row === x.leg));
  const P = { on: false, leg: 0, t: 0, raf: 0, last: 0 };
  function drawPlane() {
    fx.clearRect(0, 0, G.w, G.h);
    const L = journey[P.leg]; if (!L || G.cover || (reduceMotion && !P.on) || L.scr.length < 2) return;
    const f = Math.min(0.9999, d3.easeSinInOut(P.t)) * (L.scr.length - 1), i = Math.floor(f), a = L.scr[i], b = L.scr[i + 1];
    if (!a.vis || !b.vis) return;
    const x = a.x + (b.x - a.x) * (f - i), y = a.y + (b.y - a.y) * (f - i), sz = P.on ? 1.35 : 0.95;
    fx.save(); fx.translate(x, y); fx.rotate(Math.atan2(b.y - a.y, b.x - a.x)); fx.scale(sz, sz);
    fx.lineWidth = 3; fx.strokeStyle = '#071a26'; fx.fillStyle = '#fff'; fx.lineJoin = 'round';
    if (L.row.kind === 'ground') { fx.beginPath(); fx.roundRect(-9, -4.5, 18, 9, 3); fx.stroke(); fx.fill(); fx.fillStyle = '#071a26'; for (const dx of [-5, 0, 5]) fx.fillRect(dx - 1.3, -2, 2.6, 4); }
    else { fx.beginPath(); for (const [px, py] of [[13, 0], [9, -1.8], [3, -2], [-4, -11], [-7, -11], [-3.5, -2], [-9, -1.7], [-12, -5], [-14, -5], [-12, 0], [-14, 5], [-12, 5], [-9, 1.7], [-3.5, 2], [-7, 11], [-4, 11], [3, 2], [9, 1.8]]) fx.lineTo(px, py); fx.closePath(); fx.stroke(); fx.fill(); }
    fx.restore();
  }
  const seconds = (L) => (P.on ? 1.9 : 3.4) + Math.min(1.6, L.row.km / 5000);
  let seen = true;
  const idleOk = () => !reduceMotion && seen && !document.hidden && !G.cover && !S.leg && !S.reel;
  function tick(now) {
    P.raf = 0; if (!P.on && !idleOk()) { fx.clearRect(0, 0, G.w, G.h); return; }
    if (!P.on && now - P.last < 30) { P.raf = requestAnimationFrame(tick); return; }      // 30 frames a second is plenty for one plane
    const L = journey[P.leg], dt = Math.min(0.1, (now - (P.last || now)) / 1000); P.last = now;
    P.t += dt / seconds(L);
    if (P.on) follow(L, dt);
    if (P.t >= (P.on ? 1.3 : 1.15)) {                               // a short pause at each stop
      P.t = 0; P.leg++;
      if (P.leg >= journey.length) { P.leg = 0; if (P.on) { stop(); fit(); return; } }
      if (P.on) caption();
    }
    if (P.on) paint();
    drawPlane(); P.raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (!P.raf && journey.length) { P.last = 0; P.raf = requestAnimationFrame(tick); } };
  function follow(L, dt) {
    const [lon, lat] = L.pts[Math.round(d3.easeSinInOut(Math.min(1, P.t)) * (L.pts.length - 1))], e = 1 - Math.exp(-dt * 3.2);
    const k = L.row.km > 6000 ? 1.2 : L.row.km > 2500 ? 2 : L.row.km > 900 ? 3 : 4.2;
    const turnBy = ((-lon - G.rot[0] + 540) % 360 + 360) % 360 - 180;
    G.rot = [G.rot[0] + turnBy * e, G.rot[1] + (-lat - G.rot[1]) * e, 0]; G.k += (k - G.k) * e;
  }
  const cap = document.getElementById('caption'), playBtn = document.getElementById('play');
  function caption() {
    const l = journey[P.leg].row, to = D.stops.find((s) => s.name === l.to && s.check_in >= l.when) || D.stops.find((s) => s.name === l.to);
    const sub = document.createElement('small'); sub.textContent = `${day(l.when)}${to ? `, then ${plural(to.nights, 'night')}` : ''}`;
    cap.replaceChildren(`${l.from} to ${l.to}`, sub); cap.hidden = false;
  }
  function play() {
    if (P.on) return stop();
    act.clear(); cancelAnimationFrame(P.raf); P.raf = 0; flight++; Object.assign(P, { on: true, leg: 0, t: 0 }); playBtn.textContent = 'Stop'; caption(); wake();
  }
  function stop() {
    if (!P.on) return;
    P.on = false; cap.hidden = true; playBtn.textContent = 'Play the trip'; sync(); redraw(); wake();
  }

  // ---- moving around ----
  let flight = 0;
  const clampK = (k) => Math.max(0.8, Math.min(GLOBE_MAX, k));
  const dive = () => { if (G.k >= GLOBE_MAX * 0.98) act.city(-G.rot[0], -G.rot[1], 8, ''); };

  // Fingers and mouse: whatever you grab stays under your finger, and it stops where you let go.
  // Pinching zooms around the point between your fingers instead of sliding the globe sideways.
  const downs = new Map(); let grip = null, moved = 0, touch = false;
  const gripNow = () => { const p = [...downs.values()], n = p.length; if (!n) return null;
    return { n, x: d3.mean(p, (q) => q[0]), y: d3.mean(p, (q) => q[1]), d: n > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0 }; };
  function drag(from, to) {
    const k0 = G.k; if (from.d > 0 && to.d > 0) G.k = clampK(k0 * to.d / from.d);
    const z = G.k / k0, R = Math.min(G.w, G.h) * 0.44 * G.k;
    const dx = to.x - G.cx - (from.x - G.cx) * z, dy = to.y - G.cy - (from.y - G.cy) * z;     // how far the grabbed spot is from the fingers
    const lat = Math.max(-85, Math.min(85, G.rot[1] - dy / R / RAD));
    G.rot = [G.rot[0] + dx / R / RAD / Math.max(0.35, Math.cos(lat * RAD)), lat, 0];
  }
  base.addEventListener('pointerdown', (e) => {
    if (e.button || G.cover) return;
    if (!downs.size) moved = 0;
    touch = e.pointerType !== 'mouse'; downs.set(e.pointerId, local(e)); base.setPointerCapture(e.pointerId);
    flight++; stop(); tip.hidden = true; base.classList.add('dragging'); grip = gripNow();
  });
  base.addEventListener('pointermove', (e) => {
    if (!downs.has(e.pointerId) || G.cover) return;
    downs.set(e.pointerId, local(e)); const now = gripNow();
    moved += Math.hypot(now.x - grip.x, now.y - grip.y) + Math.abs(now.d - grip.d);
    if (moved < (touch ? 8 : 4)) { grip = now; return; }              // a tap that wobbles is still a tap
    drag(grip, now); grip = now; redraw(); if (now.n > 1) dive();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) base.addEventListener(type, (e) => {
    if (!downs.delete(e.pointerId)) return;
    grip = gripNow();                                                 // lifting one of two fingers must not make the globe jump
    if (!downs.size) { base.classList.remove('dragging'); sync(); }
  });

  const zoom = d3.zoom().scaleExtent([0.8, GLOBE_MAX]).filter((e) => e.type === 'wheel')
    .on('start', (e) => { if (e.sourceEvent) { flight++; stop(); } })
    .on('zoom', (e) => { G.k = e.transform.k; redraw(); if (e.sourceEvent) dive(); });
  const sel = d3.select(base).call(zoom).on('dblclick.zoom', null);
  const sync = () => { base.__zoom = d3.zoomIdentity.scale(clampK(G.k)); };
  function flyTo(lon, lat, k = G.k, ms = 900) {
    const id = ++flight, from = G.rot.slice(), k0 = G.k, turnBy = ((-lon - from[0] + 540) % 360 + 360) % 360 - 180, to = [from[0] + turnBy, -lat, 0];
    if (reduceMotion || !ms) { G.rot = to; G.k = k; sync(); redraw(); return; }
    const ip = d3.interpolate(from, to), t0 = performance.now();
    const step = (now) => { if (id !== flight) return; const e = d3.easeCubicInOut(Math.min(1, (now - t0) / ms)); G.rot = ip(e); G.k = k0 * (k / k0) ** e; paint(); if (e < 1) requestAnimationFrame(step); else sync(); };
    requestAnimationFrame(step);
  }
  function frame(pts, ms) {
    const c = d3.geoCentroid({ type: 'MultiPoint', coordinates: pts }), spread = d3.max(pts, (p) => d3.geoDistance(p, c));
    flyTo(c[0], c[1], Math.max(1, Math.min(6, 0.78 / Math.sin(Math.min(1.4, spread + 0.06)))), ms);
  }
  const fit = (ms) => frame(D.stops.map((s) => [s.lon, s.lat]), ms);
  const by = (f) => { flight++; stop(); sel.transition().duration(reduceMotion ? 0 : 220).call(zoom.scaleBy, f); };

  // ---- pointing ----
  function at(mx, my, slack = 0) {
    const near = (list, d0) => list.map((q) => ({ q, d: Math.hypot(q.x - mx, q.y - my) })).filter((q) => q.d < (q.q.r || d0) + slack).sort((a, b) => a.d - b.d)[0]?.q;
    const r = near(G.hits, 12); if (r) return r;
    const p = near(D.pins.map((q) => ({ pin: q, ...screen(q.lon, q.lat) })).filter((q) => q.z > 0), 14); if (p) return p;
    let best = null, bd = 12 + slack;
    for (const L of lines) if (altOn(L.row)) for (let i = 1; i < L.scr.length; i++) {
      const a = L.scr[i - 1], b = L.scr[i]; if (!a.vis || !b.vis) continue;
      const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((mx - a.x) * dx + (my - a.y) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a.x + t * dx - mx, a.y + t * dy - my);
      if (d < bd) { bd = d; best = { leg: L.row }; }
    }
    return best;
  }
  const local = (e) => { const r = base.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hover = (id) => { if (G.hover !== id) { G.hover = id; redraw(); } };
  base.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType === 'touch' || !turn) { tip.hidden = true; return; }
    const [x, y] = local(e), hit = at(x, y); hover(hit?.leg?.id ?? null); base.classList.toggle('over', !!hit); tip.hidden = !hit; if (!hit) return;
    const em = document.createElement('em'), l = hit.leg;
    const [t, s] = hit.group ? [plural(hit.group.items.length, 'spot'), 'Open the street map'] : hit.reel ? [hit.reel.name, `${hit.reel.rating ? hit.reel.rating + '/10' : 'Not rated'} from ${hit.reel.sender || 'us'}`]
      : l ? [`${l.from} to ${l.to}`, l.kind === 'alt' ? 'Fly this instead' : [day(l.when), l.kind === 'ground' ? `about ${plural(Math.round(l.hours), 'hr')}` : money(l.cost) || 'no price yet'].join(', ')]
      : [hit.pin.name, hit.pin.nights ? plural(hit.pin.nights, 'night') : 'Passing through'];
    em.textContent = s; tip.replaceChildren(t, em); tip.style.left = Math.max(80, Math.min(G.w - 80, x)) + 'px'; tip.style.top = Math.max(64, y) + 'px';
  });
  base.addEventListener('pointerleave', () => { tip.hidden = true; hover(null); });
  base.addEventListener('click', (e) => {
    if (moved >= (touch ? 8 : 4)) return; const hit = at(...local(e), touch ? 10 : 0); if (!hit) return; tip.hidden = true;
    if (hit.group) { const c = d3.geoCentroid({ type: 'MultiPoint', coordinates: hit.group.items.map((q) => [q.R.lon, q.R.lat]) }); act.city(c[0], c[1], 11, ''); }
    else if (hit.reel) act.reel(hit.reel);
    else if (hit.leg) act.leg(hit.leg.kind === 'alt' ? hit.leg.for_leg : hit.leg.id, true);
    else act.city(hit.pin.lon, hit.pin.lat, 10, hit.pin.name);
  });

  playBtn.onclick = play;
  document.getElementById('fit').onclick = () => { stop(); act.clear(); fit(); };
  document.getElementById('zin').onclick = () => by(1.6); document.getElementById('zout').onclick = () => by(1 / 1.6);
  document.addEventListener('visibilitychange', wake);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }).observe(el);
  new ResizeObserver(size).observe(el);
  size(); fit(0); wake();
  document.fonts?.load(`600 14px ${FONT}`).then(redraw);

  return { redraw, flyTo, fit, stop, wake, frameLeg: (l) => frame([[l.a[1], l.a[0]], [l.b[1], l.b[0]]]), k: () => G.k,
           cover: (on) => { G.cover = on; downs.clear(); grip = null; base.classList.remove('dragging'); if (on) { stop(); fx.clearRect(0, 0, G.w, G.h); } else { redraw(); wake(); } } };
}
