(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  class Game {
    constructor(config, hooks = {}) {
      this.config = config;
      this.onHudUpdate = typeof hooks.onHudUpdate === "function" ? hooks.onHudUpdate : null;
      this.onTogglePause = typeof hooks.onTogglePause === "function" ? hooks.onTogglePause : null;
      this.onStateChange = typeof hooks.onStateChange === "function" ? hooks.onStateChange : null;
      this.onEscape = typeof hooks.onEscape === "function" ? hooks.onEscape : null;

      this.state = config.states.MENU;
      this.viewport = { width: 1, height: 1, dpr: 1 };
      this.stars = [];
      this.seaMotes = [];
      this.shootingStar = null;
      this.nextShootingStarIn = 4.5;
      this.rings = {
        outerAngle: 0,
        middleAngle: 0,
        innerAngle: 0,
      };
      this.elapsedTime = 0;
      this.playTime = 0;
      this.focusBlend = 0; // 0 = menu framing, 1 = active gameplay framing
      this.hudTimer = 0;
      this.initialized = false;
      this._rand = Halcyon.utils.createSeededRandom(config.starSeed + 911);

      this._handleKeyDown = this._handleKeyDown.bind(this);
    }

    init(viewport) {
      this.viewport = viewport;
      this.stars = this._createStars(this.config.starCount, this.config.starSeed);
      this.seaMotes = this._createSeaMotes(this.config.seaMoteCount, this.config.seaMoteSeed);
      this.initialized = true;
      this.hudTimer = this.config.hudUpdateInterval;
      this.focusBlend = this.state === this.config.states.PLAYING ? 1 : 0;

      global.addEventListener("keydown", this._handleKeyDown);
      this._notifyState();
    }

    setState(nextState) {
      const validStates = Object.values(this.config.states);
      if (!validStates.includes(nextState) || this.state === nextState) {
        return;
      }

      const prevState = this.state;
      this.state = nextState;

      if (nextState === this.config.states.PLAYING && prevState !== this.config.states.PLAYING) {
        this.playTime = 0;
      }

      this.hudTimer = this.config.hudUpdateInterval;
      this._notifyState();
    }

    getState() {
      return this.state;
    }

    onResize(viewport) {
      this.viewport = viewport;
    }

    update(dt, elapsedTime) {
      const { astrolabe, states } = this.config;
      const { clamp, wrapAngle } = Halcyon.utils;

      this.elapsedTime = elapsedTime;

      const isPlaying = this.state === states.PLAYING;
      const targetBlend = isPlaying ? 1 : 0;
      this.focusBlend += (targetBlend - this.focusBlend) * clamp(dt * 3.2, 0, 1);

      if (isPlaying) {
        this.playTime += dt;
      }

      const outerSpeed = isPlaying ? astrolabe.playOuterSpeed : astrolabe.outerSpeed;
      const middleSpeed = isPlaying ? astrolabe.playMiddleSpeed : astrolabe.middleSpeed;
      const innerSpeed = isPlaying ? astrolabe.playInnerSpeed : astrolabe.innerSpeed;

      this.rings.outerAngle = wrapAngle(this.rings.outerAngle + outerSpeed * dt);
      this.rings.middleAngle = wrapAngle(this.rings.middleAngle + middleSpeed * dt);
      this.rings.innerAngle = wrapAngle(this.rings.innerAngle + innerSpeed * dt);

      this._updateSeaMotes(dt);
      this._updateShootingStar(dt);
    }

    render(ctx, width, height, meta) {
      const horizonY = Math.round(height * this.config.horizonRatio);

      this._renderSky(ctx, width, height, horizonY);
      this._renderMilkyWay(ctx, width, horizonY);
      this._renderStars(ctx, width, horizonY, meta.elapsedTime);
      this._renderShootingStar(ctx);
      this._renderMoon(ctx, width, horizonY, meta.elapsedTime);
      this._renderAstrolabe(ctx, width, height, horizonY, meta.paused);
      this._renderOcean(ctx, width, height, horizonY, meta.elapsedTime);

      this.hudTimer += meta.dt;
      if (this.onHudUpdate && this.hudTimer >= this.config.hudUpdateInterval) {
        this.hudTimer = 0;
        this.onHudUpdate({
          ...meta,
          state: this.state,
          playTime: this.playTime,
        });
      }
    }

    destroy() {
      global.removeEventListener("keydown", this._handleKeyDown);
    }

    _notifyState() {
      document.documentElement.dataset.gameScreen = this.state;
      if (this.onStateChange) {
        this.onStateChange(this.state);
      }
    }

    _handleKeyDown(event) {
      if (event.repeat) {
        return;
      }

      if (event.code === "Escape" && this.onEscape) {
        event.preventDefault();
        this.onEscape(this.state);
        return;
      }

      if (event.code === "Space" && this.state === this.config.states.PLAYING && this.onTogglePause) {
        const tag = event.target && event.target.tagName;
        if (tag === "BUTTON" || tag === "A") {
          return;
        }
        event.preventDefault();
        this.onTogglePause();
      }
    }

    _createStars(count, seed) {
      const rand = Halcyon.utils.createSeededRandom(seed);
      const { palette } = this.config;
      const colors = [palette.starLight, palette.starLight, palette.starCyan, palette.starGold];
      const stars = [];

      for (let i = 0; i < count; i += 1) {
        const yBias = Math.pow(rand(), 1.15);
        const isBright = rand() > 0.88;
        stars.push({
          x: rand(),
          y: 0.02 + yBias * 0.92,
          radius: isBright ? 1.45 + rand() * 1.1 : 0.45 + rand() * 1.15,
          baseAlpha: isBright ? 0.72 + rand() * 0.25 : 0.22 + rand() * 0.56,
          twinkleSpeed: 0.7 + rand() * 1.8,
          twinkleOffset: rand() * Math.PI * 2,
          color: colors[Math.floor(rand() * colors.length)],
          glint: isBright,
        });
      }

      return stars;
    }

    _createSeaMotes(count, seed) {
      const rand = Halcyon.utils.createSeededRandom(seed);
      const motes = [];

      for (let i = 0; i < count; i += 1) {
        motes.push({
          x: rand(),
          depth: 0.08 + rand() * 0.85,
          radius: 0.8 + rand() * 1.7,
          speed: 0.004 + rand() * 0.012,
          phase: rand() * Math.PI * 2,
          alpha: 0.2 + rand() * 0.45,
        });
      }

      return motes;
    }

    _updateSeaMotes(dt) {
      for (let i = 0; i < this.seaMotes.length; i += 1) {
        const mote = this.seaMotes[i];
        mote.x += mote.speed * dt;
        if (mote.x > 1.04) {
          mote.x = -0.04;
        }
      }
    }

    _updateShootingStar(dt) {
      if (this.shootingStar) {
        const s = this.shootingStar;
        s.age += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.age >= s.duration) {
          this.shootingStar = null;
          this.nextShootingStarIn = 7 + this._rand() * 8;
        }
        return;
      }

      this.nextShootingStarIn -= dt;
      if (this.nextShootingStarIn <= 0) {
        const startX = 0.12 + this._rand() * 0.65;
        const startY = 0.06 + this._rand() * 0.24;
        this.shootingStar = {
          x: startX,
          y: startY,
          vx: 0.28 + this._rand() * 0.12,
          vy: 0.11 + this._rand() * 0.06,
          length: 90 + this._rand() * 55,
          age: 0,
          duration: 0.85 + this._rand() * 0.35,
        };
      }
    }

    _renderSky(ctx, width, height, horizonY) {
      const { palette } = this.config;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
      skyGrad.addColorStop(0, palette.skyZenith);
      skyGrad.addColorStop(0.55, palette.skyMid);
      skyGrad.addColorStop(1, palette.skyHorizon);

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle atmospheric horizon band
      const horizonGlow = ctx.createRadialGradient(
        width * 0.72,
        horizonY,
        10,
        width * 0.72,
        horizonY,
        Math.max(width * 0.55, 280)
      );
      horizonGlow.addColorStop(0, palette.horizonGlow);
      horizonGlow.addColorStop(0.55, "rgba(70, 134, 180, 0.08)");
      horizonGlow.addColorStop(1, "rgba(10, 26, 48, 0)");
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, width, horizonY + 2);
    }

    _renderMilkyWay(ctx, width, horizonY) {
      ctx.save();
      ctx.translate(width * 0.38, horizonY * 0.34);
      ctx.rotate(-0.32);

      // Richer atmospheric nebula / Milky Way band
      const band = ctx.createRadialGradient(0, 0, 20, 0, 0, width * 0.52);
      band.addColorStop(0, "rgba(138, 188, 238, 0.13)");
      band.addColorStop(0.45, "rgba(94, 146, 208, 0.06)");
      band.addColorStop(1, "rgba(12, 24, 48, 0)");

      ctx.scale(1.55, 0.44);
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.arc(0, 0, width * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _renderStars(ctx, width, horizonY, elapsedTime) {
      for (let i = 0; i < this.stars.length; i += 1) {
        const star = this.stars[i];
        const x = star.x * width;
        const y = star.y * horizonY;
        const horizonFade = Halcyon.utils.clamp((horizonY - y) / (horizonY * 0.28), 0.15, 1);
        const pulse = 0.72 + 0.28 * Math.sin(elapsedTime * star.twinkleSpeed + star.twinkleOffset);
        const alpha = star.baseAlpha * pulse * horizonFade;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.color;
        ctx.beginPath();
        ctx.arc(x, y, star.radius, 0, Math.PI * 2);
        ctx.fill();

        if (star.glint) {
          const arm = star.radius * 3.1;
          ctx.strokeStyle = star.color;
          ctx.globalAlpha = alpha * 0.5;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(x - arm, y);
          ctx.lineTo(x + arm, y);
          ctx.moveTo(x, y - arm);
          ctx.lineTo(x, y + arm);
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;
    }

    _renderShootingStar(ctx) {
      const s = this.shootingStar;
      if (!s) {
        return;
      }

      const progress = s.age / s.duration;
      const alpha = Math.sin(progress * Math.PI) * 0.78;
      const x = s.x * this.viewport.width;
      const y = s.y * this.viewport.height;
      const norm = Math.hypot(s.vx, s.vy) || 1;
      const tx = x - (s.vx / norm) * s.length;
      const ty = y - (s.vy / norm) * s.length;

      const grad = ctx.createLinearGradient(x, y, tx, ty);
      grad.addColorStop(0, `rgba(248, 244, 224, ${alpha})`);
      grad.addColorStop(0.3, `rgba(190, 226, 255, ${alpha * 0.45})`);
      grad.addColorStop(1, "rgba(190, 226, 255, 0)");

      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    _renderMoon(ctx, width, horizonY, elapsedTime) {
      const { palette } = this.config;
      const mx = width * 0.76;
      const my = horizonY * 0.36;
      const moonRadius = Halcyon.utils.clamp(Math.min(width, horizonY) * 0.11, 26, 46);
      const breathe = 1 + 0.03 * Math.sin(elapsedTime * 0.6);

      // Soft outer corona
      const halo = ctx.createRadialGradient(mx, my, moonRadius * 0.7, mx, my, moonRadius * 4.4 * breathe);
      halo.addColorStop(0, palette.moonHalo);
      halo.addColorStop(0.42, "rgba(166, 206, 240, 0.07)");
      halo.addColorStop(1, "rgba(166, 206, 240, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, moonRadius * 4.4 * breathe, 0, Math.PI * 2);
      ctx.fill();

      // Moon disc
      const disc = ctx.createRadialGradient(
        mx - moonRadius * 0.25,
        my - moonRadius * 0.2,
        moonRadius * 0.15,
        mx,
        my,
        moonRadius
      );
      disc.addColorStop(0, palette.moonCore);
      disc.addColorStop(1, palette.moonEdge);
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(mx, my, moonRadius, 0, Math.PI * 2);
      ctx.fill();

      // Soft lunar maria shading clipped cleanly to the disc
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, moonRadius, 0, Math.PI * 2);
      ctx.clip();

      const maria = [
        { x: mx + moonRadius * 0.28, y: my - moonRadius * 0.18, r: moonRadius * 0.44, a: 0.11 },
        { x: mx - moonRadius * 0.26, y: my + moonRadius * 0.22, r: moonRadius * 0.36, a: 0.085 },
        { x: mx + moonRadius * 0.06, y: my + moonRadius * 0.34, r: moonRadius * 0.28, a: 0.07 },
      ];
      for (let i = 0; i < maria.length; i += 1) {
        const m = maria[i];
        const shade = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
        shade.addColorStop(0, `rgba(92, 114, 146, ${m.a})`);
        shade.addColorStop(1, "rgba(92, 114, 146, 0)");
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderAstrolabe(ctx, width, height, horizonY, paused) {
      const { palette, astrolabe } = this.config;
      const b = this.focusBlend;

      // In Menu: gracefully poised in the sky behind the floating title; in Playing: centered & prominent
      const cx = width * 0.5;
      const menuY = horizonY * 0.54;
      const playY = height * 0.48;
      const cy = menuY + (playY - menuY) * b;

      const menuRadius = Math.min(width, height) * 0.32;
      const playRadius = Math.min(width, height) * 0.34;
      const baseRadius = menuRadius + (playRadius - menuRadius) * b;

      if (baseRadius <= 4) {
        return;
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalAlpha = 0.34 + 0.66 * b;

      // Soft ambient brass halo
      const halo = ctx.createRadialGradient(0, 0, baseRadius * 0.06, 0, 0, baseRadius * 1.18);
      halo.addColorStop(0, palette.glowHalo);
      halo.addColorStop(0.55, "rgba(216, 179, 106, 0.05)");
      halo.addColorStop(1, "rgba(216, 179, 106, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // Celestial crosshairs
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

    _renderOcean(ctx, width, height, horizonY, elapsedTime) {
      const { palette } = this.config;
      const oceanHeight = height - horizonY;
      if (oceanHeight <= 0) {
        return;
      }

      // Base pelagic ocean gradient
      const oceanGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      oceanGrad.addColorStop(0, palette.oceanTop);
      oceanGrad.addColorStop(0.42, palette.oceanMid);
      oceanGrad.addColorStop(1, palette.oceanDeep);
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(0, horizonY, width, oceanHeight);

      // Subtle glowing horizon seam
      const seam = ctx.createLinearGradient(0, horizonY - 2, 0, horizonY + 8);
      seam.addColorStop(0, "rgba(182, 224, 248, 0)");
      seam.addColorStop(0.35, "rgba(182, 224, 248, 0.32)");
      seam.addColorStop(1, "rgba(182, 224, 248, 0)");
      ctx.fillStyle = seam;
      ctx.fillRect(0, horizonY - 2, width, 10);

      // Shimmering moonlight reflection path under the moon
      const moonX = width * 0.76;
      const pathGlow = ctx.createRadialGradient(
        moonX,
        horizonY + 12,
        6,
        moonX,
        horizonY + oceanHeight * 0.36,
        Math.max(oceanHeight * 0.9, 180)
      );
      pathGlow.addColorStop(0, "rgba(218, 236, 250, 0.24)");
      pathGlow.addColorStop(0.4, "rgba(154, 206, 240, 0.08)");
      pathGlow.addColorStop(1, "rgba(14, 44, 78, 0)");
      ctx.fillStyle = pathGlow;
      ctx.fillRect(0, horizonY, width, oceanHeight);

      const shimmerRows = 38;
      for (let i = 0; i < shimmerRows; i += 1) {
        const t = i / (shimmerRows - 1);
        const y = horizonY + 4 + Math.pow(t, 1.32) * (oceanHeight - 10);
        const spread = 24 + t * 175;
        const wobble = Math.sin(elapsedTime * 1.8 + i * 1.35) * (8 + t * 18);
        const pulse = 0.48 + 0.52 * Math.sin(elapsedTime * 2.5 + i * 2.2);
        const stripWidth = spread * (0.45 + 0.55 * pulse);
        const stripHeight = 1.4 + t * 2.8;
        const alpha = (1 - t * 0.62) * 0.56 * pulse;

        const glintGrad = ctx.createLinearGradient(
          moonX + wobble - stripWidth / 2,
          y,
          moonX + wobble + stripWidth / 2,
          y
        );
        glintGrad.addColorStop(0, "rgba(244, 246, 228, 0)");
        glintGrad.addColorStop(0.5, `rgba(248, 244, 222, ${alpha})`);
        glintGrad.addColorStop(1, "rgba(244, 246, 228, 0)");

        ctx.fillStyle = glintGrad;
        ctx.fillRect(moonX + wobble - stripWidth / 2, y, stripWidth, stripHeight);
      }

      // Subtle layered parallax ocean swells
      const waveLayers = [
        { offset: 0.08, amp: 3.5, freq: 0.01, speed: 0.55, fill: "rgba(18, 56, 90, 0.34)", stroke: "rgba(176, 222, 246, 0.16)" },
        { offset: 0.24, amp: 5.5, freq: 0.0082, speed: -0.45, fill: "rgba(12, 40, 70, 0.42)", stroke: "rgba(164, 214, 242, 0.14)" },
        { offset: 0.46, amp: 8, freq: 0.0068, speed: 0.65, fill: "rgba(7, 26, 49, 0.5)", stroke: "rgba(148, 204, 236, 0.12)" },
        { offset: 0.7, amp: 10.5, freq: 0.0055, speed: -0.5, fill: "rgba(4, 15, 31, 0.64)", stroke: "rgba(130, 190, 226, 0.1)" },
      ];

      for (let l = 0; l < waveLayers.length; l += 1) {
        const w = waveLayers[l];
        const baseY = horizonY + oceanHeight * w.offset;

        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width + 24; x += 24) {
          const y =
            baseY +
            Math.sin(x * w.freq + elapsedTime * w.speed + l * 1.9) * w.amp +
            Math.cos(x * w.freq * 1.9 - elapsedTime * w.speed * 0.7) * (w.amp * 0.32);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();

        ctx.fillStyle = w.fill;
        ctx.fill();

        ctx.strokeStyle = w.stroke;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let x = 0; x <= width + 24; x += 24) {
          const y =
            baseY +
            Math.sin(x * w.freq + elapsedTime * w.speed + l * 1.9) * w.amp +
            Math.cos(x * w.freq * 1.9 - elapsedTime * w.speed * 0.7) * (w.amp * 0.32);
          if (x === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }

      // Soft bioluminescent sea motes drifting calmly on the tide
      ctx.fillStyle = palette.seaMote;
      for (let i = 0; i < this.seaMotes.length; i += 1) {
        const mote = this.seaMotes[i];
        const mx = mote.x * width;
        const my = horizonY + mote.depth * oceanHeight + Math.sin(elapsedTime * 1.1 + mote.phase) * 3;
        const twinkle = 0.5 + 0.5 * Math.sin(elapsedTime * 1.8 + mote.phase * 1.7);
        ctx.globalAlpha = mote.alpha * twinkle;
        ctx.beginPath();
        ctx.arc(mx, my, mote.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  Halcyon.Game = Game;
})(window);
