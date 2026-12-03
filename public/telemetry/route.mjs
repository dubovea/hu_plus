import { svgNode } from './chart.mjs';

const wrap = delta => ((delta + 540) % 360) - 180;
export function routePoints(rows) {
  return rows.flatMap((row, index) => row.geo ? [{ geo: row.geo, index, event: row.event }] : []);
}

export function distanceKm(points) {
  const toRad = Math.PI / 180;
  let km = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (a.index + 1 !== b.index) continue;
    const dLat = (b.geo[1] - a.geo[1]) * toRad, dLon = wrap(b.geo[0] - a.geo[0]) * toRad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.geo[1] * toRad) * Math.cos(b.geo[1] * toRad) * Math.sin(dLon / 2) ** 2;
    km += 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
  }
  return km;
}

function routeSegments(points) {
  const result = [];
  let previous;
  for (const point of points) {
    if (!previous || point.index !== previous.index + 1 || Math.abs(point.geo[0] - previous.geo[0]) > 180) result.push([]);
    result.at(-1).push(point);
    previous = point;
  }
  return result;
}

function bounds(points) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of points) { minX = Math.min(x, minX); maxX = Math.max(x, maxX); minY = Math.min(y, minY); maxY = Math.max(y, maxY); }
  return [[minX, minY], [maxX, maxY]];
}

export class RoutePreview {
  constructor(svg, onSelect) {
    this.svg = svg;
    this.onSelect = onSelect;
    svg.addEventListener('click', event => {
      if (!this.projected?.length) return;
      const origin = svg.createSVGPoint(); origin.x = event.clientX; origin.y = event.clientY;
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const p = origin.matrixTransform(ctm.inverse());
      let best, distance = Infinity;
      for (const point of this.projected) {
        const d = (point.x - p.x) ** 2 + (point.y - p.y) ** 2;
        if (d < distance) { distance = d; best = point; }
      }
      this.onSelect(best.index);
    });
  }
  render(points) {
    this.svg.replaceChildren();
    this.projected = [];
    this.cursor = null;
    this.project = null;
    if (!points.length) return;
    const [lng, lat] = points[0].geo;
    const lonScale = Math.max(.001, Math.cos(lat * Math.PI / 180));
    const world = ([x, y]) => [wrap(x - lng) * lonScale, y - lat];
    const [[minX, minY], [maxX, maxY]] = bounds(points.map(p => world(p.geo)));
    const scale = Math.min(746 / (maxX - minX || .001), 230 / (maxY - minY || .001));
    this.project = (geo) => {
      const [x, y] = world(geo);
      return [400 + (x - (minX + maxX) / 2) * scale, 140 - (y - (minY + maxY) / 2) * scale];
    };
    const grid = svgNode('path', { class: 'route-grid', d: 'M100 0V280M200 0V280M300 0V280M400 0V280M500 0V280M600 0V280M700 0V280M0 70H800M0 140H800M0 210H800' });
    this.svg.append(grid);
    for (const segment of routeSegments(points)) {
      const path = [];
      for (const p of segment) {
        const [x, y] = this.project(p.geo);
        this.projected.push({ ...p, x, y });
        path.push(`${path.length ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`);
      }
      if (path.length === 1) path.push('h.01');
      this.svg.append(svgNode('path', { class: 'route-line', d: path.join('') }));
    }
    for (const p of this.projected.filter(point => point.event === 'refuel')) this.svg.append(svgNode('circle', { class: 'route-refuel', cx: p.x, cy: p.y, r: 5 }));
    this.cursor = svgNode('circle', { class: 'route-cursor', r: 6 });
    this.svg.append(this.cursor);
  }
  update(row) {
    if (!this.cursor) return;
    this.cursor.style.display = row.geo ? '' : 'none';
    if (!row.geo) return;
    const [x, y] = this.project(row.geo);
    this.cursor.setAttribute('cx', x);
    this.cursor.setAttribute('cy', y);
  }
}

