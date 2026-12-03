import { clockText, duration, nearest } from './data.mjs';

const ns = 'http://www.w3.org/2000/svg';
export function svgNode(tag, attributes = {}, text = '') {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
}
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export const numericText = value => format.format(value);
export function reading(channel, row) {
  const value = row.values[channel.id];
  if (channel.id === 'afr' && row.values.fuel_cut === 1) return 'Отсечка';
  if (value === undefined) return '—';
  if (channel.id === 'fuel_cut') return value === 1 ? 'Активна' : value === 0 ? 'Выключена' : numericText(value);
  return `${numericText(value)}${channel.unit && channel.unit !== ':1' ? ' ' : ''}${channel.unit}`;
}

// Keep both extrema per horizontal bucket and every boundary of a missing run.
function seriesPath(rows, channel, x, y) {
  const parts = [];
  let bucket = null;
  let previous = null;
  const draw = (point) => {
    const [px, py] = point;
    if (!previous) parts.push(`M${px},${py}h.01`);
    else if (channel.step) parts.push(`H${px}V${py}`);
    else parts.push(`L${px},${py}`);
    previous = point;
  };
  const flush = () => {
    if (!bucket) return;
    const points = [bucket.first, bucket.min, bucket.max, bucket.last].sort((a, b) => a[2] - b[2]);
    let last;
    for (const point of points) if (point !== last) { draw(point); last = point; }
    bucket = null;
  };
  rows.forEach((row, index) => {
    const value = row.values[channel.id];
    if (value === undefined) { flush(); previous = null; return; }
    const px = x(row.t), py = y(value), bin = Math.floor(px);
    const point = [Number(px.toFixed(2)), Number(py.toFixed(2)), index];
    if (bucket?.bin !== bin) { flush(); bucket = { bin, first: point, min: point, max: point }; }
    if (py > bucket.max[1]) bucket.max = point;
    if (py < bucket.min[1]) bucket.min = point;
    bucket.last = point;
  });
  flush();
  return parts.join('');
}

const strokes = [[], [7, 4], [2, 4], [10, 4, 2, 4], [12, 4], [3, 5]];

function axis(rows, channels) {
  let min = Infinity, max = -Infinity;
  for (const row of rows) for (const channel of channels) {
    const value = row.values[channel.id];
    if (value !== undefined) { min = Math.min(min, value); max = Math.max(max, value); }
  }
  if (!Number.isFinite(min)) return null;
  if (channels.length === 1 && channels[0].id === 'fuel_cut') return { min: 0, max: 1, step: 1 };
  const span = max - min || Math.max(.02, Math.abs(min) * .08);
  const power = 10 ** Math.floor(Math.log10(span / 4));
  if (!Number.isFinite(power) || power === 0) return null;
  const step = ([1, 2, 2.5, 5, 10].find(n => n * power >= span / 4) ?? 10) * power;
  let lower = Math.floor(min / step) * step, upper = Math.ceil(max / step) * step;
  if (lower === upper) { lower -= step; upper += step; }
  if (!Number.isFinite(upper - lower) || upper <= lower) return null;
  return { min: lower, max: upper, step };
}

function axisTime(rows, time) {
  if (!rows.length) return duration(time);
  const row = rows[nearest(rows, time)];
  if (row.wall === null) return duration(time);
  const label = clockText({ ...row, wall: row.wall + (time - row.t) * 1000 });
  return /· (\d{2}:\d{2}:\d{2})/.exec(label)?.[1] ?? duration(time);
}

