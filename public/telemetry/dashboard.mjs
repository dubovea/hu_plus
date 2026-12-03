import { clockText, duration, groups, nearest, overview, parseTelemetry } from './data.mjs';
import { createChart, numericText, reading } from './chart.mjs';
import { distanceKm, makeYandexMap, RoutePreview, routePoints } from './route.mjs?v=20261204-map2';

const $ = id => document.getElementById(id);
const dashboard = $('dashboard'), slider = $('cursor'), zoom = $('zoom');
const fileInput = $('log-file'), mapButton = $('online-map'), mapHost = $('yandex-map');
const route = new RoutePreview($('route-preview'), index => select(index));
const eventNames = { start: 'Старт', finish: 'Финиш', end: 'Финиш', refuel: 'Заправка', airport_arrival: 'Прибытие в аэропорт', airport_departure: 'Выезд из аэропорта', station_arrival: 'Прибытие на вокзал', station_departure: 'Выезд с вокзала', return_arrival: 'Возвращение' };
let data, points = [], charts = [], index = 0, group = 'Обзор';
let range = [0, 0], loadId = 0, worker, demoCache, onlineMap, mapLoading = false;

function el(tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function pair(label, text) {
  const node = el('div');
  node.append(el('dt', label), el('dd', text));
  return node;
}
function inRange(rows, [start, end]) {
  let first = nearest(rows, start), last = nearest(rows, end);
  while (first > 0 && rows[first - 1].t >= start) first--;
  while (last + 1 < rows.length && rows[last + 1].t <= end) last++;
  return rows.slice(first, last + 1).filter(row => row.t >= start && row.t <= end);
}
function renderCharts() {
  const rows = inRange(data.rows, range);
  for (const chart of charts) chart.render(rows, range);
  $('range-start').textContent = '00:00';
  $('range-end').textContent = duration(data.rows.at(-1).t);
  $('graph-interval').textContent = `${duration(range[0])} — ${duration(range[1])}`;
  $('zoom-back').disabled = range[0] <= 0;
  $('zoom-next').disabled = range[1] >= data.rows.at(-1).t;
}
function setRange(centre) {
  const end = data.rows.at(-1).t;
  const width = Math.min(Number(zoom.value) || end, end);
  const start = Math.max(0, Math.min(end - width, centre - width / 2));
  range = [start, start + width];
  renderCharts();
}
function updateSnapshot(row) {
  if (!$('snapshot-values').parentElement.open) return;
  const geo = row.geo ? `${row.geo[1].toFixed(6)}, ${row.geo[0].toFixed(6)}` : '—';
  $('snapshot-values').replaceChildren(pair('Время от начала', `${numericText(row.t)} с`), pair('Дата и время', clockText(row)), pair('Координаты', geo), pair('Событие', eventNames[row.event] ?? (row.event || '—')), pair('Этап маршрута', row.phase || '—'), ...data.channels.map(channel => pair(channel.label, reading(channel, row))));
}
function select(position, recenter = false) {
  if (!data) return;
  index = position;
  const row = data.rows[index];
  if (recenter || row.t < range[0] || row.t > range[1]) setRange(row.t);
  slider.value = index;
  const time = clockText(row);
  $('cursor-clock').textContent = time;
  $('cursor-elapsed').textContent = `+${duration(row.t)}`;
  slider.setAttribute('aria-valuetext', `${duration(row.t)} от начала. ${time}`);
  $('route-coordinates').textContent = row.geo ? `${row.geo[1].toFixed(6)}°, ${row.geo[0].toFixed(6)}°` : 'У выбранного отсчёта нет GPS';
  for (const chart of charts) chart.update(row);
  route.update(row);
  onlineMap?.update(row);
  updateSnapshot(row);
}
function filterChannels() {
  const search = $('channel-search').value.trim().toLocaleLowerCase('ru');
  const visible = data.channels.filter(channel => {
    if (search) return `${channel.label} ${channel.id}`.toLocaleLowerCase('ru').includes(search);
    if (group === 'Обзор') return overview.some(id => id === channel.id && data.rows.some(row => row.values[id] !== undefined || (id === 'afr' && row.values.fuel_cut === 1)));
    return group === 'Все' || channel.group === group;
  });
  if (group === 'Обзор' && !search) visible.sort((a, b) => overview.indexOf(a.id) - overview.indexOf(b.id));
  charts = visible.map(channel => createChart(channel, t => select(nearest(data.rows, t))));
  $('charts').replaceChildren(...charts.map(chart => chart.figure));
  $('afr-help').hidden = !visible.some(channel => channel.id === 'afr');
  $('no-channels').hidden = charts.length > 0;
  for (const btn of $('channel-groups').children) btn.setAttribute('aria-pressed', String(!search && btn.textContent === group));
  renderCharts();
  select(index);
}
function renderNavigation() {
  const relevant = new Set(data.channels.map(channel => channel.group));
  const options = ['Обзор', ...[...groups, 'Прочее'].filter(name => relevant.has(name)), 'Все'];
  $('channel-groups').replaceChildren(...options.map(name => {
    const button = el('button', name);
    button.type = 'button';
    button.addEventListener('click', () => { group = name; $('channel-search').value = ''; filterChannels(); });
    return button;
  }));
}
function mapStatus(text) {
  $('map-status').textContent = text;
  $('map-status').hidden = !text;
}
function closeMap() {
  onlineMap?.destroy();
  onlineMap = null;
  $('route-preview').hidden = !points.length;
  mapHost.hidden = true;
  mapButton.textContent = 'Яндекс Карты';
  mapStatus('');
}
function accept(result, name, demo) {
  closeMap();
  data = result;
  points = routePoints(result.rows);
  index = 0;
  group = overview.some(id => result.rows.some(row => row.values[id] !== undefined)) ? 'Обзор' : 'Все';
  $('channel-search').value = '';
  zoom.value = 0;
  range = [0, result.rows.at(-1).t];
  slider.max = result.rows.length - 1;
  slider.disabled = result.rows.length < 2;
  $('source-label').textContent = demo ? 'Демонстрационные данные' : 'CSV Utilities+';
  $('run-name').textContent = name;
  $('run-date').textContent = clockText(result.rows[0]);
  $('download-demo').hidden = !demo;
  $('run-stats').replaceChildren(pair('Длительность', duration(range[1])), pair('Отсчёты', numericText(result.rows.length)), pair('Каналы', numericText(data.channels.length)), pair('С GPS', numericText(points.length)), pair('Маршрут по GPS', points.length > 1 ? `${numericText(distanceKm(points))} км` : '—'), pair('Отсчёты с отсечкой', numericText(result.cut)));
  $('no-geo').hidden = Boolean(points.length);
  $('route-preview').hidden = !points.length;
  mapButton.hidden = !points.length;
  $('demo-attribution').hidden = !demo;
  route.render(points);
  const events = [];
  result.rows.forEach((row, i) => {
    if (!row.event) return;
    const description = eventNames[row.event] ?? row.event;
    const fuel = row.event === 'refuel' && row.values.refuel_l !== undefined ? ` · +${numericText(row.values.refuel_l)} л` : '';
    const button = el('button', `${duration(row.t)} · ${description}${fuel}`);
    button.type = 'button';
    button.addEventListener('click', () => select(i, true));
    const item = el('li'); item.append(button); events.push(item);
  });
  $('trip-events').replaceChildren(...events);
  renderNavigation();
  dashboard.hidden = false;
  filterChannels();
  const report = [];
  if (result.skipped) report.push(`Пропущено строк без корректной структуры или времени: ${result.skipped}.`);
  if (result.filtered) report.push(`Исключено недействительных значений Т/В: ${result.filtered}.`);
  $('load-status').textContent = report.join(' ');
  $('load-status').hidden = !report.length;
}
function parseAsync(blob) {
  if (!window.Worker) return blob.text().then(parseTelemetry);
  let active;
  try { active = new Worker(new URL('./import-worker.mjs', import.meta.url), { type: 'module' }); }
  catch { return blob.text().then(parseTelemetry); }
  worker = active;
  return new Promise((resolve, reject) => {
    const done = () => { active.terminate(); if (worker === active) worker = null; };
    active.onmessage = ({ data: message }) => { done(); if (message.error) reject(new Error(message.error)); else resolve(message.result); };
    active.onerror = (error) => { error.preventDefault(); done(); blob.text().then(parseTelemetry).then(resolve, reject); };
    active.postMessage({ blob });
  });
}
async function load(file) {
  const id = ++loadId;
  worker?.terminate(); worker = null;
  $('load-error').hidden = true;
  $('load-status').hidden = false;
  $('load-status').textContent = file ? 'Читаем CSV…' : 'Загружаем демонстрационную поездку…';
  try {
    if (file?.size > 32 * 1024 * 1024) throw new Error('CSV больше 32 МБ. Разделите запись на несколько файлов.');
    let result;
    if (file) result = await parseAsync(file);
    else if (demoCache) result = demoCache;
    else {
      const response = await fetch('demo.csv');
      if (!response.ok) throw new Error('Не удалось загрузить демонстрационный CSV.');
      const blob = await response.blob();
      if (id !== loadId) return;
      result = await parseAsync(blob);
      if (id === loadId) demoCache = result;
    }
    if (id === loadId) accept(result, file ? file.name : 'Сургут · часовая поездка', !file);
  } catch (error) {
    if (id !== loadId) return;
    $('load-status').hidden = true;
    $('load-error').textContent = error.message || 'Не удалось прочитать CSV.';
    $('load-error').hidden = false;
  }
}
$('open-csv').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => { if (fileInput.files[0]) load(fileInput.files[0]); fileInput.value = ''; });
$('open-demo').addEventListener('click', () => load());
slider.addEventListener('input', () => select(Number(slider.value)));
zoom.addEventListener('change', () => select(index, true));
$('zoom-back').addEventListener('click', () => select(nearest(data.rows, Math.max(0, range[0] - (range[1] - range[0]) / 2)), true));
$('zoom-next').addEventListener('click', () => select(nearest(data.rows, range[1] + (range[1] - range[0]) / 2), true));
$('channel-search').addEventListener('input', filterChannels);
$('snapshot-values').parentElement.addEventListener('toggle', () => { if (data) updateSnapshot(data.rows[index]); });
mapButton.addEventListener('click', async () => {
  if (onlineMap) { closeMap(); return; }
  if (mapLoading || !points.length) return;
  mapLoading = true;
  mapButton.disabled = true;
  mapStatus('Подключаем Яндекс Карты…');
  const activeData = data;
  try {
    const map = await makeYandexMap(mapHost, points, position => select(position));
    if (data !== activeData) { map.destroy(); return; }
    onlineMap = map;
    $('route-preview').hidden = true;
    mapButton.textContent = 'Показать схему';
    mapStatus('');
    onlineMap.update(data.rows[index]);
  } catch (error) {
    if (data === activeData) mapStatus(`${error.message} Схема маршрута доступна.`);
  } finally { mapLoading = false; mapButton.disabled = false; }
});
load();