let apiPromise;
async function loadYandex() {
  if (apiPromise) return apiPromise;
  apiPromise = (async () => {
    const response = await fetch('map-config.json', { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Включите ключ Яндекс Карт для этой публикации.');
    const { apiKey } = await response.json();
    if (!apiKey) throw new Error('Ключ Яндекс Карт не настроен.');
    if (!window.ymaps) {
      const script = document.createElement('script');
      const url = new URL('https://api-maps.yandex.ru/2.1/');
      url.searchParams.set('apikey', apiKey);
      url.searchParams.set('lang', 'ru_RU');
      script.src = url;
      try {
        await withTimeout(new Promise((resolve, reject) => {
          script.onload = resolve;
          script.onerror = () => reject(new Error('Яндекс Карты недоступны.'));
          document.head.append(script);
        }));
      } catch (error) { script.remove(); throw error; }
    }
    if (!window.ymaps) throw new Error('Яндекс Карты не приняли ключ.');
    await withTimeout(window.ymaps.ready());
    return window.ymaps;
  })().catch(error => { apiPromise = null; throw error; });
  return apiPromise;
}

async function withTimeout(promise) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Яндекс Карты не ответили вовремя.')), 12000); })]); }
  finally { clearTimeout(timer); }
}

export async function makeYandexMap(host, points, onSelect) {
  const api = await loadYandex();
  const usable = points.filter(({ geo }) => Math.abs(geo[1]) <= 85);
  if (!usable.length) throw new Error('Координаты маршрута вне области карты.');
  const mapPoint = ([lng, lat]) => [lat, lng];
  const centre = mapPoint(usable[0].geo);
  const [[west, south], [east, north]] = bounds(usable.map(point => point.geo));
  host.hidden = false;
  let map;
  try {
    map = new api.Map(host, { center: centre, zoom: 13, controls: ['zoomControl'] });
    map.behaviors.disable('scrollZoom');
    const pick = (event) => {
      const coords = event.get('coords');
      if (!coords) return;
      const [y, x] = coords;
      let best, distance = Infinity;
      for (const point of usable) {
        const d = (wrap(point.geo[0] - x) * Math.cos(y * Math.PI / 180)) ** 2 + (point.geo[1] - y) ** 2;
        if (d < distance) { distance = d; best = point; }
      }
      onSelect(best.index);
    };
    map.events.add('click', pick);
    for (const segment of routeSegments(usable)) {
      if (segment.length < 2) continue;
      const line = new api.Polyline(segment.map(point => mapPoint(point.geo)), {}, { strokeColor: '#b13019', strokeWidth: 4, strokeOpacity: .88 });
      line.events.add('click', pick);
      map.geoObjects.add(line);
    }
    for (const point of usable.filter(item => item.event === 'refuel')) {
      const refuel = new api.Placemark(mapPoint(point.geo), { hintContent: 'Заправка' }, { preset: 'islands#blueCircleDotIcon' });
      refuel.events.add('click', event => { event.stopPropagation(); onSelect(point.index); });
      map.geoObjects.add(refuel);
    }
    const marker = new api.Placemark(centre, {}, { preset: 'islands#redCircleDotIcon', interactivityModel: 'default#transparent' });
    map.geoObjects.add(marker);
    if (east - west < 180 && (east - west > .0001 || north - south > .0001)) {
      await withTimeout(map.setBounds([[south, west], [north, east]], { zoomMargin: 24, checkZoomRange: false }));
    }
    return {
      update(row) {
        const present = Boolean(row.geo && Math.abs(row.geo[1]) <= 85);
        marker.options.set('visible', present);
        if (present) marker.geometry.setCoordinates(mapPoint(row.geo));
      },
      destroy() { map.destroy(); host.hidden = true; },
    };
  } catch (error) { map?.destroy(); host.hidden = true; throw error; }
}
