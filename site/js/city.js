// Street level: clouds close over the globe, then a 3D map (MapLibre + OpenFreeMap dark) opens underneath.
// If 3D can't load (old browser, no WebGL, offline) a flat dark street map is used instead.
import { FONT, LINE, REEL, plural, reduceMotion } from './data.js';
import { GLOBE_MAX, bubble, cluster, labeller, nudge, reelDot } from './globe.js';

const $ = (id) => document.getElementById(id);
const LIB = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl', STYLE = 'https://tiles.openfreemap.org/styles/dark';
const touch = matchMedia('(pointer: coarse)').matches, TURN = touch ? 0 : -15;     // north up on phones
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const Clouds = (() => {
  const el = $('clouds'); let busy = false;
  const puffs = () => { for (let i = 0; i < 14; i++) {
    const p = document.createElement('div'), ang = Math.random() * 2 * Math.PI, size = 42 + Math.random() * 46, x = 50 + Math.cos(ang) * (8 + Math.random() * 38), y = 50 + Math.sin(ang) * (8 + Math.random() * 34);
    p.className = 'puff';
    p.style.cssText = `width:${size}%;height:${size * 0.75}%;left:${x - size / 2}%;top:${y - size * 0.375}%;--fx:${Math.cos(ang) * 70}%;--fy:${Math.sin(ang) * 70}%;` +
      `--tx:${Math.cos(ang + 0.6) * 90}%;--ty:${Math.sin(ang + 0.6) * 90}%;--d:${(Math.random() * 0.14).toFixed(2)}s`;
    el.appendChild(p);
  } };
  async function swap(fn) {
    if (busy) return fn();
    busy = true;
    if (!reduceMotion && el.childElementCount < 2) puffs();
    try {
      el.classList.remove('clear'); el.classList.add('show'); void el.offsetWidth; el.classList.add('cover');
      await wait(reduceMotion ? 20 : 480); fn();
      await wait(reduceMotion ? 20 : 160); el.classList.add('clear'); el.classList.remove('cover');
      await wait(reduceMotion ? 20 : 700);
    } finally { el.classList.remove('show', 'clear', 'cover'); busy = false; }
  }
  return { swap, busy: () => busy };
})();

