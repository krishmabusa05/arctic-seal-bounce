import { PHYSICS, RULES, WORLD } from './constants';
import {
  AttemptSummary,
  DifficultyTier,
  GameRecords,
  LaunchQuality,
  PinguState,
  Seal,
  SealVariant,
  WallSide,
  YetiState,
} from './types';

export interface WallBounceResult {
  hit: boolean;
  side: WallSide | null;
}

export interface SealBounceResult {
  hit: boolean;
  seal: Seal | null;
  pointsAwarded: number;
  newCombo: number;
  impactSpeed: number;
  hitQuality: 'CROWN' | 'SOLID' | 'GRAZE';
}

export interface LaunchVector {
  vx: number;
  vy: number;
  speed: number;
  power: number;
  quality: LaunchQuality;
}

export interface SealGenerationContext {
  /** Pingu's current world Y position */
  currentHeightY: number;
  /** Pingu's current vertical velocity */
  vy: number;
  /** Pingu's current horizontal velocity */
  vx: number;
  /** Height where the previous seal collision occurred (null if none yet) */
  lastSealHitY: number | null;
  /** Side of the previous seal collision (null if none yet) */
  lastSealHitSide: WallSide | null;
  /** Total bounces so far in this attempt */
  bounceCount: number;
  /** Per-attempt seed so every attempt creates a unique layout */
  seed: number;
}

