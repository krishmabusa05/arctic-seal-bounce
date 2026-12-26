import { Download, Play, Share2, Trophy, X } from 'lucide-react';
import { useState } from 'react';
import { HighScoreCelebration, HudSnapshot } from '../game/types';

interface HowToPlayModalProps {
  onClose: () => void;
}

export function HowToPlayModal({ onClose }: HowToPlayModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#06203b]/68"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
    >
      <div className="relative w-full max-w-md rounded-3xl bg-[#eef9ff] border-4 border-[#0e2c4a] shadow-[0_10px_0_#0e2c4a] p-6 text-[#103152]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close instructions"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-[#d4eefc] hover:bg-[#b8e2fa] border-2 border-[#0e2c4a] flex items-center justify-center text-[#0e2c4a] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <h2
          id="how-to-play-title"
          className="font-display text-3xl font-bold text-[#103152] mb-4"
        >
          How To Play
        </h2>

        <div className="space-y-3.5 text-sm sm:text-base font-bold text-[#1c466e]">
          <div className="flex items-start gap-3">
            <span className="font-display w-8 h-8 shrink-0 rounded-full bg-[#3ba6e8] border-2 border-[#0e2c4a] text-white flex items-center justify-center text-lg">
              1
            </span>
            <p className="pt-0.5">
              Press and hold anywhere (or hold <strong className="text-[#0e2c4a]">Space</strong>) to spin Pingu and charge power from <strong className="text-[#0e2c4a]">20%</strong> (classic toss) all the way up to <strong className="text-[#0e2c4a]">100% MAX</strong>!
            </p>
          </div>

          <div className="flex items-start gap-3">
            <span className="font-display w-8 h-8 shrink-0 rounded-full bg-[#ffb92e] border-2 border-[#0e2c4a] text-[#0e2c4a] flex items-center justify-center text-lg">
              2
            </span>
            <p className="pt-0.5">
              Release when Pingu swings through the <strong className="text-[#0e2c4a]">golden arc</strong> on the left side for a booming upward launch!
            </p>
          </div>

          <div className="flex items-start gap-3">
            <span className="font-display w-8 h-8 shrink-0 rounded-full bg-[#4bd49c] border-2 border-[#0e2c4a] text-[#0e2c4a] flex items-center justify-center text-lg">
              3
            </span>
            <p className="pt-0.5">
              Bounce off cute seals along both ice walls for huge height boosts and combo bonus points. You get <strong className="text-[#0e2c4a]">5 attempts</strong> per game!
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full py-3 rounded-2xl bg-[#ffb92e] hover:bg-[#ffc852] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-xl font-bold text-[#0e2c4a] cursor-pointer transition-colors"
        >
          Got It!
        </button>
      </div>
    </div>
  );
}

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}

