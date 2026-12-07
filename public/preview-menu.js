(() => {
  const find = (id) => document.getElementById(id);
  const toggle = find('preview-menu-toggle');
  const panel = find('preview-menu-panel');
  const screen = find('preview-menu-screen');
  const image = find('preview-menu-image');
  const touches = find('preview-menu-targets');
  const actions = find('preview-menu-actions');
  const title = find('preview-menu-title');
  const status = find('preview-menu-status');
  const backButton = find('preview-menu-back');
  const simulationControls = find('preview-simulation-controls');
  const sensorNames = ['Температура ОЖ', 'Температура масла', 'Давление масла', 'Температура КПП',
    'Температура впуска', 'Температура выхлопа', 'Т/В смесь', 'Давление топлива'];
  const pages = {
    root: ['Настройки', '01-options'],
    appearance: ['Оформление', '02-appearance', 'root'],
    paint: ['Цвет кузова', '03-body-color', 'appearance'],
    scales: ['Цвет шкал', '04-gauge-color', 'appearance'],
    animation: ['Анимация', '05-animation', 'root'],
    tyres: ['Давление в шинах', '06-tire-pressure', 'animation'],
    shift: ['Shift Light', '07-shift-light', 'animation'],
    kombi: ['Приборная панель', '08-kombi', 'root'],
    upper: ['Верхний датчик', '09-upper-gauge', 'kombi', '10-upper-gauge-end'],
    lower: ['Нижний датчик', '11-lower-gauge', 'kombi', '12-lower-gauge-end'],
    service: ['Сервис', '13-service', 'root'],
    diagnostics: ['Диагностика подключения', '14-diagnostics', 'service', '15-diagnostics-end'],
  };
  const settings = { start: 'Первая', warmup: true, tyres: true, low: 18, high: 30, shift: true, rpm: 7000,
    step: 300, kombi: true, background: true, upper: 2, lower: 1 };
  const colors = { paint: '#262629', scales: '#ff7900' };
  let page;
  let endOfList = false;
  let colorDraft;

  function button(label, action, detail, pressed) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'preview-menu-button';
    control.disabled = !action;
    const name = document.createElement('span');
    name.textContent = label;
    control.append(name);
    if (detail) {
      const value = document.createElement('span');
      value.textContent = detail;
      control.append(value);
    }
    if (pressed !== undefined) control.setAttribute('aria-pressed', String(pressed));
    if (action) control.addEventListener('click', action);
    return control;
  }

  function hotspot(label, action, y, className = '') {
    const control = document.createElement('button');
    control.type = 'button';
    control.tabIndex = -1;
    control.className = `preview-menu-target ${className}`;
    if (!className) control.style.top = `${(y - 27) / 4.8}%`;
    control.title = label;
    control.addEventListener('pointerdown', (event) => event.preventDefault());
    control.addEventListener('click', action);
    touches.append(control);
  }

  function row(label, action, index, detail, pressed) {
    const control = button(label, action, detail, pressed);
    actions.append(control);
    if (action && index !== null) hotspot(label, action, 160 + index * 54);
    return control;
  }

  function link(key, index, detail = '›') {
    row(pages[key][0], () => open(key), index, detail);
  }

  function field(label, input, index) {
    const element = document.createElement('label');
    element.className = 'preview-menu-field';
    element.append(label, input);
    actions.append(element);
    if (index !== null) {
      hotspot(label, () => {
        input.focus();
        if (input instanceof HTMLSelectElement || input.type === 'color') input.showPicker?.();
      }, 160 + index * 54);
    }
  }

  function flag(key, label, index) {
    const control = row(label, () => {
      settings[key] = !settings[key];
      control.setAttribute('aria-pressed', String(settings[key]));
      control.lastElementChild.textContent = settings[key] ? 'Вкл.' : 'Выкл.';
    }, index, settings[key] ? 'Вкл.' : 'Выкл.', settings[key]);
  }

  function limit(key, label, index, min, max, step = 1, factor = 1) {
    const input = document.createElement('input');
    input.type = 'number';
    input.min = min / factor;
    input.max = max / factor;
    input.step = step / factor;
    input.value = settings[key] / factor;
    input.addEventListener('change', () => {
      const next = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber * factor : settings[key];
      settings[key] = Math.min(Number(input.max) * factor, Math.max(Number(input.min) * factor, Math.round(next / step) * step));
      input.value = settings[key] / factor;
    });
    field(label, input, index);
    return input;
  }

  function colorOptions() {
    const kind = page;
    const preset = find(kind === 'paint' ? 'paint-choice' : 'scale-choice');
    const select = preset.cloneNode(true);
    select.removeAttribute('id');
    select.add(new Option('Свой цвет', 'custom'));
    select.value = colorDraft;
    select.addEventListener('change', () => { colorDraft = select.value; });
    const color = document.createElement('input');
    color.type = 'color';
    color.value = colors[kind];
    color.addEventListener('input', () => { colorDraft = 'custom'; select.value = colorDraft; });
    field('Свободный выбор цвета', color, null);
    hotspot('Свободный выбор цвета', () => { color.focus(); color.showPicker?.(); }, 218);
    field('Базовые цвета', select, 3);
    row('Сброс к стандартному', () => {
      colorDraft = kind === 'paint' ? 'black' : 'orange';
      select.value = colorDraft;
      color.value = kind === 'paint' ? '#262629' : '#ff7900';
    }, 4);
    row('Применить', () => {
      colors[kind] = color.value;
      if (colorDraft !== 'custom') {
        preset.value = colorDraft;
        preset.dispatchEvent(new Event('change', { bubbles: true }));
      }
      open('appearance');
      message('Цвет выбран в макете');
    }, 5);
  }

  function listNavigation(startIndex = null, endIndex = null) {
    row(endOfList ? 'К началу списка' : 'Продолжение списка', () => {
      endOfList = !endOfList;
      render();
      title.focus({ preventScroll: true });
    }, endOfList ? endIndex : startIndex, endOfList ? '↑' : '↓');
  }

  function sensors() {
    const same = page;
    const other = page === 'upper' ? 'lower' : 'upper';
    const offset = endOfList ? 2 : 0;
    sensorNames.slice(offset, offset + 6).forEach((label, index) => {
      const id = offset + index;
      const occupied = settings[other] === id;
      row(label, occupied ? null : () => { settings[same] = id; open('kombi'); }, index,
        occupied ? 'На другой шкале' : settings[same] === id ? 'Выбран' : '');
    });
    listNavigation();
  }

  const entries = {
    root() {
      link('appearance', 0);
      link('animation', 1);
      link('kombi', 2, settings.kombi ? 'Вкл. ›' : 'Выкл. ›');
      row('HUD', null, 3, 'Скоро');
      link('service', 4);
    },
    appearance() {
      const scene = document.createElement('select');
      for (const value of ['Первая', 'Вторая']) scene.add(new Option(value));
      scene.value = settings.start;
      scene.addEventListener('change', () => { settings.start = scene.value; });
      field('Стартовая сцена', scene, 0);
      link('paint', 1);
      link('scales', 2);
    },
    paint: colorOptions,
    scales: colorOptions,
    animation() { flag('warmup', 'Прогрев двигателя', 0); link('tyres', 1); link('shift', 2); },
    tyres() {
      flag('tyres', 'Показывать', 0);
      const low = limit('low', 'Показывать ниже, бар', 1, 0, settings.high, 1, 10);
      const high = limit('high', 'Показывать выше, бар', 2, settings.low, 50, 1, 10);
      low.addEventListener('change', () => { high.min = settings.low / 10; });
      high.addEventListener('change', () => { low.max = settings.high / 10; });
    },
    shift() {
      flag('shift', 'Показывать', 0);
      limit('rpm', 'Порог мигания, об/мин', 1, 5000, 8000, 100);
      limit('step', 'Шаг сегментов, об/мин', 2, 100, 500, 100);
    },
    kombi() {
      flag('kombi', 'Показывать', 0);
      flag('background', 'Фоновый режим', 1);
      link('upper', 2, sensorNames[settings.upper]);
      link('lower', 3, sensorNames[settings.lower]);
    },
    upper: sensors,
    lower: sensors,
    service() { link('diagnostics', 0); row('Логи на USB', () => message('Для выгрузки логов подключите USB-накопитель к мультимедиа Supra.'), 1); },
    diagnostics() { listNavigation(5, 0); },
  };

  function message(text) {
    status.textContent = text;
  }

  function render() {
    const [label, first, parent, last] = pages[page];
    message('');
    title.textContent = label;
    image.src = `assets/supra-lvgl/${endOfList ? last : first}.png`;
    image.alt = `Экран Supra+ «${label}»${endOfList ? ', продолжение списка' : ''}`;
    backButton.disabled = !parent;
    actions.replaceChildren();
    actions.scrollTop = 0;
    touches.replaceChildren();
    hotspot(parent ? 'Назад' : 'Закрыть настройки', back, 240, 'preview-menu-dial');
    entries[page]();
  }

  function open(key = 'root') {
    page = key;
    endOfList = false;
    if (key === 'paint' || key === 'scales') colorDraft = find(key === 'paint' ? 'paint-choice' : 'scale-choice').value;
    render();
    find('preview').setAttribute('data-menu-open', '');
    simulationControls.inert = true;
    screen.hidden = panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    title.focus({ preventScroll: true });
  }

  function close() {
    page = undefined;
    screen.hidden = panel.hidden = true;
    find('preview').removeAttribute('data-menu-open');
    simulationControls.inert = false;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus({ preventScroll: true });
  }

  function back() {
    const parent = pages[page][2];
    if (parent) open(parent);
    else close();
  }

  toggle.hidden = false;
  toggle.addEventListener('click', () => { if (page) close(); else open(); });
  backButton.addEventListener('click', back);
  find('preview-menu-close').addEventListener('click', close);
  screen.addEventListener('wheel', (event) => {
    if (!page || !pages[page][3] || !event.deltaY) return;
    event.preventDefault();
    const showEnd = event.deltaY > 0;
    if (showEnd !== endOfList) { endOfList = showEnd; render(); }
  }, { passive: false });
  find('preview').addEventListener('keydown', (event) => {
    if (page && event.key === 'Escape') { event.preventDefault(); back(); }
  });
})();
