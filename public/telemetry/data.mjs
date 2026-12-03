const numbers = /^[-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[-+]?\d+)?$/i;
const metadata = new Set(['monotonic_ms', 'unix_s', 'unix_ms', 'local_time_iso8601', 'utc_offset_minutes', 'gps_latitude_deg', 'gps_longitude_deg', 'route_phase', 'event']);
const categorical = new Set(['gear_code', 'tank_status', 'last_fuel_quality_class', 'fuel_cut']);
const definitions = {
  'Двигатель': {
    rpm: ['Обороты', 'об/мин'], speed_kmh: ['Скорость', 'км/ч'], pedal_pct: ['Педаль газа', '%'], torque_nm: ['Крутящий момент', 'Н·м'], calculated_load_pct: ['Расчётная нагрузка', '%'], gear_code: ['Передача (код)', ''], oil_pressure_bar: ['Давление масла', 'бар'], volts: ['Напряжение', 'В'], odometer_km: ['Одометр', 'км'], longitudinal_g: ['Продольная перегрузка', 'g'], lateral_g: ['Поперечная перегрузка', 'g'],
  },
  'Топливо и смесь': {
    afr: ['Т/В смесь (AFR)', ':1'], fuel_cut: ['Отсечка впрыска', ''], lambda_raw: ['Лямбда · сырая', 'λ'], lambda_target: ['Лямбда · цель', 'λ'], fuel_kg_h: ['Расход топлива', 'кг/ч'], stft_bank1_pct: ['Краткосрочная коррекция', '%'], rail_bar: ['Давление в рампе', 'бар'], rail_target_bar: ['Целевое давление в рампе', 'бар'], tank_l: ['Уровень топлива', 'л'], tank_right_l: ['Правая часть бака', 'л'], tank_left_l: ['Левая часть бака', 'л'], tank_unfiltered_l: ['Уровень топлива без сглаживания', 'л'], tank_status: ['Статус бака (код)', ''], ethanol_pct: ['Этанол', '%'], fuel_quality_factor: ['Коэффициент качества топлива', ''], last_fuel_quality_class: ['Последний класс качества (код)', ''], refuel_l: ['Объём заправки', 'л'],
  },
  'Температуры': {
    engine_oil_c: ['Моторное масло', '°C'], coolant_c: ['Охлаждающая жидкость', '°C'], transmission_oil_c: ['Масло коробки', '°C'], intake_c: ['Воздух на впуске', '°C'], outside_c: ['Наружный воздух', '°C'], catalyst_c: ['Катализатор', '°C'],
  },
  'Наддув': {
    boost_bar: ['Наддув', 'бар'], boost_target_bar: ['Целевой наддув', 'бар'], boost_error_bar: ['Отклонение наддува', 'бар'], absolute_boost_kpa: ['Абсолютное давление наддува', 'кПа'], ambient_kpa: ['Атмосферное давление', 'кПа'],
  },
};
const wheels = { front_left: 'ПЛ', front_right: 'ПП', rear_left: 'ЗЛ', rear_right: 'ЗП' };
definitions['Шины'] = Object.fromEntries(Object.entries(wheels).flatMap(([key, label]) => [
  [`${key}_bar`, [`Давление · ${label}`, 'бар']], [`${key}_c`, [`Температура · ${label}`, '°C']],
]));
definitions['Зажигание'] = Object.fromEntries(Array.from({ length: 6 }, (_, index) => {
  const cylinder = index + 1;
  return [[`ignition_angle_${cylinder}_deg`, [`Угол · цилиндр ${cylinder}`, '°']], [`ignition_retard_${cylinder}_deg`, [`Откат · цилиндр ${cylinder}`, '°']]];
}).flat());
export const groups = Object.keys(definitions);
export const overview = ['speed_kmh', 'rpm', 'afr', 'fuel_cut', 'engine_oil_c', 'tank_l'];
const channels = new Map(Object.entries(definitions).flatMap(([group, entries]) => Object.entries(entries).map(([id, [label, unit]]) => [id, { id, label, unit, group, step: categorical.has(id) }])));

function number(value) {
  if (!value || !numbers.test(value)) return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

// Standard quoted fields, doubled quotes, LF/CRLF and semicolon exports.
function* records(text, delimiter) {
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && !field) quoted = true;
    else if (c === delimiter) { row.push(field.trim()); field = ''; }
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some(Boolean)) yield row;
      row = []; field = '';
    } else field += c;
  }
  if (quoted) throw new Error('В CSV есть незакрытое поле в кавычках.');
  row.push(field.trim());
  if (row.some(Boolean)) yield row;
}

