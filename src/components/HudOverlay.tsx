import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { MutableRefObject } from 'react';
import { GamePhase, HudSnapshot } from '../game/types';

export interface LiveMeterRefs {
  powerWrapRef: MutableRefObject<HTMLDivElement | null>;
  powerBarFrameRef: MutableRefObject<HTMLDivElement | null>;
  powerFillRef: MutableRefObject<HTMLDivElement | null>;
  powerLabelRef: MutableRefObject<HTMLSpanElement | null>;
  powerTierRef: MutableRefObject<HTMLSpanElement | null>;
  releaseBadgeRef: MutableRefObject<HTMLSpanElement | null>;
  heightFillRef: MutableRefObject<HTMLDivElement | null>;
  heightDotRef: MutableRefObject<HTMLDivElement | null>;
  heightValueRef: MutableRefObject<HTMLSpanElement | null>;
  bestMarkerRef: MutableRefObject<HTMLDivElement | null>;
}

interface HudOverlayProps {
  snapshot: HudSnapshot;
  refs: LiveMeterRefs;
  onToggleSound: () => void;
  onTogglePause: () => void;
}

export function HudOverlay({ snapshot, refs, onToggleSound, onTogglePause }: HudOverlayProps) {
  const isPlayingHud =
    snapshot.phase !== GamePhase.MENU &&
    snapshot.phase !== GamePhase.GAME_OVER;

  if (!isPlayingHud) return null;

  const isSwingingOrReady =
    snapshot.phase === GamePhase.READY || snapshot.phase === GamePhase.SWINGING;

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Row: Left Scores + Right Utility Controls */}
      <div className="flex items-start justify-between gap-2">
        {/* Top Left Score Cluster */}
        <div
          className="bg-[#0e3f6b]/85 border-2 border-[#0a2540] rounded-2xl px-3.5 py-2 shadow-[0_4px_0_rgba(10,37,64,0.45)] text-white min-w-[164px] sm:min-w-[200px]"
          aria-live="polite"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wider text-[#9ee0ff] uppercase">
              Total Score
            </span>
            <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wider text-[#ffe073] uppercase tabular-nums">
              Try {snapshot.attemptNumber}/{snapshot.totalAttempts}
            </span>
          </div>
          <div
            data-testid="hud-total-score"
            className="font-display text-2xl sm:text-3xl font-bold leading-none tabular-nums text-stroke-sm mt-0.5"
          >
            {snapshot.sessionTotalScore}
          </div>

          <div className="mt-1.5 pt-1.5 border-t border-white/15 flex items-center justify-between gap-3 text-[11px] sm:text-xs font-bold tabular-nums">
            <div>
              <span className="text-[#9ee0ff] mr-1">HEIGHT</span>
              <span data-testid="hud-current-height" className="text-white">
                {snapshot.currentHeight}m
              </span>
            </div>
            <div>
              <span className="text-[#ffe073] mr-1">BEST</span>
              <span data-testid="hud-best-height" className="text-[#ffe88c]">
                {snapshot.records.bestHeight}m
              </span>
            </div>
          </div>

          {/* Discrete Attempt Pips */}
          <div className="flex items-center gap-1.5 mt-1.5" aria-label={`Attempt ${snapshot.attemptNumber} of ${snapshot.totalAttempts}`}>
            {Array.from({ length: snapshot.totalAttempts }).map((_, i) => {
              const num = i + 1;
              const isDone = num < snapshot.attemptNumber;
              const isActive = num === snapshot.attemptNumber;
              return (
                <span
                  key={num}
                  className={`h-2 flex-1 rounded-full border border-[#0a2540] transition-colors ${
                    isDone
                      ? 'bg-[#64e8a8]'
                      : isActive
                        ? 'bg-[#ffd33d]'
                        : 'bg-[#08243d]/60'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Top Right Controls: Sound Toggle + Pause */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSound();
            }}
            aria-label={snapshot.soundEnabled ? 'Mute sound' : 'Unmute sound'}
            title={snapshot.soundEnabled ? 'Sound On (M)' : 'Sound Off (M)'}
            className="w-11 h-11 rounded-xl bg-[#0e3f6b]/88 hover:bg-[#16538a] active:translate-y-0.5 border-2 border-[#0a2540] shadow-[0_3px_0_rgba(10,37,64,0.45)] flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            {snapshot.soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-[#ff9fa8]" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            aria-label={snapshot.paused ? 'Resume game' : 'Pause game'}
            title={snapshot.paused ? 'Resume (P)' : 'Pause (P)'}
            className="w-11 h-11 rounded-xl bg-[#0e3f6b]/88 hover:bg-[#16538a] active:translate-y-0.5 border-2 border-[#0a2540] shadow-[0_3px_0_rgba(10,37,64,0.45)] flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            {snapshot.paused ? <Play className="w-5 h-5 fill-current" /> : <Pause className="w-5 h-5 fill-current" />}
          </button>
        </div>
      </div>

      {/* Right Side Vertical Height Meter */}
      <div
        className="fixed right-3 sm:right-4 top-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5 pointer-events-none"
        aria-hidden="true"
      >
        <span
          ref={refs.heightValueRef}
          className="font-display text-xs sm:text-sm font-bold text-white tabular-nums text-stroke-sm"
        >
          0m
        </span>
        <div className="relative w-3.5 sm:w-4 h-44 sm:h-56 rounded-full bg-[#0a2846]/78 border-2 border-[#0a2540] overflow-visible shadow-[0_3px_0_rgba(10,37,64,0.38)]">
          {/* Dynamic Fill */}
          <div
            ref={refs.heightFillRef}
            className="absolute bottom-0 left-0 right-0 rounded-full bg-gradient-to-t from-[#3cb8f5] via-[#6cf2c6] to-[#ffd33d] origin-bottom"
            style={{ height: '2%' }}
          />
          {/* Best Height Marker */}
          <div
            ref={refs.bestMarkerRef}
            className="absolute -left-2 -right-2 h-[3px] bg-[#ffd33d] border border-[#0a2540] rounded-full opacity-0"
            style={{ bottom: '0%' }}
          />
          {/* Live Pingu Dot */}
          <div
            ref={refs.heightDotRef}
            className="absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-5 h-5 rounded-full bg-white border-2 border-[#0a2540] shadow-sm flex items-center justify-center"
            style={{ bottom: '2%' }}
          >
            <span className="w-2 h-2 rounded-full bg-[#ff922b]" />
          </div>
        </div>
        <span className="text-[10px] font-extrabold text-[#dff4ff] text-stroke-sm">ALT</span>
        <span
          data-testid="hud-difficulty"
          className={`text-[9px] font-extrabold tracking-wide text-stroke-sm ${
            snapshot.difficulty === 'VERY HIGH'
              ? 'text-[#ff9f43]'
              : snapshot.difficulty === 'HIGH'
                ? 'text-[#ffd33d]'
                : snapshot.difficulty === 'MEDIUM'
                  ? 'text-[#6cf2c6]'
                  : 'text-[#a8e2ff]'
          }`}
        >
          {snapshot.difficulty}
        </span>
      </div>

      {/* Bottom Power Meter & Control Hint */}
      <div className="flex flex-col items-center gap-2 pb-1">
        {/* Live Power Meter (visible while swinging) */}
        <div
          ref={refs.powerWrapRef}
          className="w-[260px] sm:w-[320px] transition-opacity duration-150"
          style={{ opacity: snapshot.phase === GamePhase.SWINGING ? 1 : 0 }}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold tracking-wide text-white text-stroke-sm mb-1 px-0.5">
            <div className="flex items-center gap-1.5">
              <span>POWER</span>
              <span
                ref={refs.powerTierRef}
                data-testid="hud-power-tier"
                className="text-[10px] font-extrabold tracking-wider text-[#9ee0ff]"
              >
                CHARGING
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                ref={refs.releaseBadgeRef}
                data-testid="hud-release-window"
                className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase bg-[#0a2540]/75 border border-white/25 text-[#d7f0fc] transition-opacity duration-75"
                style={{ opacity: 0.45, textShadow: 'none', WebkitTextStroke: '0px' }}
              >
                TOP ARC
              </span>
              <span
                ref={refs.powerLabelRef}
                data-testid="hud-power-pct"
                className="text-[#ffd33d] tabular-nums min-w-[34px] text-right"
              >
                0%
              </span>
            </div>
          </div>
          <div
            ref={refs.powerBarFrameRef}
            className="relative h-5 w-full rounded-full bg-[#0a2540]/88 border-2 border-[#0a2540] p-0.5 shadow-[0_3px_0_rgba(10,37,64,0.45)] overflow-hidden transition-transform duration-100"
          >
            <div
              ref={refs.powerFillRef}
              className="h-full rounded-full bg-[#48c3f7]"
              style={{ width: '0%' }}
            />
            {/* Calibrated scale ticks at 20% (classic max), 40%, 60%, 80% */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <span className="absolute top-0 bottom-0 left-[20%] w-[2px] bg-white/75" />
              <span className="absolute top-0 bottom-0 left-[40%] w-[1.5px] bg-white/45" />
              <span className="absolute top-0 bottom-0 left-[60%] w-[1.5px] bg-white/45" />
              <span className="absolute top-0 bottom-0 left-[80%] w-[1.5px] bg-white/45" />
            </div>
          </div>
          <div className="relative h-3.5 mt-0.5 text-[9px] font-extrabold text-[#dff4ff]/90 text-stroke-sm tabular-nums select-none" aria-hidden="true">
            <span className="absolute left-[20%] -translate-x-1/2">20%</span>
            <span className="absolute left-[40%] -translate-x-1/2">40%</span>
            <span className="absolute left-[60%] -translate-x-1/2">60%</span>
            <span className="absolute left-[80%] -translate-x-1/2">80%</span>
            <span className="absolute right-0 text-[#ffe066]">MAX</span>
          </div>
        </div>

        {/* Clean single-line control hint */}
        {isSwingingOrReady && (
          <div className="text-xs sm:text-sm font-bold text-white text-stroke-sm tracking-wide">
            {snapshot.phase === GamePhase.SWINGING
              ? 'Release at the golden top arc!'
              : 'Hold anywhere (or Space) to swing · Release to launch'}
          </div>
        )}
        {snapshot.combo >= 2 && (snapshot.phase === GamePhase.FLYING || snapshot.phase === GamePhase.FALLING) && (
          <div className="font-display text-lg font-bold text-[#ffd33d] text-stroke-dark tracking-wide">
            COMBO x{snapshot.combo}!
          </div>
        )}
      </div>
    </div>
  );
}
