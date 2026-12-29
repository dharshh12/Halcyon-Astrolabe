(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  function normalizeDeg(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function angularDiffDeg(a, b) {
    const d = Math.abs(normalizeDeg(a) - normalizeDeg(b));
    return d > 180 ? 360 - d : d;
  }

  function compassDegToRad(deg) {
    return ((deg - 90) * Math.PI) / 180;
  }

  class NodeManager {
    constructor(config, hooks = {}) {
      this.config = config;
      this.level = 1;
      this.onNodeAligned = typeof hooks.onNodeAligned === "function" ? hooks.onNodeAligned : null;
      this.keys = new Set();
      this.nodes = [];
      this.activeNodeId = null;
      this.interactingNodeId = null;
      this.draggingNodeId = null;
      this.dragMoved = false;
      this.hoveredNodeId = null;
      this.bursts = [];
      this.reset();
    }

    setLevel(levelNum) {
      this.level = levelNum === 2 ? 2 : 1;
      this.reset();
    }

    reset() {
      const specs = this.level === 2 ? this.config.nodes.level2 : this.config.nodes.level1;
      this.nodes = specs.map((spec, idx) => ({
        id: spec.id,
        label: spec.label,
        nx: spec.nx,
        ny: spec.ny,
        angleDeg: normalizeDeg(spec.startDeg),
        targetDeg: normalizeDeg(spec.targetDeg),
        aligned: false,
        pulsePhase: idx * 1.1,
        inRange: false,
      }));
      this.activeNodeId = null;
      this.interactingNodeId = null;
      this.draggingNodeId = null;
      this.dragMoved = false;
      this.hoveredNodeId = null;
      this.bursts = [];
      this.clearInput();
    }

    isInteracting() {
      return this.interactingNodeId !== null;
    }

    enterInteraction() {
      if (this.interactingNodeId) {
        return true;
      }
      if (!this.activeNodeId) {
        return false;
      }
      const node = this.nodes.find((n) => n.id === this.activeNodeId);
      if (!node || node.aligned || !node.inRange) {
        return false;
      }
      this.interactingNodeId = node.id;
      return true;
    }

    exitInteraction() {
      if (!this.interactingNodeId) {
        return false;
      }
      this.interactingNodeId = null;
      this.clearInput();
      return true;
    }

    clearInput() {
      this.keys.clear();
      this.draggingNodeId = null;
      this.dragMoved = false;
    }

    handleKeyDown(event) {
      if (!this.interactingNodeId) {
        return false;
      }
      if (
        event.code === "KeyA" ||
        event.code === "KeyD" ||
        event.code === "ArrowLeft" ||
        event.code === "ArrowRight" ||
        event.code === "KeyZ" ||
        event.code === "KeyX"
      ) {
        if (event.code.startsWith("Arrow")) {
          event.preventDefault();
        }
        this.keys.add(event.code);
        return true;
      }
      return false;
    }

    handleKeyUp(event) {
      if (
        event.code === "KeyA" ||
        event.code === "KeyD" ||
        event.code === "ArrowLeft" ||
        event.code === "ArrowRight" ||
        event.code === "KeyZ" ||
        event.code === "KeyX"
      ) {
        this.keys.delete(event.code);
        return true;
      }
      return false;
    }

    _findHitNode(px, py, viewport) {
      const hitRadius = this.config.nodes.radius + 16;
      for (let i = 0; i < this.nodes.length; i += 1) {
        const node = this.nodes[i];
        if (node.aligned || !node.inRange) {
          continue;
        }
        const nx = node.nx * viewport.width;
        const ny = node.ny * viewport.height;
        if (Math.hypot(px - nx, py - ny) <= hitRadius) {
          return node;
        }
      }
      return null;
    }

    handlePointerDown(px, py, viewport) {
      const node = this._findHitNode(px, py, viewport);
      if (!node) {
        return false;
      }
      this.draggingNodeId = node.id;
      this.dragMoved = false;
      return true;
    }

    handlePointerMove(px, py, viewport) {
      const hovered = this._findHitNode(px, py, viewport);
      this.hoveredNodeId = hovered ? hovered.id : null;

      if (!this.draggingNodeId) {
        return Boolean(hovered);
      }

      const node = this.nodes.find((n) => n.id === this.draggingNodeId);
      if (!node || node.aligned) {
        this.draggingNodeId = null;
        return false;
      }

      const nx = node.nx * viewport.width;
      const ny = node.ny * viewport.height;
      if (Math.hypot(px - nx, py - ny) > 6) {
        this.dragMoved = true;
        const rad = Math.atan2(py - ny, px - nx);
        node.angleDeg = normalizeDeg((rad * 180) / Math.PI + 90);
        this._checkAlignment(node, viewport);
      }
      return true;
    }

    handlePointerUp(px, py, viewport) {
      if (!this.draggingNodeId) {
        return false;
      }
      const wasDrag = this.dragMoved;
      const nodeId = this.draggingNodeId;
      this.draggingNodeId = null;
      this.dragMoved = false;

      if (!wasDrag) {
        const node = this.nodes.find((n) => n.id === nodeId);
        if (node && !node.aligned && node.inRange) {
          const dir = px < node.nx * viewport.width ? -1 : 1;
          node.angleDeg = normalizeDeg(node.angleDeg + dir * this.config.nodes.nudgeStepDeg);
          this._checkAlignment(node, viewport);
        }
      }
      return true;
    }

    handleWheel(deltaY, viewport) {
      const targetId = this.hoveredNodeId || this.activeNodeId;
      if (!targetId) {
        return false;
      }
      const node = this.nodes.find((n) => n.id === targetId);
      if (!node || node.aligned || !node.inRange) {
        return false;
      }
      const dir = deltaY > 0 ? 1 : -1;
      node.angleDeg = normalizeDeg(node.angleDeg + dir * 10);
      this._checkAlignment(node, viewport);
      return true;
    }

    handleCanvasClick(px, py, viewport) {
      const cfg = this.config.nodes;
      const hitRadius = cfg.radius + 16;

      for (let i = 0; i < this.nodes.length; i += 1) {
        const node = this.nodes[i];
        if (node.aligned) {
          continue;
        }
        const nx = node.nx * viewport.width;
        const ny = node.ny * viewport.height;
        const dist = Math.hypot(px - nx, py - ny);
        if (dist <= hitRadius && node.inRange) {
          const dir = px < nx ? -1 : 1;
          node.angleDeg = normalizeDeg(node.angleDeg + dir * cfg.nudgeStepDeg);
          this._checkAlignment(node, viewport);
          return true;
        }
      }
      return false;
    }

    getSummary() {
      let alignedCount = 0;
      for (let i = 0; i < this.nodes.length; i += 1) {
        if (this.nodes[i].aligned) {
          alignedCount += 1;
        }
      }
      return {
        total: this.nodes.length,
        alignedCount,
        allAligned: alignedCount === this.nodes.length,
        activeNodeId: this.activeNodeId,
        interactingNodeId: this.interactingNodeId,
        nodes: this.nodes.map((n) => ({
          id: n.id,
          label: n.label,
          angleDeg: Math.round(n.angleDeg),
          targetDeg: n.targetDeg,
          aligned: n.aligned,
          inRange: n.inRange,
        })),
      };
    }

    update(dt, playerPos, viewport) {
      const cfg = this.config.nodes;
      let nearest = null;
      let nearestDist = Infinity;

      for (let i = 0; i < this.nodes.length; i += 1) {
        const node = this.nodes[i];
        const x = node.nx * viewport.width;
        const y = node.ny * viewport.height;
        const dist = Math.hypot(playerPos.x - x, playerPos.y - y);
        node.inRange = dist <= cfg.interactRadius;
        node.pulsePhase += dt * 2.2;

        if (node.inRange && !node.aligned && dist < nearestDist) {
          nearestDist = dist;
          nearest = node;
        }
      }

      this.activeNodeId = nearest ? nearest.id : null;

      if (this.interactingNodeId) {
        const focused = this.nodes.find((n) => n.id === this.interactingNodeId);
        if (!focused || focused.aligned || !focused.inRange) {
          this.exitInteraction();
        } else {
          let dir = 0;
          if (this.keys.has("KeyA") || this.keys.has("ArrowLeft") || this.keys.has("KeyZ")) {
            dir -= 1;
          }
          if (this.keys.has("KeyD") || this.keys.has("ArrowRight") || this.keys.has("KeyX")) {
            dir += 1;
          }
          if (dir !== 0) {
            focused.angleDeg = normalizeDeg(focused.angleDeg + dir * cfg.rotateSpeedDeg * dt);
            this._checkAlignment(focused, viewport);
          }
        }
      }

      // Advance alignment ring bursts
      for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
        this.bursts[i].age += dt;
        if (this.bursts[i].age >= this.bursts[i].duration) {
          this.bursts.splice(i, 1);
        }
      }
    }

    _checkAlignment(node, viewport) {
      const cfg = this.config.nodes;
      if (!node.aligned && angularDiffDeg(node.angleDeg, node.targetDeg) <= cfg.alignToleranceDeg) {
        node.aligned = true;
        node.angleDeg = node.targetDeg;
        if (this.draggingNodeId === node.id) {
          this.draggingNodeId = null;
          this.dragMoved = false;
        }
        if (this.interactingNodeId === node.id) {
          this.interactingNodeId = null;
          this.clearInput();
        }
        this.bursts.push({
          x: node.nx * viewport.width,
          y: node.ny * viewport.height,
          age: 0,
          duration: 0.9,
        });
        if (this.onNodeAligned) {
          this.onNodeAligned(node, this.getSummary());
        }
      }
    }

    render(ctx, width, height, elapsedTime) {
      const cfg = this.config.nodes;
      const { palette } = this.config;
      const r = cfg.radius;

      // Draw completion ripple bursts
      for (let i = 0; i < this.bursts.length; i += 1) {
        const b = this.bursts[i];
        const t = b.age / b.duration;
        ctx.save();
        ctx.strokeStyle = `rgba(158, 240, 190, ${(1 - t) * 0.72})`;
        ctx.lineWidth = 2.4 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.arc(b.x, b.y, r + t * 44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < this.nodes.length; i += 1) {
        const node = this.nodes[i];
        const cx = node.nx * width;
        const cy = node.ny * height;
        const isActive = node.id === this.activeNodeId;
        const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.1 + node.pulsePhase);

        ctx.save();
        ctx.translate(cx, cy);

        // Grounded dark stone pedestal shadow
        ctx.fillStyle = "rgba(2, 8, 18, 0.52)";
        ctx.beginPath();
        ctx.ellipse(0, r * 0.72, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();

        // Ambient glow behind node
        const haloRadius = r * (isActive ? 1.85 : 1.5);
        const halo = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, haloRadius);
        if (node.aligned) {
          halo.addColorStop(0, palette.nodeAlignedGlow);
          halo.addColorStop(1, "rgba(158, 240, 190, 0)");
        } else if (isActive) {
          halo.addColorStop(0, "rgba(244, 225, 173, 0.26)");
          halo.addColorStop(1, "rgba(244, 225, 173, 0)");
        } else {
          halo.addColorStop(0, "rgba(124, 230, 244, 0.14)");
          halo.addColorStop(1, "rgba(124, 230, 244, 0)");
        }
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
        ctx.fill();

        // Proximity ring when player is near an unaligned node
        if (isActive && !node.aligned) {
          ctx.strokeStyle = `rgba(244, 225, 173, ${0.28 + pulse * 0.26})`;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, r + 9 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Translucent dark astrolabe plate interior
        ctx.fillStyle = "rgba(6, 20, 38, 0.72)";
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Rotating outer graduated altitude ring + degree ticks
        ctx.save();
        ctx.rotate((node.angleDeg * Math.PI) / 180);

        ctx.strokeStyle = node.aligned ? palette.nodeAligned : palette.nodeRing;
        ctx.lineWidth = isActive || node.aligned ? 2.1 : 1.7;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = node.aligned ? "rgba(158, 240, 190, 0.36)" : palette.nodeRingSoft;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
        ctx.stroke();

        for (let deg = 0; deg < 360; deg += 15) {
          const rad = compassDegToRad(deg);
          const isMajor = deg % 90 === 0;
          const innerR = isMajor ? r * 0.68 : r * 0.8;
          ctx.strokeStyle = isMajor ? palette.brassBright : palette.nodeRingSoft;
          ctx.lineWidth = isMajor ? 1.4 : 0.8;
          ctx.beginPath();
          ctx.moveTo(Math.cos(rad) * innerR, Math.sin(rad) * innerR);
          ctx.lineTo(Math.cos(rad) * r, Math.sin(rad) * r);
          ctx.stroke();
        }
        ctx.restore();

        // Target angle marker (luminous cyan chevron/dot on outer altitude ring)
        const targetRad = compassDegToRad(node.targetDeg);
        const tx = Math.cos(targetRad) * r;
        const ty = Math.sin(targetRad) * r;

        ctx.strokeStyle = node.aligned ? palette.nodeAligned : palette.nodeTarget;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(targetRad) * (r * 0.56), Math.sin(targetRad) * (r * 0.56));
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = node.aligned ? palette.nodeAligned : palette.nodeTarget;
        ctx.beginPath();
        ctx.arc(tx, ty, 4.2, 0, Math.PI * 2);
        ctx.fill();

        // Rotating current altitude pointer (alidade arm)
        const curRad = compassDegToRad(node.angleDeg);
        ctx.strokeStyle = node.aligned ? palette.nodeAligned : palette.brassBright;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(curRad) * (r * 0.28), -Math.sin(curRad) * (r * 0.28));
        ctx.lineTo(Math.cos(curRad) * (r * 0.92), Math.sin(curRad) * (r * 0.92));
        ctx.stroke();

        // Pointer arrowhead tip
        const tipX = Math.cos(curRad) * (r * 0.94);
        const tipY = Math.sin(curRad) * (r * 0.94);
        ctx.fillStyle = node.aligned ? palette.nodeAligned : palette.brassBright;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(
          Math.cos(curRad + 0.22) * (r * 0.7),
          Math.sin(curRad + 0.22) * (r * 0.7)
        );
        ctx.lineTo(
          Math.cos(curRad - 0.22) * (r * 0.7),
          Math.sin(curRad - 0.22) * (r * 0.7)
        );
        ctx.closePath();
        ctx.fill();

        // Center pivot jewel
        ctx.fillStyle = node.aligned ? palette.nodeAligned : palette.glowCore;
        ctx.beginPath();
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        // Near-node indicator badge (name, current° → target°, status / prompt)
        this._renderNodeIndicator(ctx, node, cx, cy - r - 20, isActive);
      }
    }

    _renderNodeIndicator(ctx, node, x, y, isActive) {
      const titleText = node.aligned
        ? `${node.label} ✓ Aligned`
        : `${node.label} · ${Math.round(node.angleDeg)}° → ${node.targetDeg}°`;

      ctx.save();
      ctx.font = '600 11px ui-monospace, "Cascadia Code", Menlo, monospace';
      const textWidth = ctx.measureText(titleText).width;
      const padX = 8;
      const boxW = textWidth + padX * 2;
      const boxH = 20;

      ctx.fillStyle = node.aligned ? "rgba(12, 42, 34, 0.82)" : "rgba(6, 18, 34, 0.78)";
      ctx.strokeStyle = node.aligned
        ? "rgba(158, 240, 190, 0.65)"
        : isActive
          ? "rgba(244, 225, 173, 0.68)"
          : "rgba(124, 230, 244, 0.36)";
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.roundRect(x - boxW / 2, y - boxH / 2, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = node.aligned ? "#b4f8cf" : "#edf5ff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(titleText, x, y + 0.5);

      // Subtle prompt below badge when player stands near an unaligned node
      if (isActive && !node.aligned) {
        const isInteracting = this.interactingNodeId === node.id;
        const prompt = isInteracting
          ? "A / D or Drag: Rotate  ·  Esc / E: Exit"
          : "Press E to Interact";
        ctx.font = '500 10px system-ui, -apple-system, "Segoe UI", sans-serif';
        const pw = ctx.measureText(prompt).width + 14;
        const py = y - 19;

        ctx.fillStyle = isInteracting ? "rgba(18, 38, 62, 0.94)" : "rgba(8, 22, 40, 0.86)";
        ctx.strokeStyle = isInteracting ? "rgba(124, 230, 244, 0.72)" : "rgba(244, 225, 173, 0.5)";
        ctx.beginPath();
        ctx.roundRect(x - pw / 2, py - 8, pw, 16, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isInteracting ? "#c7f4fc" : "#f4e1ad";
        ctx.fillText(prompt, x, py + 0.5);
      }

      ctx.restore();
    }
  }

  Halcyon.NodeManager = NodeManager;
})(window);
