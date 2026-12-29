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

  function formatElapsed(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  function bootstrap() {
    const config = Halcyon.CONFIG;
    const { states } = config;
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

    const ui = {
      menuScreen: document.getElementById("menu-screen"),
      howtoScreen: document.getElementById("howto-screen"),
      exitScreen: document.getElementById("exit-screen"),
      completeScreen: document.getElementById("complete-screen"),
      gameoverScreen: document.getElementById("gameover-screen"),
      playHud: document.getElementById("play-hud"),
      statusReadout: document.getElementById(config.statusReadoutId),
      dawnReadout: document.getElementById("dawn-readout"),
      hudObjective: document.getElementById("hud-objective"),
      hudInstructions: document.getElementById("hud-instructions"),
      statusLyra: document.getElementById("status-lyra"),
      statusAltair: document.getElementById("status-altair"),
      statusVela: document.getElementById("status-vela"),
      bearingRowAltair: document.getElementById("bearing-row-altair"),
      bearingAltair: document.getElementById("bearing-altair"),
      batteryPanel: document.getElementById("battery-panel"),
      batteryAText: document.getElementById("battery-a-text"),
      batteryBText: document.getElementById("battery-b-text"),
      batteryAFill: document.getElementById("battery-a-fill"),
      batteryBFill: document.getElementById("battery-b-fill"),
      batteryHint: document.getElementById("battery-hint"),
      dashStatusPill: document.getElementById("dash-status-pill"),
      eddyStatusPill: document.getElementById("eddy-status-pill"),
      phaseLabel: document.getElementById("phase-label"),
      exitMessage: document.getElementById("exit-message"),
      completeTime: document.getElementById("complete-time"),
      completeDawn: document.getElementById("complete-dawn"),
      completeFix: document.getElementById("complete-fix"),
      completeTitle: document.getElementById("complete-title"),
      completeSummary: document.getElementById("complete-summary"),
      unlockBadge: document.getElementById("unlock-badge"),
      gameoverSummary: document.getElementById("gameover-summary"),
      btnPlay: document.getElementById("btn-play"),
      btnHowToPlay: document.getElementById("btn-how-to-play"),
      btnExit: document.getElementById("btn-exit"),
      btnHowToClose: document.getElementById("btn-howto-close"),
      btnHowToBack: document.getElementById("btn-howto-back"),
      btnHowToPlayNow: document.getElementById("btn-howto-play"),
      btnExitReturn: document.getElementById("btn-exit-return"),
      btnCompleteMenu: document.getElementById("btn-complete-menu"),
      btnCompleteContinue: document.getElementById("btn-complete-continue"),
      btnGameoverMenu: document.getElementById("btn-gameover-menu"),
      btnGameoverRetry: document.getElementById("btn-gameover-retry"),
      btnPause: document.getElementById("btn-pause"),
      btnSound: document.getElementById("btn-sound"),
      btnReturnMenu: document.getElementById("btn-return-menu"),
      triProgressText: document.getElementById("tri-progress-text"),
      triProgressBar: document.getElementById("tri-progress-bar"),
      triProgressFill: document.getElementById("tri-progress-fill"),
      bearingLyra: document.getElementById("bearing-lyra"),
      bearingVela: document.getElementById("bearing-vela"),
      bearingFix: document.getElementById("bearing-fix"),
    };

    function updateNodeStatusPill(el, node, interactingId) {
      if (!el || !node) {
        return;
      }
      el.classList.remove("node-status-pill--active", "node-status-pill--aligned");
      if (node.aligned) {
        el.textContent = "Aligned";
        el.classList.add("node-status-pill--aligned");
      } else if (interactingId === node.id) {
        el.textContent = "Rotating";
        el.classList.add("node-status-pill--active");
      } else if (node.inRange) {
        el.textContent = "Near";
        el.classList.add("node-status-pill--active");
      } else {
        el.textContent = "Waiting";
      }
    }

    function updateBearingHud(summary, nodeSummary) {
      if (!summary || !ui.triProgressText) {
        return;
      }
      const pct = summary.progressPct;
      ui.triProgressText.textContent = summary.triangulated ? "100% · Fixed" : `${pct}%`;
      if (ui.triProgressBar) {
        ui.triProgressBar.setAttribute("aria-valuenow", String(pct));
      }
      if (ui.triProgressFill) {
        ui.triProgressFill.style.width = `${pct}%`;
      }

      const lyra = summary.bearings.find((b) => b.id === "lyra");
      const altair = summary.bearings.find((b) => b.id === "altair");
      const vela = summary.bearings.find((b) => b.id === "vela");
      if (ui.bearingRowAltair) {
        ui.bearingRowAltair.hidden = !altair;
      }
      function renderBearingValue(el, b) {
        if (!el || !b) {
          return;
        }
        el.classList.remove("bearing-value--aligned", "bearing-value--close", "bearing-value--off");
        if (b.aligned) {
          el.textContent = `${b.target} ✓`;
          el.classList.add("bearing-value--aligned");
        } else {
          const hint = b.feedback === "close" ? `~${b.errorDeg}°` : `Δ${b.errorDeg}°`;
          el.textContent = `${b.current} (${hint})`;
          el.classList.add(b.feedback === "close" ? "bearing-value--close" : "bearing-value--off");
        }
      }

      renderBearingValue(ui.bearingLyra, lyra);
      renderBearingValue(ui.bearingAltair, altair);
      renderBearingValue(ui.bearingVela, vela);
      if (ui.bearingFix) {
        ui.bearingFix.textContent = summary.triangulated ? summary.fixBearing : "Pending";
        ui.bearingFix.classList.toggle("bearing-value--aligned", summary.triangulated);
      }

      if (nodeSummary) {
        const lyraNode = nodeSummary.nodes.find((n) => n.id === "lyra");
        const altairNode = nodeSummary.nodes.find((n) => n.id === "altair");
        const velaNode = nodeSummary.nodes.find((n) => n.id === "vela");
        updateNodeStatusPill(ui.statusLyra, lyraNode, nodeSummary.interactingNodeId);
        updateNodeStatusPill(ui.statusAltair, altairNode, nodeSummary.interactingNodeId);
        updateNodeStatusPill(ui.statusVela, velaNode, nodeSummary.interactingNodeId);

        if (ui.hudObjective) {
          if (summary.triangulated) {
            ui.hudObjective.textContent = "Halcyon Fix triangulated — both bearings locked!";
          } else if (nodeSummary.interactingNodeId) {
            const focused = nodeSummary.nodes.find((n) => n.id === nodeSummary.interactingNodeId);
            ui.hudObjective.textContent = focused
              ? `Rotate ${focused.label} to ${focused.targetDeg}° to lock its bearing.`
              : "Rotate the astrolabe ring to its target angle.";
          } else if (nodeSummary.alignedCount === 1) {
            const remaining = nodeSummary.nodes.find((n) => !n.aligned);
            ui.hudObjective.textContent = remaining
              ? `1/2 aligned — approach ${remaining.label} (${remaining.targetDeg}°).`
              : "Align the remaining astrolabe node before dawn.";
          } else {
            ui.hudObjective.textContent = game.currentLevel === 2
              ? config.level2.goalHint
              : config.level1.goalHint;
          }
        }

        if (ui.hudInstructions) {
          if (nodeSummary.interactingNodeId) {
            ui.hudInstructions.textContent = "A / D or Drag: Rotate · Esc / E: Exit · Space: Pause";
          } else if (nodeSummary.activeNodeId) {
            const active = nodeSummary.nodes.find((n) => n.id === nodeSummary.activeNodeId);
            ui.hudInstructions.textContent = active
              ? `Press E to interact with ${active.label} · Space: Pause`
              : "Press E to interact · Space: Pause";
          } else {
            ui.hudInstructions.textContent = "WASD / Arrows: Move · Space: Pause · Esc: Menu";
          }
        }
      }
    }

    let engine = null;
    let lastFocusedMenuBtn = ui.btnPlay;
    let hasShownInitialScreen = false;

    function syncPauseLabel() {
      if (!ui.btnPause || !engine) {
        return;
      }
      ui.btnPause.textContent = engine.paused ? "Resume" : "Pause";
      if (ui.phaseLabel) {
        if (engine.paused) {
          ui.phaseLabel.textContent = "Paused";
        } else {
          const summary = game.getNodeSummary();
          ui.phaseLabel.textContent = summary.allAligned
            ? `Level 1 · ${summary.alignedCount}/${summary.total} Aligned`
            : `Level 1 · ${summary.alignedCount}/${summary.total} Nodes`;
        }
      }
    }

    function syncScreens(state) {
      ui.menuScreen.hidden = state !== states.MENU;
      ui.howtoScreen.hidden = state !== states.HOW_TO_PLAY;
      ui.exitScreen.hidden = state !== states.EXIT;
      if (ui.completeScreen) {
        ui.completeScreen.hidden = state !== states.LEVEL_COMPLETE;
      }
      if (ui.gameoverScreen) {
        ui.gameoverScreen.hidden = state !== states.GAME_OVER;
      }
      ui.playHud.hidden = state !== states.PLAYING;

      if (state === states.LEVEL_COMPLETE && game.levelResult) {
        const isL2 = game.levelResult.level === 2;
        if (ui.unlockBadge) {
          ui.unlockBadge.textContent = isL2 ? "Voyage Complete" : "Level 2 Unlocked";
        }
        if (ui.completeTitle) {
          ui.completeTitle.textContent = isL2 ? "Level 2 Complete" : "Level 1 Complete";
        }
        if (ui.completeSummary) {
          ui.completeSummary.textContent = isL2
            ? "All three astrolabe nodes are aligned and the Halcyon Fix is triangulated before dawn!"
            : "Both astrolabe nodes are aligned and the Halcyon Fix is triangulated before dawn.";
        }
        if (ui.btnCompleteContinue) {
          ui.btnCompleteContinue.textContent = isL2 ? "Play Again" : "Continue";
        }
        if (ui.completeTime) {
          ui.completeTime.textContent = formatElapsed(game.levelResult.playTime);
        }
        if (ui.completeDawn) {
          ui.completeDawn.textContent = formatElapsed(game.levelResult.dawnRemaining);
        }
        if (ui.completeFix) {
          ui.completeFix.textContent = game.levelResult.fixBearing || "—";
        }
      } else if (state === states.GAME_OVER && game.levelResult && ui.gameoverSummary) {
        const lvl = game.currentLevel;
        ui.gameoverSummary.textContent = `Dawn broke on Level ${lvl} with ${game.levelResult.alignedCount}/${game.levelResult.total} nodes aligned. Give it another try!`;
      }

      if (state === states.PLAYING) {
        syncPauseLabel();
      } else if (engine && engine.paused) {
        engine.setPaused(false);
        syncPauseLabel();
      }

      if (!hasShownInitialScreen) {
        hasShownInitialScreen = true;
        return;
      }

      if (state === states.HOW_TO_PLAY && ui.btnHowToBack) {
        ui.btnHowToBack.focus({ preventScroll: true });
      } else if (state === states.EXIT && ui.btnExitReturn) {
        ui.btnExitReturn.focus({ preventScroll: true });
      } else if (state === states.LEVEL_COMPLETE && ui.btnCompleteContinue) {
        ui.btnCompleteContinue.focus({ preventScroll: true });
      } else if (state === states.GAME_OVER && ui.btnGameoverRetry) {
        ui.btnGameoverRetry.focus({ preventScroll: true });
      } else if (state === states.MENU && lastFocusedMenuBtn) {
        lastFocusedMenuBtn.focus({ preventScroll: true });
      }
    }

    const game = new Halcyon.Game(config, {
      onStateChange: syncScreens,
      onHudUpdate(meta) {
        if (!ui.statusReadout || meta.state !== states.PLAYING) {
          return;
        }
        const stateLabel = meta.paused ? "Paused" : "Running";
        const fpsLabel = Math.round(meta.fps);
        const timerLabel = formatElapsed(meta.playTime);
        ui.statusReadout.textContent = `${stateLabel} · ${timerLabel} · ${fpsLabel} FPS`;
        if (ui.phaseLabel && !meta.paused && meta.nodeSummary) {
          const levelPrefix = `Level ${game.currentLevel}`;
          if (meta.nodeSummary.interactingNodeId) {
            const focused = meta.nodeSummary.nodes.find((n) => n.id === meta.nodeSummary.interactingNodeId);
            ui.phaseLabel.textContent = focused
              ? `Interacting · ${focused.label}`
              : "Interacting";
          } else {
            ui.phaseLabel.textContent = meta.nodeSummary.allAligned
              ? `${levelPrefix} · ${meta.nodeSummary.alignedCount}/${meta.nodeSummary.total} Aligned`
              : `${levelPrefix} · ${meta.nodeSummary.alignedCount}/${meta.nodeSummary.total} Nodes`;
          }
        }
        if (meta.bearingSummary) {
          updateBearingHud(meta.bearingSummary, meta.nodeSummary);
        }
        if (ui.hudInstructions && meta.navStatus && meta.navStatus.anyBlocked && meta.nodeSummary && !meta.nodeSummary.interactingNodeId) {
          ui.hudInstructions.textContent = `⚠ Eddy blocking ${meta.navStatus.targetLabel} — follow safe detour`;
        }
        if (ui.dawnReadout && typeof meta.dawnRemaining === "number") {
          ui.dawnReadout.textContent = `Dawn · ${formatElapsed(meta.dawnRemaining)}`;
          ui.dawnReadout.classList.toggle("dawn-readout--urgent", meta.dawnRemaining <= 20);
        }
        if (ui.batteryPanel && meta.batteryState) {
          const b = meta.batteryState;
          ui.batteryPanel.hidden = !b.enabled;
          if (b.enabled) {
            if (ui.batteryAText) {
              ui.batteryAText.textContent = `${b.pctA}%`;
            }
            if (ui.batteryBText) {
              ui.batteryBText.textContent = `${b.pctB}%`;
            }
            if (ui.batteryAFill) {
              ui.batteryAFill.style.width = `${b.pctA}%`;
              ui.batteryAFill.classList.toggle("battery-fill--low", b.pctA < 25);
            }
            if (ui.batteryBFill) {
              ui.batteryBFill.style.width = `${b.pctB}%`;
              ui.batteryBFill.classList.toggle("battery-fill--low", b.pctB < 25);
            }
            if (ui.batteryHint) {
              ui.batteryHint.textContent = b.isDashing
                ? "Dashing!"
                : b.cooldown > 0
                  ? `Cooldown ${b.cooldown.toFixed(1)}s`
                  : b.canDash
                    ? "Hold Shift while moving to Dash"
                    : "Recharging — insufficient energy";
            }
            if (ui.dashStatusPill) {
              ui.dashStatusPill.classList.remove(
                "node-status-pill--aligned",
                "node-status-pill--active",
                "node-status-pill--warn"
              );
              if (b.isDashing) {
                ui.dashStatusPill.textContent = "Dashing";
                ui.dashStatusPill.classList.add("node-status-pill--active");
              } else if (b.cooldown > 0) {
                ui.dashStatusPill.textContent = `CD ${b.cooldown.toFixed(1)}s`;
                ui.dashStatusPill.classList.add("node-status-pill--warn");
              } else if (b.canDash) {
                ui.dashStatusPill.textContent = "Ready";
                ui.dashStatusPill.classList.add("node-status-pill--aligned");
              } else {
                ui.dashStatusPill.textContent = "Low Energy";
                ui.dashStatusPill.classList.add("node-status-pill--warn");
              }
            }
            if (ui.eddyStatusPill) {
              ui.eddyStatusPill.classList.remove(
                "node-status-pill--aligned",
                "node-status-pill--active",
                "node-status-pill--warn"
              );
              if (meta.navStatus && meta.navStatus.anyBlocked) {
                ui.eddyStatusPill.textContent = `Blocking ${meta.navStatus.targetLabel}`;
                ui.eddyStatusPill.classList.add("node-status-pill--warn");
              } else {
                ui.eddyStatusPill.textContent = "Active · Clear";
                ui.eddyStatusPill.classList.add("node-status-pill--active");
              }
            }
          }
        }
      },
      onTogglePause() {
        if (engine) {
          engine.togglePause();
          if (engine.paused) {
            game.player.clearInput();
            game.nodes.clearInput();
          }
          syncPauseLabel();
        }
      },
      onEscape(currentState) {
        if (currentState === states.HOW_TO_PLAY || currentState === states.EXIT) {
          game.setState(states.MENU);
        } else if (currentState === states.PLAYING) {
          game.setState(states.MENU);
        }
      },
    });

    function syncSoundButton() {
      if (!ui.btnSound || !game.audio) {
        return;
      }
      const on = game.audio.isEnabled();
      ui.btnSound.textContent = on ? "Sound: On" : "Sound: Off";
      ui.btnSound.setAttribute("aria-pressed", String(on));
    }

    function startPlay() {
      lastFocusedMenuBtn = ui.btnPlay;
      if (game.audio) {
        game.audio.unlock();
      }
      if (engine) {
        engine.setPaused(false);
      }
      game.setState(states.PLAYING);
      syncPauseLabel();
      syncSoundButton();
    }

    function openHowToPlay() {
      lastFocusedMenuBtn = ui.btnHowToPlay;
      game.setState(states.HOW_TO_PLAY);
    }

    function triggerExit() {
      lastFocusedMenuBtn = ui.btnExit;
      // Attempt closing only when allowed by browsers (script-opened windows)
      let attemptedClose = false;
      try {
        if (global.opener && !global.opener.closed) {
          attemptedClose = true;
          global.close();
        }
      } catch (_error) {
        attemptedClose = false;
      }

      if (ui.exitMessage) {
        ui.exitMessage.textContent = attemptedClose
          ? "Closing window… If this tab stays open, you may safely close it now."
          : "You have exited Halcyon Astrolabe. Your browser prevents scripts from closing this tab automatically, so you may safely close it now.";
      }

      game.setState(states.EXIT);
    }

    function returnToMenu() {
      if (engine) {
        engine.setPaused(false);
      }
      game.setState(states.MENU);
      syncPauseLabel();
    }

    // Main menu buttons
    ui.btnPlay.addEventListener("click", startPlay);
    ui.btnHowToPlay.addEventListener("click", openHowToPlay);
    ui.btnExit.addEventListener("click", triggerExit);

    // How to Play controls
    ui.btnHowToClose.addEventListener("click", returnToMenu);
    ui.btnHowToBack.addEventListener("click", returnToMenu);
    ui.btnHowToPlayNow.addEventListener("click", startPlay);
    ui.howtoScreen.addEventListener("click", (event) => {
      if (event.target === ui.howtoScreen) {
        returnToMenu();
      }
    });

    // Exit overlay controls
    ui.btnExitReturn.addEventListener("click", returnToMenu);

    // Level 1 Complete & Game Over controls
    if (ui.btnCompleteMenu) {
      ui.btnCompleteMenu.addEventListener("click", returnToMenu);
    }
    if (ui.btnCompleteContinue) {
      ui.btnCompleteContinue.addEventListener("click", () => {
        if (engine) {
          engine.setPaused(false);
        }
        const nextLevel = game.currentLevel === 2 ? 2 : (game.level2Unlocked ? 2 : 1);
        game.startLevel(nextLevel);
        syncPauseLabel();
      });
    }
    if (ui.btnGameoverMenu) {
      ui.btnGameoverMenu.addEventListener("click", returnToMenu);
    }
    if (ui.btnGameoverRetry) {
      ui.btnGameoverRetry.addEventListener("click", () => {
        if (engine) {
          engine.setPaused(false);
        }
        game.startLevel(game.currentLevel);
        syncPauseLabel();
      });
    }

    // Active play HUD controls
    ui.btnPause.addEventListener("click", () => {
      if (engine) {
        engine.togglePause();
        if (engine.paused) {
          game.player.clearInput();
          game.nodes.clearInput();
        }
        syncPauseLabel();
      }
    });
    if (ui.btnSound) {
      ui.btnSound.addEventListener("click", () => {
        if (game.audio) {
          game.audio.toggle();
          syncSoundButton();
        }
      });
    }
    ui.btnReturnMenu.addEventListener("click", returnToMenu);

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
