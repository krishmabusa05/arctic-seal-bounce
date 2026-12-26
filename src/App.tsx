import { HelpCircle, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import {
  GameOverModal,
  HighScoreModal,
  HowToPlayModal,
  PauseModal,
  ResultsModal,
} from './components/Modals';
import { TitleEmblem } from './components/TitleEmblem';
import { RULES } from './game/constants';
import { ArcticGameEngine, LiveMeters } from './game/engine';
import { getPowerTierLabel, loadRecords, loadSoundPreference } from './game/physics';
import { DifficultyTier, GamePhase, HudSnapshot } from './game/types';

function createInitialSnapshot(): HudSnapshot {
  return {
    phase: GamePhase.MENU,
    paused: false,
    soundEnabled: loadSoundPreference(),
    attemptNumber: 1,
    totalAttempts: RULES.TOTAL_ATTEMPTS,
    currentHeight: 0,
    maxHeightThisAttempt: 0,
    attemptScore: 0,
    sessionTotalScore: 0,
    attemptBounces: 0,
    sessionTotalBounces: 0,
    combo: 0,
    highestHeightThisSession: 0,
    records: loadRecords(),
    lastAttempt: null,
    launchQuality: null,
    difficulty: DifficultyTier.LOW,
    isNewBestTotal: false,
    isNewBestHeightSession: false,
    highScoreCelebration: null,
  };
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ArcticGameEngine | null>(null);

  // Direct DOM refs for 60Hz meters (avoids React re-render overhead during swing/flight)
  const powerWrapRef = useRef<HTMLDivElement | null>(null);
  const powerBarFrameRef = useRef<HTMLDivElement | null>(null);
  const powerFillRef = useRef<HTMLDivElement | null>(null);
  const powerLabelRef = useRef<HTMLSpanElement | null>(null);
  const powerTierRef = useRef<HTMLSpanElement | null>(null);
  const releaseBadgeRef = useRef<HTMLSpanElement | null>(null);
  const heightFillRef = useRef<HTMLDivElement | null>(null);
  const heightDotRef = useRef<HTMLDivElement | null>(null);
  const heightValueRef = useRef<HTMLSpanElement | null>(null);
  const bestMarkerRef = useRef<HTMLDivElement | null>(null);

  const [snapshot, setSnapshot] = useState<HudSnapshot>(() => createInitialSnapshot());
  const [showHowToPlay, setShowHowToPlay] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleLiveMeters = (meters: LiveMeters) => {
      if (powerWrapRef.current) {
        powerWrapRef.current.style.opacity = meters.swinging ? '1' : '0';
      }
      if (powerFillRef.current && powerLabelRef.current) {
        const pct = Math.round(meters.power * 100);
        powerFillRef.current.style.width = `${pct}%`;

        // Clear colour progression tied to the real calibrated 0%-100% power scale
        if (meters.atMaxPower) {
          powerFillRef.current.classList.add('power-fill-max');
          powerFillRef.current.style.backgroundColor = '#ffd33d';
        } else {
          powerFillRef.current.classList.remove('power-fill-max');
          if (meters.power >= 0.8) {
            powerFillRef.current.style.backgroundColor = '#ff922b';
          } else if (meters.power >= 0.6) {
            powerFillRef.current.style.backgroundColor = '#ffd33d';
          } else if (meters.power >= 0.4) {
            powerFillRef.current.style.backgroundColor = '#7cf266';
          } else if (meters.power >= 0.2) {
            powerFillRef.current.style.backgroundColor = '#4bd49c';
          } else {
            powerFillRef.current.style.backgroundColor = '#48c3f7';
          }
        }
        powerLabelRef.current.textContent = `${pct}%`;
        powerLabelRef.current.style.color = meters.atMaxPower
          ? '#fff3a1'
          : meters.power >= 0.8
            ? '#ffad5e'
            : '#ffd33d';
      }

      if (powerBarFrameRef.current) {
        powerBarFrameRef.current.classList.toggle('power-bar-max', meters.atMaxPower);
      }

      if (powerTierRef.current) {
        const tier = getPowerTierLabel(meters.power);
        powerTierRef.current.textContent = tier;
        powerTierRef.current.style.color = meters.atMaxPower
          ? '#fff3a1'
          : meters.power >= 0.8
            ? '#ff922b'
            : meters.power >= 0.6
              ? '#ffd33d'
              : meters.power >= 0.4
                ? '#7cf266'
                : meters.power >= 0.2
                  ? '#6cf2c6'
                  : '#9ee0ff';
      }

      if (releaseBadgeRef.current) {
        if (meters.inIdealWindow) {
          releaseBadgeRef.current.textContent = 'RELEASE NOW!';
          releaseBadgeRef.current.style.opacity = '1';
          releaseBadgeRef.current.style.backgroundColor = '#ffd33d';
          releaseBadgeRef.current.style.color = '#0e2c4a';
          releaseBadgeRef.current.style.borderColor = '#0e2c4a';
          releaseBadgeRef.current.classList.add('release-window-active');
        } else {
          releaseBadgeRef.current.textContent = 'TOP ARC';
          releaseBadgeRef.current.style.opacity = '0.55';
          releaseBadgeRef.current.style.backgroundColor = 'rgba(10,37,64,0.75)';
          releaseBadgeRef.current.style.color = '#d7f0fc';
          releaseBadgeRef.current.style.borderColor = 'rgba(255,255,255,0.28)';
          releaseBadgeRef.current.classList.remove('release-window-active');
        }
      }

      // Vertical altitude meter dynamically scales ceiling above personal best or 120m
      const gaugeMax = Math.max(120, meters.bestHeightMetres + 20, meters.heightMetres + 15);
      const pctH = Math.min(100, Math.max(2, (meters.heightMetres / gaugeMax) * 100));
      if (heightFillRef.current) {
        heightFillRef.current.style.height = `${pctH}%`;
      }
      if (heightDotRef.current) {
        heightDotRef.current.style.bottom = `${pctH}%`;
      }
      if (heightValueRef.current) {
        heightValueRef.current.textContent = `${meters.heightMetres}m`;
      }
      if (bestMarkerRef.current) {
        if (meters.bestHeightMetres > 0) {
          const bestPct = Math.min(100, (meters.bestHeightMetres / gaugeMax) * 100);
          bestMarkerRef.current.style.bottom = `${bestPct}%`;
          bestMarkerRef.current.style.opacity = '1';
        } else {
          bestMarkerRef.current.style.opacity = '0';
        }
      }
    };

    const engine = new ArcticGameEngine(canvas, {
      onSnapshot: setSnapshot,
      onLiveMeters: handleLiveMeters,
    });
    engineRef.current = engine;
    engine.startLoop();

    // Support ?autostart=1 to jump straight into active play without triggering autoplay audio warnings
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewSession(false);
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handlePlayGame = () => {
    setShowHowToPlay(false);
    engineRef.current?.startNewSession();
  };

  const handleTryAgain = () => {
    engineRef.current?.nextAttempt();
  };

  const handleMainMenu = () => {
    setShowHowToPlay(false);
    engineRef.current?.goToMainMenu();
  };

  const handleToggleSound = () => {
    engineRef.current?.toggleSound();
  };

  const handleTogglePause = () => {
    engineRef.current?.togglePause();
  };

  const handleContinueHighScore = () => {
    engineRef.current?.continueFromHighScore();
  };

  const isMenu = snapshot.phase === GamePhase.MENU;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b3a66]">
      {/* Isolated Full-Viewport Game Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="block w-full h-full game-canvas-touch cursor-pointer"
        aria-label="Arctic Seal Bounce game canvas"
      />

      {/* Start Screen Overlay — sits cleanly in open upper sky above the Yeti */}
      {isMenu && !showHowToPlay && (
        <div className="fixed inset-0 z-30 pointer-events-none flex flex-col items-center justify-between pt-3 sm:pt-4 pb-5 px-4">
          <div className="flex flex-col items-center gap-2 sm:gap-2.5">
            <TitleEmblem />

            <div className="flex flex-col items-center gap-2 pointer-events-auto">
              <button
                type="button"
                data-start="true"
                onClick={handlePlayGame}
                className="flex items-center justify-center gap-2.5 px-7 py-3 rounded-2xl bg-[#ffb92e] hover:bg-[#ffc852] active:translate-y-0.5 border-4 border-[#0e2c4a] shadow-[0_6px_0_#0e2c4a] font-display text-xl sm:text-2xl font-bold tracking-wide text-[#0e2c4a] cursor-pointer transition-colors whitespace-nowrap"
              >
                <Play className="w-6 h-6 fill-current" />
                <span>PLAY GAME</span>
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowHowToPlay(true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#eef9ff]/95 hover:bg-white active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-sm sm:text-base font-bold text-[#103152] cursor-pointer transition-colors whitespace-nowrap"
                >
                  <HelpCircle className="w-4 h-4" />
                  <span>HOW TO PLAY</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleSound}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#eef9ff]/95 hover:bg-white active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-sm sm:text-base font-bold text-[#103152] cursor-pointer transition-colors whitespace-nowrap"
                >
                  {snapshot.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#1d7a4f]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-[#d64545]" />
                  )}
                  <span>{snapshot.soundEnabled ? 'SOUND ON' : 'SOUND OFF'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="text-center text-xs sm:text-sm font-bold text-white/95 text-stroke-sm">
            Hold &amp; release to launch · Bounce off seals · Best: {snapshot.records.bestHeight}m
          </div>
        </div>
      )}

      {/* Active Gameplay HUD */}
      <HudOverlay
        snapshot={snapshot}
        refs={{
          powerWrapRef,
          powerBarFrameRef,
          powerFillRef,
          powerLabelRef,
          powerTierRef,
          releaseBadgeRef,
          heightFillRef,
          heightDotRef,
          heightValueRef,
          bestMarkerRef,
        }}
        onToggleSound={handleToggleSound}
        onTogglePause={handleTogglePause}
      />

      {/* Modals */}
      {showHowToPlay && <HowToPlayModal onClose={() => setShowHowToPlay(false)} />}

      {snapshot.paused && (
        <PauseModal
          onResume={handleTogglePause}
          onRestart={handlePlayGame}
          onMainMenu={handleMainMenu}
        />
      )}

      {!snapshot.paused && snapshot.phase === GamePhase.RESULTS && (
        <ResultsModal
          snapshot={snapshot}
          onTryAgain={handleTryAgain}
          onMainMenu={handleMainMenu}
        />
      )}

      {!snapshot.paused && snapshot.phase === GamePhase.GAME_OVER && (
        <GameOverModal
          snapshot={snapshot}
          onPlayAgain={handlePlayGame}
          onMainMenu={handleMainMenu}
        />
      )}

      {snapshot.highScoreCelebration && (
        <HighScoreModal
          celebration={snapshot.highScoreCelebration}
          onContinue={handleContinueHighScore}
        />
      )}
    </main>
  );
}
