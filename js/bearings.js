(function (global) {
  "use strict";

  const Halcyon = (global.Halcyon = global.Halcyon || {});

  const COMPASS_LABELS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

  function compassDegToUnitVector(deg) {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: Math.cos(rad), y: Math.sin(rad) };
  }

  function formatCompassBearing(deg) {
    const norm = ((Math.round(deg) % 360) + 360) % 360;
    const idx = Math.round(norm / 45) % 8;
    return `${norm}° ${COMPASS_LABELS[idx]}`;
  }

  function shortestAngleError(a, b) {
    const d = Math.abs((((a % 360) + 360) % 360) - (((b % 360) + 360) % 360));
    return d > 180 ? 360 - d : d;
  }

  function intersectRays(p1, d1, p2, d2) {
    const det = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(det) < 0.0001) {
      return null;
    }
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const t = (dx * d2.y - dy * d2.x) / det;
    const u = (dx * d1.y - dy * d1.x) / det;
    if (t <= 0 || u <= 0) {
      return null;
    }
    return {
      x: p1.x + d1.x * t,
      y: p1.y + d1.y * t,
      t,
      u,
    };
  }

  class BearingSystem {
    constructor(config) {
      this.config = config;
      this.starFix = null;
      this.progress = 0; // 0..1
      this.beaconStars = [
        { id: "lyra-star", label: "Vega", nodeId: "lyra", nx: 0.525, ny: 0.145, color: "#9eeeff" },
        { id: "altair-star", label: "Altair", nodeId: "altair", nx: 0.385, ny: 0.115, color: "#b6f8d2" },
        { id: "vela-star", label: "Canopus", nodeId: "vela", nx: 0.245, ny: 0.165, color: "#ffe7ad" },
      ];
    }

    compute(nodeManager, viewport) {
      const w = Math.max(1, viewport.width);
      const h = Math.max(1, viewport.height);
      const nodes = nodeManager.nodes;
      const alignedNodes = nodes.filter((n) => n.aligned);
      const total = Math.max(1, nodes.length);
      this.progress = alignedNodes.length / total;

      let intersection = null;
      let fixBearingDeg = null;

      if (nodes.length >= 2) {
        const n1 = nodes[0];
        const n2 = nodes[nodes.length - 1];
        const p1 = { x: n1.nx * w, y: n1.ny * h };
        const p2 = { x: n2.nx * w, y: n2.ny * h };
        const d1 = compassDegToUnitVector(n1.aligned ? n1.angleDeg : n1.targetDeg);
        const d2 = compassDegToUnitVector(n2.aligned ? n2.angleDeg : n2.targetDeg);
        intersection = intersectRays(p1, d1, p2, d2);

        if (intersection) {
          const origin = { x: w * 0.5, y: h * 0.77 };
          const rad = Math.atan2(intersection.y - origin.y, intersection.x - origin.x);
          fixBearingDeg = (((rad * 180) / Math.PI + 90) % 360 + 360) % 360;
        }
      }

      const tolerance = this.config.nodes.alignToleranceDeg;
      const bearings = nodes.map((n) => {
        const errorDeg = Math.round(shortestAngleError(n.angleDeg, n.targetDeg));
        const feedback = n.aligned || errorDeg <= tolerance
          ? "correct"
          : errorDeg <= 30
            ? "close"
            : "incorrect";
        return {
          id: n.id,
          label: n.label,
          aligned: n.aligned,
          current: formatCompassBearing(n.angleDeg),
          target: formatCompassBearing(n.targetDeg),
          targetDeg: n.targetDeg,
          errorDeg,
          feedback,
        };
      });

      const allWithinTolerance = bearings.every((b) => b.aligned && b.errorDeg <= tolerance);
      const triComplete = alignedNodes.length === nodes.length && allWithinTolerance && intersection !== null;
      this.starFix = intersection
        ? {
            x: intersection.x,
            y: intersection.y,
            bearingDeg: fixBearingDeg,
            triangulated: triComplete,
          }
        : null;

      return {
        total: nodes.length,
        alignedCount: alignedNodes.length,
        progressPct: Math.round(this.progress * 100),
        triangulated: triComplete,
        fixBearing: fixBearingDeg !== null ? formatCompassBearing(fixBearingDeg) : "—",
        fixBearingDeg: fixBearingDeg !== null ? Math.round(fixBearingDeg) : null,
        intersection: this.starFix,
        bearings,
      };
    }

    render(ctx, nodeManager, viewport, elapsedTime) {
      const w = viewport.width;
      const h = viewport.height;
      const nodes = nodeManager.nodes;
      const summary = this.compute(nodeManager, viewport);

      // 1. Subtle guide stars in the upper sky linked to each active astrolabe node
      for (let i = 0; i < this.beaconStars.length; i += 1) {
        const s = this.beaconStars[i];
        const node = nodes.find((n) => n.id === s.nodeId);
        if (!node) {
          continue;
        }
        const aligned = Boolean(node.aligned);
        const sx = s.nx * w;
        const sy = s.ny * h;
        const pulse = 0.78 + 0.22 * Math.sin(elapsedTime * 2.4 + i * 2.1);

        const haloR = aligned ? 22 * pulse : 13 * pulse;
        const grad = ctx.createRadialGradient(sx, sy, 1, sx, sy, haloR);
        grad.addColorStop(0, aligned ? "rgba(158, 240, 190, 0.92)" : "rgba(232, 246, 255, 0.78)");
        grad.addColorStop(0.4, aligned ? "rgba(124, 230, 244, 0.3)" : "rgba(160, 210, 255, 0.16)");
        grad.addColorStop(1, "rgba(124, 230, 244, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp 4-point star flare
        ctx.save();
        ctx.translate(sx, sy);
        ctx.fillStyle = aligned ? "#d6ffe5" : s.color;
        const arm = aligned ? 8.5 * pulse : 5.5 * pulse;
        ctx.beginPath();
        ctx.moveTo(0, -arm);
        ctx.lineTo(1.6, -1.6);
        ctx.lineTo(arm, 0);
        ctx.lineTo(1.6, 1.6);
        ctx.lineTo(0, arm);
        ctx.lineTo(-1.6, 1.6);
        ctx.lineTo(-arm, 0);
        ctx.lineTo(-1.6, -1.6);
        ctx.closePath();
        ctx.fill();

        // Subtle star name tag
        ctx.font = '500 10px ui-monospace, "Cascadia Code", Menlo, monospace';
        ctx.textAlign = "center";
        ctx.fillStyle = aligned ? "rgba(180, 248, 207, 0.92)" : "rgba(202, 224, 248, 0.65)";
        ctx.fillText(s.label, 0, -arm - 7);
        ctx.restore();
      }

      // 2. Bearing sightline beams from each aligned astrolabe node
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const start = { x: node.nx * w, y: node.ny * h };
        const dir = compassDegToUnitVector(node.aligned ? node.targetDeg : node.angleDeg);
        const end = node.aligned && summary.intersection
          ? { x: summary.intersection.x, y: summary.intersection.y }
          : { x: start.x + dir.x * (h * 0.52), y: start.y + dir.y * (h * 0.52) };

        ctx.save();
        if (node.aligned) {
          const beamGrad = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
          beamGrad.addColorStop(0, "rgba(158, 240, 190, 0.72)");
          beamGrad.addColorStop(0.55, "rgba(124, 230, 244, 0.42)");
          beamGrad.addColorStop(1, "rgba(244, 225, 173, 0.8)");

          ctx.strokeStyle = beamGrad;
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();

          ctx.strokeStyle = "rgba(158, 240, 190, 0.16)";
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
        } else {
          // Faint dashed live sightline while unaligned
          ctx.strokeStyle = "rgba(216, 179, 106, 0.2)";
          ctx.lineWidth = 1.1;
          ctx.setLineDash([5, 7]);
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 3. Triangulated Star Fix at the intersection of both aligned node rays
      if (summary.intersection) {
        const fx = summary.intersection.x;
        const fy = summary.intersection.y;
        const locked = summary.triangulated;
        const pulse = 0.85 + 0.15 * Math.sin(elapsedTime * 3.2);

        ctx.save();
        ctx.translate(fx, fy);

        if (locked) {
          const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 44 * pulse);
          halo.addColorStop(0, "rgba(255, 244, 198, 0.95)");
          halo.addColorStop(0.32, "rgba(158, 240, 190, 0.48)");
          halo.addColorStop(1, "rgba(158, 240, 190, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, 44 * pulse, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "rgba(244, 225, 173, 0.72)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, 18 * pulse, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // Subtle target reticle indicating where the two bearings will meet
          ctx.strokeStyle = "rgba(124, 230, 244, 0.34)";
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Halcyon Star center diamond
        ctx.fillStyle = locked ? "#fff4cc" : "rgba(182, 238, 248, 0.5)";
        const arm = locked ? 10 * pulse : 4.5;
        ctx.beginPath();
        ctx.moveTo(0, -arm);
        ctx.lineTo(2.2, -2.2);
        ctx.lineTo(arm, 0);
        ctx.lineTo(2.2, 2.2);
        ctx.lineTo(0, arm);
        ctx.lineTo(-2.2, 2.2);
        ctx.lineTo(-arm, 0);
        ctx.lineTo(-2.2, -2.2);
        ctx.closePath();
        ctx.fill();

        const label = locked
          ? `Halcyon Fix · ${summary.fixBearing}`
          : "Triangulation Target";
        ctx.font = '600 10.5px ui-monospace, "Cascadia Code", Menlo, monospace';
        const lw = ctx.measureText(label).width + 12;
        ctx.fillStyle = locked ? "rgba(14, 42, 34, 0.86)" : "rgba(6, 18, 34, 0.68)";
        ctx.strokeStyle = locked ? "rgba(158, 240, 190, 0.7)" : "rgba(124, 230, 244, 0.32)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-lw / 2, -arm - 24, lw, 18, 4);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = locked ? "#c9ffe0" : "#bfe8f8";
        ctx.fillText(label, 0, -arm - 15);
        ctx.restore();
      }
    }
  }

  Halcyon.BearingSystem = BearingSystem;
  Halcyon.formatCompassBearing = formatCompassBearing;
})(window);
