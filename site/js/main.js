import { load, day } from './data.js';
import { createGlobe } from './globe.js';
import { createCity } from './city.js';
import { createPanel } from './panel.js';

const $ = (id) => document.getElementById(id), TABS = ['trip', 'reels', 'todo'];

function start(D) {
  const S = { tab: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'trip', leg: null, reel: null, filter: 'All' };
  let globe, city, panel;
  const refresh = () => { panel.draw(); globe.redraw(); globe.wake(); city.refresh(); };

  const act = {
    reels: () => (S.filter === 'All' ? D.reels : D.reels.filter((r) => r.colour === S.filter || r === S.reel)),
    tab(t) { S.tab = t; history.replaceState(null, '', '#' + t); refresh(); if (matchMedia('(max-width:860px)').matches) scrollTo({ top: 0 }); else document.querySelector('.panel').scrollTop = 0; },
    filter(f) { S.filter = f; refresh(); },
    clear() { S.leg = S.reel = null; refresh(); },
    closed() { S.reel = null; refresh(); },
    city(lon, lat, z, name) { globe.stop(); city.open(lon, lat, z, name); },
    stop(s) { S.leg = S.reel = null; refresh(); act.city(s.lon, s.lat, 10, s.name); },
    reel(r) { S.reel = r; if (r) S.leg = null; refresh(); if (r) act.city(r.lon, r.lat, 13, r.name); },
    leg(id, show) {                                  // show: also bring the Trip tab to that leg
      globe.stop(); S.leg = id; S.reel = null; if (show) S.tab = 'trip';
      refresh(); if (show) panel.reveal(id);
      const l = D.legs.find((x) => x.id === id), go = () => l && globe.frameLeg(l);
      if (city.isOpen()) city.close(go); else go();
    },
  };
  panel = createPanel(D, S, act); globe = createGlobe(D, S, act); city = createCity(D, S, act, globe);
  panel.draw();

  const first = D.flights[0]?.date || D.stops[0]?.check_in, last = D.stops.at(-1)?.check_out, now = new Date(), away = first ? Math.round((Date.parse(first) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5) : 0;
  $('when').textContent = first ? `${day(first)} to ${day(last)}${away > 1 ? `, ${away} days to go` : away === 1 ? ', tomorrow' : ''}` : '';
  $('foot').textContent = `${D.live ? 'Prices checked' : 'From the sheet on'} ${day(D.plan.generated)}. Next check on Sunday.`;
  addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (S.reel) act.reel(null); else if (city.isOpen()) city.close(); else { globe.stop(); act.clear(); } });
  addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TABS.includes(t) && t !== S.tab) act.tab(t); });
  // fetch the street map code while nothing else is happening, so the first city opens quickly
  if (!navigator.connection?.saveData) (window.requestIdleCallback || ((f) => setTimeout(f, 2500)))(() => setTimeout(city.preload, 1500));
}

let data;
try { data = await load(); } catch (e) {
  console.error(e);
  $('view').textContent = 'The trip data didn’t load. Check your connection and refresh the page.';
}
if (data) start(data);