export function PauseModal({ onResume, onRestart, onMainMenu }: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#06203b]/68"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="w-full max-w-xs sm:max-w-sm rounded-3xl bg-[#eef9ff] border-4 border-[#0e2c4a] shadow-[0_10px_0_#0e2c4a] p-6 text-center text-[#103152]">
        <h2 id="pause-title" className="font-display text-3xl font-bold mb-5">
          Paused
        </h2>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 rounded-2xl bg-[#4bd49c] hover:bg-[#62e0ab] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-xl font-bold text-[#0e2c4a] cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-3 rounded-2xl bg-[#ffd33d] hover:bg-[#ffe066] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-xl font-bold text-[#0e2c4a] cursor-pointer"
          >
            Restart Game
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="w-full py-2.5 rounded-2xl bg-[#d4eefc] hover:bg-[#b8e2fa] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_3px_0_#0e2c4a] font-display text-lg font-bold text-[#103152] cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResultsModalProps {
  snapshot: HudSnapshot;
  onTryAgain: () => void;
  onMainMenu: () => void;
}

export function ResultsModal({ snapshot, onTryAgain, onMainMenu }: ResultsModalProps) {
  const summary = snapshot.lastAttempt;
  if (!summary) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#06203b]/62"
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-title"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[#eef9ff] border-4 border-[#0e2c4a] shadow-[0_10px_0_#0e2c4a] p-6 text-center text-[#103152]">
        <div className="text-xs font-extrabold uppercase tracking-wider text-[#2674ad] mb-1">
          Attempt {summary.attemptNumber} of {snapshot.totalAttempts}
        </div>
        <h2
          id="results-title"
          className="font-display text-3xl font-bold leading-tight text-[#0e2c4a]"
        >
          FLIGHT COMPLETE!
        </h2>

        {summary.isNewBestHeight && (
          <div className="mt-2 font-display text-sm font-bold text-[#d97706] tracking-wide">
            NEW BEST HEIGHT!
          </div>
        )}

        <div className="mt-4 space-y-2.5 rounded-2xl bg-[#d7f0fc] border-2 border-[#0e2c4a]/20 p-4 text-sm sm:text-base font-extrabold tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#235780]">HEIGHT REACHED:</span>
            <span data-testid="results-height" className="text-[#0e2c4a] font-display text-lg">
              {summary.heightMetres} METRES
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#235780]">SEAL BOUNCES:</span>
            <span data-testid="results-bounces" className="text-[#0e2c4a] font-display text-lg">
              {summary.bounces}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#235780]">SCORE:</span>
            <span data-testid="results-score" className="text-[#0e2c4a] font-display text-lg">
              {summary.score}
            </span>
          </div>
          <div className="pt-2 border-t border-[#0e2c4a]/15 flex items-center justify-between gap-2">
            <span className="text-[#9e5f00]">BEST HEIGHT:</span>
            <span data-testid="results-best-height" className="text-[#9e5f00] font-display text-lg">
              {snapshot.records.bestHeight} METRES
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onTryAgain}
            className="w-full py-3 rounded-2xl bg-[#ffb92e] hover:bg-[#ffc852] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-xl font-bold text-[#0e2c4a] cursor-pointer"
          >
            TRY AGAIN
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="w-full py-2.5 rounded-2xl bg-[#d4eefc] hover:bg-[#b8e2fa] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_3px_0_#0e2c4a] font-display text-lg font-bold text-[#103152] cursor-pointer"
          >
            MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  snapshot: HudSnapshot;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

export function GameOverModal({ snapshot, onPlayAgain, onMainMenu }: GameOverModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#06203b]/72"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[#eef9ff] border-4 border-[#0e2c4a] shadow-[0_10px_0_#0e2c4a] p-6 text-center text-[#103152]">
        <div className="text-xs font-extrabold uppercase tracking-wider text-[#2674ad] mb-1">
          All {snapshot.totalAttempts} Attempts Complete
        </div>
        <h2
          id="gameover-title"
          className="font-display text-4xl font-bold text-[#0e2c4a]"
        >
          GAME OVER
        </h2>

        {snapshot.isNewBestHeightSession && (
          <div className="mt-2 font-display text-sm font-bold text-[#d97706] tracking-wide">
            NEW BEST HEIGHT SAVED!
          </div>
        )}

        <div className="mt-4 space-y-3 rounded-2xl bg-[#d7f0fc] border-2 border-[#0e2c4a]/20 p-4 font-extrabold tabular-nums">
          <div className="flex flex-col items-center">
            <span className="text-xs uppercase tracking-wider text-[#235780]">
              HIGHEST HEIGHT
            </span>
            <span data-testid="gameover-highest-height" className="font-display text-4xl font-bold text-[#0e2c4a]">
              {snapshot.highestHeightThisSession}m
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#0e2c4a]/15 text-sm">
            <div>
              <div className="text-[11px] uppercase text-[#235780]">TOTAL SCORE</div>
              <div data-testid="gameover-total-score" className="font-display text-xl text-[#0e2c4a]">
                {snapshot.sessionTotalScore}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-[#235780]">TOTAL SEAL BOUNCES</div>
              <div data-testid="gameover-total-bounces" className="font-display text-xl text-[#0e2c4a]">
                {snapshot.sessionTotalBounces}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#0e2c4a]/15 flex items-center justify-center text-xs text-[#9e5f00]">
            <span>ALL-TIME BEST HEIGHT: {snapshot.records.bestHeight}m</span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="w-full py-3.5 rounded-2xl bg-[#ffb92e] hover:bg-[#ffc852] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-xl font-bold text-[#0e2c4a] cursor-pointer"
          >
            PLAY AGAIN
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="w-full py-2.5 rounded-2xl bg-[#d4eefc] hover:bg-[#b8e2fa] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_3px_0_#0e2c4a] font-display text-lg font-bold text-[#103152] cursor-pointer"
          >
            MAIN MENU
          </button>
        </div>
      </div>
    </div>
  );
}

interface HighScoreModalProps {
  celebration: HighScoreCelebration;
  onContinue: () => void;
}

export function HighScoreModal({ celebration, onContinue }: HighScoreModalProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const handleDownload = () => {
    try {
      const link = document.createElement('a');
      let objectUrl: string | null = null;
      if (celebration.screenshotBlob) {
        objectUrl = URL.createObjectURL(celebration.screenshotBlob);
        link.href = objectUrl;
      } else {
        link.href = celebration.screenshotDataUrl;
      }
      link.download = celebration.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (objectUrl) {
        setTimeout(() => URL.revokeObjectURL(objectUrl!), 1500);
      }
      setStatusMessage('Screenshot downloaded as PNG!');
    } catch {
      setStatusMessage('Could not download automatically — try saving the preview image.');
    }
  };

  const handleShare = async () => {
    setSharing(true);
    setStatusMessage(null);
    try {
      const hasFileShareApi =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        typeof File !== 'undefined' &&
        celebration.screenshotBlob !== null;

      if (hasFileShareApi) {
        const file = new File([celebration.screenshotBlob!], celebration.filename, {
          type: 'image/png',
        });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Arctic Seal Bounce — New Personal Best!',
            text: celebration.shareMessage,
            files: [file],
          });
          setStatusMessage('Score card shared!');
          setSharing(false);
          return;
        }
      }

      setStatusMessage(
        'Image sharing is not supported in this browser — use Download Image to save your PNG!'
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setStatusMessage(null);
      } else {
        setStatusMessage(
          'Could not share image directly — use Download Image to save your PNG!'
        );
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#04182e]/78"
      role="dialog"
      aria-modal="true"
      aria-labelledby="highscore-title"
      data-testid="highscore-modal"
    >
      <div className="w-full max-w-md max-h-[95vh] overflow-y-auto rounded-3xl bg-[#eef9ff] border-4 border-[#0e2c4a] shadow-[0_10px_0_#0e2c4a] p-4 sm:p-5 text-center text-[#103152]">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ffe878] border-2 border-[#0e2c4a] text-[#0e2c4a] font-display text-xs font-bold tracking-wider uppercase mb-1.5">
          <Trophy className="w-3.5 h-3.5 text-[#b45309]" />
          <span>New Best Height</span>
        </div>

        <h2
          id="highscore-title"
          className="font-display text-2xl sm:text-3xl font-bold leading-tight text-[#0e2c4a]"
        >
          NEW BEST HEIGHT!
        </h2>

        {/* Live captured achievement card preview */}
        <div className="mt-3 rounded-2xl overflow-hidden border-3 border-[#0e2c4a] bg-[#0a2d54] shadow-[0_4px_0_rgba(14,44,74,0.3)]">
          <img
            data-testid="highscore-preview-img"
            src={celebration.screenshotDataUrl}
            alt={`Arctic Seal Bounce new personal best: ${celebration.heightMetres} metres and ${celebration.score} points`}
            className="block w-full h-auto max-h-[50vh] object-contain mx-auto"
          />
        </div>

        {statusMessage && (
          <div
            data-testid="highscore-status"
            className="mt-2.5 px-3 py-1.5 rounded-xl bg-[#d7f0fc] border-2 border-[#0e2c4a]/20 text-xs font-extrabold text-[#1c466e]"
          >
            {statusMessage}
          </div>
        )}

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="highscore-share-btn"
            disabled={sharing}
            onClick={handleShare}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-[#3ba6e8] hover:bg-[#52b5f2] disabled:opacity-70 active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-sm sm:text-base font-bold text-white cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>SHARE SCORE</span>
          </button>

          <button
            type="button"
            data-testid="highscore-download-btn"
            onClick={handleDownload}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl bg-[#d4eefc] hover:bg-[#bde4fa] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-sm sm:text-base font-bold text-[#0e2c4a] cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>DOWNLOAD IMAGE</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="highscore-continue-btn"
          onClick={onContinue}
          className="mt-2.5 w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#ffb92e] hover:bg-[#ffc852] active:translate-y-0.5 border-3 border-[#0e2c4a] shadow-[0_4px_0_#0e2c4a] font-display text-lg sm:text-xl font-bold text-[#0e2c4a] cursor-pointer transition-colors"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>CONTINUE</span>
        </button>
      </div>
    </div>
  );
}
