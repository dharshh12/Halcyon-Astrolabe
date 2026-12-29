(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  function showError(message) {
    const banner = document.getElementById(Halcyon.CONFIG.errorBannerId);
    if (banner) {
      banner.textContent = message;
      banner.hidden = false;
    }
    document.documentElement.dataset.gameStatus = "error";
  }

  function bootstrap() {
    const config = Halcyon.CONFIG;
    const canvas = document.getElementById(config.canvasId);

    if (!canvas) {
      const err = new Error(`Canvas element "#${config.canvasId}" was not found.`);
      console.error(err);
      showError(err.message);
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const err = new Error("Unable to initialize the 2D rendering context.");
      console.error(err);
      showError(err.message);
      return;
    }

    const statusReadout = document.getElementById(config.statusReadoutId);
    let engine = null;

    const game = new Halcyon.Game(config, {
      onHudUpdate(meta) {
        if (!statusReadout) {
          return;
        }
        const stateLabel = meta.paused ? "Paused" : "Running";
        const fpsLabel = Math.round(meta.fps);
        const { width, height } = meta.viewport;
        statusReadout.textContent = `${stateLabel} · ${width}×${height} · ${fpsLabel} FPS`;
      },
      onTogglePause() {
        if (engine) {
          engine.togglePause();
        }
      },
    });

    engine = new Halcyon.Engine({
      canvas,
      ctx,
      game,
      config,
      onError(error) {
        console.error("Halcyon Astrolabe runtime error:", error);
        showError(`Runtime error: ${error.message}`);
      },
    });

    Halcyon.app = { config, canvas, game, engine };
    engine.start();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})(window);
