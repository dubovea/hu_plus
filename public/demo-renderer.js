// Canvas draws the native 1280x480 artwork; telemetry comes from demo-model.js.
class SupraCanvas {
  constructor(canvas, onFrame) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.onFrame = onFrame;
    this.model = new SupraDemo.Simulator();
    this.frame = this.model.advance(0);
    this.cache = new Map();
    this.running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.visible = false;
    this.raf = null;
    this.last = null;
    this.ready = false;
    this.observer = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.schedule(); });
    this.observer.observe(canvas.parentElement);
    document.addEventListener('visibilitychange', () => this.schedule());
    for (const dialog of document.querySelectorAll('dialog')) new MutationObserver(() => this.schedule()).observe(dialog, { attributes: true, attributeFilter: ['open'] });
  }
  load(path) {
    if (!this.cache.has(path)) {
      const promise = new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => { this.cache.delete(path); reject(new Error(`Cannot load ${path}`)); };
        image.src = path;
      });
      this.cache.set(path, promise);
    }
    return this.cache.get(path);
  }
  async prepare(config) {
    const common = ['regular', 'bold', 'peak', 'tyre-warning', 'light-green', 'light-orange', 'light-red', 'pressure-ticks', 'engine-cold', 'engine-normal', 'engine-hot'];
    const themed = ['main-base', 'main-full', 'second-base', 'second-full', 'pressure', 'dot'];
    const names = [...common, ...themed];
    const files = [...common.map(name => `assets/preview/runtime/${name}.webp`), ...themed.map(name => `assets/preview/runtime/${name}-${config.scale}.webp`)];
    names.push('car', 'top');
    files.push(`assets/preview/car-${config.paint}.webp`, `assets/preview/top-${config.paint}.webp`);
    const images = await Promise.all(files.map(path => this.load(path)));
    return Object.fromEntries(names.map((name, index) => [name, images[index]]));
  }
  commit(config, images) {
    this.config = { ...config };
    this.images = images;
    this.ready = true;
    this.canvas.hidden = false;
    this.canvas.parentElement.classList.add('demo-ready');
    this.draw();
    this.schedule();
  }
  setRunning(running) { this.running = running; this.schedule(); this.draw(); }
  restart() { this.frame = this.model.reset(); this.last = null; this.draw(); this.schedule(); }
  canTick() { return this.ready && this.running && this.visible && !document.hidden && !document.querySelector('dialog[open]'); }
  schedule() {
    if (!this.canTick()) {
      if (this.raf !== null) cancelAnimationFrame(this.raf);
      this.raf = null;
      this.last = null;
      return;
    }
    if (this.raf !== null) return;
    const tick = (now) => {
      this.raf = null;
      if (!this.canTick()) { this.last = null; return; }
      if (this.last === null) this.last = now;
      if (now - this.last >= 66) {
        this.frame = this.model.advance(Math.min((now - this.last) / 1000, .25));
        this.last = now;
        this.draw();
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  field(field, value) {
    const [face, width, height] = supraGeometry.fontMetrics[field.style];
    const advances = supraGeometry.advances[face];
    const text = (field.decimals ? value.toFixed(1) : ['HOUR', 'MINUTE'].includes(field.key) ? String(Math.round(value)).padStart(2, '0') : String(Math.round(value))) + (field.unit || '');
    const [x, y, w, h] = field.rect;
    let offset = field.anchor;
    if (field.align === 'right') offset -= [...text].reduce((sum, char) => sum + advances[supraGeometry.symbols.indexOf(char)] * width, 0);
    const ctx = this.ctx;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    for (const char of text) {
      const index = supraGeometry.symbols.indexOf(char);
      if (index < 0) continue;
      ctx.drawImage(this.images[face], index * 32, 0, 32, 48, Math.round(offset), field.baseline - Math.round(36 * height), Math.round(32 * width), Math.round(48 * height));
      offset += advances[index] * width;
    }
    ctx.restore();
  }
  bar(bar, value, full) {
    const fraction = SupraDemo.fraction(bar, value);
    const end = SupraDemo.edge(bar, value);
    const left = Math.min(bar.start, end);
    const width = Math.abs(bar.start - end);
    if (width <= 0) return;
    const [, y, , height] = bar.rect;
    this.ctx.drawImage(full, left, y, width, height, left, y, width, height);
    return fraction;
  }
  pressure(bar, value) {
    const fraction = SupraDemo.fraction(bar, value);
    if (fraction <= 0) return;
    const outline = supraGeometry.pressureOutline;
    let shape;
    for (let i = 1; i < outline.length; i++) {
      const a = outline[i - 1], b = outline[i];
      if (fraction <= b.fraction) {
        const t = (fraction - a.fraction) / (b.fraction - a.fraction);
        shape = ['top_x', 'bottom_x', 'bottom_y'].map(key => a[key] + (b[key] - a[key]) * t);
        break;
      }
    }
    const [top, bottom, depth] = shape;
    const [x, y, width] = bar.rect;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(bar.key === 'BOOST' ? x + width - 1 : x + 1, y + 3);
    if (bar.key === 'BOOST') ctx.scale(-1, 1);
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(top, 0); ctx.lineTo(bottom, depth); ctx.lineTo(0, 27); ctx.closePath(); ctx.clip();
    ctx.drawImage(this.images.pressure, 0, 0, top, 77);
    ctx.drawImage(this.images['pressure-ticks'], 0, 0);
    ctx.restore();
  }
  main() {
    const ctx = this.ctx, values = this.frame.values;
    ctx.drawImage(this.images['main-base'], 0, 0);
    for (const bar of supraGeometry.bars) {
      if (['OIL', 'BOOST'].includes(bar.key)) this.pressure(bar, values[bar.key]);
      else this.bar(bar, values[bar.key], this.images['main-full']);
    }
    for (const field of supraGeometry.fields) this.field(field, values[field.key]);
    const [x, y] = supraGeometry.carRect;
    if (this.frame.warmup) {
      const temp = values.OIL_TEMP;
      const from = temp < 90 ? 'engine-cold' : 'engine-normal';
      const to = temp < 90 ? 'engine-normal' : 'engine-hot';
      const blend = SupraDemo.clamp(temp < 90 ? (temp - 30) / 60 : (temp - 90) / 40, 0, 1);
      ctx.drawImage(this.images[from], 460, 270);
      ctx.globalAlpha = blend; ctx.drawImage(this.images[to], 460, 270); ctx.globalAlpha = 1;
    } else ctx.drawImage(this.images.car, x, y);
    const lights = SupraDemo.shiftLights(values.RPM, this.frame.elapsed);
    [158, 296, 434, 710, 848, 986].forEach((position, index) => {
      if (index >= lights.count) return;
      const color = lights.flashing || index === 5 ? 'red' : index === 0 ? 'green' : 'orange';
      ctx.drawImage(this.images[`light-${color}`], position, 17);
    });
  }
  second() {
    const ctx = this.ctx, { values, peaks } = this.frame;
    ctx.drawImage(this.images['second-base'], 0, 0);
    ctx.drawImage(this.images.top, ...supraGeometry.topRect.slice(0, 2));
    for (const [index, [bar, field]] of supraGeometry.second.entries()) {
      this.bar(bar, values[bar.key], this.images['second-full']);
      this.field(field, values[field.key]);
      const x = SupraDemo.edge(bar, peaks[bar.key]) - 10;
      const y = supraGeometry.rowY[index % 4] - (index % 2 === 0 ? 10 : 8);
      ctx.save(); ctx.translate(x, y);
      if (index % 2 === 0) { ctx.translate(0, this.images.peak.height); ctx.scale(1, -1); }
      ctx.drawImage(this.images.peak, 0, 0); ctx.restore();
    }
    ctx.drawImage(this.images.dot, 622 + this.frame.gx * 78, 222 - this.frame.gy * 78);
    // Tyre readouts must be painted AFTER the opaque car/grid tile.
    for (const field of supraGeometry.tyres) this.field(field, values[field.key]);
    ['FL', 'RL', 'FR', 'RR'].forEach((suffix, index) => {
      if (values[`PSI_${suffix}`] >= 1.8) return;
      const [x, y] = supraGeometry.warnings[index];
      ctx.drawImage(this.images['tyre-warning'], x, y + (index % 2 ? 2 : 7));
    });
  }
  draw() {
    if (!this.ready) return;
    if (this.config.scene === 'main') this.main(); else this.second();
    this.canvas.dataset.scene = this.config.scene;
    this.canvas.dataset.telemetry = JSON.stringify(this.frame);
    this.onFrame?.(this.frame, this.running);
  }
}
