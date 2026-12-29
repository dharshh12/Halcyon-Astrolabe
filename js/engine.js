(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  class Engine {
    constructor({ canvas, ctx, game, config, onError }) {
      if (!canvas) {
        throw new Error("Engine requires a canvas element.");
      }
      if (!ctx) {
        throw new Error("Engine requires a 2D rendering context.");
      }
      if (!game) {
        throw new Error("Engine requires a game instance.");
      }

      this.canvas = canvas;
      this.ctx = ctx;
      this.game = game;
      this.config = config;
      this.onError = typeof onError === "function" ? onError : null;

      this.running = false;
      this.paused = false;
      this.rafId = null;
      this.lastTimestamp = null;
      this.elapsedTime = 0;
      this.fps = 60;
      this.frameCount = 0;
      this.viewport = { width: 1, height: 1, dpr: 1 };

      this._handleFrame = this._handleFrame.bind(this);
      this._handleResize = this._handleResize.bind(this);
      this._handleVisibilityChange = this._handleVisibilityChange.bind(this);
      this._resizeObserver = null;
    }

    start() {
      if (this.running) {
        return;
      }

      this._handleResize();
      this.game.init(this.viewport);

      global.addEventListener("resize", this._handleResize);
      document.addEventListener("visibilitychange", this._handleVisibilityChange);

      if (typeof global.ResizeObserver === "function") {
        this._resizeObserver = new global.ResizeObserver(() => this._handleResize());
        this._resizeObserver.observe(this.canvas);
      }

      this.running = true;
      this.lastTimestamp = null;
      this._syncDocumentState();
      this.rafId = global.requestAnimationFrame(this._handleFrame);
    }

    stop() {
      if (!this.running) {
        return;
      }

      this.running = false;
      if (this.rafId !== null) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }

      global.removeEventListener("resize", this._handleResize);
      document.removeEventListener("visibilitychange", this._handleVisibilityChange);

      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }

      this._syncDocumentState();
    }

    setPaused(value) {
      const nextPaused = Boolean(value);
      if (this.paused === nextPaused) {
        return;
      }

      this.paused = nextPaused;
      this.lastTimestamp = null;
      this._syncDocumentState();
    }

    togglePause() {
      this.setPaused(!this.paused);
      return this.paused;
    }

    destroy() {
      this.stop();
      if (typeof this.game.destroy === "function") {
        this.game.destroy();
      }
    }

    _syncDocumentState() {
      if (!this.running) {
        document.documentElement.dataset.gameStatus = "stopped";
      } else {
        document.documentElement.dataset.gameStatus = this.paused ? "paused" : "running";
      }
    }

    _handleResize() {
      this.viewport = Halcyon.utils.resizeCanvasToDisplaySize(
        this.canvas,
        this.ctx,
        this.config.maxPixelRatio
      );
      if (typeof this.game.onResize === "function") {
        this.game.onResize(this.viewport);
      }
    }

    _handleVisibilityChange() {
      if (!document.hidden) {
        this.lastTimestamp = null;
      }
    }

    _handleFrame(timestamp) {
      if (!this.running) {
        return;
      }

      try {
        if (this.lastTimestamp === null) {
          this.lastTimestamp = timestamp;
        }

        const rawDelta = (timestamp - this.lastTimestamp) / 1000;
        this.lastTimestamp = timestamp;

        const dt = Halcyon.utils.clamp(rawDelta, 0, this.config.maxDeltaTime);
        if (rawDelta > 0) {
          const instantFps = 1 / rawDelta;
          this.fps = this.fps * 0.9 + instantFps * 0.1;
        }

        if (!this.paused) {
          this.elapsedTime += dt;
          this.game.update(dt, this.elapsedTime);
        }

        this.frameCount += 1;
        this.game.render(this.ctx, this.viewport.width, this.viewport.height, {
          dt,
          elapsedTime: this.elapsedTime,
          fps: this.fps,
          frameCount: this.frameCount,
          paused: this.paused,
          viewport: this.viewport,
        });

        this.rafId = global.requestAnimationFrame(this._handleFrame);
      } catch (error) {
        this.stop();
        document.documentElement.dataset.gameStatus = "error";
        if (this.onError) {
          this.onError(error);
        } else {
          throw error;
        }
      }
    }
  }

  Halcyon.Engine = Engine;
})(window);
