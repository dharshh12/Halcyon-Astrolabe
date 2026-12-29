(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  /**
   * Single-screen 2D sheltered cove environment renderer.
   * All landmarks use normalized viewport ratios so the entire gameplay area
   * (sky, moon, open sea mouth, headlands, shore, rocks, and tidepools) stays
   * fully visible on any screen size.
   */
  class Cove {
    constructor(config) {
      this.config = config;
      this.level = 1;
      this.clouds = [];
      this.pebbles = [];
      this.seaMotes = [];
      this.eddySpecs = [
        {
          id: "west-eddy",
          x1: 0.34,
          y1: 0.805,
          x2: 0.45,
          y2: 0.845,
          radius: 0.026,
          speed: 0.48,
          phase: 0,
        },
        {
          id: "east-eddy",
          x1: 0.56,
          y1: 0.845,
          x2: 0.675,
          y2: 0.8,
          radius: 0.026,
          speed: 0.42,
          phase: Math.PI * 0.75,
        },
      ];
      this.eddyTime = 0;
      this.level1Tidepools = [
        { id: "west", cx: 0.165, cy: 0.745, rx: 0.072, ry: 0.036, rot: -0.1, tint: "cool", phase: 0.2 },
        { id: "inner-west", cx: 0.31, cy: 0.825, rx: 0.056, ry: 0.026, rot: 0.06, tint: "lantern", phase: 1.7 },
        { id: "east", cx: 0.705, cy: 0.815, rx: 0.066, ry: 0.03, rot: -0.05, tint: "moon", phase: 3.1 },
        { id: "shelf-east", cx: 0.845, cy: 0.715, rx: 0.058, ry: 0.029, rot: 0.14, tint: "cool", phase: 4.5 },
      ];
      this.level2ExtraTidepools = [
        { id: "center-west", cx: 0.435, cy: 0.855, rx: 0.048, ry: 0.024, rot: 0.08, tint: "moon", phase: 0.9 },
        { id: "center-east", cx: 0.575, cy: 0.835, rx: 0.046, ry: 0.022, rot: -0.09, tint: "cool", phase: 2.6 },
      ];
      this.tidepoolSpecs = this.level1Tidepools.slice();
      this.rockSpecs = [
        // Submerged / waterline sea rocks inside the cove opening
        { x: 0.295, y: 0.58, rx: 0.028, ry: 0.017, inWater: true, seed: 11, moss: true },
        { x: 0.33, y: 0.525, rx: 0.016, ry: 0.011, inWater: true, seed: 23, moss: false },
        { x: 0.74, y: 0.545, rx: 0.031, ry: 0.018, inWater: true, seed: 37, moss: true },
        { x: 0.68, y: 0.51, rx: 0.015, ry: 0.01, inWater: true, seed: 41, moss: false },
        // Left shore boulders framing west tidepools
        { x: 0.075, y: 0.69, rx: 0.048, ry: 0.034, inWater: false, seed: 53, moss: true },
        { x: 0.115, y: 0.645, rx: 0.028, ry: 0.02, inWater: false, seed: 59, moss: false },
        { x: 0.242, y: 0.78, rx: 0.024, ry: 0.015, inWater: false, seed: 61, moss: true },
        { x: 0.088, y: 0.82, rx: 0.055, ry: 0.035, inWater: false, seed: 67, moss: false },
        { x: 0.205, y: 0.865, rx: 0.034, ry: 0.022, inWater: false, seed: 71, moss: false },
        { x: 0.39, y: 0.875, rx: 0.022, ry: 0.014, inWater: false, seed: 73, moss: false },
        // Right shore boulders framing east tidepools
        { x: 0.925, y: 0.67, rx: 0.052, ry: 0.036, inWater: false, seed: 83, moss: true },
        { x: 0.875, y: 0.62, rx: 0.03, ry: 0.021, inWater: false, seed: 89, moss: false },
        { x: 0.78, y: 0.755, rx: 0.024, ry: 0.016, inWater: false, seed: 97, moss: true },
        { x: 0.91, y: 0.825, rx: 0.058, ry: 0.038, inWater: false, seed: 101, moss: false },
        { x: 0.79, y: 0.87, rx: 0.032, ry: 0.02, inWater: false, seed: 103, moss: false },
        { x: 0.615, y: 0.88, rx: 0.02, ry: 0.013, inWater: false, seed: 107, moss: false },
      ];
      this.sandSpecs = [
        { x: 0.45, y: 0.84, r: 2.2 },
        { x: 0.51, y: 0.865, r: 1.7 },
        { x: 0.56, y: 0.835, r: 2.4 },
        { x: 0.48, y: 0.91, r: 1.9 },
        { x: 0.64, y: 0.89, r: 2.1 },
        { x: 0.36, y: 0.89, r: 1.6 },
        { x: 0.16, y: 0.86, r: 2.0 },
        { x: 0.86, y: 0.85, r: 2.2 },
      ];
    }

    setLevel(levelNum) {
      const next = levelNum === 2 ? 2 : 1;
      if (this.level === next && this.pebbles.length > 0) {
        return;
      }
      this.level = next;
      this.tidepoolSpecs = next === 2
        ? this.level1Tidepools.concat(this.level2ExtraTidepools)
        : this.level1Tidepools.slice();
      this._rebuildPebbles();
    }

    init() {
      const rand = Halcyon.utils.createSeededRandom(this.config.seaMoteSeed + 313);

      this.clouds = [
        { x: 0.16, y: 0.18, rx: 0.15, ry: 0.028, speed: 0.0022, alpha: 0.6 },
        { x: 0.46, y: 0.25, rx: 0.19, ry: 0.032, speed: 0.0017, alpha: 0.48 },
        { x: 0.74, y: 0.22, rx: 0.16, ry: 0.026, speed: 0.0025, alpha: 0.68 },
        { x: 0.88, y: 0.31, rx: 0.13, ry: 0.022, speed: 0.0014, alpha: 0.45 },
      ];

      this.seaMotes = [];
      for (let i = 0; i < this.config.seaMoteCount; i += 1) {
        this.seaMotes.push({
          x: 0.22 + rand() * 0.56,
          y: 0.46 + rand() * 0.29,
          radius: 0.85 + rand() * 1.45,
          speed: 0.003 + rand() * 0.007,
          dir: rand() > 0.5 ? 1 : -1,
          phase: rand() * Math.PI * 2,
          alpha: 0.24 + rand() * 0.42,
        });
      }

      this._rebuildPebbles();
    }

    _rebuildPebbles() {

      this.pebbles = this.tidepoolSpecs.map((spec, poolIdx) => {
        const pRand = Halcyon.utils.createSeededRandom(701 + poolIdx * 131);
        const stones = [];
        const count = 6;
        for (let i = 0; i < count; i += 1) {
          const angle = pRand() * Math.PI * 2;
          const dist = 0.2 + pRand() * 0.56;
          stones.push({
            dx: Math.cos(angle) * dist,
            dy: Math.sin(angle) * dist,
            rx: 0.08 + pRand() * 0.09,
            ry: 0.1 + pRand() * 0.1,
            alpha: 0.28 + pRand() * 0.24,
          });
        }
        return {
          stones,
          kelpAngle: -0.6 + pRand() * 1.2,
          glints: Array.from({ length: 4 }, () => ({
            dx: -0.55 + pRand() * 1.1,
            dy: -0.45 + pRand() * 0.9,
            phase: pRand() * Math.PI * 2,
            size: 0.9 + pRand() * 1.1,
          })),
        };
      });
    }

    update(dt) {
      for (let i = 0; i < this.clouds.length; i += 1) {
        const c = this.clouds[i];
        c.x += c.speed * dt;
        if (c.x - c.rx > 1.08) {
          c.x = -c.rx - 0.08;
        }
      }

      for (let i = 0; i < this.seaMotes.length; i += 1) {
        const mote = this.seaMotes[i];
        mote.x += mote.speed * mote.dir * dt;
        if (mote.x > 0.8) {
          mote.x = 0.2;
        } else if (mote.x < 0.2) {
          mote.x = 0.8;
        }
      }

      if (this.level === 2) {
        this.eddyTime += dt;
      }
    }

    /**
     * Checks whether the direct path between `from` and `to` is blocked by an
     * active moon-tide eddy and computes a safe detour waypoint inside bounds.
     */
    getNavigationStatus(from, to, width, height) {
      const eddies = this.getActiveEddies(width, height);
      if (eddies.length === 0) {
        return { blocked: false, eddyId: null, detour: null };
      }

      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const lenSq = dx * dx + dy * dy;

      for (let i = 0; i < eddies.length; i += 1) {
        const ed = eddies[i];
        const t = lenSq > 0.0001
          ? Halcyon.utils.clamp(((ed.x - from.x) * dx + (ed.y - from.y) * dy) / lenSq, 0, 1)
          : 0;
        const closestX = from.x + dx * t;
        const closestY = from.y + dy * t;
        const dist = Math.hypot(ed.x - closestX, ed.y - closestY);
        const safeR = ed.r + 22;

        if (dist < safeR) {
          const midX = (from.x + to.x) * 0.5;
          const detourY = Math.min(height * 0.915, ed.y + ed.r + 34);
          return {
            blocked: true,
            eddyId: ed.id,
            detour: { x: midX, y: detourY },
          };
        }
      }

      return { blocked: false, eddyId: null, detour: null };
    }

    renderNavigation(ctx, playerPos, nodeManager, viewport) {
      if (this.level !== 2 || !playerPos || !nodeManager) {
        return { anyBlocked: false, targetLabel: null };
      }

      const w = viewport.width;
      const h = viewport.height;
      let nearest = null;
      let nearestDist = Infinity;

      for (let i = 0; i < nodeManager.nodes.length; i += 1) {
        const n = nodeManager.nodes[i];
        if (n.aligned) {
          continue;
        }
        const nx = n.nx * w;
        const ny = n.ny * h;
        const d = Math.hypot(playerPos.x - nx, playerPos.y - ny);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = { node: n, x: nx, y: ny };
        }
      }

      if (!nearest || nearestDist < 70) {
        return { anyBlocked: false, targetLabel: null };
      }

      const status = this.getNavigationStatus(playerPos, nearest, w, h);
      ctx.save();

      if (status.blocked && status.detour) {
        // Blocked direct path (coral dashed)
        ctx.strokeStyle = "rgba(255, 138, 112, 0.52)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(playerPos.x, playerPos.y);
        ctx.lineTo(nearest.x, nearest.y);
        ctx.stroke();

        // Safe detour arc around the eddy (emerald-cyan dashed)
        ctx.strokeStyle = "rgba(158, 240, 190, 0.58)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(playerPos.x, playerPos.y);
        ctx.quadraticCurveTo(status.detour.x, status.detour.y, nearest.x, nearest.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Warning label near detour curve
        const lx = status.detour.x;
        const ly = status.detour.y + 4;
        ctx.font = '600 9.5px ui-monospace, "Cascadia Code", Menlo, monospace';
        const txt = "Safe Detour · Eddy Blocking";
        const tw = ctx.measureText(txt).width + 10;
        ctx.fillStyle = "rgba(56, 22, 24, 0.82)";
        ctx.strokeStyle = "rgba(255, 152, 118, 0.58)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(lx - tw / 2, ly - 8, tw, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffd1b8";
        ctx.fillText(txt, lx, ly + 0.5);
      } else {
        // Subtle clear guide line to nearest unaligned node
        ctx.strokeStyle = "rgba(158, 240, 190, 0.16)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 8]);
        ctx.beginPath();
        ctx.moveTo(playerPos.x, playerPos.y);
        ctx.lineTo(nearest.x, nearest.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
      return { anyBlocked: status.blocked, targetLabel: nearest.node.label };
    }

    getActiveEddies(width, height) {
      if (this.level !== 2) {
        return [];
      }
      const list = [];
      for (let i = 0; i < this.eddySpecs.length; i += 1) {
        const spec = this.eddySpecs[i];
        const t = 0.5 + 0.5 * Math.sin(this.eddyTime * spec.speed + spec.phase);
        const swell = 0.82 + 0.18 * Math.sin(this.eddyTime * 2.1 + spec.phase);
        list.push({
          id: spec.id,
          x: (spec.x1 + (spec.x2 - spec.x1) * t) * width,
          y: (spec.y1 + (spec.y2 - spec.y1) * t) * height,
          r: Math.min(width, height) * spec.radius * swell,
          x1: spec.x1 * width,
          y1: spec.y1 * height,
          x2: spec.x2 * width,
          y2: spec.y2 * height,
        });
      }
      return list;
    }

    /**
     * Returns pixel-space landmarks so gameplay entities can align with the cove.
     */
    getLayout(width, height) {
      const horizonY = Math.round(height * this.config.horizonRatio);
      return {
        horizonY,
        moon: {
          x: width * 0.76,
          y: horizonY * 0.45,
          radius: Halcyon.utils.clamp(Math.min(width, horizonY) * 0.145, 28, 48),
        },
        lantern: {
          x: width * 0.245,
          y: height * 0.505,
        },
        coveCenter: {
          x: width * 0.5,
          y: height * 0.6,
        },
        safePlayArea: {
          x: width * 0.08,
          y: horizonY,
          width: width * 0.84,
          height: height * 0.52,
        },
        tidepools: this.tidepoolSpecs.map((spec) => ({
          id: spec.id,
          x: spec.cx * width,
          y: spec.cy * height,
          rx: spec.rx * width,
          ry: spec.ry * height,
          rotation: spec.rot,
        })),
      };
    }

    renderSkyAndMoon(ctx, width, height, horizonY, elapsedTime, moonPos) {
      this._renderSkyGradient(ctx, width, height, horizonY, moonPos);
      this._renderMilkyWay(ctx, width, horizonY);
    }

    renderAtmosphere(ctx, width, horizonY, elapsedTime, moonPos) {
      this._renderClouds(ctx, width, horizonY, moonPos);
      this._renderMoon(ctx, moonPos, elapsedTime);
    }

    renderLandscape(ctx, width, height, horizonY, elapsedTime, moonPos) {
      const lanternPos = { x: width * 0.245, y: height * 0.505 };

      this._renderOpenSea(ctx, width, height, horizonY, elapsedTime, moonPos);
      this._renderDistantHeadlands(ctx, width, horizonY);
      this._renderCoveWater(ctx, width, height, horizonY, elapsedTime, moonPos, lanternPos);
      this._renderShoreAndShelf(ctx, width, height, horizonY, elapsedTime);
      this._renderHeadlands(ctx, width, height, horizonY);
      this._renderCoastalPines(ctx, width, height);
      this._renderMooringLantern(ctx, width, height, lanternPos, elapsedTime);
      this._renderTidepools(ctx, width, height, elapsedTime, lanternPos);
      if (this.level === 2) {
        this._renderLevel2Platforms(ctx, width, height);
        this._renderMovingWaterCurrents(ctx, width, height, elapsedTime);
        this._renderShoreEddies(ctx, width, height, elapsedTime);
      }
      this._renderRocks(ctx, width, height, elapsedTime, moonPos, lanternPos);
      this._renderSeaMotes(ctx, width, height, elapsedTime);
      this._renderMistBand(ctx, width, horizonY, elapsedTime);
    }

    _renderSkyGradient(ctx, width, height, horizonY, moonPos) {
      const { palette } = this.config;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 14);
      skyGrad.addColorStop(0, palette.skyZenith);
      skyGrad.addColorStop(0.54, palette.skyMid);
      skyGrad.addColorStop(1, palette.skyHorizon);

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      const horizonGlow = ctx.createRadialGradient(
        moonPos.x,
        horizonY,
        12,
        moonPos.x,
        horizonY,
        Math.max(width * 0.56, 300)
      );
      horizonGlow.addColorStop(0, palette.horizonGlow);
      horizonGlow.addColorStop(0.52, "rgba(70, 134, 182, 0.09)");
      horizonGlow.addColorStop(1, "rgba(10, 26, 48, 0)");
      ctx.fillStyle = horizonGlow;
      ctx.fillRect(0, 0, width, horizonY + 4);
    }

    _renderMilkyWay(ctx, width, horizonY) {
      ctx.save();
      ctx.translate(width * 0.36, horizonY * 0.42);
      ctx.rotate(-0.28);

      const band = ctx.createRadialGradient(0, 0, 18, 0, 0, width * 0.5);
      band.addColorStop(0, "rgba(138, 190, 240, 0.14)");
      band.addColorStop(0.45, "rgba(94, 146, 208, 0.06)");
      band.addColorStop(1, "rgba(12, 24, 48, 0)");

      ctx.scale(1.55, 0.42);
      ctx.fillStyle = band;
      ctx.beginPath();
      ctx.arc(0, 0, width * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _renderClouds(ctx, width, horizonY, moonPos) {
      for (let i = 0; i < this.clouds.length; i += 1) {
        const c = this.clouds[i];
        const cx = c.x * width;
        const cy = c.y * horizonY * 1.1;
        const rx = c.rx * width;
        const ry = c.ry * horizonY * 1.65;
        const moonDist = Math.abs(cx - moonPos.x) / width;
        const silverBoost = Halcyon.utils.clamp(1 - moonDist * 1.6, 0, 1);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / Math.max(rx, 1));
        const grad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
        grad.addColorStop(
          0,
          `rgba(${156 + Math.round(silverBoost * 58)}, ${196 + Math.round(silverBoost * 36)}, 236, ${
            (0.065 + silverBoost * 0.06) * c.alpha
          })`
        );
        grad.addColorStop(0.55, `rgba(116, 158, 206, ${0.032 * c.alpha})`);
        grad.addColorStop(1, "rgba(24, 48, 82, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _renderShoreEddies(ctx, width, height, elapsedTime) {
      const eddies = this.getActiveEddies(width, height);
      for (let i = 0; i < eddies.length; i += 1) {
        const e = eddies[i];
        const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5.0 + i * 2.1);

        // Predefined patrol route warning line
        ctx.save();
        ctx.strokeStyle = "rgba(255, 168, 128, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2, e.y2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Warning glow halo
        const halo = ctx.createRadialGradient(e.x, e.y, e.r * 0.15, e.x, e.y, e.r * 1.45);
        halo.addColorStop(0, "rgba(124, 230, 244, 0.42)");
        halo.addColorStop(0.55, `rgba(255, 152, 118, ${0.18 + pulse * 0.14})`);
        halo.addColorStop(1, "rgba(255, 152, 118, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Swirling receding vortex rings
        ctx.translate(e.x, e.y);
        ctx.rotate(elapsedTime * (i % 2 === 0 ? 3.2 : -3.2));
        for (let ring = 0; ring < 3; ring += 1) {
          const rr = e.r * (0.34 + ring * 0.3);
          ctx.strokeStyle = ring === 2
            ? `rgba(255, 168, 128, ${0.55 + pulse * 0.35})`
            : `rgba(124, 230, 244, ${0.72 - ring * 0.18})`;
          ctx.lineWidth = 2 - ring * 0.3;
          ctx.beginPath();
          ctx.arc(0, 0, rr, ring * 1.2, ring * 1.2 + Math.PI * 1.35);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    _renderMoon(ctx, moon, elapsedTime) {
      const { palette } = this.config;
      const { x: mx, y: my, radius } = moon;
      const breathe = 1 + 0.03 * Math.sin(elapsedTime * 0.58);

      const halo = ctx.createRadialGradient(mx, my, radius * 0.7, mx, my, radius * 4.5 * breathe);
      halo.addColorStop(0, palette.moonHalo);
      halo.addColorStop(0.42, "rgba(166, 206, 240, 0.07)");
      halo.addColorStop(1, "rgba(166, 206, 240, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, radius * 4.5 * breathe, 0, Math.PI * 2);
      ctx.fill();

      const disc = ctx.createRadialGradient(
        mx - radius * 0.25,
        my - radius * 0.2,
        radius * 0.14,
        mx,
        my,
        radius
      );
      disc.addColorStop(0, palette.moonCore);
      disc.addColorStop(1, palette.moonEdge);
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(mx, my, radius, 0, Math.PI * 2);
      ctx.fill();

      // Clipped soft radial lunar maria shading
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, radius, 0, Math.PI * 2);
      ctx.clip();

      const maria = [
        { x: mx + radius * 0.28, y: my - radius * 0.18, r: radius * 0.44, a: 0.11 },
        { x: mx - radius * 0.26, y: my + radius * 0.22, r: radius * 0.36, a: 0.085 },
        { x: mx + radius * 0.06, y: my + radius * 0.34, r: radius * 0.28, a: 0.07 },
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

    _renderOpenSea(ctx, width, height, horizonY, elapsedTime, moonPos) {
      const { palette } = this.config;
      const seaGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      seaGrad.addColorStop(0, palette.oceanTop);
      seaGrad.addColorStop(0.28, palette.oceanMid);
      seaGrad.addColorStop(1, palette.oceanDeep);
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Luminous horizon seam
      const seam = ctx.createLinearGradient(0, horizonY - 2, 0, horizonY + 8);
      seam.addColorStop(0, "rgba(182, 224, 248, 0)");
      seam.addColorStop(0.35, "rgba(182, 224, 248, 0.36)");
      seam.addColorStop(1, "rgba(182, 224, 248, 0)");
      ctx.fillStyle = seam;
      ctx.fillRect(0, horizonY - 2, width, 10);

      // Shimmering open-sea moonlight reflection streaking into the cove mouth
      const pathX = moonPos.x * 0.8 + width * 0.1;
      const pathLen = height * 0.36;
      const pathGlow = ctx.createRadialGradient(
        pathX,
        horizonY + 8,
        8,
        pathX,
        horizonY + pathLen * 0.45,
        Math.max(width * 0.24, 180)
      );
      pathGlow.addColorStop(0, "rgba(222, 240, 252, 0.26)");
      pathGlow.addColorStop(0.45, "rgba(148, 206, 240, 0.09)");
      pathGlow.addColorStop(1, "rgba(14, 44, 78, 0)");
      ctx.fillStyle = pathGlow;
      ctx.fillRect(0, horizonY, width, pathLen + 40);

      const rows = 30;
      for (let i = 0; i < rows; i += 1) {
        const t = i / (rows - 1);
        const y = horizonY + 3 + Math.pow(t, 1.32) * pathLen;
        const spread = 24 + t * 180;
        const wobble = Math.sin(elapsedTime * 1.7 + i * 1.3) * (6 + t * 16);
        const pulse = 0.48 + 0.52 * Math.sin(elapsedTime * 2.4 + i * 2.1);
        const w = spread * (0.45 + 0.55 * pulse);
        const h = 1.2 + t * 2.4;
        const alpha = (1 - t * 0.65) * 0.54 * pulse;

        const g = ctx.createLinearGradient(pathX + wobble - w / 2, y, pathX + wobble + w / 2, y);
        g.addColorStop(0, "rgba(244, 246, 228, 0)");
        g.addColorStop(0.5, `rgba(248, 244, 222, ${alpha})`);
        g.addColorStop(1, "rgba(244, 246, 228, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(pathX + wobble - w / 2, y, w, h);
      }
    }

    _renderDistantHeadlands(ctx, width, horizonY) {
      const { palette } = this.config;
      ctx.fillStyle = palette.rockFar;

      // Soft distant left promontory
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 8);
      ctx.lineTo(0, horizonY - 46);
      ctx.quadraticCurveTo(width * 0.08, horizonY - 58, width * 0.16, horizonY - 34);
      ctx.quadraticCurveTo(width * 0.24, horizonY - 14, width * 0.34, horizonY + 1);
      ctx.lineTo(width * 0.34, horizonY + 8);
      ctx.closePath();
      ctx.fill();

      // Soft distant right promontory
      ctx.beginPath();
      ctx.moveTo(width, horizonY + 8);
      ctx.lineTo(width, horizonY - 52);
      ctx.quadraticCurveTo(width * 0.91, horizonY - 64, width * 0.82, horizonY - 34);
      ctx.quadraticCurveTo(width * 0.73, horizonY - 14, width * 0.655, horizonY + 1);
      ctx.lineTo(width * 0.655, horizonY + 8);
      ctx.closePath();
      ctx.fill();
    }

    _renderCoveWater(ctx, width, height, horizonY, elapsedTime, moonPos, lanternPos) {
      const { palette } = this.config;

      // Seamless sheltered basin glow layered softly beneath horizon without a hard seam
      const basinGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.59,
        Math.min(width, height) * 0.04,
        width * 0.5,
        height * 0.61,
        Math.max(width * 0.44, 280)
      );
      basinGrad.addColorStop(0, "rgba(22, 82, 114, 0.52)");
      basinGrad.addColorStop(0.55, "rgba(10, 42, 70, 0.28)");
      basinGrad.addColorStop(1, "rgba(5, 22, 41, 0)");
      ctx.fillStyle = basinGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Warm lantern reflection cast softly across the western cove water
      const lanternRef = ctx.createRadialGradient(
        lanternPos.x + 20,
        height * 0.585,
        4,
        lanternPos.x + 24,
        height * 0.61,
        width * 0.14
      );
      lanternRef.addColorStop(0, "rgba(255, 204, 116, 0.28)");
      lanternRef.addColorStop(0.45, "rgba(255, 178, 86, 0.09)");
      lanternRef.addColorStop(1, "rgba(255, 178, 86, 0)");
      ctx.fillStyle = lanternRef;
      ctx.fillRect(0, horizonY, width * 0.48, height * 0.42);

      // Gentle sheltered swells inside the cove
      const ripples = [
        { y: 0.485, amp: 2.0, freq: 0.011, speed: 0.6, alpha: 0.18 },
        { y: 0.55, amp: 2.6, freq: 0.0095, speed: -0.5, alpha: 0.16 },
        { y: 0.615, amp: 3.2, freq: 0.0082, speed: 0.55, alpha: 0.15 },
        { y: 0.68, amp: 2.8, freq: 0.0074, speed: -0.45, alpha: 0.13 },
      ];
      for (let i = 0; i < ripples.length; i += 1) {
        const r = ripples[i];
        const baseY = height * r.y;
        ctx.strokeStyle = `rgba(176, 224, 248, ${r.alpha})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let x = width * 0.14; x <= width * 0.86; x += 18) {
          const y = baseY + Math.sin(x * r.freq + elapsedTime * r.speed + i * 2.2) * r.amp;
          if (x === width * 0.14) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }

      // Soft feathered moonlight shimmer ribbons streaming from the open sea to shore
      const mx = moonPos.x * 0.72 + width * 0.14;
      for (let i = 0; i < 16; i += 1) {
        const t = i / 15;
        const y = height * (0.44 + t * 0.305);
        const w = 34 + t * 92 + (i % 3) * 14;
        const ox = Math.sin(elapsedTime * 1.35 + i * 1.6) * (10 + t * 14);
        const alpha = (0.14 + 0.14 * (0.5 + 0.5 * Math.sin(elapsedTime * 2.2 + i * 1.7))) * (1 - t * 0.45);
        const sg = ctx.createLinearGradient(mx + ox - w / 2, y, mx + ox + w / 2, y);
        sg.addColorStop(0, "rgba(244, 244, 224, 0)");
        sg.addColorStop(0.5, `rgba(246, 242, 220, ${alpha})`);
        sg.addColorStop(1, "rgba(244, 244, 224, 0)");
        ctx.fillStyle = sg;
        ctx.fillRect(mx + ox - w / 2, y, w, 1.8);
      }

      // Thin warm reflection streaks directly below the mooring lantern
      for (let i = 0; i < 7; i += 1) {
        const y = height * (0.555 + i * 0.018);
        const w = 16 + (i % 3) * 9;
        const ox = Math.sin(elapsedTime * 2.4 + i * 1.5) * 4;
        const alpha = (0.3 - i * 0.032) * (0.8 + 0.2 * Math.sin(elapsedTime * 4.2 + i));
        const lg = ctx.createLinearGradient(lanternPos.x + 14 + ox - w / 2, y, lanternPos.x + 14 + ox + w / 2, y);
        lg.addColorStop(0, "rgba(255, 214, 128, 0)");
        lg.addColorStop(0.5, `rgba(255, 214, 128, ${alpha})`);
        lg.addColorStop(1, "rgba(255, 214, 128, 0)");
        ctx.fillStyle = lg;
        ctx.fillRect(lanternPos.x + 14 + ox - w / 2, y, w, 1.6);
      }

      void palette;
    }

    _shorePoints(width, height, tideOffset) {
      return [
        { x: -width * 0.02, y: height * (0.59 + tideOffset * 0.008) },
        { x: width * 0.14, y: height * (0.64 + tideOffset * 0.01) },
        { x: width * 0.24, y: height * (0.715 + tideOffset * 0.012) },
        { x: width * 0.36, y: height * (0.75 + tideOffset * 0.012) },
        { x: width * 0.5, y: height * (0.768 + tideOffset * 0.011) },
        { x: width * 0.64, y: height * (0.75 + tideOffset * 0.012) },
        { x: width * 0.76, y: height * (0.712 + tideOffset * 0.012) },
        { x: width * 0.87, y: height * (0.635 + tideOffset * 0.01) },
        { x: width * 1.02, y: height * (0.58 + tideOffset * 0.008) },
      ];
    }

    /**
     * Evaluates the shoreline Y coordinate at a given pixel X using linear
     * interpolation over the cove's rendered shoreline control points.
     */
    getShoreY(x, width, height) {
      const pts = this._shorePoints(width, height, 0);
      if (x <= pts[0].x) {
        return pts[0].y;
      }
      for (let i = 0; i < pts.length - 1; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        if (x >= a.x && x <= b.x) {
          const t = (x - a.x) / Math.max(b.x - a.x, 1);
          return a.y + (b.y - a.y) * t;
        }
      }
      return pts[pts.length - 1].y;
    }

    /**
     * Returns pixel-space solid shore boulder colliders (excludes submerged rocks).
     */
    getSolidObstacles(width, height) {
      const list = [];
      for (let i = 0; i < this.rockSpecs.length; i += 1) {
        const r = this.rockSpecs[i];
        if (!r.inWater) {
          list.push({
            x: r.x * width,
            y: r.y * height + r.ry * height * 0.14,
            rx: r.rx * width * 0.86,
            ry: r.ry * height * 0.66,
          });
        }
      }
      return list;
    }

    /**
     * Returns solid platform and pier deck AABBs that block the player from
     * passing through raised structures or cliff ledges.
     */
    getSolidPlatforms(width, height) {
      const deckY = height * 0.542;
      const lanternX = width * 0.245;
      const base = [
        // Western timber mooring pier & lantern piling
        {
          id: "west-pier",
          x: width * 0.19,
          y: deckY - 6,
          w: lanternX + 14 - width * 0.19,
          h: 34,
        },
        // Western rocky headland wall edge
        {
          id: "west-cliff",
          x: 0,
          y: height * 0.21,
          w: width * 0.055,
          h: height * 0.51,
        },
        // Eastern rocky headland wall edge
        {
          id: "east-cliff",
          x: width * 0.945,
          y: height * 0.195,
          w: width * 0.055,
          h: height * 0.515,
        },
      ];

      if (this.level === 2) {
        base.push(
          {
            id: "l2-west-ledge",
            x: width * 0.37,
            y: height * 0.785,
            w: width * 0.058,
            h: height * 0.024,
          },
          {
            id: "l2-east-ledge",
            x: width * 0.59,
            y: height * 0.77,
            w: width * 0.062,
            h: height * 0.024,
          }
        );
      }

      return base;
    }

    _renderLevel2Platforms(ctx, width, height) {
      const ledges = [
        { x: width * 0.37, y: height * 0.785, w: width * 0.058, h: height * 0.024 },
        { x: width * 0.59, y: height * 0.77, w: width * 0.062, h: height * 0.024 },
      ];

      for (let i = 0; i < ledges.length; i += 1) {
        const l = ledges[i];
        ctx.save();
        // Ground shadow
        ctx.fillStyle = "rgba(2, 8, 18, 0.5)";
        ctx.beginPath();
        ctx.roundRect(l.x - 2, l.y + 4, l.w + 4, l.h + 4, 6);
        ctx.fill();

        // Carved stone tidal platform body
        const grad = ctx.createLinearGradient(l.x, l.y, l.x, l.y + l.h);
        grad.addColorStop(0, "#2f4968");
        grad.addColorStop(0.55, "#192a42");
        grad.addColorStop(1, "#0d1728");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(l.x, l.y, l.w, l.h, 5);
        ctx.fill();

        // Moonlit top bevel highlight
        ctx.strokeStyle = "rgba(182, 224, 248, 0.45)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(l.x + 5, l.y + 1);
        ctx.lineTo(l.x + l.w - 5, l.y + 1);
        ctx.stroke();
        ctx.restore();
      }
    }

    _renderShoreEddies(ctx, width, height, elapsedTime) {
      const eddies = this.getActiveEddies(width, height);
      for (let i = 0; i < eddies.length; i += 1) {
        const e = eddies[i];
        const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5.0 + i * 2.1);

        // Predefined patrol route warning line
        ctx.save();
        ctx.strokeStyle = "rgba(255, 168, 128, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2, e.y2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Warning glow halo
        const halo = ctx.createRadialGradient(e.x, e.y, e.r * 0.15, e.x, e.y, e.r * 1.45);
        halo.addColorStop(0, "rgba(124, 230, 244, 0.42)");
        halo.addColorStop(0.55, `rgba(255, 152, 118, ${0.18 + pulse * 0.14})`);
        halo.addColorStop(1, "rgba(255, 152, 118, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Swirling receding vortex rings
        ctx.translate(e.x, e.y);
        ctx.rotate(elapsedTime * (i % 2 === 0 ? 3.2 : -3.2));
        for (let ring = 0; ring < 3; ring += 1) {
          const rr = e.r * (0.34 + ring * 0.3);
          ctx.strokeStyle = ring === 2
            ? `rgba(255, 168, 128, ${0.55 + pulse * 0.35})`
            : `rgba(124, 230, 244, ${0.72 - ring * 0.18})`;
          ctx.lineWidth = 2 - ring * 0.3;
          ctx.beginPath();
          ctx.arc(0, 0, rr, ring * 1.2, ring * 1.2 + Math.PI * 1.35);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    _renderMovingWaterCurrents(ctx, width, height, elapsedTime) {
      const eddies = [
        { cx: width * 0.39, cy: height * 0.595, r: 28, speed: 1.4, dir: 1 },
        { cx: width * 0.62, cy: height * 0.565, r: 32, speed: -1.15, dir: -1 },
      ];

      for (let i = 0; i < eddies.length; i += 1) {
        const e = eddies[i];
        ctx.save();
        ctx.translate(e.cx, e.cy);
        ctx.scale(1.4, 0.58);
        ctx.rotate(elapsedTime * e.speed);

        for (let ring = 0; ring < 3; ring += 1) {
          const rr = e.r * (0.42 + ring * 0.34);
          const alpha = 0.28 - ring * 0.06;
          ctx.strokeStyle = `rgba(124, 230, 244, ${alpha})`;
          ctx.lineWidth = 1.6 - ring * 0.3;
          ctx.beginPath();
          ctx.arc(0, 0, rr, ring * 1.1, ring * 1.1 + Math.PI * 1.25);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    _renderShoreEddies(ctx, width, height, elapsedTime) {
      const eddies = this.getActiveEddies(width, height);
      for (let i = 0; i < eddies.length; i += 1) {
        const e = eddies[i];
        const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5.0 + i * 2.1);

        // Predefined patrol route warning line
        ctx.save();
        ctx.strokeStyle = "rgba(255, 168, 128, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2, e.y2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Warning glow halo
        const halo = ctx.createRadialGradient(e.x, e.y, e.r * 0.15, e.x, e.y, e.r * 1.45);
        halo.addColorStop(0, "rgba(124, 230, 244, 0.42)");
        halo.addColorStop(0.55, `rgba(255, 152, 118, ${0.18 + pulse * 0.14})`);
        halo.addColorStop(1, "rgba(255, 152, 118, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Swirling receding vortex rings
        ctx.translate(e.x, e.y);
        ctx.rotate(elapsedTime * (i % 2 === 0 ? 3.2 : -3.2));
        for (let ring = 0; ring < 3; ring += 1) {
          const rr = e.r * (0.34 + ring * 0.3);
          ctx.strokeStyle = ring === 2
            ? `rgba(255, 168, 128, ${0.55 + pulse * 0.35})`
            : `rgba(124, 230, 244, ${0.72 - ring * 0.18})`;
          ctx.lineWidth = 2 - ring * 0.3;
          ctx.beginPath();
          ctx.arc(0, 0, rr, ring * 1.2, ring * 1.2 + Math.PI * 1.35);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /**
     * Computes playable shoreline bounds clamped safely inside the viewport.
     */
    getPlayableBounds(x, width, height, radius) {
      const pad = radius || 12;
      const minX = Math.max(width * this.config.player.minXMargin, pad + 8);
      const maxX = Math.min(width * this.config.player.maxXMargin, width - pad - 8);
      const clampedX = Halcyon.utils.clamp(x, minX, maxX);
      const shoreY = this.getShoreY(clampedX, width, height);
      const minY = Math.max(shoreY + pad * 0.45, height * 0.685);
      const maxY = Math.min(height * this.config.player.minYBottomMargin, height - pad - 18);

      return { minX, maxX, minY, maxY };
    }

    _traceSmoothPath(ctx, pts) {
      if (pts.length < 2) {
        return;
      }
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i += 1) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    }

    _renderShoreAndShelf(ctx, width, height, _horizonY, elapsedTime) {
      const { palette } = this.config;
      const tide = Math.sin(elapsedTime * 0.9);
      const pts = this._shorePoints(width, height, 0);

      // Gentle lapping shoreline foam band behind the sand lip
      const foamPts = this._shorePoints(width, height, tide * 1.1 - 0.6);
      ctx.save();
      ctx.strokeStyle = palette.waveFoam;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      this._traceSmoothPath(ctx, foamPts);
      ctx.stroke();

      const foamOuter = this._shorePoints(width, height, Math.sin(elapsedTime * 0.9 - 1.1) * 0.8 - 1.6);
      ctx.strokeStyle = "rgba(182, 228, 250, 0.2)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      this._traceSmoothPath(ctx, foamOuter);
      ctx.stroke();
      ctx.restore();

      // Intertidal shelf / crescent sandy cove beach
      const sandGrad = ctx.createLinearGradient(0, height * 0.6, 0, height);
      sandGrad.addColorStop(0, palette.sandWet);
      sandGrad.addColorStop(0.45, palette.sandMid);
      sandGrad.addColorStop(1, palette.sandDry);

      ctx.fillStyle = sandGrad;
      ctx.beginPath();
      this._traceSmoothPath(ctx, pts);
      ctx.lineTo(width + 20, height + 20);
      ctx.lineTo(-20, height + 20);
      ctx.closePath();
      ctx.fill();

      // Subtle glistening waterline highlight along the shore edge
      ctx.strokeStyle = "rgba(176, 220, 246, 0.2)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      this._traceSmoothPath(ctx, pts);
      ctx.stroke();

      // Subtle wet sand pebbles & glints
      ctx.fillStyle = "rgba(148, 186, 218, 0.16)";
      for (let i = 0; i < this.sandSpecs.length; i += 1) {
        const s = this.sandSpecs[i];
        ctx.beginPath();
        ctx.ellipse(s.x * width, s.y * height, s.r * 1.4, s.r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _renderHeadlands(ctx, width, height, horizonY) {
      const { palette } = this.config;

      // Craggy left foreground headland with layered cliff facets
      ctx.save();
      const leftPts = [
        { x: -10, y: height * 0.21 },
        { x: width * 0.055, y: height * 0.225 },
        { x: width * 0.09, y: height * 0.255 },
        { x: width * 0.125, y: height * 0.27 },
        { x: width * 0.155, y: height * 0.34 },
        { x: width * 0.175, y: height * 0.375 },
        { x: width * 0.205, y: height * 0.435 },
        { x: width * 0.225, y: height * 0.47 },
        { x: width * 0.218, y: height * 0.535 },
        { x: width * 0.16, y: height * 0.59 },
        { x: width * 0.115, y: height * 0.62 },
        { x: width * 0.065, y: height * 0.665 },
        { x: -10, y: height * 0.72 },
      ];
      const leftGrad = ctx.createLinearGradient(0, horizonY - 80, width * 0.25, height * 0.72);
      leftGrad.addColorStop(0, "#1d3150");
      leftGrad.addColorStop(0.45, palette.rockBase);
      leftGrad.addColorStop(1, palette.rockDark);
      ctx.fillStyle = leftGrad;
      ctx.beginPath();
      ctx.moveTo(-10, height * 0.72);
      for (let i = 0; i < leftPts.length; i += 1) {
        ctx.lineTo(leftPts[i].x, leftPts[i].y);
      }
      ctx.closePath();
      ctx.fill();

      // Secondary inner rock strata facet on left cliff
      ctx.fillStyle = "rgba(8, 16, 30, 0.52)";
      ctx.beginPath();
      ctx.moveTo(-10, height * 0.72);
      ctx.lineTo(width * 0.03, height * 0.41);
      ctx.lineTo(width * 0.09, height * 0.38);
      ctx.lineTo(width * 0.135, height * 0.45);
      ctx.lineTo(width * 0.185, height * 0.49);
      ctx.lineTo(width * 0.218, height * 0.535);
      ctx.lineTo(width * 0.16, height * 0.59);
      ctx.lineTo(width * 0.065, height * 0.665);
      ctx.closePath();
      ctx.fill();

      // Moonlit rim along left cliff crest
      ctx.strokeStyle = palette.rockRim;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(leftPts[1].x, leftPts[1].y);
      for (let i = 2; i <= 7; i += 1) {
        ctx.lineTo(leftPts[i].x, leftPts[i].y);
      }
      ctx.stroke();

      // Craggy right foreground headland with layered cliff facets
      const rightPts = [
        { x: width + 10, y: height * 0.195 },
        { x: width * 0.945, y: height * 0.215 },
        { x: width * 0.9, y: height * 0.26 },
        { x: width * 0.87, y: height * 0.295 },
        { x: width * 0.84, y: height * 0.355 },
        { x: width * 0.815, y: height * 0.38 },
        { x: width * 0.785, y: height * 0.44 },
        { x: width * 0.765, y: height * 0.48 },
        { x: width * 0.775, y: height * 0.545 },
        { x: width * 0.835, y: height * 0.595 },
        { x: width * 0.9, y: height * 0.635 },
        { x: width * 0.94, y: height * 0.66 },
        { x: width + 10, y: height * 0.71 },
      ];
      const rightGrad = ctx.createLinearGradient(width, horizonY - 80, width * 0.73, height * 0.72);
      rightGrad.addColorStop(0, "#274062");
      rightGrad.addColorStop(0.42, palette.rockBase);
      rightGrad.addColorStop(1, palette.rockDark);
      ctx.fillStyle = rightGrad;
      ctx.beginPath();
      ctx.moveTo(width + 10, height * 0.71);
      for (let i = 0; i < rightPts.length; i += 1) {
        ctx.lineTo(rightPts[i].x, rightPts[i].y);
      }
      ctx.closePath();
      ctx.fill();

      // Secondary inner rock strata facet on right cliff
      ctx.fillStyle = "rgba(8, 16, 30, 0.46)";
      ctx.beginPath();
      ctx.moveTo(width + 10, height * 0.71);
      ctx.lineTo(width * 0.96, height * 0.42);
      ctx.lineTo(width * 0.9, height * 0.4);
      ctx.lineTo(width * 0.85, height * 0.46);
      ctx.lineTo(width * 0.8, height * 0.51);
      ctx.lineTo(width * 0.775, height * 0.545);
      ctx.lineTo(width * 0.835, height * 0.595);
      ctx.lineTo(width * 0.94, height * 0.66);
      ctx.closePath();
      ctx.fill();

      // Crisp moonlit ridge on eastern cliff
      ctx.strokeStyle = "rgba(202, 228, 248, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rightPts[1].x, rightPts[1].y);
      for (let i = 2; i <= 7; i += 1) {
        ctx.lineTo(rightPts[i].x, rightPts[i].y);
      }
      ctx.stroke();

      ctx.restore();
    }

    _renderCoastalPines(ctx, width, height) {
      const trees = [
        { x: 0.045, y: 0.23, s: 1.15 },
        { x: 0.072, y: 0.245, s: 0.85 },
        { x: 0.118, y: 0.285, s: 0.78 },
        { x: 0.935, y: 0.24, s: 1.05 },
        { x: 0.962, y: 0.22, s: 1.25 },
      ];

      ctx.fillStyle = "#081322";
      for (let i = 0; i < trees.length; i += 1) {
        const t = trees[i];
        const x = t.x * width;
        const y = t.y * height;
        const h = 28 * t.s;
        const w = 12 * t.s;

        // Trunk
        ctx.fillRect(x - 1.5, y - h * 0.35, 3, h * 0.45);

        // Tiered silhouette canopy
        for (let tier = 0; tier < 3; tier += 1) {
          const ty = y - h * (0.28 + tier * 0.24);
          const tw = w * (1 - tier * 0.22);
          ctx.beginPath();
          ctx.moveTo(x, ty - h * 0.32);
          ctx.lineTo(x - tw, ty);
          ctx.lineTo(x + tw, ty);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    _renderMooringLantern(ctx, width, height, pos, elapsedTime) {
      const { palette } = this.config;
      const flicker = 0.92 + 0.08 * Math.sin(elapsedTime * 5.2) + 0.04 * Math.sin(elapsedTime * 11.7);

      // Small weathered timber pier deck anchored into the western cliff base
      const deckY = height * 0.542;
      const deckLeft = width * 0.19;
      const deckRight = pos.x + 12;

      ctx.strokeStyle = "#0e1522";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(deckLeft + 14, deckY);
      ctx.lineTo(deckLeft + 14, deckY + 26);
      ctx.moveTo(pos.x, deckY);
      ctx.lineTo(pos.x, deckY + 28);
      ctx.stroke();

      // Pier ripple collar where pilings enter the water
      ctx.strokeStyle = "rgba(182, 224, 246, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(pos.x, deckY + 27, 10, 3.2, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#182132";
      ctx.fillRect(deckLeft, deckY - 3, deckRight - deckLeft, 6);
      ctx.fillStyle = "rgba(255, 206, 122, 0.26)";
      ctx.fillRect(deckLeft, deckY - 3, deckRight - deckLeft, 1.5);

      // Lantern post & curved bracket arm
      ctx.strokeStyle = "#111826";
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(pos.x, deckY);
      ctx.lineTo(pos.x, pos.y - 14);
      ctx.lineTo(pos.x + 13, pos.y - 14);
      ctx.stroke();

      // Warm atmospheric lantern halo
      const glowRadius = 62 * flicker;
      const halo = ctx.createRadialGradient(pos.x + 13, pos.y - 6, 2, pos.x + 13, pos.y - 6, glowRadius);
      halo.addColorStop(0, `rgba(255, 228, 152, ${0.58 * flicker})`);
      halo.addColorStop(0.32, palette.lanternGlow);
      halo.addColorStop(1, "rgba(255, 190, 96, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(pos.x + 13, pos.y - 6, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Lantern cap & glowing glass core
      ctx.fillStyle = "#1a1f2c";
      ctx.fillRect(pos.x + 9.5, pos.y - 12, 7, 2);
      ctx.fillStyle = palette.lanternCore;
      ctx.beginPath();
      ctx.arc(pos.x + 13, pos.y - 6, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    _renderTidepools(ctx, width, height, elapsedTime, lanternPos) {
      const { palette } = this.config;

      for (let i = 0; i < this.tidepoolSpecs.length; i += 1) {
        const spec = this.tidepoolSpecs[i];
        const details = this.pebbles[i];
        const cx = spec.cx * width;
        const cy = spec.cy * height;
        const rx = spec.rx * width;
        const ry = spec.ry * height;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(spec.rot);

        // Recessed outer wet stone lip
        ctx.fillStyle = palette.tidepoolRim;
        ctx.beginPath();
        ctx.ellipse(0, 1.5, rx * 1.12, ry * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle luminous rim glow separating pool from dark rocks
        const rimGlow = ctx.createRadialGradient(0, 0, rx * 0.4, 0, 0, rx * 1.16);
        rimGlow.addColorStop(0, spec.tint === "lantern" ? "rgba(255, 198, 114, 0.14)" : palette.tidepoolGlow);
        rimGlow.addColorStop(1, "rgba(20, 80, 100, 0)");
        ctx.fillStyle = rimGlow;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 1.18, ry * 1.28, 0, 0, Math.PI * 2);
        ctx.fill();

        // Clipped tidepool interior water
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.clip();

        const waterGrad = ctx.createRadialGradient(-rx * 0.18, -ry * 0.22, rx * 0.08, 0, 0, rx * 1.05);
        if (spec.tint === "moon") {
          waterGrad.addColorStop(0, "#2f8fa8");
          waterGrad.addColorStop(0.55, "#15516f");
          waterGrad.addColorStop(1, "#0a2a44");
        } else if (spec.tint === "lantern") {
          waterGrad.addColorStop(0, "#387e88");
          waterGrad.addColorStop(0.52, "#154960");
          waterGrad.addColorStop(1, "#0b2439");
        } else {
          waterGrad.addColorStop(0, palette.tidepoolCenter);
          waterGrad.addColorStop(0.55, palette.tidepoolEdge);
          waterGrad.addColorStop(1, "#09253b");
        }
        ctx.fillStyle = waterGrad;
        ctx.fillRect(-rx, -ry, rx * 2, ry * 2);

        // Submerged pebbles
        for (let p = 0; p < details.stones.length; p += 1) {
          const st = details.stones[p];
          ctx.fillStyle = `rgba(12, 32, 48, ${st.alpha})`;
          ctx.beginPath();
          ctx.ellipse(st.dx * rx, st.dy * ry, st.rx * rx, st.ry * ry, 0.4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Gentle swaying kelp frond silhouette
        const sway = Math.sin(elapsedTime * 1.4 + spec.phase) * 0.22;
        ctx.save();
        ctx.translate(-rx * 0.36, ry * 0.52);
        ctx.rotate(details.kelpAngle + sway);
        ctx.strokeStyle = palette.kelpColor;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(4, -ry * 0.38, -2, -ry * 0.72);
        ctx.stroke();
        ctx.restore();

        // Animated concentric water ripple ring
        const rippleProgress = ((elapsedTime * 0.32 + spec.phase) % 1);
        const rippleAlpha = (1 - rippleProgress) * 0.38;
        ctx.strokeStyle = `rgba(186, 240, 250, ${rippleAlpha})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(
          rx * 0.08,
          0,
          rx * (0.12 + rippleProgress * 0.55),
          ry * (0.12 + rippleProgress * 0.55),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();

        // Starlight / lantern specular sparkles on tidepool surface
        for (let g = 0; g < details.glints.length; g += 1) {
          const gl = details.glints[g];
          const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(elapsedTime * 2.2 + gl.phase), 2);
          const color = spec.tint === "lantern" && cx < lanternPos.x + width * 0.2
            ? `rgba(255, 224, 152, ${twinkle * 0.75})`
            : `rgba(232, 248, 255, ${twinkle * 0.78})`;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(gl.dx * rx, gl.dy * ry, gl.size, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();

        // Crisp moonlit upper inner rim arc
        ctx.strokeStyle = "rgba(184, 232, 248, 0.36)";
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.9);
        ctx.stroke();

        ctx.restore();
      }
    }

    _renderShoreEddies(ctx, width, height, elapsedTime) {
      const eddies = this.getActiveEddies(width, height);
      for (let i = 0; i < eddies.length; i += 1) {
        const e = eddies[i];
        const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5.0 + i * 2.1);

        // Predefined patrol route warning line
        ctx.save();
        ctx.strokeStyle = "rgba(255, 168, 128, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x1, e.y1);
        ctx.lineTo(e.x2, e.y2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Warning glow halo
        const halo = ctx.createRadialGradient(e.x, e.y, e.r * 0.15, e.x, e.y, e.r * 1.45);
        halo.addColorStop(0, "rgba(124, 230, 244, 0.42)");
        halo.addColorStop(0.55, `rgba(255, 152, 118, ${0.18 + pulse * 0.14})`);
        halo.addColorStop(1, "rgba(255, 152, 118, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Swirling receding vortex rings
        ctx.translate(e.x, e.y);
        ctx.rotate(elapsedTime * (i % 2 === 0 ? 3.2 : -3.2));
        for (let ring = 0; ring < 3; ring += 1) {
          const rr = e.r * (0.34 + ring * 0.3);
          ctx.strokeStyle = ring === 2
            ? `rgba(255, 168, 128, ${0.55 + pulse * 0.35})`
            : `rgba(124, 230, 244, ${0.72 - ring * 0.18})`;
          ctx.lineWidth = 2 - ring * 0.3;
          ctx.beginPath();
          ctx.arc(0, 0, rr, ring * 1.2, ring * 1.2 + Math.PI * 1.35);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    _renderRocks(ctx, width, height, elapsedTime, moonPos, lanternPos) {
      const { palette } = this.config;

      for (let i = 0; i < this.rockSpecs.length; i += 1) {
        const spec = this.rockSpecs[i];
        const rx = spec.rx * width;
        const ry = spec.ry * height;
        const cx = spec.x * width;
        const cy = spec.y * height;

        // Water ripple collar around partially submerged cove rocks
        if (spec.inWater) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 1.4 + i * 1.7);
          ctx.strokeStyle = `rgba(188, 230, 250, ${0.16 + pulse * 0.14})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(cx, cy + ry * 0.24, rx * (1.14 + pulse * 0.14), ry * (0.58 + pulse * 0.1), 0, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // Grounded ambient occlusion shadow on the sand
          ctx.fillStyle = "rgba(2, 8, 18, 0.48)";
          ctx.beginPath();
          ctx.ellipse(cx - rx * 0.08, cy + ry * 0.42, rx * 1.06, ry * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Deterministic organic rock silhouette
        const rand = Halcyon.utils.createSeededRandom(spec.seed * 97);
        const verts = [];
        const sides = 7;
        for (let s = 0; s < sides; s += 1) {
          const a = Math.PI + (s / (sides - 1)) * Math.PI;
          const jitter = 0.8 + rand() * 0.34;
          verts.push({
            x: cx + Math.cos(a) * rx * jitter,
            y: cy + Math.sin(a) * ry * 1.05 * jitter,
          });
        }
        verts.push({ x: cx + rx * 0.88, y: cy + ry * 0.38 });
        verts.push({ x: cx - rx * 0.9, y: cy + ry * 0.4 });

        const rockGrad = ctx.createLinearGradient(
          cx + (moonPos.x > cx ? rx : -rx) * 0.7,
          cy - ry,
          cx - (moonPos.x > cx ? rx : -rx) * 0.6,
          cy + ry * 0.5
        );
        rockGrad.addColorStop(0, palette.rockHighlight);
        rockGrad.addColorStop(0.45, palette.rockBase);
        rockGrad.addColorStop(1, palette.rockDark);

        ctx.fillStyle = rockGrad;
        ctx.beginPath();
        ctx.moveTo(verts[0].x, verts[0].y);
        for (let v = 1; v < verts.length; v += 1) {
          ctx.lineTo(verts[v].x, verts[v].y);
        }
        ctx.closePath();
        ctx.fill();

        // Warm subtle lantern bounce on close western rocks
        const distLantern = Math.hypot(cx - lanternPos.x, cy - lanternPos.y);
        if (distLantern < width * 0.24) {
          ctx.fillStyle = `rgba(255, 192, 98, ${(1 - distLantern / (width * 0.24)) * 0.14})`;
          ctx.fill();
        }

        // Cool moonlit rim highlight along top ridge
        ctx.strokeStyle = palette.rockRim;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(verts[2].x, verts[2].y);
        for (let v = 3; v < 6; v += 1) {
          ctx.lineTo(verts[v].x, verts[v].y);
        }
        ctx.stroke();

        // Subtle coastal moss patch on select boulders
        if (spec.moss) {
          ctx.fillStyle = palette.rockMoss;
          ctx.beginPath();
          ctx.ellipse(cx - rx * 0.18, cy - ry * 0.2, rx * 0.28, ry * 0.18, -0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    _renderSeaMotes(ctx, width, height, elapsedTime) {
      const { palette } = this.config;
      ctx.fillStyle = palette.seaMote;
      for (let i = 0; i < this.seaMotes.length; i += 1) {
        const mote = this.seaMotes[i];
        const x = mote.x * width;
        const y = mote.y * height + Math.sin(elapsedTime * 1.1 + mote.phase) * 2.5;
        const twinkle = 0.45 + 0.55 * Math.sin(elapsedTime * 1.9 + mote.phase * 1.6);
        ctx.globalAlpha = mote.alpha * twinkle;
        ctx.beginPath();
        ctx.arc(x, y, mote.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    _renderMistBand(ctx, width, horizonY, elapsedTime) {
      const drift = Math.sin(elapsedTime * 0.22) * 28;
      const mist = ctx.createRadialGradient(
        width * 0.5 + drift,
        horizonY + 4,
        24,
        width * 0.5 + drift,
        horizonY + 4,
        width * 0.38
      );
      mist.addColorStop(0, "rgba(176, 218, 244, 0.1)");
      mist.addColorStop(0.55, "rgba(130, 180, 218, 0.045)");
      mist.addColorStop(1, "rgba(20, 44, 72, 0)");
      ctx.fillStyle = mist;
      ctx.fillRect(0, horizonY - 24, width, 64);
    }
  }

  Halcyon.Cove = Cove;
})(window);
