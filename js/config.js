(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  Halcyon.CONFIG = Object.freeze({
    title: "Halcyon Astrolabe",
    version: "0.1.0",
    phase: "Phase 1 · Setup",
    canvasId: "game-canvas",
    statusReadoutId: "status-readout",
    errorBannerId: "error-banner",
    maxDeltaTime: 0.05,
    maxPixelRatio: 2,
    hudUpdateInterval: 0.25,
    starCount: 110,
    starSeed: 1337,
    palette: Object.freeze({
      skyCenter: "#111d36",
      skyMid: "#0a1122",
      skyEdge: "#050811",
      brass: "#d8b36a",
      brassBright: "#f4e1ad",
      brassSoft: "rgba(216, 179, 106, 0.32)",
      brassFaint: "rgba(216, 179, 106, 0.14)",
      glowCore: "rgba(244, 225, 173, 0.95)",
      glowHalo: "rgba(216, 179, 106, 0.24)",
      starLight: "#e8efff",
      reticle: "rgba(170, 198, 245, 0.18)",
    }),
    astrolabe: Object.freeze({
      outerSpeed: 0.08,
      middleSpeed: -0.14,
      innerSpeed: 0.22,
      majorTicks: 12,
      minorTicks: 72,
    }),
  });
})(window);
