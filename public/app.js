const find = (selector) => document.querySelector(selector);
const grid = find('#catalog-grid');
const dialog = find('#plugin-dialog');
const gallery = find('#plugin-gallery');
const video = find('#video-player');
const platforms = [...document.querySelectorAll('[data-platform]')];
const filters = [...document.querySelectorAll('[data-filter]')];
const cardShots = new Map();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let currentPlugin;
let previousFocus;
let activePlatform = 'supra';
let activeCategory = 'all';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function makeCard(plugin, index) {
  const card = element('article', '', 'plugin-card');
  const body = element('a', '', 'card-body');
  const linkText = 'Подробнее';
  if (plugin.refinement) body.append(element('span', plugin.refinement, 'development-status'));
  if (plugin.development) body.append(element('span', 'В разработке', 'development-status'));
  body.append(element('h3', plugin.name), element('p', plugin.summary), element('span', linkText, 'card-link'));
  body.href = `#plugin-${plugin.id}`;
  body.setAttribute('aria-label', `${plugin.name} — ${linkText.toLowerCase()}`);
  card.dataset.platform = plugin.platform;
  card.dataset.category = plugin.category;
  card.append(makeCarousel(plugin, { priority: index < 2 }), body);
  return card;
}

function updateCatalog() {
  for (const button of platforms) button.setAttribute('aria-pressed', String(button.dataset.platform === activePlatform));
  const categories = new Set(catalog.filter(plugin => plugin.platform === activePlatform).map(plugin => plugin.category));
  find('#category-filters').hidden = categories.size === 0;
  for (const filter of filters) {
    filter.hidden = filter.dataset.filter !== 'all' && !categories.has(filter.dataset.filter);
    filter.setAttribute('aria-pressed', String(filter.dataset.filter === activeCategory));
  }

  let visibleCount = 0;
  for (const card of grid.children) {
    card.hidden = card.dataset.platform !== activePlatform ||
      (activeCategory !== 'all' && card.dataset.category !== activeCategory);
    if (!card.hidden) visibleCount += 1;
  }
  const empty = find('#catalog-empty');
  empty.hidden = visibleCount > 0;
  const brand = platforms.find(button => button.dataset.platform === activePlatform).textContent;
  empty.textContent = categories.size ? 'В этой категории пока нет плагинов.' : `Плагины для ${brand} появятся здесь после публикации.`;
  find('#catalog-status').textContent = visibleCount ? `${brand}. Показано плагинов: ${visibleCount}` : empty.textContent;
}

function makeCarousel(plugin, { detail = false, priority = false } = {}) {
  const { shots } = plugin;
  const multiple = shots.length > 1;
  const root = element('div', '', detail ? 'carousel gallery' : 'carousel plugin-preview');
  const stage = element('div', '', 'carousel-stage');
  const viewport = element('div', '', 'carousel-viewport');
  const status = element('span', '', detail ? 'gallery-caption' : 'sr-only');
  const start = detail ? (cardShots.get(plugin.id) ?? 0) : 0;
  const blurPreview = plugin.development && plugin.blurPreview !== false;
  if (blurPreview) root.classList.add('development-preview');
  let selected = start;

  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', `Кадры ${plugin.name}`);
  if (multiple) root.setAttribute('aria-roledescription', 'карусель');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  const slides = shots.map(([file, caption, width = 1280, height = 480], index) => {
    const slide = element('div', '', 'carousel-slide');
    const image = element('img');
    image.width = width;
    image.height = height;
    image.alt = caption;
    image.loading = detail || (priority && index === 0) ? 'eager' : 'lazy';
    image.decoding = 'async';
    image.draggable = false;
    image.src = `assets/${file}`;
    slide.append(image);
    return slide;
  });
  viewport.append(...slides);
  stage.append(viewport);
  if (blurPreview) {
    stage.append(element('span', 'В разработке', 'development-overlay'));
  }
  root.append(stage);

  const dots = [];
  if (multiple) {
    const controls = find('#carousel-controls').content.cloneNode(true);
    const indicators = controls.querySelector('.carousel-indicators');
    for (const button of controls.querySelectorAll('[data-step]')) {
      button.addEventListener('click', () => move(selected + Number(button.dataset.step)));
    }
    for (let index = 0; index < shots.length; index += 1) {
      const dot = element('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', `Кадр ${index + 1} из ${shots.length}`);
      dot.addEventListener('click', () => move(index));
      dots.push(dot);
    }
    indicators.append(...dots);
    stage.append(controls.querySelector('.carousel-arrows'));
    root.append(indicators);
    root.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      move(selected + (event.key === 'ArrowLeft' ? -1 : 1));
    });
    let settle;
    let touching = false;
    function settleSlide() {
      clearTimeout(settle);
      if (touching) return;
      settle = setTimeout(() => {
        const width = viewport.clientWidth;
        if (!width) return;
        const visible = Math.max(0, Math.min(Math.round(viewport.scrollLeft / width), shots.length - 1));
        if (visible !== selected || Math.abs(viewport.scrollLeft - visible * width) > 1) move(visible, true);
      }, 140);
    }
    viewport.addEventListener('scroll', settleSlide, { passive: true });
    viewport.addEventListener('touchstart', () => {
      touching = true;
      clearTimeout(settle);
    }, { passive: true });
    for (const event of ['touchend', 'touchcancel']) {
      viewport.addEventListener(event, () => {
        touching = false;
        settleSlide();
      }, { passive: true });
    }
  } else {
    viewport.classList.add('carousel-static');
  }

  if (detail) {
    const toolbar = element('div', '', 'gallery-toolbar');
    toolbar.append(status);
    root.append(toolbar);
  } else if (multiple) {
    root.append(status);
  }

  function update(index) {
    selected = index;
    for (let position = 0; position < slides.length; position += 1) {
      slides[position].setAttribute('aria-hidden', String(position !== index));
      dots[position]?.setAttribute('aria-current', position === index ? 'true' : 'false');
    }
    const activeDot = dots[index];
    if (activeDot) {
      const indicators = activeDot.parentElement;
      const dotBounds = activeDot.getBoundingClientRect();
      const indicatorsBounds = indicators.getBoundingClientRect();
      if (dotBounds.left < indicatorsBounds.left || dotBounds.right > indicatorsBounds.right) {
        indicators.scrollLeft += dotBounds.left < indicatorsBounds.left
          ? dotBounds.left - indicatorsBounds.left
          : dotBounds.right - indicatorsBounds.right;
      }
    }
    const [, caption] = shots[index];
    status.textContent = multiple ? `${caption} · ${index + 1} из ${shots.length}` : caption;
    if (!detail) cardShots.set(plugin.id, index);
  }

  function move(index, instant = false) {
    const next = (index + shots.length) % shots.length;
    const animate = !instant && !reducedMotion.matches && Math.abs(next - selected) === 1;
    update(next);
    viewport.scrollTo({ left: next * viewport.clientWidth, behavior: animate ? 'smooth' : 'instant' });
  }

  update(start);
  if (start > 0) requestAnimationFrame(() => move(start, true));
  return root;
}

