export enum GamePhase {
  MENU = 'MENU',
  READY = 'READY',
  SWINGING = 'SWINGING',
  FLYING = 'FLYING',
  FALLING = 'FALLING',
  RESULTS = 'RESULTS',
  GAME_OVER = 'GAME_OVER',
}

export enum SealVariant {
  SPOT = 'SPOT',
  SCARF = 'SCARF',
  WHISKER = 'WHISKER',
}

export type WallSide = 'left' | 'right';

export type LaunchQuality = 'PERFECT' | 'GREAT' | 'GOOD' | 'WEAK';

export type HighScoreReason = 'HEIGHT' | 'SCORE' | 'BOTH';

export interface HighScoreCelebration {
  id: number;
  reason: HighScoreReason;
  heightMetres: number;
  score: number;
  attemptScore: number;
  attemptNumber: number;
  totalAttempts: number;
  bounces: number;
  previousBestHeight: number;
  previousBestScore: number;
  screenshotDataUrl: string;
  screenshotBlob: Blob | null;
  filename: string;
  shareMessage: string;
}

export enum DifficultyTier {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  VERY_HIGH = 'VERY HIGH',
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface PinguState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVelocity: number;
  squashX: number;
  squashY: number;
  expression: 'happy' | 'excited' | 'dizzy' | 'splash';
  maxHeightY: number;
  flapPhase: number;
  hitFlash: number;
}

export interface YetiState {
  swingAngle: number; // radians, 0 = right (3 o'clock), positive = CCW
  swingTime: number;
  swingSpeed: number; // rad/s angular velocity
  swingPower: number; // 0..1 hard-capped throwing power
  momentum: number; // 0..1 accumulated from circular rotations
  totalRotatedRad: number; // total radians rotated during current windup
  rotations: number; // completed full rotations
  throwFollowThrough: number; // decays from 1 to 0 after launch
  blinkTimer: number;
  expression: 'idle' | 'focus' | 'effort' | 'cheer';
  releaseQuality: LaunchQuality | null;
}

export interface Seal {
  id: number;
  side: WallSide;
  x: number;
  y: number;
  ledgeY: number;
  radius: number;
  variant: SealVariant;
  bounceTimer: number; // >0 plays squash/cheer animation
  hitCooldown: number; // prevents repeated collision triggering
  idleOffset: number;
  blinkTimer: number;
  hitCount: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravityScale: number;
  kind: 'snow' | 'spark' | 'splash' | 'feather' | 'ring';
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface AttemptSummary {
  attemptNumber: number;
  heightMetres: number;
  heightPoints: number;
  bouncePoints: number;
  bounces: number;
  maxCombo: number;
  score: number;
  isNewBestHeight: boolean;
}

export interface GameRecords {
  bestHeight: number;
  bestTotalScore: number;
  bestAttemptScore: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  paused: boolean;
  soundEnabled: boolean;
  attemptNumber: number;
  totalAttempts: number;
  currentHeight: number;
  maxHeightThisAttempt: number;
  attemptScore: number;
  sessionTotalScore: number;
  attemptBounces: number;
  sessionTotalBounces: number;
  combo: number;
  highestHeightThisSession: number;
  records: GameRecords;
  lastAttempt: AttemptSummary | null;
  launchQuality: LaunchQuality | null;
  difficulty: DifficultyTier;
  isNewBestTotal: boolean;
  isNewBestHeightSession: boolean;
  highScoreCelebration: HighScoreCelebration | null;
}