export function createCity(D, S, act, globe) {
  const box = $('city'), cv = document.createElement('canvas'), cx = cv.getContext('2d'), tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; box.prepend(cv); box.append(tip);
  const F = { open: false, t: d3.zoomIdentity, w: 0, h: 0, hits: [] }, tiles = new Map(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const ringOf = (p, precision) => d3.geoCircle().center([p.lon, p.lat]).radius(D.daytripKm / 111.2).precision(precision)();
  const sleeps = D.pins.filter((p) => p.nights), rings = sleeps.map((p) => ringOf(p, 2));
  const count = (n) => { $('c-count').textContent = n ? `${plural(n, 'reel spot')} in view` : 'No reels here yet'; };

  // ---- flat street map ----
  const unit = d3.geoMercator().scale(1 / (2 * Math.PI)).translate([0, 0]);
  const proj = () => d3.geoMercator().scale(F.t.k / (2 * Math.PI)).translate([F.t.x, F.t.y]);
  const zoomOf = (k) => Math.log2(k / 256);
  let queued = false;
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } };
  const tile = (z, x, y) => {
    const n = 2 ** z, xx = ((x % n) + n) % n, key = `${z}/${xx}/${y}`; let im = tiles.get(key);
    if (!im) { im = new Image(); im.onload = redraw; im.onerror = () => { im.bad = true; };
      im.src = `https://tile.openstreetmap.org/${key}.png`;
      tiles.set(key, im); if (tiles.size > 400) tiles.delete(tiles.keys().next().value); }
    return im;
  };
  const zb = d3.zoom().scaleExtent([256 * 2 ** 3, 256 * 2 ** 18])
    .on('start', () => cv.classList.add('dragging')).on('end', () => cv.classList.remove('dragging'))
    .on('zoom', (e) => { F.t = e.transform; redraw(); if (e.sourceEvent && zoomOf(F.t.k) < 4.2) close(); });
  d3.select(cv).call(zb).on('dblclick.zoom', null);
  const goto = (lon, lat, z, animate) => {
    const p = unit([lon, lat]), t = d3.zoomIdentity.translate(F.w / 2, F.h / 2).scale(256 * 2 ** z).translate(-p[0], -p[1]);
    (animate && !reduceMotion ? d3.select(cv).transition().duration(500) : d3.select(cv)).call(zb.transform, t);
  };
  function size() {
    F.w = box.clientWidth; F.h = box.clientHeight; cv.width = F.w * dpr; cv.height = F.h * dpr; cv.style.width = F.w + 'px'; cv.style.height = F.h + 'px'; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function streets() {
    const { w, h, t } = F, z = Math.max(0, Math.min(19, Math.round(zoomOf(t.k)))), ts = t.k / 2 ** z, ox = t.x - t.k / 2, oy = t.y - t.k / 2;
    cx.fillStyle = '#e6e6e6'; cx.fillRect(0, 0, w, h);
    for (let y = Math.max(0, Math.floor(-oy / ts)); y <= Math.min(2 ** z - 1, Math.floor((h - oy) / ts)); y++)
      for (let x = Math.floor(-ox / ts); x <= Math.floor((w - ox) / ts); x++) { const im = tile(z, x, y); if (im.complete && !im.bad && im.naturalWidth) cx.drawImage(im, ox + x * ts, oy + y * ts, ts + 0.5, ts + 0.5); }
    // OpenStreetMap's tiles are light: drop the colour, invert, then tint to the night-sea palette
    for (const [mode, colour] of [['saturation', '#808080'], ['difference', '#ffffff'], ['multiply', '#7fa9bb'], ['screen', '#0b2230']]) { cx.globalCompositeOperation = mode; cx.fillStyle = colour; cx.fillRect(0, 0, w, h); }
    cx.globalCompositeOperation = 'source-over';
  }
  function paint() {
    if (!F.open || M.active()) return;
    const { w, h, t } = F, at = proj(), path = d3.geoPath(at, cx);
    cx.fillStyle = '#0b111c'; cx.fillRect(0, 0, w, h);
    if (M.failed()) streets();                                    // while 3D is still loading, just the pins
    cx.setLineDash([5, 5]); cx.lineWidth = 1.5; cx.strokeStyle = 'rgba(238,245,246,.45)';
    for (const r of rings) { cx.beginPath(); path(r); cx.stroke(); }
    for (const l of D.legs) { cx.beginPath(); path({ type: 'LineString', coordinates: [[l.a[1], l.a[0]], [l.b[1], l.b[0]]] }); cx.setLineDash(l.kind === 'ground' ? [2, 5] : []); cx.lineWidth = 2; cx.strokeStyle = l.booked ? LINE.booked : LINE[l.kind]; cx.stroke(); }
    cx.setLineDash([]); cx.textBaseline = 'middle';
    const labels = labeller(cx), inView = (q, m) => q.x > -m && q.y > -m && q.x < w + m && q.y < h + m, xy = (lon, lat) => { const [x, y] = at([lon, lat]); return { x, y }; };
    const spots = act.reels().map((R) => ({ R, ...xy(R.lon, R.lat) })).filter((q) => inView(q, 0)); F.hits = []; const singles = [];
    for (const g of cluster(spots, 26)) {
      if (g.items.length > 1 && zoomOf(t.k) < 17) { const rad = 13 + Math.min(9, g.items.length); for (const p of D.pins) nudge(g, xy(p.lon, p.lat), rad + 9); bubble(cx, g, rad); F.hits.push({ x: g.x, y: g.y, r: rad, group: g }); labels.block(g.x - rad, g.y, rad * 2, rad * 2); }
      else singles.push(...g.items);
    }
    for (const q of singles) { reelDot(cx, q.x, q.y, q.R, S.reel === q.R); F.hits.push({ x: q.x, y: q.y, r: 13, reel: q.R }); labels.block(q.x - 7, q.y, 14, 14); }
    cx.font = `600 14px ${FONT}`;
    for (const p of D.pins) { const q = xy(p.lon, p.lat); if (!inView(q, 50)) continue; cx.beginPath(); cx.arc(q.x, q.y, 6, 0, 2 * Math.PI); cx.fillStyle = '#fff'; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = '#071a26'; cx.stroke(); labels.put(p.name, [[q.x + 11, q.y], [q.x - 11, q.y, 1]], { force: true }); }
    cx.font = `400 13px ${FONT}`;
    for (const q of singles) labels.put((q.R.approx ? '≈ ' : '') + q.R.name, [[q.x + 17, q.y], [q.x - 17, q.y, 1], [q.x + 11, q.y + 16], [q.x + 11, q.y - 16]]);
    count(spots.length);
  }
  const hitAt = (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; return { x, y, hit: F.hits.filter((q) => Math.hypot(q.x - x, q.y - y) <= q.r).pop() }; };
  cv.addEventListener('pointermove', (e) => {
    const { x, y, hit } = hitAt(e); cv.classList.toggle('over', !!hit); tip.hidden = !hit || e.pointerType === 'touch'; if (tip.hidden) return;
    tip.textContent = hit.reel ? hit.reel.name : plural(hit.group.items.length, 'spot'); tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
  cv.addEventListener('pointerleave', () => { tip.hidden = true; });
  cv.addEventListener('click', (e) => { const { hit } = hitAt(e); if (!hit) return; if (hit.reel) act.reel(hit.reel); else goto(...proj().invert([hit.x, hit.y]), Math.min(18, zoomOf(F.t.k) + 2), true); });

  // ---- 3D street map ----
  const M = (() => {
    const el = $('m3d'), tilt = $('c-tilt'); let map = null, ready = false, failed = false, loading = null, pending = null;
    const load = () => loading || (loading = new Promise((ok, no) => {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: LIB + '.css' }), Object.assign(document.createElement('script'), { src: LIB + '.js', onload: ok, onerror: no }));
      setTimeout(() => no(new Error('timeout')), 12000);
    }));
    const point = (lon, lat, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lon, lat] } });
    const fc = (features) => ({ type: 'FeatureCollection', features });
    const reelsFC = () => fc(act.reels().map((r) => point(r.lon, r.lat, { id: r.id, place: (r.approx ? '≈ ' : '') + r.name, colour: REEL[r.colour] || REEL.Red, approx: !!r.approx, sel: S.reel === r ? 1 : 0 })));
    const giveUp = (why) => { if (failed) return; failed = true; ready = false; box.classList.remove('three'); tilt.hidden = true; redraw(); console.warn('3D map unavailable, using the flat street map:', why); };

    async function build(lon, lat, z) {
      await load();
      const probe = document.createElement('canvas'); if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('no WebGL');
      const style = await fetch(STYLE).then((r) => r.json());
      // keep it calm: no POI icons or house numbers; flat buildings are replaced by 3D ones
      style.layers = style.layers.filter((l) => !/poi|housenum|aeroway|transit|rail_station|mountain_peak/i.test(l.id) && !(l['source-layer'] === 'building' && l.type === 'fill'));
      const font = style.layers.find((l) => l.type === 'symbol' && Array.isArray(l.layout?.['text-font']))?.layout['text-font'] || ['Noto Sans Regular'];
      const vec = Object.keys(style.sources).find((k) => style.sources[k].type === 'vector'), firstLabel = style.layers.find((l) => l.type === 'symbol')?.id;
      const holder = document.createElement('div'); holder.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'; el.append(holder);   // MapLibre makes its container position:relative
      let tileOk = false, errs = 0;
      map = new maplibregl.Map({ container: holder, style, center: [lon, lat], zoom: z, pitch: 55, bearing: TURN, maxPitch: 70, minZoom: 3, attributionControl: { compact: true },
        ...(touch ? { dragPan: { deceleration: 5000, maxSpeed: 700 } } : {}) });       // a short glide on phones, not a long slide
      if (touch) map.touchZoomRotate?.disableRotation();                                  // a pinch only zooms: no accidental twisting
      map.on('data', (e) => { if (e.dataType === 'source' && e.tile) tileOk = true; });
      map.on('error', (e) => { if (!tileOk && ++errs >= 3) giveUp(e?.error?.message); });
      map.on('webglcontextlost', () => giveUp('graphics context lost'));
      setTimeout(() => { if (!tileOk) giveUp('no map tiles after 10 s'); }, 10000);
      map.on('load', () => {
        if (failed) return;
        const src = (id, data, more) => map.addSource(id, { type: 'geojson', data, ...more }), add = (id, type, source, paint, more = {}) => map.addLayer({ id, type, source, paint, ...more });
        const ink = { 'text-color': '#eef5f6', 'text-halo-color': '#071a26', 'text-halo-width': 2 }, single = ['!', ['has', 'point_count']];
        map.addLayer({ id: 'b3d', type: 'fill-extrusion', source: vec, 'source-layer': 'building', minzoom: 13, paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#1d3442', 60, '#2a4a5b', 200, '#3d6578'],
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, ['coalesce', ['get', 'render_height'], 8]],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.88 } }, firstLabel);
        src('rings', fc(rings.map((geometry) => ({ type: 'Feature', properties: {}, geometry }))));
        add('rings-line', 'line', 'rings', { 'line-color': '#eef5f6', 'line-opacity': 0.45, 'line-width': 1.5, 'line-dasharray': [3, 3] });
        src('route', fc(D.legs.map((l) => ({ type: 'Feature', properties: { c: l.booked ? LINE.booked : LINE[l.kind] }, geometry: { type: 'LineString', coordinates: [[l.a[1], l.a[0]], [l.b[1], l.b[0]]] } }))));
        add('route', 'line', 'route', { 'line-color': ['get', 'c'], 'line-width': 2.5, 'line-opacity': 0.85 });
        src('stops', fc(D.pins.map((p) => point(p.lon, p.lat, { name: p.name }))));
        add('stops', 'circle', 'stops', { 'circle-radius': 7, 'circle-color': '#ffffff', 'circle-stroke-color': '#071a26', 'circle-stroke-width': 2 });
        add('stops-label', 'symbol', 'stops', ink, { layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 15, 'text-offset': [0, -1.3], 'text-anchor': 'bottom' } });
        src('reels', reelsFC(), { cluster: true, clusterRadius: 38, clusterMaxZoom: 16 });
        add('clusters', 'circle', 'reels', { 'circle-color': '#0b2230', 'circle-stroke-color': '#5fd39a', 'circle-stroke-width': 3, 'circle-radius': ['step', ['get', 'point_count'], 13, 5, 16, 15, 20] }, { filter: ['has', 'point_count'] });
        add('cluster-n', 'symbol', 'reels', { 'text-color': '#eef5f6' }, { filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': font, 'text-size': 12, 'text-allow-overlap': true } });
        add('reel-sel', 'circle', 'reels', { 'circle-radius': 15, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 }, { filter: ['all', single, ['==', ['get', 'sel'], 1]] });
        add('reel', 'circle', 'reels', { 'circle-radius': 8, 'circle-color': ['get', 'colour'], 'circle-stroke-color': ['case', ['get', 'approx'], '#eef5f6', '#071a26'], 'circle-stroke-width': 2 }, { filter: single });
        add('reel-label', 'symbol', 'reels', ink, { filter: single, minzoom: 11, layout: { 'text-field': ['get', 'place'], 'text-font': font, 'text-size': 13, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true } });

        const byId = (e) => D.reels.find((r) => r.id === e.features[0].properties.id);
        map.on('click', 'reel', (e) => { const r = byId(e); if (r) act.reel(r); });
        map.on('click', 'clusters', (e) => { const f = e.features[0]; map.getSource('reels').getClusterExpansionZoom(f.properties.cluster_id).then((zz) => map.easeTo({ center: f.geometry.coordinates, zoom: zz + 0.3 })); });
        for (const id of ['reel', 'clusters']) { map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; }); }
        map.on('moveend', tally); map.on('zoomend', () => { if (active() && map.getZoom() < 4.6) close(); });
        ready = true; box.classList.add('three'); tilt.hidden = false; map.resize();
        if (!map.getCanvas().clientHeight) return giveUp('nothing drawn');
        if (pending) { jump(...pending); pending = null; } tally(); refresh();
      });
    }
    const active = () => ready && box.classList.contains('three');
    const tally = () => { if (active()) { const b = map.getBounds(); count(act.reels().filter((r) => b.contains([r.lon, r.lat])).length); } };
    const jump = (lon, lat, z, smooth) => { map.resize(); const to = { center: [lon, lat], zoom: z }; smooth && !reduceMotion ? map.flyTo({ ...to, duration: 1400 }) : map.jumpTo(to); };
    const refresh = () => { if (ready) { map.getSource('reels').setData(reelsFC()); tally(); } };
    tilt.onclick = () => { if (!ready) return; const flat = map.getPitch() > 5; map.easeTo({ pitch: flat ? 0 : 55, bearing: flat ? 0 : TURN }); tilt.textContent = flat ? '3D' : '2D'; };
    new ResizeObserver(() => { if (ready) map.resize(); }).observe(box);
    return { active, failed: () => failed, refresh, center: () => { const c = map.getCenter(); return [c.lng, c.lat]; }, zoomBy: (d) => (d < 0 && map.getZoom() <= 5 ? close() : map.easeTo({ zoom: map.getZoom() + d })),
      preload: () => load().catch(() => {}),
      open(lon, lat, z, smooth) { if (failed) return; if (ready) { box.classList.add('three'); return jump(lon, lat, z, smooth); }
        pending = [lon, lat, z]; if (!map && !M.building) { M.building = true; build(lon, lat, z).catch((e) => giveUp(e?.message)); } } };
  })();

  // ---- in and out ----
  function show(lon, lat, z, name, moving) {
    F.open = true; box.classList.add('on'); globe.cover(true); size(); $('c-name').textContent = name || '';
    goto(lon, lat, z, moving && !M.active()); M.open(lon, lat, z, moving); M.refresh(); redraw();
  }
  let opening = false;
  function open(lon, lat, z, name) {
    if (F.open) return show(lon, lat, z, name, true);           // already on the street map: just move
    if (opening || Clouds.busy()) return;
    opening = true; M.preload();
    const dive = globe.k() < GLOBE_MAX * 0.8 && !reduceMotion;
    if (dive) globe.flyTo(lon, lat, GLOBE_MAX * 0.85, 620);
    setTimeout(() => Clouds.swap(() => { opening = false; show(lon, lat, z, name); }), dive ? 260 : 0);
  }
  function close(then) {
    if (!F.open || Clouds.busy()) return;
    const c = M.active() ? M.center() : proj().invert([F.w / 2, F.h / 2]);
    Clouds.swap(() => {
      F.open = false; box.classList.remove('on'); tip.hidden = true; globe.cover(false); globe.flyTo(c[0], c[1], GLOBE_MAX * 0.6, 0);
      if (typeof then === 'function') then(); else globe.flyTo(c[0], c[1], 3, 1000);
    });
    act.closed();
  }
  const zoomBy = (d) => { if (M.active()) return M.zoomBy(d); if (d < 0 && zoomOf(F.t.k) <= 5) return close(); d3.select(cv).transition().duration(200).call(zb.scaleBy, 2 ** d); };
  $('c-back').onclick = () => close(); $('c-in').onclick = () => zoomBy(1); $('c-out').onclick = () => zoomBy(-1);
  new ResizeObserver(() => { if (F.open && F.w) { const c = proj().invert([F.w / 2, F.h / 2]), z = zoomOf(F.t.k); size(); goto(c[0], c[1], z); } }).observe(box);
  return { open, close, isOpen: () => F.open, preload: M.preload, refresh: () => { redraw(); M.refresh(); } };
}
