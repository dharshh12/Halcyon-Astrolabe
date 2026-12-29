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
      this.cove = new Halcyon.Cove(config);
      this.player = new Halcyon.Player(config);
      this.audio = Halcyon.AudioManager ? new Halcyon.AudioManager(config) : null;
      this.nodes = new Halcyon.NodeManager(config, {
        onNodeAligned: () => {
          if (this.audio) {
            this.audio.playAlignChime();
          }
        },
      });
      this.bearings = new Halcyon.BearingSystem(config);
      this.stars = [];
      this.shootingStar = null;
      this.nextShootingStarIn = 4.2;
      this.rings = {
        outerAngle: 0,
        middleAngle: 0,
        innerAngle: 0,
      };
      this.elapsedTime = 0;
      this.playTime = 0;
      this.currentLevel = 1;
      this.level2Unlocked = this._loadLevel2Unlock();
      this.dawnRemaining = config.level1.dawnDurationSec;
      this.levelResult = null;
      this.focusBlend = 0; // 0 = menu framing, 1 = active cove gameplay framing
      this.hudTimer = 0;
      this.initialized = false;
      this._rand = Halcyon.utils.createSeededRandom(config.starSeed + 911);

      this._handleKeyDown = this._handleKeyDown.bind(this);
      this._handleKeyUp = this._handleKeyUp.bind(this);
      this._handleBlur = this._handleBlur.bind(this);
      this._handlePointerDown = this._handlePointerDown.bind(this);
      this._handlePointerMove = this._handlePointerMove.bind(this);
      this._handlePointerUp = this._handlePointerUp.bind(this);
      this._handleWheel = this._handleWheel.bind(this);
    }

    init(viewport) {
      this.viewport = viewport;
      this.stars = this._createStars(this.config.starCount, this.config.starSeed);
      this.cove.init();
      this.player.reset();
      this.nodes.reset();
      this.initialized = true;
      this.hudTimer = this.config.hudUpdateInterval;
      this.focusBlend = this.state === this.config.states.PLAYING ? 1 : 0;

      global.addEventListener("keydown", this._handleKeyDown);
      global.addEventListener("keyup", this._handleKeyUp);
      global.addEventListener("blur", this._handleBlur);
      const canvas = document.getElementById(this.config.canvasId);
      if (canvas) {
        this._canvas = canvas;
        canvas.addEventListener("pointerdown", this._handlePointerDown);
        global.addEventListener("pointermove", this._handlePointerMove);
        global.addEventListener("pointerup", this._handlePointerUp);
        canvas.addEventListener("wheel", this._handleWheel, { passive: false });
      }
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
        this.dawnRemaining = this.config.level1.dawnDurationSec;
        this.levelResult = null;
        this.player.reset();
        this.nodes.reset();
      } else {
        this.player.clearInput();
        this.nodes.clearInput();
      }

      this.hudTimer = this.config.hudUpdateInterval;
      this._notifyState();
    }

    getState() {
      return this.state;
    }

    getCoveLayout() {
      return this.cove.getLayout(this.viewport.width, this.viewport.height);
    }

    getNodeSummary() {
      return this.nodes.getSummary();
    }

    getBearingSummary() {
      return this.bearings.compute(this.nodes, this.viewport);
    }

    getLevelStatus() {
      return {
        currentLevel: this.currentLevel,
        level2Unlocked: this.level2Unlocked,
        dawnRemaining: this.dawnRemaining,
        dawnDuration: this.config.level1.dawnDurationSec,
        moonTideEddies: this.config.level1.moonTideEddies,
        playTime: this.playTime,
        result: this.levelResult,
      };
    }

    unlockLevel2() {
      this.level2Unlocked = true;
      try {
        if (global.localStorage) {
          global.localStorage.setItem(this.config.storageKeys.level2Unlocked, "true");
        }
      } catch (_err) {
        // Safe fallback when storage is unavailable
      }
      document.documentElement.dataset.level2Unlocked = "true";
    }

    startLevel(levelNum) {
      this.currentLevel = levelNum === 2 && this.level2Unlocked ? 2 : 1;
      this.cove.setLevel(this.currentLevel);
      this.nodes.setLevel(this.currentLevel);
      this.player.setDashEnabled(this.currentLevel === 2);
      this.playTime = 0;
      this.dawnRemaining = this.currentLevel === 2
        ? this.config.level2.dawnDurationSec
        : this.config.level1.dawnDurationSec;
      this.levelResult = null;
      this.player.reset();
      this.state = this.config.states.PLAYING;
      this.hudTimer = this.config.hudUpdateInterval;
      document.documentElement.dataset.currentLevel = String(this.currentLevel);
      this._notifyState();
    }

    _loadLevel2Unlock() {
      try {
        if (global.localStorage) {
          return global.localStorage.getItem(this.config.storageKeys.level2Unlocked) === "true";
        }
      } catch (_err) {
        return false;
      }
      return false;
    }

    getPlayerState() {
      const pos = this.player.getPosition(this.viewport.width, this.viewport.height);
      return {
        ...pos,
        nx: this.player.nx,
        ny: this.player.ny,
        vx: this.player.vx,
        vy: this.player.vy,
        isMoving: this.player.isMoving,
      };
    }

    onResize(viewport) {
      this.viewport = viewport;
      if (this.initialized) {
        this.player.update(0, this.cove, this.viewport);
      }
    }

    update(dt, elapsedTime) {
      const { astrolabe, states } = this.config;
      const { clamp, wrapAngle } = Halcyon.utils;

      this.elapsedTime = elapsedTime;

      const isPlaying = this.state === states.PLAYING;
      const targetBlend = isPlaying ? 1 : 0;
      this.focusBlend += (targetBlend - this.focusBlend) * clamp(dt * 3.4, 0, 1);

      if (isPlaying) {
        this.playTime += dt;
        this.dawnRemaining = Math.max(0, this.dawnRemaining - dt);
      }

      const outerSpeed = isPlaying ? astrolabe.playOuterSpeed : astrolabe.outerSpeed;
      const middleSpeed = isPlaying ? astrolabe.playMiddleSpeed : astrolabe.middleSpeed;
      const innerSpeed = isPlaying ? astrolabe.playInnerSpeed : astrolabe.innerSpeed;

      this.rings.outerAngle = wrapAngle(this.rings.outerAngle + outerSpeed * dt);
      this.rings.middleAngle = wrapAngle(this.rings.middleAngle + middleSpeed * dt);
      this.rings.innerAngle = wrapAngle(this.rings.innerAngle + innerSpeed * dt);

      this.cove.update(dt);
      this._updateShootingStar(dt);

      if (isPlaying) {
        if (!this.nodes.isInteracting()) {
          const wasDashing = this.player.isDashing;
          this.player.update(dt, this.cove, this.viewport);
          if (!wasDashing && this.player.isDashing && this.audio) {
            this.audio.playDashWhoosh();
          }
        } else {
          this.player.vx = 0;
          this.player.vy = 0;
          this.player.isMoving = false;
          this.player.speedRatio = 0;
        }
        const pos = this.player.getPosition(this.viewport.width, this.viewport.height);
        const beforeAngles = this.nodes.nodes.map((n) => n.angleDeg);
        this.nodes.update(dt, pos, this.viewport);
        if (this.audio && this.nodes.nodes.some((n, idx) => Math.abs(n.angleDeg - beforeAngles[idx]) > 0.1)) {
          this.audio.playRingTick();
        }

        const bearingSummary = this.bearings.compute(this.nodes, this.viewport);
        if (bearingSummary.triangulated && this.dawnRemaining > 0) {
          if (this.currentLevel === 1) {
            this.unlockLevel2();
          }
          this.levelResult = {
            outcome: "complete",
            level: this.currentLevel,
            level2Unlocked: this.level2Unlocked,
            playTime: this.playTime,
            dawnRemaining: this.dawnRemaining,
            fixBearing: bearingSummary.fixBearing,
          };
          this.setState(states.LEVEL_COMPLETE);
        } else if (this.dawnRemaining <= 0) {
          this.levelResult = {
            outcome: "timeout",
            playTime: this.playTime,
            dawnRemaining: 0,
            alignedCount: bearingSummary.alignedCount,
            total: bearingSummary.total,
          };
          this.setState(states.GAME_OVER);
        }
      }
    }

    render(ctx, width, height, meta) {
      const layout = this.cove.getLayout(width, height);
      const { horizonY, moon } = layout;

      // 1. Night sky & Milky Way
      this.cove.renderSkyAndMoon(ctx, width, height, horizonY, meta.elapsedTime, moon);

      // 2. Twinkling stars & shooting star
      this._renderStars(ctx, width, horizonY, meta.elapsedTime);
      this._renderShootingStar(ctx);

      // 3. Drifting clouds & moon
      this.cove.renderAtmosphere(ctx, width, horizonY, meta.elapsedTime, moon);

      // 4. On menu: brass astrolabe rises behind the cove cliffs above the horizon
      if (this.focusBlend < 0.98) {
        this._renderAstrolabeSky(ctx, width, height, horizonY, meta.paused, 1 - this.focusBlend);
      }

      // 5. Full single-screen 2D sheltered cove (sea, headlands, lantern, tidepools, rocks)
      this.cove.renderLandscape(ctx, width, height, horizonY, meta.elapsedTime, moon);

      // 6. On playing: delicate translucent astrolabe compass overlay + player character
      if (this.focusBlend > 0.02) {
        this._renderAstrolabeReticle(ctx, layout.coveCenter, width, height, meta.paused, this.focusBlend);
      }

      let navStatus = { anyBlocked: false, targetLabel: null };
      if (this.state === this.config.states.PLAYING || this.state === this.config.states.LEVEL_COMPLETE || this.state === this.config.states.GAME_OVER) {
        this.bearings.render(ctx, this.nodes, this.viewport, meta.elapsedTime);
        if (this.state === this.config.states.PLAYING && this.currentLevel === 2) {
          navStatus = this.cove.renderNavigation(
            ctx,
            this.player.getPosition(width, height),
            this.nodes,
            this.viewport
          );
        }
        this.nodes.render(ctx, width, height, meta.elapsedTime);
        this.player.render(ctx, width, height, meta.elapsedTime, meta.paused);
      }

      this.hudTimer += meta.dt;
      if (this.onHudUpdate && this.hudTimer >= this.config.hudUpdateInterval) {
        this.hudTimer = 0;
        this.onHudUpdate({
          ...meta,
          state: this.state,
          playTime: this.playTime,
          dawnRemaining: this.dawnRemaining,
          nodeSummary: this.nodes.getSummary(),
          bearingSummary: this.bearings.compute(this.nodes, this.viewport),
          batteryState: this.player.getBatteryState(),
          navStatus,
        });
      }
    }

    destroy() {
      global.removeEventListener("keydown", this._handleKeyDown);
      global.removeEventListener("keyup", this._handleKeyUp);
      global.removeEventListener("blur", this._handleBlur);
      global.removeEventListener("pointermove", this._handlePointerMove);
      global.removeEventListener("pointerup", this._handlePointerUp);
      if (this._canvas) {
        this._canvas.removeEventListener("pointerdown", this._handlePointerDown);
        this._canvas.removeEventListener("wheel", this._handleWheel);
        this._canvas = null;
      }
    }

    _notifyState() {
      document.documentElement.dataset.gameScreen = this.state;
      if (this.onStateChange) {
        this.onStateChange(this.state);
      }
    }

    _handleBlur() {
      this.player.clearInput();
      this.nodes.clearInput();
      if (this._canvas) {
        this._canvas.style.cursor = "default";
      }
    }

    _getCanvasPoint(event) {
      const rect = this._canvas.getBoundingClientRect();
      return {
        px: event.clientX - rect.left,
        py: event.clientY - rect.top,
      };
    }

    _handlePointerDown(event) {
      if (this.state !== this.config.states.PLAYING || !this._canvas) {
        return;
      }
      const { px, py } = this._getCanvasPoint(event);
      if (this.nodes.handlePointerDown(px, py, this.viewport)) {
        this._canvas.style.cursor = "grabbing";
      }
    }

    _handlePointerMove(event) {
      if (this.state !== this.config.states.PLAYING || !this._canvas) {
        return;
      }
      const { px, py } = this._getCanvasPoint(event);
      const interactive = this.nodes.handlePointerMove(px, py, this.viewport);
      if (this.nodes.draggingNodeId) {
        this._canvas.style.cursor = "grabbing";
      } else {
        this._canvas.style.cursor = interactive ? "grab" : "default";
      }
    }

    _handlePointerUp(event) {
      if (!this._canvas) {
        return;
      }
      const { px, py } = this._getCanvasPoint(event);
      this.nodes.handlePointerUp(px, py, this.viewport);
      this._canvas.style.cursor = this.nodes.hoveredNodeId ? "grab" : "default";
    }

    _handleWheel(event) {
      if (this.state !== this.config.states.PLAYING) {
        return;
      }
      if (this.nodes.handleWheel(event.deltaY, this.viewport)) {
        event.preventDefault();
      }
    }

    _handleKeyUp(event) {
      this.player.handleKeyUp(event);
      this.nodes.handleKeyUp(event);
    }

    _handleKeyDown(event) {
      if (this.state === this.config.states.PLAYING) {
        if (this.nodes.isInteracting()) {
          if (!event.repeat && (event.code === "Escape" || event.code === "KeyE" || event.code === "KeyQ")) {
            event.preventDefault();
            this.nodes.exitInteraction();
            return;
          }
          if (this.nodes.handleKeyDown(event)) {
            return;
          }
          return;
        }

        if (!event.repeat && event.code === "KeyE") {
          if (this.nodes.enterInteraction()) {
            event.preventDefault();
            this.player.clearInput();
            return;
          }
        }

        if (this.player.handleKeyDown(event)) {
          return;
        }
      }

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
        const yBias = Math.pow(rand(), 1.12);
        const isBright = rand() > 0.87;
        stars.push({
          x: rand(),
          y: 0.02 + yBias * 0.9,
          radius: isBright ? 1.4 + rand() * 1.15 : 0.45 + rand() * 1.1,
          baseAlpha: isBright ? 0.72 + rand() * 0.25 : 0.24 + rand() * 0.56,
          twinkleSpeed: 0.7 + rand() * 1.8,
          twinkleOffset: rand() * Math.PI * 2,
          color: colors[Math.floor(rand() * colors.length)],
          glint: isBright,
        });
      }

      return stars;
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
        const startX = 0.14 + this._rand() * 0.58;
        const startY = 0.04 + this._rand() * 0.16;
        this.shootingStar = {
          x: startX,
          y: startY,
          vx: 0.28 + this._rand() * 0.12,
          vy: 0.1 + this._rand() * 0.05,
          length: 85 + this._rand() * 55,
          age: 0,
          duration: 0.85 + this._rand() * 0.35,
        };
      }
    }

    _renderStars(ctx, width, horizonY, elapsedTime) {
      for (let i = 0; i < this.stars.length; i += 1) {
        const star = this.stars[i];
        const x = star.x * width;
        const y = star.y * horizonY;
        const horizonFade = Halcyon.utils.clamp((horizonY - y) / (horizonY * 0.28), 0.18, 1);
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
      const alpha = Math.sin(progress * Math.PI) * 0.82;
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

    _renderAstrolabeSky(ctx, width, height, horizonY, paused, alphaFactor) {
      const radius = Math.min(width, height) * 0.29;
      this._drawAstrolabe(ctx, width * 0.5, horizonY * 0.88, radius, paused, 0.3 * alphaFactor);
    }

    _renderAstrolabeReticle(ctx, center, width, height, paused, alphaFactor) {
      const radius = Math.min(width, height) * 0.125;
      this._drawAstrolabe(ctx, center.x, center.y, radius, paused, 0.36 * alphaFactor);
    }

    _drawAstrolabe(ctx, cx, cy, baseRadius, paused, opacity) {
      const { palette, astrolabe } = this.config;
      if (baseRadius <= 4 || opacity <= 0.01) {
        return;
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalAlpha = opacity;

      const halo = ctx.createRadialGradient(0, 0, baseRadius * 0.08, 0, 0, baseRadius * 1.15);
      halo.addColorStop(0, palette.glowHalo);
      halo.addColorStop(0.55, "rgba(216, 179, 106, 0.04)");
      halo.addColorStop(1, "rgba(216, 179, 106, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 1.15, 0, Math.PI * 2);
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
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = palette.brassSoft;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.9, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < astrolabe.minorTicks; i += 1) {
        const angle = (i / astrolabe.minorTicks) * Math.PI * 2;
        const isMajor = i % (astrolabe.minorTicks / astrolabe.majorTicks) === 0;
        const innerR = isMajor ? baseRadius * 0.85 : baseRadius * 0.91;

        ctx.strokeStyle = isMajor ? palette.brassBright : palette.brassSoft;
        ctx.lineWidth = isMajor ? 1.5 : 0.9;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * innerR, Math.sin(angle) * innerR);
        ctx.lineTo(Math.cos(angle) * baseRadius, Math.sin(angle) * baseRadius);
        ctx.stroke();
      }
      ctx.restore();

      // Middle offset ecliptic ring
      ctx.save();
      ctx.rotate(this.rings.middleAngle);
      const offsetY = baseRadius * 0.09;
      ctx.strokeStyle = palette.brass;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, offsetY, baseRadius * 0.64, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = palette.brassBright;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        const mx = Math.cos(a) * baseRadius * 0.64;
        const my = offsetY + Math.sin(a) * baseRadius * 0.64;
        ctx.beginPath();
        ctx.arc(mx, my, i === 0 ? 3.2 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Inner alidade pointer
      ctx.save();
      ctx.rotate(this.rings.innerAngle);
      ctx.strokeStyle = palette.brassBright;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = palette.brass;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-baseRadius * 0.42, 0);
      ctx.lineTo(baseRadius * 0.42, 0);
      ctx.stroke();

      ctx.fillStyle = palette.brassBright;
      ctx.beginPath();
      ctx.moveTo(baseRadius * 0.45, 0);
      ctx.lineTo(baseRadius * 0.34, -3.8);
      ctx.lineTo(baseRadius * 0.34, 3.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Central pivot
      ctx.fillStyle = paused ? palette.brassSoft : palette.glowCore;
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  Halcyon.Game = Game;
})(window);
