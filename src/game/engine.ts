import { SoundEffects } from './audio';
import { PHYSICS, RULES, WORLD } from './constants';
import {
  buildAttemptSummary,
  calculateLaunchVelocity,
  clamp,
  createInitialPingu,
  createInitialYeti,
  evaluateHighScoreTrigger,
  generateSealsDynamic,
  getDifficultyTier,
  getHeldPinguPosition,
  isWaterSplash,
  loadRecords,
  loadSoundPreference,
  resolveSealCollision,
  resolveWallCollision,
  saveRecords,
  saveSoundPreference,
  stepPinguPhysics,
  unitsToMetres,
  updateSealTimers,
  updateYetiSwing,
} from './physics';
import { ArcticRenderer } from './renderer';
import {
  AttemptSummary,
  DifficultyTier,
  FloatingText,
  GamePhase,
  GameRecords,
  HighScoreCelebration,
  HighScoreReason,
  HudSnapshot,
  LaunchQuality,
  Particle,
  PinguState,
  Seal,
  WallSide,
  YetiState,
} from './types';
import { captureHighScoreCard } from './screenshot';

export interface LiveMeters {
  power: number; // 0..1
  swinging: boolean;
  heightMetres: number;
  bestHeightMetres: number;
  upwardAlign: number; // -1..1
  atMaxPower: boolean;
  inIdealWindow: boolean;
}

export interface EngineCallbacks {
  onSnapshot: (snapshot: HudSnapshot) => void;
  onLiveMeters: (meters: LiveMeters) => void;
}

