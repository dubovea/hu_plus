// Deterministic synthetic telemetry, independent of drawing and the DOM.
const SupraDemo = (() => {
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const tenth = (value) => Math.round(value * 10) / 10;
  function sample(seconds) {
    const t = seconds % 64;
    const warmup = t < 12;
    const cycle = ((t - 12 + 640) % 10) / 10;
    const load = warmup ? 0.08 : Math.sin(cycle * Math.PI) ** 1.5;
    const rpm = Math.round(warmup ? 950 + 180 * Math.sin(t * .5) : 1300 + 5900 * load);
    const oil = Math.round(warmup ? 32 + 58 * t / 12 : 90 + 13 * (t - 12) / 52 + 2 * Math.sin(t * .22));
    const values = {
      RPM: rpm, OIL_TEMP: oil,
      COOLANT: Math.round(warmup ? 40 + 44 * t / 12 : 88 + 6 * Math.sin(t * .13)),
      OIL: tenth(Math.min(5.9, 2 + rpm / 1800 + .15 * Math.sin(t))),
      BOOST: tenth(warmup ? 0 : 1.7 * load),
      GEAR: Math.round(warmup ? 43 + 22 * t / 12 : 74 + 9 * Math.sin(t * .06)),
      CATALYST: Math.round(250 + 480 * load), RAIL: Math.round(90 + 190 * load),
      AFR: tenth(14.7 - 1.8 * load), INTAKE: Math.round(26 + 13 * load),
      OUTSIDE: 19, VOLTAGE: 13.9, HOUR: 18, MINUTE: 25 + Math.floor(seconds / 60) % 35,
    };
    for (const [index, suffix] of ['FL', 'RL', 'FR', 'RR'].entries()) {
      values[`PSI_${suffix}`] = tenth(2.25 + .12 * Math.sin(t * .1 + index * .6));
      values[`TEMP_${suffix}`] = Math.round(31 + 4 * Math.sin(t * .08 + index * .4));
    }
    return { values, warmup, elapsed: seconds,
      gx: warmup ? 0 : .65 * Math.sin(t * .65) * load,
      gy: warmup ? 0 : .6 * Math.cos(cycle * 2 * Math.PI),
      phase: warmup ? 'Прогрев ускорен' : rpm >= 7000 ? 'Shift Light' : load > .7 ? 'Разгон' : 'Спокойный ход' };
  }
  class PeakWindow {
    constructor(seconds = 30) { this.seconds = seconds; this.queues = new Map(); }
    update(time, values) {
      const result = {};
      for (const [key, value] of Object.entries(values)) {
        const queue = this.queues.get(key) || [];
        while (queue.length && queue[0].time <= time - this.seconds) queue.shift();
        while (queue.length && queue[queue.length - 1].value <= value) queue.pop();
        queue.push({ time, value });
        this.queues.set(key, queue);
        result[key] = queue[0].value;
      }
      return result;
    }
  }
  class Simulator {
    constructor() { this.reset(); }
    reset() { this.elapsed = 0; this.peaks = new PeakWindow(); return this.advance(0); }
    advance(delta) {
      this.elapsed += Math.max(0, delta);
      const frame = sample(this.elapsed);
      frame.peaks = this.peaks.update(this.elapsed, frame.values);
      return frame;
    }
  }
  function fraction(bar, value) { return clamp((value - (bar.minimum || 0)) / (bar.maximum - (bar.minimum || 0)), 0, 1); }
  function edge(bar, value) { return bar.start + (bar.end - bar.start) * fraction(bar, value); }
  function shiftLights(rpm, seconds, threshold = 7000, step = 300) {
    if (rpm >= threshold) return { count: Math.floor(seconds * 4) % 2 === 0 ? 6 : 0, flashing: true };
    return { count: rpm < 5200 ? 0 : Math.min(6, 1 + Math.floor((rpm - 5200) / step)), flashing: false };
  }
  return { Simulator, PeakWindow, sample, fraction, edge, shiftLights, clamp };
})();
if (typeof module !== 'undefined') module.exports = SupraDemo;
