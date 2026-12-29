(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  const MOVE_CODES = new Set([
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
  ]);

  class Player {
    constructor(config) {
      this.config = config;
      this.keys = new Set();

      this.nx = config.player.spawnX;
      this.ny = config.player.spawnY;
      this.vx = 0; // px/s
      this.vy = 0; // px/s
      this.facingX = 1;
      this.facingY = 0;
      this.facingAngle = 0;
      this.isMoving = false;
      this.stridePhase = 0;
      this.idlePhase = 0;
      this.speedRatio = 0;
      this.stepTimer = 0;
      this.stepSide = 1;
      this.footprints = [];
      this.dashEnabled = false;
      this.dashRequested = false;
      this.isDashing = false;
      this.dashCooldown = 0;
      this.dashTrail = [];
      this.dashTrailTimer = 0;
      this.batteryA = config.player.battery.max;
      this.batteryB = config.player.battery.max;
    }

    setDashEnabled(enabled) {
      this.dashEnabled = Boolean(enabled);
      if (!this.dashEnabled) {
        this.isDashing = false;
        this.dashRequested = false;
        this.dashCooldown = 0;
        this.dashTrail = [];
      }
    }

    getBatteryState() {
      const max = this.config.player.battery.max;
      const bat = this.config.player.battery;
      return {
        enabled: this.dashEnabled,
        isDashing: this.isDashing,
        cooldown: Number(this.dashCooldown.toFixed(2)),
        batteryA: Math.round(this.batteryA),
        batteryB: Math.round(this.batteryB),
        pctA: Math.round((this.batteryA / max) * 100),
        pctB: Math.round((this.batteryB / max) * 100),
        canDash: this.dashEnabled && this.dashCooldown <= 0 && this.batteryA >= bat.minToDash && this.batteryB >= bat.minToDash,
      };
    }

    reset() {
      this.nx = this.config.player.spawnX;
      this.ny = this.config.player.spawnY;
      this.vx = 0;
      this.vy = 0;
      this.facingX = 1;
      this.facingY = 0;
      this.facingAngle = 0;
      this.isMoving = false;
      this.stridePhase = 0;
      this.speedRatio = 0;
      this.stepTimer = 0;
      this.footprints = [];
      this.isDashing = false;
      this.dashRequested = false;
      this.dashCooldown = 0;
      this.dashTrail = [];
      this.dashTrailTimer = 0;
      this.batteryA = this.config.player.battery.max;
      this.batteryB = this.config.player.battery.max;
      this.clearInput();
    }

    clearInput() {
      this.keys.clear();
      this.dashRequested = false;
      this.isDashing = false;
    }

    handleKeyDown(event) {
      if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
        this.dashRequested = true;
        return false;
      }
      if (!MOVE_CODES.has(event.code)) {
        return false;
      }
      if (event.code.startsWith("Arrow")) {
        event.preventDefault();
      }
      this.keys.add(event.code);
      return true;
    }

    handleKeyUp(event) {
      if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
        if (this.isDashing) {
          this.dashCooldown = this.config.player.battery.cooldownSec;
        }
        this.dashRequested = false;
        this.isDashing = false;
        return false;
      }
      if (!MOVE_CODES.has(event.code)) {
        return false;
      }
      this.keys.delete(event.code);
      return true;
    }

    getPosition(width, height) {
      return {
        x: this.nx * width,
        y: this.ny * height,
        radius: this.config.player.radius,
      };
    }

    getMoveInput() {
      let ix = 0;
      let iy = 0;

      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) {
        ix -= 1;
      }
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) {
        ix += 1;
      }
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) {
        iy -= 1;
      }
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) {
        iy += 1;
      }

      const len = Math.hypot(ix, iy);
      if (len > 1) {
        ix /= len;
        iy /= len;
      }

      return { ix, iy };
    }

    update(dt, cove, viewport) {
      const cfg = this.config.player;
      const { clamp } = Halcyon.utils;
      const width = Math.max(1, viewport.width);
      const height = Math.max(1, viewport.height);

      const { ix, iy } = this.getMoveInput();
      const hasInput = ix !== 0 || iy !== 0;

      // Dual battery dash logic with cooldown & afterimage VFX (Level 2)
      const bat = cfg.battery;
      if (this.dashCooldown > 0) {
        this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      }

      const wasDashing = this.isDashing;
      const wantsDash = this.dashEnabled && this.dashRequested && hasInput;
      const hasMinEnergy = this.batteryA >= bat.minToDash && this.batteryB >= bat.minToDash;
      const canContinue = this.isDashing && this.batteryA > 0 && this.batteryB > 0;
      const canStart = !this.isDashing && this.dashCooldown <= 0 && hasMinEnergy;

      if (wantsDash && (canContinue || canStart)) {
        this.isDashing = true;
        this.batteryA = Math.max(0, this.batteryA - bat.drainA * dt);
        this.batteryB = Math.max(0, this.batteryB - bat.drainB * dt);
        if (this.batteryA <= 0 || this.batteryB <= 0) {
          this.isDashing = false;
        }
      } else {
        this.isDashing = false;
        if (this.dashEnabled) {
          this.batteryA = Math.min(bat.max, this.batteryA + bat.rechargeA * dt);
          this.batteryB = Math.min(bat.max, this.batteryB + bat.rechargeB * dt);
        }
      }

      if (wasDashing && !this.isDashing) {
        this.dashCooldown = bat.cooldownSec;
      }

      // Emit fading luminous afterimages while dashing
      if (this.isDashing) {
        this.dashTrailTimer += dt;
        if (this.dashTrailTimer >= 0.03) {
          this.dashTrailTimer = 0;
          this.dashTrail.push({
            nx: this.nx,
            ny: this.ny,
            age: 0,
            maxAge: 0.28,
          });
          if (this.dashTrail.length > 10) {
            this.dashTrail.shift();
          }
        }
      } else {
        this.dashTrailTimer = 0;
      }

      for (let i = this.dashTrail.length - 1; i >= 0; i -= 1) {
        this.dashTrail[i].age += dt;
        if (this.dashTrail[i].age >= this.dashTrail[i].maxAge) {
          this.dashTrail.splice(i, 1);
        }
      }

      const moveSpeed = this.isDashing ? cfg.dashSpeed : cfg.speed;

      if (hasInput) {
        const targetVx = ix * moveSpeed;
        const targetVy = iy * moveSpeed;
        const dvx = targetVx - this.vx;
        const dvy = targetVy - this.vy;
        const dvLen = Math.hypot(dvx, dvy);
        const reversing = ix * this.vx + iy * this.vy < 0;
        const maxDelta = cfg.accel * (reversing ? 1.55 : 1) * dt;

        if (dvLen <= maxDelta || dvLen === 0) {
          this.vx = targetVx;
          this.vy = targetVy;
        } else {
          this.vx += (dvx / dvLen) * maxDelta;
          this.vy += (dvy / dvLen) * maxDelta;
        }
      } else {
        const vLen = Math.hypot(this.vx, this.vy);
        const drop = cfg.friction * dt;
        if (vLen <= drop || vLen === 0) {
          this.vx = 0;
          this.vy = 0;
        } else {
          const scale = (vLen - drop) / vLen;
          this.vx *= scale;
          this.vy *= scale;
        }
      }

      // Compute pixel position and integrate velocity
      let px = this.nx * width + this.vx * dt;
      let py = this.ny * height + this.vy * dt;

      // Clamp to playable cove bounds & resolve boulder + platform collisions smoothly
      px = this._clampX(px, cove, width, height, cfg.radius);
      py = this._clampY(px, py, cove, width, height, cfg.radius);

      const obstacles = cove.getSolidObstacles(width, height);
      const platforms = typeof cove.getSolidPlatforms === "function" ? cove.getSolidPlatforms(width, height) : [];
      const eddies = typeof cove.getActiveEddies === "function" ? cove.getActiveEddies(width, height) : [];
      let blockedX = false;
      let blockedY = false;

      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 0; i < eddies.length; i += 1) {
          const ed = eddies[i];
          const dx = px - ed.x;
          const dy = py - ed.y;
          const minDist = ed.r + cfg.radius * 0.85;
          const dist = Math.hypot(dx, dy);
          if (dist < minDist) {
            blockedX = true;
            blockedY = true;
            const nx = dist > 0.0001 ? dx / dist : 0;
            const ny = dist > 0.0001 ? dy / dist : 1;
            px = ed.x + nx * minDist;
            py = ed.y + ny * minDist;
          }
        }
        for (let i = 0; i < obstacles.length; i += 1) {
          const pushed = this._resolveEllipse(px, py, cfg.radius, obstacles[i]);
          if (pushed.hit) {
            if (Math.abs(pushed.x - px) > 0.01) {
              blockedX = true;
            }
            if (Math.abs(pushed.y - py) > 0.01) {
              blockedY = true;
            }
            px = pushed.x;
            py = pushed.y;
          }
        }
        for (let i = 0; i < platforms.length; i += 1) {
          const pushed = this._resolveRect(px, py, cfg.radius, platforms[i]);
          if (pushed.hit) {
            if (Math.abs(pushed.x - px) > 0.01) {
              blockedX = true;
            }
            if (Math.abs(pushed.y - py) > 0.01) {
              blockedY = true;
            }
            px = pushed.x;
            py = pushed.y;
          }
        }
        // Re-clamp strictly inside cove boundaries after obstacle push-out
        const cx = this._clampX(px, cove, width, height, cfg.radius);
        const cy = this._clampY(cx, py, cove, width, height, cfg.radius);
        if (Math.abs(cx - px) > 0.01) {
          blockedX = true;
        }
        if (Math.abs(cy - py) > 0.01) {
          blockedY = true;
        }
        px = cx;
        py = cy;
      }

      if (blockedX) {
        this.vx *= 0.25;
      }
      if (blockedY) {
        this.vy *= 0.25;
      }

      // Detect actual displacement to prevent animating against a wall
      const movedX = px - this.nx * width;
      const movedY = py - this.ny * height;
      const actualSpeed = dt > 0 ? Math.hypot(movedX, movedY) / dt : 0;

      this.nx = px / width;
      this.ny = py / height;

      this.speedRatio = clamp(actualSpeed / cfg.speed, 0, 1);
      this.isMoving = this.speedRatio > 0.08;

      // Smooth facing updates
      if (hasInput) {
        this.facingX = ix;
        this.facingY = iy;
        this.facingAngle = Math.atan2(iy, ix);
      }

      // Update idle & walk animation phases
      this.idlePhase += dt;
      if (this.isMoving) {
        this.stridePhase += dt * (7.5 + this.speedRatio * 4.5);
        this.stepTimer += dt * (0.55 + this.speedRatio * 0.65);

        if (this.stepTimer >= cfg.footprintInterval) {
          this.stepTimer = 0;
          this.stepSide *= -1;
          const angle = Math.atan2(movedY, movedX);
          const sideOffset = 4.2 * this.stepSide;
          const fx = px - Math.sin(angle) * sideOffset;
          const fy = py + Math.cos(angle) * sideOffset * 0.55 + 10;

          this.footprints.push({
            nx: fx / width,
            ny: fy / height,
            angle,
            age: 0,
            maxAge: 2.2,
          });
          if (this.footprints.length > cfg.maxFootprints) {
            this.footprints.shift();
          }
        }
      } else {
        this.stepTimer = 0;
      }

      // Fade footprints over time
      for (let i = this.footprints.length - 1; i >= 0; i -= 1) {
        this.footprints[i].age += dt;
        if (this.footprints[i].age >= this.footprints[i].maxAge) {
          this.footprints.splice(i, 1);
        }
      }
    }

    _clampX(px, cove, width, height, radius) {
      const bounds = cove.getPlayableBounds(px, width, height, radius);
      return Halcyon.utils.clamp(px, bounds.minX, bounds.maxX);
    }

    _clampY(px, py, cove, width, height, radius) {
      const bounds = cove.getPlayableBounds(px, width, height, radius);
      return Halcyon.utils.clamp(py, bounds.minY, bounds.maxY);
    }

    _resolveEllipse(px, py, radius, obs) {
      const rx = obs.rx + radius * 0.78;
      const ry = obs.ry + radius * 0.52;
      const dx = px - obs.x;
      const dy = py - obs.y;
      const nx = dx / Math.max(rx, 1);
      const ny = dy / Math.max(ry, 1);
      const distSq = nx * nx + ny * ny;

      if (distSq >= 1) {
        return { hit: false, x: px, y: py };
      }

      const dist = Math.sqrt(distSq);
      if (dist < 0.0001) {
        return { hit: true, x: obs.x, y: obs.y + ry };
      }

      const push = 1 / dist;
      return {
        hit: true,
        x: obs.x + dx * push,
        y: obs.y + dy * push,
      };
    }

    _resolveRect(px, py, radius, rect) {
      const closestX = Halcyon.utils.clamp(px, rect.x, rect.x + rect.w);
      const closestY = Halcyon.utils.clamp(py, rect.y, rect.y + rect.h);
      const dx = px - closestX;
      const dy = py - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq >= radius * radius) {
        return { hit: false, x: px, y: py };
      }

      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = (radius - dist) / dist;
        return {
          hit: true,
          x: px + dx * push,
          y: py + dy * push,
        };
      }

      // Circle center is inside the rectangle — push out along shallowest axis
      const leftPen = px - rect.x;
      const rightPen = rect.x + rect.w - px;
      const topPen = py - rect.y;
      const bottomPen = rect.y + rect.h - py;
      const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

      if (minPen === leftPen) {
        return { hit: true, x: rect.x - radius, y: py };
      }
      if (minPen === rightPen) {
        return { hit: true, x: rect.x + rect.w + radius, y: py };
      }
      if (minPen === topPen) {
        return { hit: true, x: px, y: rect.y - radius };
      }
      return { hit: true, x: px, y: rect.y + rect.h + radius };
    }

    render(ctx, width, height, elapsedTime, paused) {
      const { palette } = this.config;
      const x = this.nx * width;
      const y = this.ny * height;

      // 1. Fading footprints in damp cove sand
      for (let i = 0; i < this.footprints.length; i += 1) {
        const fp = this.footprints[i];
        const fade = Math.max(0, 1 - fp.age / fp.maxAge);
        ctx.save();
        ctx.translate(fp.nx * width, fp.ny * height);
        ctx.rotate(fp.angle);
        ctx.globalAlpha = fade * 0.48;
        ctx.fillStyle = palette.playerFootprint;
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.6, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      // 1b. Luminous dash afterimage trail (Level 2)
      for (let i = 0; i < this.dashTrail.length; i += 1) {
        const ghost = this.dashTrail[i];
        const fade = Math.max(0, 1 - ghost.age / ghost.maxAge);
        const gx = ghost.nx * width;
        const gy = ghost.ny * height;
        ctx.save();
        ctx.globalAlpha = fade * 0.42;
        const gGrad = ctx.createRadialGradient(gx, gy - 8, 2, gx, gy - 8, 18);
        gGrad.addColorStop(0, "rgba(124, 230, 244, 0.9)");
        gGrad.addColorStop(1, "rgba(124, 230, 244, 0)");
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.arc(gx, gy - 8, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Compute animation offsets
      const walkBob = this.isMoving ? Math.abs(Math.sin(this.stridePhase)) * 3.4 * this.speedRatio : 0;
      const idleBreath = Math.sin(this.idlePhase * 2.4) * 1.1;
      const bodyY = y - walkBob - idleBreath * 0.6;
      const sway = Math.sin(elapsedTime * 2.8) * (this.isMoving ? 1.8 : 0.9);
      const facingFlip = this.facingX < -0.05 ? -1 : 1;

      // Lantern world position extended softly toward facing direction
      const lanternOffsetX = Math.cos(this.facingAngle) * 13;
      const lanternOffsetY = Math.sin(this.facingAngle) * 5.5;
      const lanternX = x + lanternOffsetX;
      const lanternY = bodyY - 5 + lanternOffsetY + sway * 0.6;

      // 2. Warm ground light pool cast on the dark cove sand
      const flicker = 0.95 + 0.05 * Math.sin(elapsedTime * 6.5);
      const poolRadius = (58 + (this.isMoving ? 6 : 0)) * flicker;
      const lightPool = ctx.createRadialGradient(lanternX, y + 6, 3, lanternX, y + 6, poolRadius);
      lightPool.addColorStop(0, `rgba(255, 224, 150, ${paused ? 0.16 : 0.34})`);
      lightPool.addColorStop(0.45, `rgba(255, 194, 108, ${paused ? 0.06 : 0.12})`);
      lightPool.addColorStop(1, "rgba(255, 194, 108, 0)");
      ctx.fillStyle = lightPool;
      ctx.beginPath();
      ctx.ellipse(lanternX, y + 6, poolRadius, poolRadius * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. Grounded contact shadow (squishes slightly with stride bob)
      const shadowScale = 1 - walkBob * 0.05;
      ctx.fillStyle = "rgba(2, 7, 16, 0.55)";
      ctx.beginPath();
      ctx.ellipse(x, y + 12, 12.5 * shadowScale, 5.2 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4. Trailing brass scarf flowing opposite movement direction
      const trailX = -Math.cos(this.facingAngle) * (7 + this.speedRatio * 10);
      const trailY = -Math.sin(this.facingAngle) * (3 + this.speedRatio * 4);
      ctx.strokeStyle = palette.playerScarf;
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - facingFlip * 2, bodyY - 12);
      ctx.quadraticCurveTo(
        x + trailX * 0.55,
        bodyY - 9 + trailY * 0.4 + sway * 1.4,
        x + trailX,
        bodyY - 4 + trailY + sway * 1.8
      );
      ctx.stroke();

      // 5. Alternating walking boots / feet
      const footSwing = this.isMoving ? Math.sin(this.stridePhase) * 4.5 * this.speedRatio : 0;
      ctx.fillStyle = "#0b1420";
      ctx.beginPath();
      ctx.ellipse(x - 4.2, y + 10 + footSwing * 0.55, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 4.2, y + 10 - footSwing * 0.55, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // 6. Billowing hooded cloak body
      const hemFlare = 11.5 + (this.isMoving ? Math.sin(this.stridePhase * 2) * 1.1 : 0);
      const cloakGrad = ctx.createLinearGradient(x - 10, bodyY - 18, x + 10, bodyY + 12);
      cloakGrad.addColorStop(0, palette.playerCloakLight);
      cloakGrad.addColorStop(0.55, palette.playerCloak);
      cloakGrad.addColorStop(1, palette.playerCloakDark);

      ctx.fillStyle = cloakGrad;
      ctx.beginPath();
      ctx.moveTo(x, bodyY - 17);
      ctx.quadraticCurveTo(x - 11, bodyY - 6, x - hemFlare + trailX * 0.12, bodyY + 9);
      ctx.quadraticCurveTo(x, bodyY + 12, x + hemFlare + trailX * 0.12, bodyY + 9);
      ctx.quadraticCurveTo(x + 11, bodyY - 6, x, bodyY - 17);
      ctx.closePath();
      ctx.fill();

      // Cool moonlit rim arc on cloak shoulders
      ctx.strokeStyle = "rgba(182, 224, 248, 0.44)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(x, bodyY - 9, 8.8, Math.PI * 1.12, Math.PI * 1.9);
      ctx.stroke();

      // Brass shoulder clasp
      ctx.fillStyle = palette.brassBright;
      ctx.beginPath();
      ctx.arc(x + facingFlip * 2, bodyY - 9.5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // 7. Hood & face silhouette
      ctx.fillStyle = "#12263a";
      ctx.beginPath();
      ctx.arc(x, bodyY - 16.5, 7.6, 0, Math.PI * 2);
      ctx.fill();

      // Soft warm bounce light on hood edge facing lantern
      ctx.strokeStyle = "rgba(255, 222, 152, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, bodyY - 16.5, 7.4, this.facingAngle - 0.85, this.facingAngle + 0.85);
      ctx.stroke();

      // Tiny bright eyes/visor facing direction (hidden slightly when facing straight up)
      if (this.facingY > -0.7) {
        const eyeX = x + Math.cos(this.facingAngle) * 3.1;
        const eyeY = bodyY - 16.2 + Math.sin(this.facingAngle) * 1.6;
        ctx.fillStyle = "#f9efcf";
        ctx.beginPath();
        ctx.arc(eyeX - 1.9, eyeY, 1.0, 0, Math.PI * 2);
        ctx.arc(eyeX + 1.9, eyeY, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 8. Handheld brass astrolabe-lantern
      ctx.strokeStyle = palette.brass;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + facingFlip * 6, bodyY - 7);
      ctx.lineTo(lanternX, lanternY - 3);
      ctx.stroke();

      const lanHalo = ctx.createRadialGradient(lanternX, lanternY, 1, lanternX, lanternY, 17 * flicker);
      lanHalo.addColorStop(0, "rgba(255, 240, 192, 0.92)");
      lanHalo.addColorStop(0.4, palette.playerLanternGlow);
      lanHalo.addColorStop(1, "rgba(255, 200, 110, 0)");
      ctx.fillStyle = lanHalo;
      ctx.beginPath();
      ctx.arc(lanternX, lanternY, 17 * flicker, 0, Math.PI * 2);
      ctx.fill();

      // Mini brass ring around glowing lantern core
      ctx.strokeStyle = palette.brassBright;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(lanternX, lanternY, 4.4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = palette.playerLantern;
      ctx.beginPath();
      ctx.arc(lanternX, lanternY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  Halcyon.Player = Player;
})(window);