export class ArcticGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new ArcticRenderer();
  private audio: SoundEffects;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTimestamp: number = 0;
  private width: number = 1280;
  private height: number = 720;
  private resizeObserver: ResizeObserver | null = null;

  private time: number = 0;
  private phase: GamePhase = GamePhase.MENU;
  private paused: boolean = false;
  private highScorePaused: boolean = false;
  private capturingCelebration: boolean = false;
  private highScoreCelebration: HighScoreCelebration | null = null;
  private celebrationIdCounter: number = 1;
  private hitstopTimer: number = 0;
  private trauma: number = 0;
  private splashTimer: number = 0;
  private resultsDelayTimer: number = 0;
  private isSubmerged: boolean = false;
  private swingWhooshCooldown: number = 0;
  private maxPowerChimed: boolean = false;
  private prevPinguVy: number = 0;

  private cameraY: number = 225;
  private targetCameraY: number = 225;

  private yeti: YetiState;
  private pingu: PinguState;
  private seals: Seal[] = [];
  private seed: number = 1337;

  private particles: Particle[] = [];
  private particleCursor: number = 0;
  private floatingTexts: FloatingText[] = [];
  private nextTextId: number = 1;
  private swingTrail: Array<{ x: number; y: number }> = [];
  private flightTrail: Array<{ x: number; y: number }> = [];
  private trailTimer: number = 0;

  private attemptNumber: number = 1;
  private attemptBounces: number = 0;
  private attemptBouncePoints: number = 0;
  private attemptMaxCombo: number = 0;
  private combo: number = 0;
  private sessionTotalScore: number = 0;
  private sessionTotalBounces: number = 0;
  private highestHeightThisSession: number = 0;
  private records: GameRecords;
  private lastAttempt: AttemptSummary | null = null;
  private launchQuality: LaunchQuality | null = null;
  private lastSealHitY: number | null = null;
  private lastSealHitSide: WallSide | null = null;
  private isNewBestTotal: boolean = false;
  private isNewBestHeightSession: boolean = false;
  private attemptStartBestHeight: number = 0;
  private attemptStartBestAttemptScore: number = 0;
  private sessionStartBestTotal: number = 0;
  private celebratedThisAttempt: boolean = false;
  private celebratedTotalScoreThisSession: boolean = false;
  private celebratedFirstApexThisSession: boolean = false;

  private pointerHeld: boolean = false;
  private spaceHeld: boolean = false;
  private activePointerId: number | null = null;
  private lastSnapshotEmit: number = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.callbacks = callbacks;
    this.audio = new SoundEffects(loadSoundPreference());
    this.records = loadRecords();

    // Pre-allocate zero-GC particle pool
    for (let i = 0; i < RULES.MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        life: 0,
        maxLife: 1,
        color: '#ffffff',
        gravityScale: 1,
        kind: 'snow',
      });
    }

    this.yeti = createInitialYeti();
    this.pingu = createInitialPingu(this.yeti);
    this.seals = generateSealsDynamic([], 950, {
      currentHeightY: 0,
      vy: 0,
      vx: 0,
      lastSealHitY: null,
      lastSealHitSide: null,
      bounceCount: 0,
      seed: this.seed,
    });

    this.handleResize();
    this.bindEvents();
    this.syncBodyState();
    this.emitSnapshot(true);
    this.emitLiveMeters();
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = clamp(rawDt, 0, PHYSICS.MAX_DT);

      this.update(dt, now);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.audio.dispose();
    this.unbindEvents();
  }

  public startNewSession(fromUserGesture: boolean = true): void {
    if (fromUserGesture) {
      this.audio.unlock();
      this.audio.playClick();
    }
    this.blurActiveElement();

    this.seed = Math.floor(Date.now() % 1000000) + Math.floor(Math.random() * 100000) + 100;
    this.attemptNumber = 1;
    this.sessionTotalScore = 0;
    this.sessionTotalBounces = 0;
    this.highestHeightThisSession = 0;
    this.lastAttempt = null;
    this.isNewBestTotal = false;
    this.isNewBestHeightSession = false;
    this.sessionStartBestTotal = this.records.bestTotalScore;
    this.celebratedTotalScoreThisSession = false;
    this.celebratedFirstApexThisSession = false;
    this.highScorePaused = false;
    this.capturingCelebration = false;
    this.highScoreCelebration = null;
    this.paused = false;

    this.prepareAttempt();
  }

  public nextAttempt(): void {
    this.audio.unlock();
    this.audio.playClick();
    this.blurActiveElement();

    if (this.attemptNumber >= RULES.TOTAL_ATTEMPTS) {
      this.startNewSession();
      return;
    }
    this.attemptNumber += 1;
    this.paused = false;
    this.prepareAttempt();
  }

  public goToMainMenu(): void {
    this.audio.unlock();
    this.audio.playClick();
    this.audio.stopWindLoop();
    this.blurActiveElement();

    this.paused = false;
    this.highScorePaused = false;
    this.capturingCelebration = false;
    this.highScoreCelebration = null;
    this.celebratedThisAttempt = false;
    this.maxPowerChimed = false;
    this.pointerHeld = false;
    this.spaceHeld = false;
    this.phase = GamePhase.MENU;
    this.seed = 1337;
    this.lastSealHitY = null;
    this.lastSealHitSide = null;
    this.yeti = createInitialYeti();
    this.pingu = createInitialPingu(this.yeti);
    this.seals = generateSealsDynamic([], 950, {
      currentHeightY: 0,
      vy: 0,
      vx: 0,
      lastSealHitY: null,
      lastSealHitSide: null,
      bounceCount: 0,
      seed: this.seed,
    });
    this.swingTrail = [];
    this.flightTrail = [];
    this.floatingTexts = [];
    this.splashTimer = 0;
    this.isSubmerged = false;
    this.resultsDelayTimer = 0;
    this.cameraY = this.getIdleCameraY();
    this.targetCameraY = this.cameraY;

    this.syncBodyState();
    this.emitSnapshot(true);
    this.emitLiveMeters();
  }

  public togglePause(): void {
    if (
      this.highScorePaused ||
      this.capturingCelebration ||
      this.phase === GamePhase.MENU ||
      this.phase === GamePhase.RESULTS ||
      this.phase === GamePhase.GAME_OVER
    ) {
      return;
    }
    this.audio.unlock();
    this.audio.playClick();
    this.paused = !this.paused;
    if (this.paused) {
      this.pointerHeld = false;
      this.spaceHeld = false;
      this.activePointerId = null;
      this.audio.stopWindLoop();
      // Prevent soft-lock if paused mid-swing: safely return to READY
      if (this.phase === GamePhase.SWINGING) {
        this.phase = GamePhase.READY;
        this.yeti.swingPower = 0;
        this.yeti.momentum = 0;
        this.yeti.totalRotatedRad = 0;
        this.yeti.rotations = 0;
        this.yeti.swingSpeed = PHYSICS.SWING_BASE_SPEED;
        this.swingTrail = [];
        this.maxPowerChimed = false;
        this.emitLiveMeters();
      }
    } else {
      this.lastTimestamp = performance.now();
    }
    this.syncBodyState();
    this.emitSnapshot(true);
  }

  public continueFromHighScore(): void {
    if (!this.highScorePaused && !this.highScoreCelebration) return;
    this.audio.unlock();
    this.audio.playClick();
    this.blurActiveElement();

    // Resume EXACT paused gameplay state without touching Pingu, velocity, seals, score, or attempts
    this.highScoreCelebration = null;
    this.highScorePaused = false;
    this.capturingCelebration = false;
    this.lastTimestamp = performance.now();

    this.syncBodyState();
    this.emitSnapshot(true);
    this.emitLiveMeters();
  }

  public toggleSound(): boolean {
    const next = this.audio.toggle();
    saveSoundPreference(next);
    this.emitSnapshot(true);
    return next;
  }

  private prepareAttempt(): void {
    this.audio.stopWindLoop();
    this.pointerHeld = false;
    this.spaceHeld = false;
    this.activePointerId = null;

    this.yeti = createInitialYeti();
    this.pingu = createInitialPingu(this.yeti);
    this.lastSealHitY = null;
    this.lastSealHitSide = null;
    // Generate a fresh dynamic opening section for this attempt; higher seals generate only as Pingu climbs
    this.seals = generateSealsDynamic([], 1100, {
      currentHeightY: 0,
      vy: 0,
      vx: 0,
      lastSealHitY: null,
      lastSealHitSide: null,
      bounceCount: 0,
      seed: this.seed + this.attemptNumber * 97 + Math.floor(Math.random() * 500),
    });
    this.swingTrail = [];
    this.flightTrail = [];
    this.floatingTexts = [];
    this.attemptBounces = 0;
    this.attemptBouncePoints = 0;
    this.attemptMaxCombo = 0;
    this.combo = 0;
    this.launchQuality = null;
    this.splashTimer = 0;
    this.resultsDelayTimer = 0;
    this.isSubmerged = false;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.maxPowerChimed = false;
    this.prevPinguVy = 0;
    this.highScorePaused = false;
    this.capturingCelebration = false;
    this.highScoreCelebration = null;
    this.celebratedThisAttempt = false;
    this.attemptStartBestHeight = this.records.bestHeight;
    this.attemptStartBestAttemptScore = this.records.bestAttemptScore;
    this.phase = GamePhase.READY;
    this.cameraY = this.getIdleCameraY();
    this.targetCameraY = this.cameraY;

    this.syncBodyState();
    this.emitSnapshot(true);
    this.emitLiveMeters();
  }

  private getIdleCameraY(): number {
    const scale = this.renderer.getScale(this.width, this.height);
    const visibleWorldH = this.height / scale;
    // Frame water nicely near the bottom ~18% of the viewport
    return visibleWorldH * 0.34;
  }

  private beginSwing(): void {
    if (this.paused || this.highScorePaused || this.phase !== GamePhase.READY) return;
    this.audio.unlock();
    this.phase = GamePhase.SWINGING;
    this.yeti.swingTime = 0;
    this.yeti.swingPower = 0;
    this.yeti.momentum = 0;
    this.yeti.totalRotatedRad = 0;
    this.yeti.rotations = 0;
    this.yeti.swingSpeed = PHYSICS.SWING_BASE_SPEED;
    this.yeti.expression = 'focus';
    this.swingTrail = [];
    this.swingWhooshCooldown = 0.08;
    this.maxPowerChimed = false;
    this.syncBodyState();
    this.emitSnapshot(true);
  }

  private releaseLaunch(): void {
    if (this.paused || this.highScorePaused || this.phase !== GamePhase.SWINGING) return;

    const launch = calculateLaunchVelocity(
      this.yeti.swingAngle,
      this.yeti.swingPower,
      this.yeti.swingSpeed,
      this.yeti.momentum
    );
    const pos = getHeldPinguPosition(this.yeti);
    this.pingu.x = pos.x;
    this.pingu.y = pos.y;
    this.pingu.vx = launch.vx;
    this.pingu.vy = launch.vy;
    this.pingu.angularVelocity = launch.vx >= 0 ? -9 : 9;
    this.pingu.squashX = 0.82;
    this.pingu.squashY = 1.24;
    this.pingu.maxHeightY = 0;
    this.pingu.expression = launch.quality === 'WEAK' ? 'dizzy' : 'happy';

    this.yeti.throwFollowThrough = 1;
    this.yeti.expression = launch.quality === 'WEAK' ? 'focus' : 'cheer';
    this.yeti.releaseQuality = launch.quality;
    this.launchQuality = launch.quality;

    this.flightTrail = [{ x: this.pingu.x, y: this.pingu.y }];
    this.phase = GamePhase.FLYING;

    this.audio.playLaunch(launch.power, launch.quality);
    this.spawnBurst(this.pingu.x, this.pingu.y, 10, '#e8f9ff', 'snow', 220);

    if (launch.quality === 'PERFECT') {
      this.trauma = Math.min(1, this.trauma + 0.32);
      this.spawnFloatingText(this.pingu.x, this.pingu.y + 38, 'PERFECT!', 'SUPER LAUNCH', '#ffd33d', 1.25);
      this.spawnRing(this.pingu.x, this.pingu.y, 26, '#ffd33d');
    } else if (launch.quality === 'GREAT') {
      this.spawnFloatingText(this.pingu.x, this.pingu.y + 36, 'GREAT LAUNCH!', undefined, '#6cf2b7', 1.05);
    } else if (launch.quality === 'WEAK') {
      this.spawnFloatingText(this.pingu.x, this.pingu.y + 34, 'OOPS!', 'TRY TOP ARC', '#ff9b9b', 1.0);
    }

    this.syncBodyState();
    this.emitSnapshot(true);
  }

  private update(dt: number, now: number): void {
    // Always tick ambient animation time unless strictly paused or showing high score screenshot card
    if (this.paused || this.highScorePaused) {
      return;
    }
    this.time += dt;

    // Decay trauma shake and hitstop in real time
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 2.1);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateParticlesAndTexts(dt * 0.35);
      return;
    }

    // Yeti blink timer
    this.yeti.blinkTimer -= dt;
    if (this.yeti.blinkTimer <= -0.15) {
      this.yeti.blinkTimer = 2.6 + Math.random() * 2.4;
    }
    if (this.yeti.throwFollowThrough > 0) {
      this.yeti.throwFollowThrough = Math.max(0, this.yeti.throwFollowThrough - dt * 2.8);
    }

    updateSealTimers(this.seals, dt);

    if (this.phase === GamePhase.MENU || this.phase === GamePhase.READY) {
      // Gentle resting sway for Pingu in Yeti's left hand (clockwise throw setup)
      this.yeti.swingAngle = -Math.PI + 0.95 + Math.sin(this.time * 2.1) * 0.08;
      const held = getHeldPinguPosition(this.yeti);
      this.pingu.x = held.x;
      this.pingu.y = held.y;
      this.pingu.angle = Math.sin(this.time * 2.6) * 0.14;
      this.targetCameraY = this.getIdleCameraY();
    } else if (this.phase === GamePhase.SWINGING) {
      updateYetiSwing(this.yeti, dt);
      const held = getHeldPinguPosition(this.yeti);
      this.pingu.x = held.x;
      this.pingu.y = held.y;
      this.pingu.angle = this.yeti.swingAngle - Math.PI * 0.5;
      this.pingu.flapPhase += 14 * dt;

      if (this.yeti.swingPower >= 0.999 && !this.maxPowerChimed) {
        this.maxPowerChimed = true;
        this.audio.playMaxPowerCharge();
        this.spawnRing(WORLD.YETI_X, WORLD.YETI_PIVOT_Y, 46, '#ffd33d');
        this.spawnBurst(WORLD.YETI_X, WORLD.YETI_PIVOT_Y, 14, '#ffe066', 'spark', 280);
        this.trauma = Math.min(1, this.trauma + 0.14);
      }

      this.swingTrail.push({ x: held.x, y: held.y });
      if (this.swingTrail.length > 14) {
        this.swingTrail.shift();
      }

      this.swingWhooshCooldown -= dt;
      if (this.swingWhooshCooldown <= 0) {
        this.audio.playSwingWhoosh(this.yeti.swingPower);
        this.swingWhooshCooldown = clamp(0.46 - this.yeti.swingPower * 0.22, 0.2, 0.46);
        this.spawnBurst(held.x, held.y, this.yeti.swingPower >= 0.8 ? 3 : 2, this.yeti.swingPower >= 0.995 ? '#fff3a1' : '#f0fbff', 'snow', 85);
      }

      this.targetCameraY = this.getIdleCameraY();
      this.emitLiveMeters();
    } else if (this.resultsDelayTimer > 0) {
      // Short splash celebration beat before showing RESULTS / GAME OVER
      this.resultsDelayTimer -= dt;
      if (this.splashTimer > 0) {
        this.splashTimer = Math.max(0, this.splashTimer - dt);
      }
      this.targetCameraY = this.getIdleCameraY();
      if (this.resultsDelayTimer <= 0) {
        this.finalizeAttempt();
      }
    } else if (this.phase === GamePhase.FLYING || this.phase === GamePhase.FALLING) {
      this.prevPinguVy = this.pingu.vy;

      // Pre-generate seals ahead of high-speed launches before substepping
      const scale = this.renderer.getScale(this.width, this.height);
      const visibleTop = Math.max(this.cameraY, this.pingu.y) + this.height / (2 * scale);
      const lastSeal = this.seals[this.seals.length - 1];
      if (!lastSeal || lastSeal.y < visibleTop + 560) {
        this.seals = generateSealsDynamic(this.seals, visibleTop + 1250, {
          currentHeightY: this.pingu.y,
          vy: this.pingu.vy,
          vx: this.pingu.vx,
          lastSealHitY: this.lastSealHitY,
          lastSealHitSide: this.lastSealHitSide,
          bounceCount: this.attemptBounces,
          seed: this.seed + this.attemptNumber * 97,
        });
      }

      // Sub-step high-speed flight so blazing 100% power launches never tunnel past seals or walls
      const approxSpeed = Math.hypot(this.pingu.vx, this.pingu.vy);
      const subSteps = clamp(Math.ceil((approxSpeed * dt) / 22), 1, 6);
      const subDt = dt / subSteps;
      let splashed = false;

      for (let s = 0; s < subSteps; s++) {
        stepPinguPhysics(this.pingu, subDt);

        // Check seal collisions FIRST so seals right beside walls feel responsive
        const sealHit = resolveSealCollision(this.pingu, this.seals, this.combo);
        if (sealHit.hit && sealHit.seal) {
          this.combo = sealHit.newCombo;
          this.attemptBounces += 1;
          this.attemptBouncePoints += sealHit.pointsAwarded;
          this.lastSealHitY = sealHit.seal.y;
          this.lastSealHitSide = sealHit.seal.side;
          if (this.combo > this.attemptMaxCombo) {
            this.attemptMaxCombo = this.combo;
          }

          this.hitstopTimer = 0.042;
          this.trauma = Math.min(1, this.trauma + 0.44);
          this.audio.playSealBounce(this.combo);

          const label =
            this.combo > 1
              ? `+${sealHit.pointsAwarded} x${this.combo}!`
              : `+${sealHit.pointsAwarded} BOUNCE!`;
          const sub =
            sealHit.hitQuality === 'CROWN'
              ? this.combo >= 3
                ? 'SUPER CREST!'
                : 'TOP BOUNCE!'
              : sealHit.hitQuality === 'GRAZE'
                ? 'GRAZE!'
                : this.combo >= 3
                  ? 'ON FIRE!'
                  : undefined;
          const color =
            sealHit.hitQuality === 'GRAZE'
              ? '#bfe9ff'
              : this.combo >= 3
                ? '#ff9f43'
                : this.combo === 2
                  ? '#ffd33d'
                  : '#7ef9c8';
          this.spawnFloatingText(sealHit.seal.x, sealHit.seal.y + 42, label, sub, color, this.combo >= 2 ? 1.18 : 1.02);

          this.spawnRing(sealHit.seal.x, sealHit.seal.y, 28, '#ffffff');
          this.spawnBurst(sealHit.seal.x, sealHit.seal.y, 12, '#ffd33d', 'spark', 260);
          this.spawnBurst(sealHit.seal.x, sealHit.seal.y - 10, 8, '#f0fbff', 'snow', 180);

          this.phase = GamePhase.FLYING;
          this.syncBodyState();
          this.emitSnapshot(true);
        }

        // Wall bounce check
        const wallHit = resolveWallCollision(this.pingu);
        if (wallHit.hit) {
          this.audio.playWallThud();
          this.trauma = Math.min(1, this.trauma + 0.16);
          const wallX = wallHit.side === 'left' ? -WORLD.HALF_GAP + 6 : WORLD.HALF_GAP - 6;
          this.spawnBurst(wallX, this.pingu.y, 7, '#e8f9ff', 'snow', 150);
        }

        if (isWaterSplash(this.pingu) && this.pingu.vy < 0) {
          splashed = true;
          break;
        }
      }

      // Update wind loop based on speed
      const speed = Math.hypot(this.pingu.vx, this.pingu.vy);
      this.audio.updateWindLoop(speed, true);

      // Record trail
      this.trailTimer += dt;
      if (this.trailTimer >= 0.025) {
        this.trailTimer = 0;
        this.flightTrail.push({ x: this.pingu.x, y: this.pingu.y });
        if (this.flightTrail.length > 18) {
          this.flightTrail.shift();
        }
      }

      // Phase transition between rising & falling
      if (this.pingu.vy < -30 && this.phase === GamePhase.FLYING) {
        this.phase = GamePhase.FALLING;
        this.syncBodyState();
      } else if (this.pingu.vy >= 30 && this.phase === GamePhase.FALLING) {
        this.phase = GamePhase.FLYING;
        this.syncBodyState();
      }

      // Water splash check
      if (splashed) {
        this.triggerWaterSplash();
      } else {
        // Smooth vertical camera follow (tracks briskly on blazing 100% power launches)
        const lookAhead = this.pingu.vy > 0 ? 78 : -32;
        const minCam = this.getIdleCameraY();
        this.targetCameraY = Math.max(minCam, this.pingu.y + lookAhead);
      }

      // Throttled live HUD sync (~12Hz)
      this.emitLiveMeters();
      if (now - this.lastSnapshotEmit > 85) {
        this.emitSnapshot(false);
        this.lastSnapshotEmit = now;
      }

      // Smooth camera damping before checking high-score capture so Pingu sits cleanly in frame
      const followRate = this.pingu.vy > 1100 ? 12.5 : 7.5;
      const camLerpFast = 1 - Math.exp(-followRate * dt);
      this.cameraY += (this.targetCameraY - this.cameraY) * camLerpFast;
      this.updateParticlesAndTexts(dt);

      if (!splashed) {
        this.checkForNewHighScore();
      }
      return;
    }

    // Smooth camera damping (never jumps abruptly)
    const camLerp = 1 - Math.exp(-7.5 * dt);
    this.cameraY += (this.targetCameraY - this.cameraY) * camLerp;

    this.updateParticlesAndTexts(dt);
  }

  private checkForNewHighScore(): void {
    if (this.celebratedThisAttempt || this.highScorePaused || this.capturingCelebration) {
      return;
    }

    const currentHeight = unitsToMetres(this.pingu.y);
    const maxHeight = unitsToMetres(this.pingu.maxHeightY);
    const liveAttemptScore =
      maxHeight * RULES.HEIGHT_POINTS_PER_METRE + this.attemptBouncePoints;
    const liveTotalScore = this.sessionTotalScore + liveAttemptScore;

    const trigger = evaluateHighScoreTrigger({
      celebratedThisAttempt: this.celebratedThisAttempt,
      celebratedTotalScoreThisSession: this.celebratedTotalScoreThisSession,
      celebratedFirstApexThisSession: this.celebratedFirstApexThisSession,
      attemptStartBestHeight: this.attemptStartBestHeight,
      attemptStartBestAttemptScore: this.attemptStartBestAttemptScore,
      sessionStartBestTotal: this.sessionStartBestTotal,
      currentHeight,
      maxHeight,
      liveAttemptScore,
      liveTotalScore,
      prevVy: this.prevPinguVy,
      vy: this.pingu.vy,
    });

    if (!trigger.shouldTrigger || !trigger.reason) {
      return;
    }

    const reason: HighScoreReason = trigger.reason;

    this.celebratedThisAttempt = true;
    if (trigger.beatTotalScore) {
      this.celebratedTotalScoreThisSession = true;
    }
    if (trigger.firstRecordAtApex) {
      this.celebratedFirstApexThisSession = true;
    }

    // Immediately pause gameplay WITHOUT resetting Pingu, velocity, seals, bounces, score, or attempts
    this.highScorePaused = true;
    this.capturingCelebration = true;
    this.pointerHeld = false;
    this.spaceHeld = false;
    this.activePointerId = null;
    this.audio.stopWindLoop();

    // Ensure Pingu is positioned clearly inside the captured live viewport frame
    const scale = this.renderer.getScale(this.width, this.height);
    const halfVisH = this.height / (2 * scale);
    if (this.pingu.y > this.cameraY + halfVisH * 0.62 || this.pingu.y < this.cameraY - halfVisH * 0.62) {
      this.cameraY = Math.max(this.getIdleCameraY(), this.pingu.y);
      this.targetCameraY = this.cameraY;
    }

    // Render one razor-sharp unshaken frame right BEFORE mutating records so the
    // screenshot preserves the old BEST dashed line right beneath Pingu!
    this.renderCleanFrame();

    // Persist new personal record immediately so closing/sharing never loses it
    let recordsChanged = false;
    if (maxHeight > this.records.bestHeight) {
      this.records.bestHeight = maxHeight;
      this.isNewBestHeightSession = true;
      recordsChanged = true;
    }
    if (liveAttemptScore > this.records.bestAttemptScore) {
      this.records.bestAttemptScore = liveAttemptScore;
      recordsChanged = true;
    }
    if (liveTotalScore > this.records.bestTotalScore && this.sessionStartBestTotal > 0) {
      this.records.bestTotalScore = liveTotalScore;
      this.isNewBestTotal = true;
      recordsChanged = true;
    }
    if (recordsChanged) {
      saveRecords(this.records);
    }

    const pinguScreenX = this.width * 0.5 + this.pingu.x * scale;
    const pinguScreenY = this.height * 0.5 - (this.pingu.y - this.cameraY) * scale;
    const captureId = this.celebrationIdCounter++;

    this.audio.playNewRecord();
    this.syncBodyState();
    this.emitSnapshot(true);

    void captureHighScoreCard({
      id: captureId,
      sourceCanvas: this.canvas,
      viewportWidth: this.width,
      viewportHeight: this.height,
      scale,
      pinguScreenX,
      pinguScreenY,
      reason,
      heightMetres: Math.max(currentHeight, maxHeight),
      score: liveTotalScore,
      attemptScore: liveAttemptScore,
      attemptNumber: this.attemptNumber,
      totalAttempts: RULES.TOTAL_ATTEMPTS,
      bounces: this.attemptBounces,
      previousBestHeight: this.attemptStartBestHeight,
      previousBestScore: this.sessionStartBestTotal,
    })
      .then((celebration) => {
        if (!this.highScorePaused || captureId !== this.celebrationIdCounter - 1) {
          return;
        }
        this.highScoreCelebration = celebration;
        this.capturingCelebration = false;
        this.syncBodyState();
        this.emitSnapshot(true);
      })
      .catch(() => {
        // Never leave the player stuck if offscreen canvas capture fails
        this.capturingCelebration = false;
        this.highScorePaused = false;
        this.lastTimestamp = performance.now();
        this.syncBodyState();
        this.emitSnapshot(true);
      });
  }

  private triggerWaterSplash(): void {
    if (this.isSubmerged || this.resultsDelayTimer > 0) return;
    this.audio.stopWindLoop();
    this.audio.playWaterSplash();
    this.isSubmerged = true;
    this.splashTimer = 0.9;
    this.resultsDelayTimer = 0.72;
    this.trauma = Math.min(1, this.trauma + 0.56);
    this.pingu.expression = 'splash';
    this.pingu.y = WORLD.WATER_Y + 4;
    this.pingu.vx = 0;
    this.pingu.vy = 0;

    this.spawnBurst(this.pingu.x, WORLD.WATER_Y + 8, 22, '#e8f9ff', 'splash', 340);
    this.spawnBurst(this.pingu.x, WORLD.WATER_Y + 8, 12, '#62c4ef', 'splash', 280);
    this.spawnFloatingText(this.pingu.x, WORLD.WATER_Y + 72, 'SPLASH!', undefined, '#e8f9ff', 1.2);
  }

  private finalizeAttempt(): void {
    const summary = buildAttemptSummary({
      attemptNumber: this.attemptNumber,
      maxHeightY: this.pingu.maxHeightY,
      bounces: this.attemptBounces,
      bouncePoints: this.attemptBouncePoints,
      maxCombo: this.attemptMaxCombo,
      previousBestHeight: this.attemptStartBestHeight,
    });

    this.lastAttempt = summary;
    this.sessionTotalScore += summary.score;
    this.sessionTotalBounces += summary.bounces;
    if (summary.heightMetres > this.highestHeightThisSession) {
      this.highestHeightThisSession = summary.heightMetres;
    }

    let recordsChanged = false;
    if (summary.heightMetres > this.records.bestHeight) {
      this.records.bestHeight = summary.heightMetres;
      this.isNewBestHeightSession = true;
      recordsChanged = true;
    } else if (summary.isNewBestHeight) {
      this.isNewBestHeightSession = true;
    }
    if (summary.score > this.records.bestAttemptScore) {
      this.records.bestAttemptScore = summary.score;
      recordsChanged = true;
    }

    if (this.attemptNumber >= RULES.TOTAL_ATTEMPTS) {
      if (this.sessionTotalScore > this.sessionStartBestTotal) {
        this.isNewBestTotal = true;
      }
      if (this.sessionTotalScore > this.records.bestTotalScore) {
        this.records.bestTotalScore = this.sessionTotalScore;
        recordsChanged = true;
      }
      this.phase = GamePhase.GAME_OVER;
      this.audio.playFanfare(this.isNewBestTotal || this.isNewBestHeightSession);
    } else {
      this.phase = GamePhase.RESULTS;
      this.audio.playFanfare(summary.isNewBestHeight);
    }

    if (recordsChanged) {
      saveRecords(this.records);
    }

    this.syncBodyState();
    this.emitSnapshot(true);
    this.emitLiveMeters();
  }

  private updateParticlesAndTexts(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy -= PHYSICS.GRAVITY * p.gravityScale * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.max(0, 1 - dt * 1.8);
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    kind: Particle['kind'],
    speed: number
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;

      const angle =
        kind === 'splash'
          ? Math.PI * 0.15 + Math.random() * Math.PI * 0.7
          : Math.random() * Math.PI * 2;
      const mag = speed * (0.4 + Math.random() * 0.75);

      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * mag;
      p.vy = Math.sin(angle) * mag + (kind === 'splash' ? 120 : 0);
      p.size = kind === 'splash' ? 4 + Math.random() * 5 : 3.5 + Math.random() * 4;
      p.maxLife = kind === 'splash' ? 0.55 + Math.random() * 0.3 : 0.38 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.color = color;
      p.gravityScale = kind === 'spark' ? 0.18 : kind === 'splash' ? 0.92 : 0.28;
      p.kind = kind;
    }
  }

  private spawnRing(x: number, y: number, size: number, color: string): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.size = size;
    p.maxLife = 0.34;
    p.life = p.maxLife;
    p.color = color;
    p.gravityScale = 0;
    p.kind = 'ring';
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    subtext: string | undefined,
    color: string,
    scale: number
  ): void {
    this.floatingTexts.push({
      id: this.nextTextId++,
      x: clamp(x, -WORLD.HALF_GAP + 76, WORLD.HALF_GAP - 76),
      y,
      vy: 82,
      text,
      subtext,
      color,
      life: 1.05,
      maxLife: 1.05,
      scale,
    });
  }

  private renderCleanFrame(): void {
    this.renderer.render(this.ctx, this.width, this.height, {
      phase: this.phase,
      time: this.time,
      cameraY: this.cameraY,
      shakeX: 0,
      shakeY: 0,
      yeti: this.yeti,
      pingu: this.pingu,
      seals: this.seals,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      bestHeightMetres: this.records.bestHeight,
      swingTrail: this.swingTrail,
      flightTrail: this.flightTrail,
      splashTimer: this.splashTimer,
      isSubmerged: this.isSubmerged,
    });
  }

  private render(): void {
    const shakeMag = this.highScorePaused ? 0 : this.trauma * this.trauma * 12;
    const shakeX = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;

    this.renderer.render(this.ctx, this.width, this.height, {
      phase: this.phase,
      time: this.time,
      cameraY: this.cameraY,
      shakeX,
      shakeY,
      yeti: this.yeti,
      pingu: this.pingu,
      seals: this.seals,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      bestHeightMetres: this.records.bestHeight,
      swingTrail: this.swingTrail,
      flightTrail: this.flightTrail,
      splashTimer: this.splashTimer,
      isSubmerged: this.isSubmerged,
    });
  }

  private emitLiveMeters(): void {
    const inFlight =
      (this.phase === GamePhase.FLYING || this.phase === GamePhase.FALLING) &&
      !this.isSubmerged;
    const upwardAlign = -Math.cos(this.yeti.swingAngle);
    this.callbacks.onLiveMeters({
      power: this.phase === GamePhase.SWINGING ? this.yeti.swingPower : 0,
      swinging: this.phase === GamePhase.SWINGING,
      heightMetres: inFlight ? unitsToMetres(this.pingu.y) : 0,
      bestHeightMetres: this.records.bestHeight,
      upwardAlign,
      atMaxPower: this.phase === GamePhase.SWINGING && this.yeti.swingPower >= 0.995,
      inIdealWindow: this.phase === GamePhase.SWINGING && upwardAlign >= 0.89,
    });
  }

  private emitSnapshot(force: boolean): void {
    const inFlight = this.phase === GamePhase.FLYING || this.phase === GamePhase.FALLING;
    const maxHeightThisAttempt = inFlight || this.phase === GamePhase.RESULTS || this.phase === GamePhase.GAME_OVER
      ? unitsToMetres(this.pingu.maxHeightY)
      : 0;
    const liveAttemptScore =
      maxHeightThisAttempt * RULES.HEIGHT_POINTS_PER_METRE + this.attemptBouncePoints;

    if (force) {
      this.lastSnapshotEmit = performance.now();
    }

    this.callbacks.onSnapshot({
      phase: this.phase,
      paused: this.paused,
      soundEnabled: this.audio.isEnabled(),
      attemptNumber: this.attemptNumber,
      totalAttempts: RULES.TOTAL_ATTEMPTS,
      currentHeight: inFlight ? unitsToMetres(this.pingu.y) : 0,
      maxHeightThisAttempt,
      attemptScore:
        this.phase === GamePhase.RESULTS || this.phase === GamePhase.GAME_OVER
          ? this.lastAttempt?.score ?? liveAttemptScore
          : liveAttemptScore,
      sessionTotalScore:
        this.phase === GamePhase.RESULTS || this.phase === GamePhase.GAME_OVER
          ? this.sessionTotalScore
          : this.sessionTotalScore + liveAttemptScore,
      attemptBounces: this.attemptBounces,
      sessionTotalBounces: this.sessionTotalBounces,
      combo: this.combo,
      highestHeightThisSession: Math.max(this.highestHeightThisSession, maxHeightThisAttempt),
      records: { ...this.records },
      lastAttempt: this.lastAttempt,
      launchQuality: this.launchQuality,
      difficulty: getDifficultyTier(inFlight ? unitsToMetres(this.pingu.y) : 0),
      isNewBestTotal: this.isNewBestTotal,
      isNewBestHeightSession: this.isNewBestHeightSession,
      highScoreCelebration: this.highScoreCelebration,
    });
  }

  private syncBodyState(): void {
    if (typeof document === 'undefined') return;
    document.body.dataset.phase = this.phase;
    if (this.highScorePaused) {
      document.body.dataset.state = 'highscore';
    } else if (this.paused) {
      document.body.dataset.state = 'paused';
    } else if (this.phase === GamePhase.MENU) {
      document.body.dataset.state = 'title';
    } else if (this.phase === GamePhase.GAME_OVER) {
      document.body.dataset.state = 'gameover';
    } else if (this.phase === GamePhase.RESULTS) {
      document.body.dataset.state = 'results';
    } else {
      document.body.dataset.state = 'playing';
    }
  }

  private blurActiveElement(): void {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  private handleResize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(200, Math.round(rect.width || window.innerWidth));
    const cssH = Math.max(200, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = cssW;
    this.height = cssH;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (
      this.phase === GamePhase.MENU ||
      this.phase === GamePhase.READY ||
      this.phase === GamePhase.SWINGING
    ) {
      this.cameraY = this.getIdleCameraY();
      this.targetCameraY = this.cameraY;
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    // Only respond to primary mouse button or touch/pen
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.paused || this.highScorePaused || this.phase !== GamePhase.READY) return;
    e.preventDefault();
    this.pointerHeld = true;
    this.activePointerId = e.pointerId;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer
    }
    this.beginSwing();
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerHeld) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    try {
      if (this.canvas.hasPointerCapture?.(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    this.pointerHeld = false;
    this.activePointerId = null;
    if (this.phase === GamePhase.SWINGING && !this.spaceHeld) {
      this.releaseLaunch();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) return;

    if (e.code === 'KeyM') {
      this.toggleSound();
      return;
    }

    if (this.highScorePaused || this.capturingCelebration) {
      return;
    }

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (
        this.phase !== GamePhase.MENU &&
        this.phase !== GamePhase.RESULTS &&
        this.phase !== GamePhase.GAME_OVER
      ) {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (e.code === 'Space' || e.code === 'Enter') {
      if (this.phase === GamePhase.MENU) {
        e.preventDefault();
        this.startNewSession(true);
      } else if (this.phase === GamePhase.READY && e.code === 'Space') {
        e.preventDefault();
        this.spaceHeld = true;
        this.beginSwing();
      }
      // Note: On RESULTS and GAME_OVER, the player must explicitly click TRY AGAIN / PLAY AGAIN (never auto-restart on stray Space/Enter)
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space' && this.spaceHeld) {
      this.spaceHeld = false;
      if (this.phase === GamePhase.SWINGING && !this.pointerHeld) {
        this.releaseLaunch();
      }
    }
  };

  private handleWindowBlur = (): void => {
    this.pointerHeld = false;
    this.spaceHeld = false;
    this.activePointerId = null;
    if (this.phase === GamePhase.SWINGING && !this.paused && !this.highScorePaused) {
      this.phase = GamePhase.READY;
      this.yeti.swingPower = 0;
      this.yeti.momentum = 0;
      this.yeti.totalRotatedRad = 0;
      this.yeti.rotations = 0;
      this.yeti.swingSpeed = PHYSICS.SWING_BASE_SPEED;
      this.swingTrail = [];
      this.maxPowerChimed = false;
      this.syncBodyState();
      this.emitSnapshot(true);
      this.emitLiveMeters();
    }
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.handleWindowBlur();
    }
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('resize', this.handleResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.canvas);
    }
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }
}