/** Deterministic PRNG helper for reproducible tests and varied procedural layouts */
export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeAngle(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function unitsToMetres(worldY: number): number {
  return Math.max(0, Math.floor(worldY / WORLD.UNITS_PER_METRE));
}

export function getDifficultyTier(heightMetres: number): DifficultyTier {
  if (heightMetres < 35) return DifficultyTier.LOW;
  if (heightMetres < 75) return DifficultyTier.MEDIUM;
  if (heightMetres < 125) return DifficultyTier.HIGH;
  return DifficultyTier.VERY_HIGH;
}

export function createInitialYeti(): YetiState {
  return {
    swingAngle: -Math.PI + 0.95, // relaxed hold angled slightly forward-down on left (clockwise throw)
    swingTime: 0,
    swingSpeed: PHYSICS.SWING_BASE_SPEED,
    swingPower: 0,
    momentum: 0,
    totalRotatedRad: 0,
    rotations: 0,
    throwFollowThrough: 0,
    blinkTimer: 2.2,
    expression: 'idle',
    releaseQuality: null,
  };
}

export function getHeldPinguPosition(yeti: YetiState): { x: number; y: number } {
  return {
    x: WORLD.YETI_X + Math.cos(yeti.swingAngle) * WORLD.YETI_ARM_LENGTH,
    y: WORLD.YETI_PIVOT_Y + Math.sin(yeti.swingAngle) * WORLD.YETI_ARM_LENGTH,
  };
}

export function createInitialPingu(yeti: YetiState): PinguState {
  const pos = getHeldPinguPosition(yeti);
  return {
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVelocity: 0,
    squashX: 1,
    squashY: 1,
    expression: 'happy',
    maxHeightY: 0,
    flapPhase: 0,
    hitFlash: 0,
  };
}

/**
 * Interpolates the calibrated launch-speed curve so the percentages on the
 * power meter represent genuine physical launch force:
 * 0% = minimal drop, 20% = old 100% max (970), 40% = strong (1240),
 * 60% = very strong (1490), 80% = excellent (1720), 100% = max (1940).
 */
export function getLaunchSpeedForPower(power: number): number {
  const p = clamp(power, 0, 1);
  const curve = PHYSICS.LAUNCH_POWER_CURVE;
  if (p <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [p0, v0] = curve[i - 1];
    const [p1, v1] = curve[i];
    if (p <= p1) {
      const t = (p - p0) / Math.max(0.0001, p1 - p0);
      return v0 + (v1 - v0) * t;
    }
  }
  return curve[curve.length - 1][1];
}

export type PowerTierLabel =
  | 'CHARGING'
  | 'CLASSIC'
  | 'STRONG'
  | 'VERY STRONG'
  | 'EXCELLENT'
  | 'MAX POWER!';

export function getPowerTierLabel(power: number): PowerTierLabel {
  if (power >= 0.995) return 'MAX POWER!';
  if (power >= 0.8) return 'EXCELLENT';
  if (power >= 0.6) return 'VERY STRONG';
  if (power >= 0.4) return 'STRONG';
  if (power >= 0.2) return 'CLASSIC';
  return 'CHARGING';
}

/**
 * Advances the Yeti's manual circular swinging windup.
 * Momentum and throwing power accumulate strictly from actual radians rotated,
 * hard-capped at 1.0 (never infinite accumulation, never auto-launches).
 * ~0.96s reaches 20% (previous 100% max); ~3.1s (~2.8 spins) reaches 100% MAX.
 */
export function updateYetiSwing(yeti: YetiState, dt: number): void {
  const safeDt = clamp(dt, 0, PHYSICS.MAX_DT);
  yeti.swingTime += safeDt;

  // Angular velocity increases with accumulated momentum (slow windup -> energetic peak spin)
  const momentumRatio = clamp(yeti.momentum, 0, 1);
  yeti.swingSpeed =
    PHYSICS.SWING_BASE_SPEED +
    (PHYSICS.SWING_MAX_SPEED - PHYSICS.SWING_BASE_SPEED) * momentumRatio;

  const deltaAngle = yeti.swingSpeed * safeDt;
  yeti.totalRotatedRad += deltaAngle;
  yeti.rotations = Math.floor(yeti.totalRotatedRad / (Math.PI * 2));

  // Clockwise swing (reversed): tangent points straight UP at angle = ±PI (9 o'clock, left side)
  yeti.swingAngle = normalizeAngle(yeti.swingAngle - deltaAngle);

  // Momentum & displayed power match the real accumulated rotational work 1:1 (0..1)
  const rawMomentum = clamp(yeti.totalRotatedRad / PHYSICS.SWING_FULL_MOMENTUM_RAD, 0, 1);
  yeti.momentum = rawMomentum;
  yeti.swingPower = rawMomentum;

  yeti.expression = yeti.swingPower >= 0.7 ? 'effort' : 'focus';
}

/**
 * Calculates deterministic launch velocity directly from the Yeti's actual
 * swinging physics: angular velocity, arm direction tangent, release timing,
 * accumulated momentum, and calibrated throwing power. Zero randomness.
 */
export function calculateLaunchVelocity(
  swingAngle: number,
  swingPower: number,
  swingSpeed: number = PHYSICS.SWING_BASE_SPEED,
  momentum: number = swingPower
): LaunchVector {
  const a = normalizeAngle(swingAngle);
  const power = clamp(swingPower, 0, 1);
  const mom = clamp(momentum, 0, 1);

  // Normalized angular velocity factor (0 = slow initial spin, 1 = peak spin)
  const speedNorm = clamp(
    (swingSpeed - PHYSICS.SWING_BASE_SPEED) /
      Math.max(0.01, PHYSICS.SWING_MAX_SPEED - PHYSICS.SWING_BASE_SPEED),
    0,
    1
  );

  // Momentum and angular velocity meaningfully drive real launch force alongside power
  const effectiveEffort = clamp(power * 0.52 + mom * 0.3 + speedNorm * 0.18, 0, 1);
  const baseSpeed = getLaunchSpeedForPower(effectiveEffort);

  // CW tangent direction of the reversed circular arm motion at release angle `a`
  const tangentX = Math.sin(a);
  const tangentY = -Math.cos(a); // +1 straight up (9 o'clock), 0 horizontal, -1 straight down

  let vx: number;
  let vy: number;
  let quality: LaunchQuality;

  if (tangentY >= 0.89) {
    // Ideal golden upward launch window!
    quality = effectiveEffort >= 0.72 ? 'PERFECT' : effectiveEffort >= 0.38 ? 'GREAT' : 'GOOD';
    const lateral = clamp(tangentX * 0.68, -0.34, 0.34);
    // Clean slight horizontal drift toward the wall matching release side
    const dirX = Math.abs(lateral) < 0.09 ? (a < 0 ? 0.17 : -0.17) : lateral;
    const dirY = Math.sqrt(Math.max(0.15, 1 - dirX * dirX));
    // Keep horizontal drift balanced even at blazing 100% power so launches remain controllable
    vx = clamp(dirX * baseSpeed * 0.9, -PHYSICS.MAX_VX, PHYSICS.MAX_VX);
    vy = dirY * baseSpeed * 1.03;
  } else if (tangentY >= 0.5) {
    // Solid angled upward launch
    quality = effectiveEffort >= 0.55 ? 'GREAT' : 'GOOD';
    const speed = baseSpeed * (0.86 + 0.1 * tangentY);
    vx = clamp(tangentX * speed * 0.82, -PHYSICS.MAX_VX, PHYSICS.MAX_VX);
    vy = tangentY * speed * 1.02;
  } else if (tangentY >= 0.08) {
    // Steep sideways / shallow upward arc
    quality = 'GOOD';
    const speed = baseSpeed * 0.78;
    vx = clamp(tangentX * speed * 0.88, -PHYSICS.MAX_VX, PHYSICS.MAX_VX);
    vy = Math.max(tangentY, 0.22) * speed * 0.9;
  } else {
    // Poorly timed downward / back-half release: weak flop!
    quality = 'WEAK';
    const weakSpeed = Math.min(baseSpeed * 0.36, 340);
    vx = Math.sign(tangentX || 1) * Math.max(Math.abs(tangentX), 0.52) * weakSpeed;
    // Small physical skip/deflection upward only from ground/hand clearance
    vy = clamp((tangentY + 1.0) * 195 + effectiveEffort * 65, 95, 290);
  }

  vx = clamp(vx, -PHYSICS.MAX_VX, PHYSICS.MAX_VX);
  vy = clamp(vy, -PHYSICS.MAX_VY, PHYSICS.MAX_VY);

  return {
    vx,
    vy,
    speed: Math.hypot(vx, vy),
    power: effectiveEffort,
    quality,
  };
}

/**
 * Integrates Pingu's flight physics for one clamped frame step.
 */
export function stepPinguPhysics(pingu: PinguState, dt: number): void {
  const safeDt = clamp(dt, 0, PHYSICS.MAX_DT);

  // Gravity & gentle air resistance
  pingu.vy -= PHYSICS.GRAVITY * safeDt;
  const dragX = Math.max(0, 1 - PHYSICS.AIR_DRAG_X * safeDt);
  const dragY = Math.max(0, 1 - PHYSICS.AIR_DRAG_Y * safeDt);
  pingu.vx *= dragX;
  pingu.vy *= dragY;

  // Clamp velocity limits
  pingu.vx = clamp(pingu.vx, -PHYSICS.MAX_VX, PHYSICS.MAX_VX);
  pingu.vy = clamp(pingu.vy, PHYSICS.MAX_FALL_VY, PHYSICS.MAX_VY);

  // Position integration
  pingu.x += pingu.vx * safeDt;
  pingu.y += pingu.vy * safeDt;

  // Natural flight spin & flap animation
  pingu.angle += pingu.angularVelocity * safeDt;
  pingu.flapPhase += (pingu.vy > 0 ? 15 : 8) * safeDt;

  // Recover squash-and-stretch smoothly back toward (1, 1)
  const recover = Math.min(1, safeDt * 12);
  pingu.squashX += (1 - pingu.squashX) * recover;
  pingu.squashY += (1 - pingu.squashY) * recover;
  if (pingu.hitFlash > 0) {
    pingu.hitFlash = Math.max(0, pingu.hitFlash - safeDt);
  }

  // Update max height reached
  if (pingu.y > pingu.maxHeightY) {
    pingu.maxHeightY = pingu.y;
  }

  // Update expression based on vertical velocity
  if (pingu.hitFlash > 0) {
    pingu.expression = 'excited';
  } else if (pingu.vy > 180) {
    pingu.expression = 'happy';
  } else if (pingu.vy < -280) {
    pingu.expression = 'dizzy';
  }
}

/**
 * Resolves collisions with the left and right vertical ice walls.
 */
export function resolveWallCollision(pingu: PinguState): WallBounceResult {
  const minX = -WORLD.HALF_GAP + WORLD.PINGU_RADIUS;
  const maxX = WORLD.HALF_GAP - WORLD.PINGU_RADIUS;

  if (pingu.x <= minX) {
    pingu.x = minX;
    if (pingu.vx < 0) {
      pingu.vx = Math.abs(pingu.vx) * PHYSICS.WALL_BOUNCE_X;
      if (pingu.vx < 85) pingu.vx = 85;
      pingu.angularVelocity = clamp(-pingu.vy * 0.012, -11, 11);
      pingu.squashX = 0.72;
      pingu.squashY = 1.28;
      return { hit: true, side: 'left' };
    }
  } else if (pingu.x >= maxX) {
    pingu.x = maxX;
    if (pingu.vx > 0) {
      pingu.vx = -Math.abs(pingu.vx) * PHYSICS.WALL_BOUNCE_X;
      if (pingu.vx > -85) pingu.vx = -85;
      pingu.angularVelocity = clamp(pingu.vy * 0.012, -11, 11);
      pingu.squashX = 0.72;
      pingu.squashY = 1.28;
      return { hit: true, side: 'right' };
    }
  }

  return { hit: false, side: null };
}

export function calculateBouncePoints(newCombo: number): number {
  const bonus = Math.max(0, newCombo - 1) * RULES.SEAL_COMBO_STEP;
  return Math.min(RULES.SEAL_BASE_POINTS + bonus, RULES.SEAL_COMBO_CAP);
}

/**
 * Checks and resolves seal collisions with physics-based impulse scaling,
 * altitude-aware boost decay (no effortless infinite bounce chain),
 * and cooldown to prevent repeated triggering while overlapping.
 */
export function resolveSealCollision(
  pingu: PinguState,
  seals: Seal[],
  currentCombo: number
): SealBounceResult {
  for (const seal of seals) {
    if (seal.hitCooldown > 0) continue;

    const dx = pingu.x - seal.x;
    const dy = pingu.y - seal.y;
    const effectiveRadius = seal.radius + WORLD.PINGU_RADIUS;
    const distSq = dx * dx + dy * dy;

    if (distSq <= effectiveRadius * effectiveRadius) {
      const impactSpeed = Math.hypot(pingu.vx, pingu.vy);
      // Incoming downward fall velocity drives elastic rebound force:
      // heavier/faster drops from higher up bounce back proportionally harder.
      const downwardImpact = Math.max(0, -pingu.vy);

      // Push Pingu clearly out of overlap along collision normal
      const dist = Math.sqrt(distSq) || 1;
      const nx = dx / dist;
      const ny = dy / dist;
      const pushOut = effectiveRadius - dist + 2.5;
      pingu.x += nx * pushOut;
      pingu.y += ny * pushOut;

      // Height ratio on seal: 1.0 = hitting squarely on top crown, 0.0 = underside edge
      const heightRatio = clamp((dy + effectiveRadius) / (effectiveRadius * 2), 0, 1);
      const hitQuality: SealBounceResult['hitQuality'] =
        heightRatio >= 0.62 ? 'CROWN' : heightRatio >= 0.32 ? 'SOLID' : 'GRAZE';

      // Gradual altitude challenge: very high seals require cleaner speed & top hits
      const altitudeMetres = unitsToMetres(seal.y);
      const fatigue = clamp(altitudeMetres / 170, 0, 0.42);
      const altitudePenalty = fatigue * 175;

      const awayDir = seal.side === 'left' ? 1 : -1;
      let upwardImpulse: number;
      let kickX: number;

      if (hitQuality === 'CROWN') {
        upwardImpulse =
          PHYSICS.SEAL_BASE_BOUNCE_VY +
          85 +
          downwardImpact * 0.72 +
          clamp(impactSpeed * 0.08, 0, 120) -
          altitudePenalty;
        kickX =
          PHYSICS.SEAL_BOUNCE_VX_MIN +
          20 +
          (1 - clamp(Math.abs(heightRatio - 0.76) * 1.6, 0, 1)) * 75;
      } else if (hitQuality === 'SOLID') {
        upwardImpulse =
          PHYSICS.SEAL_BASE_BOUNCE_VY +
          20 +
          downwardImpact * 0.58 +
          clamp(impactSpeed * 0.07, 0, 95) -
          altitudePenalty;
        kickX =
          PHYSICS.SEAL_BOUNCE_VX_MIN +
          35 +
          clamp(impactSpeed * 0.1, 0, 70);
      } else {
        // Glancing underside/side hit transfers less vertical rebound force
        upwardImpulse =
          PHYSICS.SEAL_BASE_BOUNCE_VY * 0.72 +
          downwardImpact * 0.36 +
          clamp(impactSpeed * 0.05, 0, 65) -
          altitudePenalty * 0.45;
        kickX = PHYSICS.SEAL_BOUNCE_VX_MAX - 15;
      }

      // Progressive tired-seal decay when bouncing on the exact same seal repeatedly
      // (eliminates infinite low-altitude ping-pong while keeping fresh seals super bouncy!)
      if (seal.hitCount > 0) {
        const repeatDecay = Math.pow(0.7, Math.min(seal.hitCount, 4));
        upwardImpulse *= repeatDecay;
      }

      const minBounceVy = seal.hitCount > 0 ? 220 : 390;
      pingu.vy = clamp(upwardImpulse, minBounceVy, PHYSICS.SEAL_MAX_BOUNCE_VY);
      pingu.vx = awayDir * clamp(kickX, PHYSICS.SEAL_BOUNCE_VX_MIN, PHYSICS.SEAL_BOUNCE_VX_MAX);

      // Visual juice derived from bounce direction & actual impact strength
      const slamNorm = clamp(downwardImpact / Math.abs(PHYSICS.MAX_FALL_VY), 0, 1);
      pingu.angularVelocity = awayDir * clamp(6 + pingu.vy * 0.006, 6, 13.5);
      pingu.squashX = (hitQuality === 'CROWN' ? 1.32 : 1.22) + slamNorm * 0.18;
      pingu.squashY = Math.max(0.56, (hitQuality === 'CROWN' ? 0.72 : 0.8) - slamNorm * 0.14);
      pingu.hitFlash = 0.28;
      pingu.expression = 'excited';

      // Trigger seal squash/cheer and cooldown
      seal.hitCooldown = PHYSICS.SEAL_HIT_COOLDOWN;
      seal.bounceTimer = PHYSICS.SEAL_BOUNCE_ANIM;
      seal.hitCount += 1;

      const newCombo = currentCombo + 1;
      const pointsAwarded = calculateBouncePoints(newCombo);

      return {
        hit: true,
        seal,
        pointsAwarded,
        newCombo,
        impactSpeed,
        hitQuality,
      };
    }
  }

  return {
    hit: false,
    seal: null,
    pointsAwarded: 0,
    newCombo: currentCombo,
    impactSpeed: 0,
    hitQuality: 'SOLID',
  };
}

export function updateSealTimers(seals: Seal[], dt: number): void {
  const safeDt = clamp(dt, 0, PHYSICS.MAX_DT);
  for (const seal of seals) {
    if (seal.hitCooldown > 0) {
      seal.hitCooldown = Math.max(0, seal.hitCooldown - safeDt);
    }
    if (seal.bounceTimer > 0) {
      seal.bounceTimer = Math.max(0, seal.bounceTimer - safeDt);
    }
    seal.blinkTimer -= safeDt;
    if (seal.blinkTimer <= -0.14) {
      seal.blinkTimer = 2.4 + (seal.id % 5) * 0.65;
    }
  }
}

const SEAL_VARIANTS: SealVariant[] = [
  SealVariant.SPOT,
  SealVariant.SCARF,
  SealVariant.WHISKER,
];

/**
 * Estimates where a projectile leaving `fromX, fromY` with `(vx, vy)` will cross
 * the opposite ice wall vertically, so dynamic seal placement can deliberately
 * vary positions instead of placing every seal right in the automatic trajectory!
 */
export function predictOppositeWallY(
  fromX: number,
  fromY: number,
  vx: number,
  vy: number,
  targetSide: WallSide
): number | null {
  const targetX =
    targetSide === 'left'
      ? -WORLD.HALF_GAP + WORLD.SEAL_INSET
      : WORLD.HALF_GAP - WORLD.SEAL_INSET;
  if (Math.abs(vx) < 40) return null;
  const dx = targetX - fromX;
  if (dx * vx <= 0) return null;
  const t = dx / vx;
  if (t <= 0.1 || t > 2.4) return null;
  return fromY + vy * t - 0.5 * PHYSICS.GRAVITY * t * t;
}

/**
 * Difficulty-aware dynamic procedural seal placement system.
 * Considers:
 * - Pingu's current height, vx, vy
 * - Last seal collision height & distance from the last seal
 * - Attempt bounce progression & difficulty tier (LOW -> MEDIUM -> HIGH -> VERY HIGH)
 * Never spawns a seal directly underneath Pingu and never creates an equally
 * spaced endless line guaranteeing infinite bouncing.
 */
export function generateSealsDynamic(
  existing: Seal[],
  targetMaxY: number,
  ctx: SealGenerationContext
): Seal[] {
  const seals = [...existing];
  const last = seals[seals.length - 1];
  let nextId = last ? last.id + 1 : 1;
  let nextY = last ? last.y : 0;
  let nextSide: WallSide = last
    ? last.side === 'left'
      ? 'right'
      : 'left'
    : mulberry32(ctx.seed)() > 0.5
      ? 'right'
      : 'left';

  const rng = mulberry32(
    ctx.seed +
      nextId * 131 +
      Math.round(Math.max(0, ctx.currentHeightY)) * 7 +
      Math.round(Math.abs(ctx.vx)) * 3 +
      ctx.bounceCount * 29
  );

  // Opening seal placed above Pingu's resting position with varied height & side per attempt
  if (!last) {
    nextY = 175 + rng() * 95;
    seals.push(createSeal(nextId++, nextSide, nextY, DifficultyTier.LOW, rng));
    nextSide = nextSide === 'left' ? 'right' : 'left';
  }

  let prevGap = 0;

  while (nextY < targetMaxY) {
    const heightM = unitsToMetres(nextY);
    const tier = getDifficultyTier(heightM);

    // Non-linear progressive vertical spacing bounds by difficulty tier
    let minGap: number;
    let maxGap: number;
    let stretchChance: number;
    let stretchBonus: number;

    if (tier === DifficultyTier.LOW) {
      minGap = 152;
      maxGap = 232;
      stretchChance = 0.2;
      stretchBonus = 48;
    } else if (tier === DifficultyTier.MEDIUM) {
      minGap = 195;
      maxGap = 305;
      stretchChance = 0.32;
      stretchBonus = 68;
    } else if (tier === DifficultyTier.HIGH) {
      minGap = 250;
      maxGap = 392;
      stretchChance = 0.42;
      stretchBonus = 86;
    } else {
      // VERY HIGH: wide, demanding gaps where only clean high-momentum chains survive
      minGap = 310;
      maxGap = 480;
      stretchChance = 0.5;
      stretchBonus = 105;
    }

    // Factor in player progress & recent bounce count for gentle organic scaling
    const progressBias = clamp(ctx.bounceCount * 6, 0, 62);
    let gap = minGap + rng() * (maxGap - minGap) + progressBias * (rng() * 0.55);

    // Avoid repeating nearly identical gaps back-to-back
    if (prevGap > 0 && Math.abs(gap - prevGap) < 34) {
      gap += rng() > 0.5 ? 48 : -38;
    }

    // Occasionally create a challenging larger gap
    if (rng() < stretchChance) {
      gap += stretchBonus * (0.55 + rng() * 0.55);
    }

    gap = Math.max(138, gap);
    let candidateY = nextY + gap;

    // Never place a seal directly underneath Pingu in newly explored airspace
    if (ctx.vy > 0 && existing.length > 0 && candidateY < ctx.currentHeightY + 85) {
      candidateY = ctx.currentHeightY + 115 + rng() * 90;
    }

    // Gently offset seals away from dead-center predicted trajectory on MEDIUM+ so aiming/timing matters
    // while keeping LOW/MEDIUM multi-seal chains genuinely fun and achievable!
    const lastRefY = ctx.lastSealHitY ?? nextY;
    if (tier !== DifficultyTier.LOW && Math.abs(ctx.vx) > 90 && Math.abs(candidateY - lastRefY) < 520) {
      const refX =
        (ctx.lastSealHitSide ?? (nextSide === 'left' ? 'right' : 'left')) === 'left'
          ? -WORLD.HALF_GAP + WORLD.SEAL_INSET
          : WORLD.HALF_GAP - WORLD.SEAL_INSET;
      const predictedY = predictOppositeWallY(refX, lastRefY, ctx.vx, Math.max(ctx.vy, 580), nextSide);
      if (predictedY !== null && Math.abs(candidateY - predictedY) < 40) {
        const offsetDir = rng() > 0.45 ? 1 : -1;
        candidateY = Math.max(nextY + 138, predictedY + offsetDir * (54 + rng() * 52));
      }
    }

    prevGap = candidateY - nextY;
    nextY = candidateY;

    seals.push(createSeal(nextId++, nextSide, nextY, tier, rng));
    nextSide = nextSide === 'left' ? 'right' : 'left';
  }

  return seals;
}

/** Backwards-compatible wrapper used in quick helpers */
export function generateSealsUpTo(
  existing: Seal[],
  targetMaxY: number,
  seed: number = 1337
): Seal[] {
  return generateSealsDynamic(existing, targetMaxY, {
    currentHeightY: existing.length > 0 ? existing[existing.length - 1].y : 0,
    vy: 600,
    vx: 250,
    lastSealHitY: null,
    lastSealHitSide: null,
    bounceCount: existing.length,
    seed,
  });
}

function createSeal(
  id: number,
  side: WallSide,
  y: number,
  tier: DifficultyTier,
  rng: () => number
): Seal {
  // Progressive horizontal challenge while guaranteeing zero clipping inside the ice wall
  let insetMin: number;
  let insetMax: number;
  let radius: number;

  if (tier === DifficultyTier.LOW) {
    insetMin = 44;
    insetMax = 58;
    radius = WORLD.SEAL_RADIUS;
  } else if (tier === DifficultyTier.MEDIUM) {
    insetMin = 38;
    insetMax = 52;
    radius = WORLD.SEAL_RADIUS;
  } else if (tier === DifficultyTier.HIGH) {
    insetMin = 33;
    insetMax = 45;
    radius = WORLD.SEAL_RADIUS - 1;
  } else {
    insetMin = 31;
    insetMax = 40;
    radius = WORLD.SEAL_RADIUS - 2;
  }

  const inset = insetMin + rng() * (insetMax - insetMin);
  const x = side === 'left' ? -WORLD.HALF_GAP + inset : WORLD.HALF_GAP - inset;
  const variant = SEAL_VARIANTS[(id + Math.floor(rng() * 3)) % SEAL_VARIANTS.length];

  return {
    id,
    side,
    x,
    y,
    ledgeY: y - 22,
    radius,
    variant,
    bounceTimer: 0,
    hitCooldown: 0,
    idleOffset: rng() * Math.PI * 2,
    blinkTimer: 1.5 + rng() * 3.0,
    hitCount: 0,
  };
}

export function buildAttemptSummary(params: {
  attemptNumber: number;
  maxHeightY: number;
  bounces: number;
  bouncePoints: number;
  maxCombo: number;
  previousBestHeight: number;
}): AttemptSummary {
  const heightMetres = unitsToMetres(params.maxHeightY);
  const heightPoints = heightMetres * RULES.HEIGHT_POINTS_PER_METRE;
  const score = heightPoints + params.bouncePoints;
  const isNewBestHeight = heightMetres > params.previousBestHeight;

  return {
    attemptNumber: params.attemptNumber,
    heightMetres,
    heightPoints,
    bouncePoints: params.bouncePoints,
    bounces: params.bounces,
    maxCombo: params.maxCombo,
    score,
    isNewBestHeight,
  };
}

export interface HighScoreTriggerInput {
  celebratedThisAttempt: boolean;
  celebratedTotalScoreThisSession: boolean;
  celebratedFirstApexThisSession: boolean;
  attemptStartBestHeight: number;
  attemptStartBestAttemptScore: number;
  sessionStartBestTotal: number;
  currentHeight: number;
  maxHeight: number;
  liveAttemptScore: number;
  liveTotalScore: number;
  prevVy: number;
  vy: number;
}

export interface HighScoreTriggerResult {
  shouldTrigger: boolean;
  reason: 'HEIGHT' | 'SCORE' | 'BOTH' | null;
  beatHeight: boolean;
  beatAttemptScore: boolean;
  beatTotalScore: boolean;
  firstRecordAtApex: boolean;
}

/**
 * Pure predicate deciding whether a new personal best screenshot celebration
 * should trigger mid-flight. Prevents duplicate popups and ignores ordinary scores.
 */
export function evaluateHighScoreTrigger(
  input: HighScoreTriggerInput
): HighScoreTriggerResult {
  if (input.celebratedThisAttempt) {
    return {
      shouldTrigger: false,
      reason: null,
      beatHeight: false,
      beatAttemptScore: false,
      beatTotalScore: false,
      firstRecordAtApex: false,
    };
  }

  const beatHeight =
    input.attemptStartBestHeight > 0 &&
    input.currentHeight > input.attemptStartBestHeight;
  const firstRecordAtApex =
    input.attemptStartBestHeight === 0 &&
    !input.celebratedFirstApexThisSession &&
    input.prevVy >= 0 &&
    input.vy < 0 &&
    input.maxHeight >= RULES.HIGH_SCORE_MIN_FIRST_HEIGHT_M;

  if (!beatHeight && !firstRecordAtApex) {
    return {
      shouldTrigger: false,
      reason: null,
      beatHeight: false,
      beatAttemptScore: false,
      beatTotalScore: false,
      firstRecordAtApex: false,
    };
  }

  return {
    shouldTrigger: true,
    reason: 'HEIGHT',
    beatHeight,
    beatAttemptScore: false,
    beatTotalScore: false,
    firstRecordAtApex,
  };
}

export function isWaterSplash(pingu: PinguState): boolean {
  return pingu.y <= WORLD.WATER_Y + WORLD.PINGU_RADIUS * 0.45;
}

export function loadRecords(): GameRecords {
  try {
    if (typeof localStorage === 'undefined') {
      return { bestHeight: 0, bestTotalScore: 0, bestAttemptScore: 0 };
    }
    const raw = localStorage.getItem(RULES.STORAGE_KEY);
    if (!raw) {
      return { bestHeight: 0, bestTotalScore: 0, bestAttemptScore: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<GameRecords>;
    return {
      bestHeight: typeof parsed.bestHeight === 'number' && parsed.bestHeight >= 0 ? Math.floor(parsed.bestHeight) : 0,
      bestTotalScore: typeof parsed.bestTotalScore === 'number' && parsed.bestTotalScore >= 0 ? Math.floor(parsed.bestTotalScore) : 0,
      bestAttemptScore: typeof parsed.bestAttemptScore === 'number' && parsed.bestAttemptScore >= 0 ? Math.floor(parsed.bestAttemptScore) : 0,
    };
  } catch {
    return { bestHeight: 0, bestTotalScore: 0, bestAttemptScore: 0 };
  }
}

export function saveRecords(records: GameRecords): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(RULES.STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadSoundPreference(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(RULES.SOUND_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function saveSoundPreference(enabled: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(RULES.SOUND_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