export function createChart(spec, hiddenSeries, { select, step, showMap }) {
  const figure = document.createElement('figure');
  figure.className = 'sensor-chart';
  figure.dataset.channel = spec.id;
  const caption = document.createElement('figcaption');
  const title = document.createElement('h3');
  title.textContent = `${spec.label}${spec.unit ? ` · ${spec.unit}` : ''}`;
  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  const pointDetails = document.createElement('div');
  pointDetails.className = 'chart-point';
  const pointTime = document.createElement('span');
  pointTime.className = 'chart-point-time';
  const mapLink = document.createElement('button');
  mapLink.type = 'button';
  mapLink.className = 'button button-outline chart-map';
  mapLink.textContent = 'Показать на карте';
  mapLink.addEventListener('click', () => showMap(spec.id));
  pointDetails.append(pointTime, mapLink);
  pointDetails.hidden = true;
  const svg = svgNode('svg', { role: 'group', tabindex: 0, 'aria-label': `${title.textContent}. Стрелки выбирают соседний отсчёт.` });
  const grid = svgNode('g');
  const marks = svgNode('g');
  const cursor = svgNode('line', { class: 'chart-cursor' });
  const hit = svgNode('rect', { class: 'chart-hit' });
  caption.append(title);
  const items = spec.channels.map((channel, i) => {
    const key = `${spec.id}:${channel.id}`;
    const line = svgNode('path', { class: `chart-series series-${i}`, 'data-series': channel.id });
    const dot = svgNode('circle', { class: `chart-dot series-${i}`, r: 4 });
    if (strokes[i].length) line.setAttribute('stroke-dasharray', strokes[i].join(' '));
    const current = document.createElement('strong');
    current.className = 'sensor-reading';
    if (spec.channels.length === 1) caption.append(current);
    else {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `chart-series-toggle series-${i}`;
      button.dataset.seriesToggle = channel.id;
      button.setAttribute('aria-pressed', String(!hiddenSeries.has(key)));
      const sample = svgNode('svg', { 'aria-hidden': 'true', viewBox: '0 0 24 6' });
      sample.append(svgNode('path', { class: 'chart-series', d: 'M1 3H23', 'stroke-dasharray': strokes[i].join(' ') }));
      const name = document.createElement('span');
      name.textContent = channel.label;
      button.append(sample, name, current);
      legend.append(button);
      button.addEventListener('click', () => {
        if (hiddenSeries.delete(key)) button.setAttribute('aria-pressed', 'true');
        else if (items.some(item => item.key !== key && !hiddenSeries.has(item.key))) {
          hiddenSeries.add(key);
          button.setAttribute('aria-pressed', 'false');
        }
        draw();
      });
    }
    return { channel, key, line, dot, current };
  });
  svg.append(grid, marks, ...items.map(item => item.line), cursor, ...items.map(item => item.dot), hit);
  figure.append(caption);
  if (legend.children.length) figure.append(legend);
  figure.append(svg, pointDetails);
  let limits, records, currentRow, selected = false, dimensions, x, y;

  function update(row, active) {
    currentRow = row;
    selected = active;
    pointDetails.hidden = !active;
    if (active) {
      pointTime.textContent = row.wall === null ? `От начала · ${duration(row.t)}` : clockText(row);
      mapLink.hidden = !row.geo;
      if (!row.geo) pointTime.textContent += ' · нет координат GPS';
    }
    for (const { channel, dot, current } of items) {
      current.textContent = reading(channel, row);
      dot.style.display = 'none';
    }
    const canShow = limits && x && row.t >= limits[0] && row.t <= limits[1];
    cursor.style.display = canShow ? '' : 'none';
    if (!canShow) return;
    const cx = x(row.t);
    cursor.setAttribute('x1', cx);
    cursor.setAttribute('x2', cx);
    for (const { channel, key, dot } of items) {
      if (!y || hiddenSeries.has(key) || row.values[channel.id] === undefined) continue;
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', y(row.values[channel.id]));
      dot.style.display = '';
    }
  }

  function draw() {
    if (!records || !limits) return;
    const width = Math.max(240, Math.round(svg.clientWidth || figure.clientWidth || 440));
    const height = width < 500 ? 182 : 240;
    const plot = { l: width < 500 ? 53 : 65, r: width - 12, t: 12, b: height - 31 };
    dimensions = plot;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.height = `${height}px`;
    for (const [name, value] of Object.entries({ x: plot.l, y: plot.t, width: plot.r - plot.l, height: plot.b - plot.t })) hit.setAttribute(name, value);
    cursor.setAttribute('y1', plot.t);
    cursor.setAttribute('y2', plot.b);
    x = time => plot.l + (time - limits[0]) / (limits[1] - limits[0] || 1) * (plot.r - plot.l);
    const visible = items.filter(item => !hiddenSeries.has(item.key));
    const scale = axis(records, visible.map(item => item.channel));
    y = scale ? value => plot.b - Math.max(0, Math.min(1, (value - scale.min) / (scale.max - scale.min))) * (plot.b - plot.t) : null;
    const elements = [];
    const ticks = width < 500 ? 3 : 6;
    for (let i = 0; i <= ticks; i++) {
      const time = limits[0] + (limits[1] - limits[0]) * i / ticks;
      const px = x(time);
      if (limits[0] === limits[1] && i) break;
      elements.push(svgNode('line', { class: 'chart-gridline', x1: px, x2: px, y1: plot.t, y2: plot.b }));
      if (limits[1] - limits[0] >= ticks || i === 0 || i === ticks) elements.push(svgNode('text', { class: 'chart-axis', x: px, y: height - 9, 'text-anchor': i === ticks ? 'end' : i === 0 ? 'start' : 'middle' }, axisTime(records, time)));
    }
    if (scale) for (let i = 0; i <= Math.round((scale.max - scale.min) / scale.step); i++) {
      const value = scale.min + scale.step * i;
      const py = y(value);
      elements.push(svgNode('line', { class: 'chart-gridline', x1: plot.l, x2: plot.r, y1: py, y2: py }));
      elements.push(svgNode('text', { class: 'chart-axis', x: plot.l - 6, y: py + 4, 'text-anchor': 'end' }, numericText(Math.abs(value) < 1e-10 ? 0 : value)));
    }
    else elements.push(svgNode('text', { class: 'chart-axis', x: width / 2, y: height / 2, 'text-anchor': 'middle' }, 'Нет показаний на этом интервале'));
    grid.replaceChildren(...elements);
    const blocks = [];
    if (spec.id === 'afr') {
      let start = null;
      records.forEach((row, i) => {
        if (row.values.fuel_cut === 1) { start ??= row.t; if (i !== records.length - 1) return; }
        if (start === null) return;
        blocks.push(svgNode('rect', { class: 'chart-cut', x: x(start), y: plot.t, width: Math.max(1, x(row.t) - x(start)), height: plot.b - plot.t }));
        start = null;
      });
    }
    marks.replaceChildren(...blocks);
    for (const { line, key, channel } of items) line.setAttribute('d', y && !hiddenSeries.has(key) ? seriesPath(records, channel, x, y) : '');
    if (currentRow) update(currentRow, selected);
  }

  hit.addEventListener('click', event => {
    const ctm = svg.getScreenCTM();
    if (!ctm || !limits) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const ratio = Math.max(0, Math.min(1, (point.matrixTransform(ctm.inverse()).x - dimensions.l) / (dimensions.r - dimensions.l)));
    svg.focus({ preventScroll: true });
    select(limits[0] + ratio * (limits[1] - limits[0]), spec.id);
  });
  svg.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0, spec.id);
  });
  let measured = 0;
  const observer = new ResizeObserver(() => {
    const width = svg.clientWidth;
    if (width === measured || width === 0) return;
    measured = width;
    draw();
  });
  observer.observe(svg);
  return { figure, render(rows, range) { records = rows; limits = range; draw(); }, update, destroy() { observer.disconnect(); } };
}