function readClock(row) {
  const iso = row.local_time_iso8601;
  const zone = /([+-])(\d{2}):(\d{2})$/.exec(iso || '');
  const explicitOffset = number(row.utc_offset_minutes);
  const parsedOffset = zone ? (zone[1] === '-' ? -1 : 1) * (Number(zone[2]) * 60 + Number(zone[3])) : null;
  const offset = explicitOffset !== null && Math.abs(explicitOffset) < 1440 ? explicitOffset : parsedOffset;
  const isoMillis = /(?:Z|[+-]\d{2}:\d{2})$/i.test(iso || '') ? Date.parse(iso) : NaN;
  const millis = number(row.unix_ms), seconds = number(row.unix_s);
  const wall = millis > 0 ? millis : seconds > 0 ? seconds * 1000 : isoMillis;
  return { wall: Number.isFinite(wall) && wall <= 8.64e15 ? wall : null, offset, mono: number(row.monotonic_ms) };
}

export function parseTelemetry(text) {
  text = text.replace(/^\ufeff/, '');
  const header = text.trimStart().split(/\r?\n/, 1)[0];
  const lines = records(text, header.includes(';') ? ';' : ',');
  const keys = lines.next().value?.map(key => key.toLowerCase());
  if (!keys?.length || new Set(keys).size !== keys.length || keys.some(key => !key)) throw new Error('Проверьте заголовок CSV: названия колонок должны быть заполнены и уникальны.');
  if (!['monotonic_ms', 'unix_ms', 'unix_s', 'local_time_iso8601'].some(key => keys.includes(key))) throw new Error('В CSV нет колонки времени Utilities+.');
  const valueKeys = keys.filter(key => !metadata.has(key));
  const seen = new Set();
  const rows = [];
  let skipped = 0, cut = 0, filtered = 0;
  for (const fields of lines) {
    if (fields.length !== keys.length) { skipped++; continue; }
    const raw = Object.fromEntries(keys.map((key, index) => [key, fields[index]]));
    const clock = readClock(raw);
    if (clock.wall === null && clock.mono === null) { skipped++; continue; }
    const values = {};
    for (const key of valueKeys) {
      const value = number(raw[key]);
      if (value !== null) { values[key] = value; seen.add(key); }
    }
    const cutOn = values.fuel_cut === 1;
    if (cutOn) cut++;
    if (values.afr !== undefined && (cutOn || values.afr <= 0)) { delete values.afr; filtered++; }
    const lat = number(raw.gps_latitude_deg), lng = number(raw.gps_longitude_deg);
    const geo = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lng, lat] : null;
    rows.push({ ...clock, geo, values, event: raw.event || (values.refuel_l > 0 ? 'refuel' : ''), phase: raw.route_phase || '' });
  }
  if (!rows.length) throw new Error('В файле нет строк с корректными временными метками.');
  if (!seen.size) throw new Error('В файле нет числовых показаний датчиков.');
  const useMonotonic = rows.every(row => row.mono !== null) && !rows.some((row, i) => i && row.mono < rows[i - 1].mono && row.wall > rows[i - 1].wall);
  const anchor = rows.find(row => row.wall !== null && row.mono !== null);
  for (const row of rows) row.tick = useMonotonic ? row.mono : row.wall ?? (anchor ? anchor.wall + row.mono - anchor.mono : row.mono);
  rows.sort((a, b) => a.tick - b.tick);
  const start = rows[0].tick;
  for (const row of rows) { row.t = (row.tick - start) / 1000; delete row.tick; }
  const available = valueKeys.filter(key => channels.has(key) || seen.has(key)).map(id => channels.get(id) || { id, label: id, unit: '', group: 'Прочее', step: false });
  return { rows, channels: available, skipped, cut, filtered };
}

export function nearest(rows, time) {
  let left = 0, right = rows.length - 1;
  while (left < right) {
    const mid = (left + right) >> 1;
    if (rows[mid].t < time) left = mid + 1;
    else right = mid;
  }
  return left > 0 && time - rows[left - 1].t < rows[left].t - time ? left - 1 : left;
}

export function duration(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const h = Math.floor(whole / 3600), m = Math.floor(whole / 60) % 60, s = whole % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function clockText(row) {
  if (row.wall === null) return 'Календарное время отсутствует';
  const offset = row.offset ?? 0;
  const date = new Date(row.wall + offset * 60000);
  if (!Number.isFinite(date.getTime())) return 'Календарное время отсутствует';
  const iso = date.toISOString();
  const zone = offset ? `UTC${offset > 0 ? '+' : '−'}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}:${String(Math.abs(offset) % 60).padStart(2, '0')}` : 'UTC';
  return `${iso.slice(0, 10).split('-').reverse().join('.')} · ${iso.slice(11, 23).replace(/\.000$/, '')} ${zone}`;
}