function updateVideo(recording) {
  video.pause();
  find('#plugin-video').hidden = !recording;
  if (!recording) return;

  const source = `assets/${recording.file}`;
  if (video.getAttribute('src') !== source) {
    video.src = source;
    video.load();
  }
  video.width = recording.width ?? 1280;
  video.height = recording.height ?? 480;
  video.poster = `assets/${recording.poster}`;
  find('#video-title').textContent = recording.title;
  find('#video-caption').textContent = recording.caption;
}

function makeFeature(feature) {
  if (typeof feature === 'string') return element('li', feature);

  const [title, description] = feature;
  const item = element('li', '', 'feature-explanation');
  item.append(element('h4', title), element('p', description));
  return item;
}

function syncDialog() {
  const plugin = catalog.find(({ id }) => location.hash === `#plugin-${id}`);
  if (!plugin) {
    if (dialog.open) dialog.close();
    return;
  }
  if (dialog.open && plugin === currentPlugin) return;

  currentPlugin = plugin;
  if (plugin.platform !== activePlatform) {
    activePlatform = plugin.platform;
    activeCategory = 'all';
    updateCatalog();
  }
  find('#plugin-title').textContent = plugin.name;
  find('#plugin-summary').textContent = plugin.summary;
  find('#plugin-development').hidden = !plugin.development;
  find('#plugin-refinement').hidden = !plugin.refinement;
  find('#plugin-refinement').textContent = plugin.refinement || '';
  const features = element('ul');
  features.append(...plugin.features.map(makeFeature));
  find('#plugin-features').replaceChildren(features);
  find('#plugin-signals').replaceChildren(...plugin.signals.map(([name, source]) => {
    const row = element('div');
    row.append(element('dt', name), element('dd', source));
    return row;
  }));
  find('#plugin-note').textContent = plugin.note;
  gallery.replaceChildren(makeCarousel(plugin, { detail: true }));
  updateVideo(plugin.video);
  find('#plugin-contact').hidden = Boolean(plugin.development);
  if (!dialog.open) {
    const active = document.activeElement;
    previousFocus = active instanceof HTMLAnchorElement && active.hash === location.hash ? active : null;
    dialog.showModal();
  }
  dialog.scrollTop = 0;
}

for (const button of platforms) {
  button.addEventListener('click', () => {
    if (activePlatform === button.dataset.platform) return;
    activePlatform = button.dataset.platform;
    activeCategory = 'all';
    updateCatalog();
  });
}
for (const filter of filters) {
  filter.addEventListener('click', () => {
    activeCategory = filter.dataset.filter;
    updateCatalog();
  });
}
window.addEventListener('hashchange', syncDialog);
find('.dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
dialog.addEventListener('close', () => {
  video.pause();
  if (location.hash === `#plugin-${currentPlugin?.id}`) {
    history.replaceState(null, '', '#plugins');
    const target = previousFocus || find('#catalog-title');
    target.focus({ preventScroll: Boolean(previousFocus) });
  }
  previousFocus = null;
});
find('#plugin-contact').addEventListener('click', (event) => {
  event.preventDefault();
  location.hash = 'installation';
  dialog.close();
  find('#installation').scrollIntoView();
  find('#installation-title').focus({ preventScroll: true });
});

grid.replaceChildren(...catalog.map(makeCard));
updateCatalog();
syncDialog();
