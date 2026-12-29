(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function wrapAngle(radians) {
    const twoPi = Math.PI * 2;
    return ((radians % twoPi) + twoPi) % twoPi;
  }

  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function nextRandom() {
      state += 0x6d2b79f5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function resizeCanvasToDisplaySize(canvas, ctx, maxPixelRatio) {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = clamp(global.devicePixelRatio || 1, 1, maxPixelRatio || 2);

    const backingWidth = Math.round(width * dpr);
    const backingHeight = Math.round(height * dpr);

    if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
      canvas.width = backingWidth;
      canvas.height = backingHeight;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    return { width, height, dpr };
  }

  Halcyon.utils = Object.freeze({
    clamp,
    wrapAngle,
    createSeededRandom,
    resizeCanvasToDisplaySize,
  });
})(window);
