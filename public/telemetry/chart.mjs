import { duration } from './data.mjs';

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

const plot = { l: 54, r: 432, t: 10, b: 126 };
function domain(rows, channel) {
  let min = Infinity, max = -Infinity;
  for (const row of rows) {
    const n = row.values[channel.id];
    if (n !== undefined) { min = Math.min(min, n); max = Math.max(max, n); }
  }
  if (channel.id === 'fuel_cut') return [0, 1];
  if (!Number.isFinite(min)) return null;
  if (min === max) { const extra = Math.max(0.1, Math.abs(min) * .03); return [min - extra, max + extra]; }
  const pad = (max - min) * .06;
  return [min - pad, max + pad];
}

export function createChart(channel, onSelect) {
  const figure = document.createElement('figure');
  figure.className = 'sensor-chart';
  figure.dataset.channel = channel.id;
  const label = document.createElement('figcaption');
  const title = document.createElement('h3');
  title.textContent = `${channel.label}${channel.unit ? ` · ${channel.unit}` : ''}`;
  title.title = channel.id;
  const current = document.createElement('strong');
  current.className = 'sensor-reading';
  label.append(title, current);
  const svg = svgNode('svg', { viewBox: '0 0 442 153', role: 'img', 'aria-label': title.textContent });
  const grid = svgNode('g');
  const marks = svgNode('g');
  const line = svgNode('path', { class: 'chart-series' });
  const cursor = svgNode('line', { class: 'chart-cursor', y1: plot.t, y2: plot.b });
  const dot = svgNode('circle', { class: 'chart-dot', r: 4 });
  const hit = svgNode('rect', { class: 'chart-hit', x: plot.l, y: plot.t, width: plot.r - plot.l, height: plot.b - plot.t });
  svg.append(grid, marks, line, cursor, dot, hit);
  figure.append(label, svg);
  let visible = false, limits = null, x, y;
  hit.addEventListener('pointerdown', event => {
    const ctm = svg.getScreenCTM();
    if (!ctm || !limits || !visible) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const ratio = Math.max(0, Math.min(1, (point.matrixTransform(ctm.inverse()).x - plot.l) / (plot.r - plot.l)));
    onSelect(limits[0] + ratio * (limits[1] - limits[0]));
  });
  return {
    figure,
    render(rows, range) {
      limits = range;
      x = t => plot.l + (t - range[0]) / (range[1] - range[0] || 1) * (plot.r - plot.l);
      const limitsY = domain(rows, channel);
      visible = limitsY !== null && rows.some(row => row.values[channel.id] !== undefined);
      y = value => plot.b - (value - limitsY[0]) / (limitsY[1] - limitsY[0]) * (plot.b - plot.t);
      const elements = [];
      for (let i = 0; i <= 4; i++) {
        const px = plot.l + (plot.r - plot.l) * i / 4;
        elements.push(svgNode('line', { class: 'chart-gridline', x1: px, x2: px, y1: plot.t, y2: plot.b }));
        if (range[1] - range[0] >= 4 || i === 0 || i === 4) elements.push(svgNode('text', { class: 'chart-axis', x: px, y: 145, 'text-anchor': i === 4 ? 'end' : i === 0 ? 'start' : 'middle' }, duration(range[0] + (range[1] - range[0]) * i / 4)));
      }
      if (visible) {
        for (let i = 0; i <= 4; i++) {
          if (channel.id === 'fuel_cut' && i % 4) continue;
          const py = plot.t + (plot.b - plot.t) * i / 4;
          elements.push(svgNode('line', { class: 'chart-gridline', x1: plot.l, x2: plot.r, y1: py, y2: py }));
          elements.push(svgNode('text', { class: 'chart-axis', x: plot.l - 5, y: py + 4, 'text-anchor': 'end' }, numericText(limitsY[1] - (limitsY[1] - limitsY[0]) * i / 4)));
        }
      } else elements.push(svgNode('text', { class: 'chart-axis', x: 243, y: 74, 'text-anchor': 'middle' }, 'Нет показаний на этом интервале'));
      grid.replaceChildren(...elements);
      const blocks = [];
      if (channel.id === 'afr') {
        let start = null;
        rows.forEach((row, i) => {
          if (row.values.fuel_cut === 1) {
            start ??= row.t;
            if (i !== rows.length - 1) return;
          }
          if (start === null) return;
          blocks.push(svgNode('rect', { class: 'chart-cut', x: x(start), y: plot.t, width: Math.max(1, x(row.t) - x(start)), height: plot.b - plot.t }));
          start = null;
        });
      }
      marks.replaceChildren(...blocks);
      line.setAttribute('d', visible ? seriesPath(rows, channel, x, y) : '');
    },
    update(row) {
      current.textContent = reading(channel, row);
      const canShow = limits && row.t >= limits[0] && row.t <= limits[1];
      cursor.style.display = canShow ? '' : 'none';
      dot.style.display = 'none';
      if (!canShow) return;
      const cx = x(row.t);
      cursor.setAttribute('x1', cx);
      cursor.setAttribute('x2', cx);
      if (!visible || row.values[channel.id] === undefined) return;
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', y(row.values[channel.id]));
      dot.style.display = '';
    },
  };
}
