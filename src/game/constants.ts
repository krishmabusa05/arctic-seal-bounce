export const WORLD = {
  /** Half-width of the vertical canyon gap between left and right ice walls */
  HALF_GAP: 210,
  /** Full canyon gap width */
  GAP_WIDTH: 420,
  /** World units per displayed metre */
  UNITS_PER_METRE: 14,
  /** Water surface Y coordinate (positive Y goes UP) */
  WATER_Y: 0,
  /** Yeti shoulder pivot in world coordinates */
  YETI_X: 0,
  YETI_PIVOT_Y: 108,
  YETI_ARM_LENGTH: 62,
  /** Floating platform top surface */
  PLATFORM_Y: 22,
  /** Pingu collision radius */
  PINGU_RADIUS: 18,
  /** Default seal collision radius */
  SEAL_RADIUS: 36,
  /** How far inward from the wall a seal sits */
  SEAL_INSET: 44,
} as const;

export const PHYSICS = {
  /** Maximum simulation delta step (seconds) to avoid tunneling */
  MAX_DT: 0.05,
  /** Downward gravity acceleration (world units / s^2) */
  GRAVITY: 790,
  /** Gentle horizontal air drag per second */
  AIR_DRAG_X: 0.1,
  /** Gentle vertical air drag per second */
  AIR_DRAG_Y: 0.045,
  /** Maximum horizontal velocity */
  MAX_VX: 680,
  /** Maximum upward velocity (raised for the rebalanced 20%-100% power scale) */
  MAX_VY: 2050,
  /** Maximum downward terminal velocity */
  MAX_FALL_VY: -1020,
  /** Yeti swing initial angular speed (rad/s) — readable start */
  SWING_BASE_SPEED: 3.1,
  /** Yeti swing peak angular speed (rad/s) at 100% momentum (~100ms golden arc window) */
  SWING_MAX_SPEED: 9.2,
  /** Radians of rotation needed to reach 100% power (~2.8 full spins, ~3.1s hold) */
  SWING_FULL_MOMENTUM_RAD: Math.PI * 5.6,
  /** Launch speed bounds driven by actual swing power, momentum & angular velocity */
  MIN_LAUNCH_SPEED: 240,
  /** Previous 100% maximum launch speed — now corresponds to 20% on the new scale */
  OLD_MAX_LAUNCH_SPEED: 970,
  MAX_LAUNCH_SPEED: 1940,
  /**
   * Calibrated power-to-launch-speed curve (strictly monotonic):
   * 0% = no swing, 20% = old max (970), 40% = strong, 60% = very strong,
   * 80% = excellent, 100% = maximum powerful launch.
   */
  LAUNCH_POWER_CURVE: [
    [0.0, 240],
    [0.2, 970],
    [0.4, 1240],
    [0.6, 1490],
    [0.8, 1720],
    [1.0, 1940],
  ] as ReadonlyArray<readonly [number, number]>,
  /** Bounce restitution off bare ice walls */
  WALL_BOUNCE_X: 0.84,
  /** Baseline seal bounce vy scaled by hit position, downward impact force, and altitude */
  SEAL_BASE_BOUNCE_VY: 585,
  /** Maximum upward vy after a high-velocity downward slam onto a seal */
  SEAL_MAX_BOUNCE_VY: 1480,
  /** Minimum horizontal kick away from wall after hitting a seal */
  SEAL_BOUNCE_VX_MIN: 185,
  /** Maximum horizontal kick away from wall after hitting a seal */
  SEAL_BOUNCE_VX_MAX: 295,
  /** Cooldown before the same seal can trigger again (seconds) */
  SEAL_HIT_COOLDOWN: 0.45,
  /** Seal squash/cheer animation duration (seconds) */
  SEAL_BOUNCE_ANIM: 0.55,
} as const;

export const RULES = {
  TOTAL_ATTEMPTS: 5,
  HEIGHT_POINTS_PER_METRE: 10,
  SEAL_BASE_POINTS: 100,
  SEAL_COMBO_STEP: 50,
  SEAL_COMBO_CAP: 400,
  MAX_PARTICLES: 180,
  /** Minimum flight apex before a brand-new profile (0m record) triggers its first celebration card */
  HIGH_SCORE_MIN_FIRST_HEIGHT_M: 12,
  STORAGE_KEY: 'arctic-seal-bounce-records-v1',
  SOUND_KEY: 'arctic-seal-bounce-sound-v1',
} as const;
