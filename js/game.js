(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  class Game {
    constructor(config, hooks = {}) {
      this.config = config;
      this.onHudUpdate = typeof hooks.onHudUpdate === "function" ? hooks.onHudUpdate : null;
      this.onTogglePause = typeof hooks.onTogglePause === "function" ? hooks.onTogglePause : null;

      this.viewport = { width: 1, height: 1, dpr: 1 };
      this.stars = [];
      this.rings = {
        outerAngle: 0,
        middleAngle: 0,
        innerAngle: 0,
      };
      this.elapsedTime = 0;
      this.hudTimer = 0;
      this.initialized = false;

      this._handleKeyDown = this._handleKeyDown.bind(this);
    }

    init(viewport) {
      this.viewport = viewport;
      this.stars = this._createStars(this.config.starCount, this.config.starSeed);
      this.initialized = true;
      this.hudTimer = this.config.hudUpdateInterval;

      global.addEventListener("keydown", this._handleKeyDown);
    }

    onResize(viewport) {
      this.viewport = viewport;
    }

    update(dt, elapsedTime) {
      const { astrolabe } = this.config;
      const { wrapAngle } = Halcyon.utils;

      this.elapsedTime = elapsedTime;
      this.rings.outerAngle = wrapAngle(this.rings.outerAngle + astrolabe.outerSpeed * dt);
      this.rings.middleAngle = wrapAngle(this.rings.middleAngle + astrolabe.middleSpeed * dt);
      this.rings.innerAngle = wrapAngle(this.rings.innerAngle + astrolabe.innerSpeed * dt);
    }

    render(ctx, width, height, meta) {
      this._renderBackdrop(ctx, width, height);
      this._renderStars(ctx, width, height, meta.elapsedTime);
      this._renderAstrolabe(ctx, width, height, meta.paused);

      this.hudTimer += meta.dt;
      if (this.onHudUpdate && this.hudTimer >= this.config.hudUpdateInterval) {
        this.hudTimer = 0;
        this.onHudUpdate(meta);
      }
    }

    destroy() {
      global.removeEventListener("keydown", this._handleKeyDown);
    }

    _handleKeyDown(event) {
      if (event.code === "Space" && !event.repeat && this.onTogglePause) {
        event.preventDefault();
        this.onTogglePause();
      }
    }

    _createStars(count, seed) {
      const rand = Halcyon.utils.createSeededRandom(seed);
      const stars = [];

      for (let i = 0; i < count; i += 1) {
        stars.push({
          x: rand(),
          y: rand(),
          radius: 0.6 + rand() * 1.6,
          baseAlpha: 0.25 + rand() * 0.6,
          twinkleSpeed: 0.6 + rand() * 1.6,
          twinkleOffset: rand() * Math.PI * 2,
        });
      }

      return stars;
    }

    _renderBackdrop(ctx, width, height) {
      const { palette } = this.config;
      const cx = width / 2;
      const cy = height / 2;
      const maxRadius = Math.hypot(cx, cy);

      const gradient = ctx.createRadialGradient(cx, cy, maxRadius * 0.05, cx, cy, maxRadius);
      gradient.addColorStop(0, palette.skyCenter);
      gradient.addColorStop(0.5, palette.skyMid);
      gradient.addColorStop(1, palette.skyEdge);

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    }

    _renderStars(ctx, width, height, elapsedTime) {
      const { palette } = this.config;
      ctx.fillStyle = palette.starLight;

      for (let i = 0; i < this.stars.length; i += 1) {
        const star = this.stars[i];
        const pulse = 0.72 + 0.28 * Math.sin(elapsedTime * star.twinkleSpeed + star.twinkleOffset);
        ctx.globalAlpha = star.baseAlpha * pulse;
        ctx.beginPath();
        ctx.arc(star.x * width, star.y * height, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
    }

    _renderAstrolabe(ctx, width, height, paused) {
      const { palette, astrolabe } = this.config;
      const cx = width / 2;
      const cy = height / 2;
      const baseRadius = Math.min(width, height) * 0.34;

      if (baseRadius <= 4) {
        return;
      }

      ctx.save();
      ctx.translate(cx, cy);

      // Soft ambient brass halo
      const halo = ctx.createRadialGradient(0, 0, baseRadius * 0.06, 0, 0, baseRadius * 1.15);
      halo.addColorStop(0, palette.glowHalo);
      halo.addColorStop(0.5, "rgba(216, 179, 106, 0.05)");
      halo.addColorStop(1, "rgba(216, 179, 106, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Subtle celestial crosshairs
      ctx.strokeStyle = palette.reticle;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-baseRadius * 1.12, 0);
      ctx.lineTo(baseRadius * 1.12, 0);
      ctx.moveTo(0, -baseRadius * 1.12);
      ctx.lineTo(0, baseRadius * 1.12);
      ctx.stroke();

      // Outer graduated ring
      ctx.save();
      ctx.rotate(this.rings.outerAngle);
      ctx.strokeStyle = palette.brass;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = palette.brassSoft;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.91, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < astrolabe.minorTicks; i += 1) {
        const angle = (i / astrolabe.minorTicks) * Math.PI * 2;
        const isMajor = i % (astrolabe.minorTicks / astrolabe.majorTicks) === 0;
        const innerR = isMajor ? baseRadius * 0.87 : baseRadius * 0.92;
        const outerR = baseRadius;

        ctx.strokeStyle = isMajor ? palette.brassBright : palette.brassSoft;
        ctx.lineWidth = isMajor ? 1.6 : 0.9;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * innerR, Math.sin(angle) * innerR);
        ctx.lineTo(Math.cos(angle) * outerR, Math.sin(angle) * outerR);
        ctx.stroke();
      }
      ctx.restore();

      // Middle offset ecliptic ring
      ctx.save();
      ctx.rotate(this.rings.middleAngle);
      const offsetY = baseRadius * 0.1;
      ctx.strokeStyle = palette.brass;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, offsetY, baseRadius * 0.64, 0, Math.PI * 2);
      ctx.stroke();

      // Cardinal diamond markers on the ecliptic ring
      ctx.fillStyle = palette.brassBright;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        const mx = Math.cos(a) * baseRadius * 0.64;
        const my = offsetY + Math.sin(a) * baseRadius * 0.64;
        ctx.beginPath();
        ctx.arc(mx, my, i === 0 ? 3.8 : 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Inner alidade / pointer bar
      ctx.save();
      ctx.rotate(this.rings.innerAngle);
      ctx.strokeStyle = palette.brassBright;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.32, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = palette.brass;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-baseRadius * 0.44, 0);
      ctx.lineTo(baseRadius * 0.44, 0);
      ctx.stroke();

      ctx.fillStyle = palette.brassBright;
      ctx.beginPath();
      ctx.moveTo(baseRadius * 0.46, 0);
      ctx.lineTo(baseRadius * 0.36, -4.5);
      ctx.lineTo(baseRadius * 0.36, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Central star pivot
      ctx.fillStyle = paused ? palette.brassSoft : palette.glowCore;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  Halcyon.Game = Game;
})(window);
