// The website preview is assembled from SupraDash artwork, with demo signals.
(() => {
  const $ = (selector) => document.querySelector(selector);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const screen = $('#interactive-screen');
  const base = $('#preview-base');
  const car = $('#preview-car');
  const paint = $('#paint-choice');
  const scale = $('#scale-choice');
  const quick = $('#quick-demo');
  const demo = $('#demo-dialog');
  const full = $('#plugin-dialog');
  let readoutSecond = -1;
  const renderer = new SupraCanvas($('#preview-canvas'), (frame, running) => {
    const toggle = $('#demo-toggle');
    const label = running ? 'Приостановить демо' : 'Продолжить демо';
    toggle.setAttribute('aria-pressed', String(!running));
    if (toggle.getAttribute('aria-label') !== label) {
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
      toggle.innerHTML = running ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7Z"/></svg>';
    }
    const seconds = Math.floor(frame.elapsed);
    const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    $('#demo-phase').textContent = `Демо · ${running ? frame.phase.toLowerCase() : 'пауза'} · ${time}`;
    if (seconds !== readoutSecond) {
      readoutSecond = seconds;
      const v = frame.values;
      $('#demo-readouts').textContent = `Демонстрационные показания: ${v.RPM} об/мин, масло ${v.OIL_TEMP} °C, ОЖ ${v.COOLANT} °C, давление масла ${v.OIL} бар, наддув ${v.BOOST} бар. Шины: передняя левая ${v.PSI_FL} бар, передняя правая ${v.PSI_FR} бар, задняя левая ${v.PSI_RL} бар, задняя правая ${v.PSI_RR} бар.`;
    }
  });
  $('#demo-toggle').addEventListener('click', () => renderer.setRunning(!renderer.running));
  $('#demo-restart').addEventListener('click', () => renderer.restart());
  motion.addEventListener('change', () => { if (motion.matches) renderer.setRunning(false); });
  let trigger;
  let revision = 0;
  let selectedFeature = 'warmup';
  let state = { scene: 'main', paint: 'black', scale: 'orange' };
  let displayed = { ...state };
  const features = {
    main: [
      { id: 'warmup', label: 'Прогрев', title: 'Прогрев по температуре масла', text: 'В начале работы вместо кузова появляется двигатель. Его цвет меняется от синего через зелёный к красному по мере роста температуры масла. Анимацию можно отключить в OPTION. В живом демо прогрев ускорен. Нажмите эту метку или круговую стрелку, чтобы показать его сначала.', point: [50, 60], region: [35.6, 55, 28.8, 40] },
      { id: 'shift', label: 'Shift Light', title: 'Переключение в нужный момент', text: 'Первый сегмент включается на 5 200 об/мин. По умолчанию следующий появляется каждые 300 об/мин, а при 7 000 все мигают красным. В OPTION доступны порог 5 000–8 000 и шаг 100–500 об/мин.', point: [71, 8], region: [11.8, 2, 76.4, 14] },
      { id: 'pressure', label: 'Давление', title: 'Показания и заполнение шкал', text: 'Слева — давление масла на шкале 0–8 бар. Справа — наддув на обратной шкале 2–0 бар: заполнение идёт от правого края. Цифры и заполнение рассчитаны из одних демоданных.', point: [83, 59], region: [67.7, 54, 25, 35] },
    ],
    second: [
      { id: 'peaks', label: 'Пики · 30 с', title: 'Максимум за последние 30 секунд', text: 'Отдельные маркеры на шкалах сохраняют максимальные показания за скользящее окно 30 секунд. Текущие значения продолжают меняться, а старый максимум исчезает, когда выходит из этого окна.', point: [34, 49], region: [5.5, 1, 27, 94] },
      { id: 'tyres', label: 'Шины', title: 'Давление и температура каждого колеса', text: 'У каждого колеса — своё давление в барах и температура в °C. При давлении ниже 1,8 бар появляется красное предупреждение. Показания шин можно включить или скрыть в OPTION.', point: [38.7, 50], region: [37.5, 13, 25, 77] },
      { id: 'gforce', label: 'Перегрузки', title: 'Ускорение и торможение наглядно', text: 'Точка рядом с видом автомобиля сверху показывает продольную и поперечную перегрузки. Цифровые показания и шкалы по бокам позволяют одновременно следить за телеметрией двигателя.', point: [64, 51], region: [38.5, 27, 23, 43] },
    ],
  };
  // All explanations share a grid cell. Invisible copies reserve the longest
  // intrinsic height at every viewport/font size without resize measurements.
  for (const item of Object.values(features).flat()) {
    const reserve = document.createElement('div');
    reserve.className = 'explanation-sizing';
    reserve.setAttribute('aria-hidden', 'true');
    reserve.inert = true;
    const title = document.createElement('strong');
    title.textContent = item.title;
    const text = document.createElement('p');
    text.textContent = item.text;
    reserve.append(title, text);
    $('#preview-explanation').append(reserve);
  }
  for (const item of supraPreview.paints) paint.add(new Option(item.label, item.id));
  for (const item of supraPreview.scales) scale.add(new Option(item.label, item.id));
  paint.value = state.paint;
  scale.value = state.scale;

  const paintColors = { black: '#262629', darkgrey: '#55575a', silver: '#b8bdc3', white: '#f3f3f1', red: '#df303a', orange: '#ed781e', yellow: '#f5c536', mintgreen: '#a5d7b2', green: '#379b5c', darkgreen: '#23563f', lightblue: '#75bfe4', blue: '#3a6fb0', darkblue: '#233b64', darkpink: '#a53c75', purple: '#80549d' };
  const scaleColors = { orange: '#ff7900', crimson: '#cc0f37', blue: '#14a2f4', red: '#d71e28', yellow: '#ffd521', green: '#26d45a', teal: '#0ad4b6', violet: '#9d4af2', pink: '#fa5ea6', white: '#eef0f5' };
  function configureLinks() {
    const body = supraPreview.paints.find((item) => item.id === displayed.paint).label;
    const gauges = supraPreview.scales.find((item) => item.id === displayed.scale).label.toLowerCase();
    const text = `Здравствуйте! Хочу обсудить установку Supra+ для Toyota Supra. Цвет кузова: ${body.toLowerCase()}. Шкалы: ${gauges}.`;
    const url = new URL('https://t.me/btrn_alx');
    url.searchParams.set('text', text);
    for (const link of document.querySelectorAll('[data-configuration-contact]')) link.href = url.href;
    $('#paint-wrap').style.setProperty('--swatch', paintColors[displayed.paint]);
    $('#scale-wrap').style.setProperty('--swatch', scaleColors[displayed.scale]);
    $('#mobile-configuration').textContent = `${body} · ${gauges} шкалы`;
    for (const preset of document.querySelectorAll('[data-preset]')) {
      preset.setAttribute('aria-pressed', String(preset.dataset.preset === `${displayed.paint}:${displayed.scale}`));
    }
  }

  function explain(id, restart = false) {
    const item = features[displayed.scene].find((feature) => feature.id === id) || features[displayed.scene][0];
    selectedFeature = item.id;
    if (restart && item.id === 'warmup') renderer.restart();
    $('#explanation-title').textContent = item.title;
    $('#explanation-text').textContent = item.text;
    for (const button of document.querySelectorAll('[data-feature]')) {
      button.setAttribute('aria-pressed', String(button.dataset.feature === item.id));
    }
    const region = document.createElement('span');
    region.className = 'preview-region';
    [region.style.left, region.style.top, region.style.width, region.style.height] = item.region.map((value) => `${value}%`);
    $('#preview-regions').replaceChildren(region);
  }

  function featureControls() {
    const buttons = [];
    const hotspots = [];
    features[displayed.scene].forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${index + 1} · ${item.label}`;
      button.dataset.feature = item.id;
      button.setAttribute('aria-controls', 'preview-explanation');
      button.addEventListener('click', () => explain(item.id, true));
      buttons.push(button);
      const hotspot = button.cloneNode(false);
      hotspot.textContent = String(index + 1);
      hotspot.className = 'preview-hotspot';
      hotspot.setAttribute('aria-label', item.title);
      hotspot.style.left = `${item.point[0]}%`;
      hotspot.style.top = `${item.point[1]}%`;
      hotspot.addEventListener('click', () => explain(item.id, true));
      hotspots.push(hotspot);
    });
    $('#preview-features').replaceChildren(...buttons);
    $('#preview-hotspots').replaceChildren(...hotspots);
    explain(selectedFeature);
  }

  const imageCache = new Map();
  function preload(source) {
    if (!imageCache.has(source)) {
      const task = new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(source);
        image.onerror = () => { imageCache.delete(source); reject(new Error('Preview image unavailable')); };
        image.src = source;
      });
      imageCache.set(source, task);
    }
    return imageCache.get(source);
  }

  async function renderPreview() {
    const request = ++revision;
    const next = { ...state };
    const sources = [`assets/preview/${next.scene}-${next.scale}.webp`, `assets/preview/${next.scene === 'main' ? 'car' : 'top'}-${next.paint}.webp`];
    screen.setAttribute('aria-busy', 'true');
    $('#preview-error').hidden = true;
    try {
      const [, runtimeImages] = await Promise.all([Promise.all(sources.map(preload)), renderer.prepare(next)]);
      if (request !== revision) return;
      base.src = sources[0];
      car.src = sources[1];
      car.width = next.scene === 'main' ? 368 : 336;
      car.height = next.scene === 'main' ? 192 : 320;
      screen.dataset.scene = next.scene;
      if (next.paint !== displayed.paint && renderer.frame.warmup) renderer.frame = renderer.model.advance(12 - renderer.frame.elapsed % 64);
      renderer.commit(next, runtimeImages);
      displayed = next;
      const label = next.scene === 'main' ? 'Первая приборная сцена' : 'Вторая сцена телеметрии';
      base.alt = `${label} Supra+. Кузов: ${paint.selectedOptions[0].textContent.toLowerCase()}, шкалы: ${scale.selectedOptions[0].textContent.toLowerCase()}. Демонстрационные показания.`;
      for (const button of document.querySelectorAll('[data-scene]')) button.setAttribute('aria-pressed', String(button.dataset.scene === next.scene));
      featureControls();
      configureLinks();
      if (!motion.matches) screen.animate([{ opacity: 0.7 }, { opacity: 1 }], { duration: 180 });
    } catch {
      if (request !== revision) return;
      $('#preview-error').hidden = false;
      state = { ...displayed };
      paint.value = state.paint;
      scale.value = state.scale;
    } finally {
      if (request === revision) screen.setAttribute('aria-busy', 'false');
    }
  }
  for (const input of [paint, scale]) input.addEventListener('change', () => {
    state.paint = paint.value;
    state.scale = scale.value;
    renderPreview();
  });
  for (const button of document.querySelectorAll('[data-scene]')) button.addEventListener('click', () => {
    state.scene = button.dataset.scene;
    selectedFeature = features[state.scene][0].id;
    renderPreview();
  });
  for (const button of document.querySelectorAll('[data-preset]')) button.addEventListener('click', () => {
    [state.paint, state.scale] = button.dataset.preset.split(':');
    paint.value = state.paint;
    scale.value = state.scale;
    renderPreview();
  });
  for (const button of document.querySelectorAll('[data-explain]')) button.addEventListener('click', async () => {
    [state.scene, selectedFeature] = button.dataset.explain.split(':');
    await renderPreview();
    if (selectedFeature === 'warmup') renderer.restart();
    $('#preview').scrollIntoView({ behavior: motion.matches ? 'instant' : 'smooth', block: 'center' });
  });

  for (const button of document.querySelectorAll('[data-play-demo]')) button.addEventListener('click', () => {
    trigger = button;
    $('#video-player').pause();
    demo.showModal();
    $('#demo-play-error').hidden = true;
    if (!quick.getAttribute('src')) quick.src = 'assets/supra-plus-quick-demo.mp4';
    quick.currentTime = 0;
    quick.play().catch(() => { $('#demo-play-error').hidden = false; });
  });
  $('#demo-close').addEventListener('click', () => demo.close());
  demo.addEventListener('click', (event) => {
    if (event.target !== demo) return;
    const rect = demo.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) demo.close();
  });
  demo.addEventListener('close', () => { quick.pause(); trigger?.focus({ preventScroll: true }); });
  $('#demo-more').addEventListener('click', () => demo.close());
  for (const link of document.querySelectorAll('[data-full-video], #demo-more')) link.addEventListener('click', () => {
    const observer = new MutationObserver(() => {
      if (!full.open) return;
      observer.disconnect();
      $('#plugin-video').scrollIntoView({ block: 'start' });
      $('#video-player').focus({ preventScroll: true });
    });
    observer.observe(full, { attributes: true, attributeFilter: ['open'] });
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) quick.pause(); });

  if ('IntersectionObserver' in window) {
    const reveal = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        reveal.unobserve(entry.target);
        if (!motion.matches) entry.target.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 400, easing: 'ease-out' });
      }
    }, { threshold: 0.08 });
    document.querySelectorAll('[data-reveal], .plugin-card').forEach((item) => reveal.observe(item));
  }
  featureControls();
  configureLinks();
  renderPreview();
})();
