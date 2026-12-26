import assert from 'node:assert/strict';
import test from 'node:test';
import { PHYSICS, RULES, WORLD } from './constants';
import {
  buildAttemptSummary,
  calculateBouncePoints,
  calculateLaunchVelocity,
  createInitialPingu,
  createInitialYeti,
  evaluateHighScoreTrigger,
  generateSealsDynamic,
  getDifficultyTier,
  getLaunchSpeedForPower,
  getPowerTierLabel,
  isWaterSplash,
  resolveSealCollision,
  resolveWallCollision,
  stepPinguPhysics,
  unitsToMetres,
  updateSealTimers,
  updateYetiSwing,
} from './physics';
import { DifficultyTier, SealVariant } from './types';

test('TEST A & B: short swing yields low power & shorter launch than longer momentum-built swing', () => {
  const shortYeti = createInitialYeti();
  for (let i = 0; i < 30; i++) {
    updateYetiSwing(shortYeti, 1 / 60); // ~0.5s hold (~9%)
  }
  const classicYeti = createInitialYeti();
  for (let i = 0; i < 60; i++) {
    updateYetiSwing(classicYeti, 1 / 60); // ~1.0s hold (~20% = old max)
  }
  const longYeti = createInitialYeti();
  for (let i = 0; i < 200; i++) {
    updateYetiSwing(longYeti, 1 / 60); // ~3.3s hold (~100% MAX)
  }

  assert.ok(shortYeti.swingPower < 0.2, `expected short swing under 20%, got ${shortYeti.swingPower}`);
  assert.ok(classicYeti.swingPower >= 0.17 && classicYeti.swingPower <= 0.26, `expected ~20% at ~1s, got ${classicYeti.swingPower}`);
  assert.ok(longYeti.swingPower >= 0.99 && longYeti.swingPower <= 1, `expected capped 100% power, got ${longYeti.swingPower}`);
  assert.ok(longYeti.rotations >= 2, 'long hold should complete at least two full rotations');
  assert.ok(longYeti.swingSpeed > classicYeti.swingSpeed && classicYeti.swingSpeed > shortYeti.swingSpeed, 'angular speed must increase with momentum');

  // Release all at ideal top arc for CW spin (angle = Math.PI, 9 o'clock)
  const shortLaunch = calculateLaunchVelocity(Math.PI, shortYeti.swingPower, shortYeti.swingSpeed, shortYeti.momentum);
  const classicLaunch = calculateLaunchVelocity(Math.PI, classicYeti.swingPower, classicYeti.swingSpeed, classicYeti.momentum);
  const longLaunch = calculateLaunchVelocity(Math.PI, longYeti.swingPower, longYeti.swingSpeed, longYeti.momentum);

  assert.ok(classicLaunch.vy > shortLaunch.vy * 1.35, '20% launch should clearly beat early short hold');
  assert.ok(longLaunch.vy > classicLaunch.vy * 1.75, '100% launch must be substantially more powerful than 20% launch');
  assert.ok(longLaunch.vy <= PHYSICS.MAX_VY);
  assert.ok(Math.abs(longLaunch.vx) <= PHYSICS.MAX_VX);
});

test('rebalanced 0%-100% power curve maps 20% to previous max and scales strictly monotonically', () => {
  const s0 = getLaunchSpeedForPower(0.0);
  const s20 = getLaunchSpeedForPower(0.2);
  const s40 = getLaunchSpeedForPower(0.4);
  const s60 = getLaunchSpeedForPower(0.6);
  const s80 = getLaunchSpeedForPower(0.8);
  const s100 = getLaunchSpeedForPower(1.0);

  assert.equal(s20, PHYSICS.OLD_MAX_LAUNCH_SPEED);
  assert.ok(s0 < s20 && s20 < s40 && s40 < s60 && s60 < s80 && s80 < s100);
  assert.equal(s100, PHYSICS.MAX_LAUNCH_SPEED);
  assert.ok(s100 >= s20 * 1.95, `expected 100% to be ~2x faster than 20% (${s100} vs ${s20})`);

  // Verify actual peak heights using real physics integration (gravity preserved!)
  const simulatePeakHeightMetres = (power: number) => {
    const speedAtPower =
      PHYSICS.SWING_BASE_SPEED + (PHYSICS.SWING_MAX_SPEED - PHYSICS.SWING_BASE_SPEED) * power;
    const launch = calculateLaunchVelocity(Math.PI, power, speedAtPower, power);
    const yeti = createInitialYeti();
    const p = createInitialPingu(yeti);
    p.x = 0;
    p.y = WORLD.YETI_PIVOT_Y;
    p.vx = launch.vx;
    p.vy = launch.vy;
    for (let i = 0; i < 600 && p.vy > 0; i++) {
      stepPinguPhysics(p, 1 / 60);
    }
    return unitsToMetres(p.maxHeightY);
  };

  const h20 = simulatePeakHeightMetres(0.2);
  const h40 = simulatePeakHeightMetres(0.4);
  const h60 = simulatePeakHeightMetres(0.6);
  const h80 = simulatePeakHeightMetres(0.8);
  const h100 = simulatePeakHeightMetres(1.0);

  assert.ok(h20 >= 40 && h20 <= 56, `20% should match old max (~48m), got ${h20}m`);
  assert.ok(h40 > h20 + 18, `40% (${h40}m) should clearly beat 20% (${h20}m)`);
  assert.ok(h60 > h40 + 18, `60% (${h60}m) should clearly beat 40% (${h40}m)`);
  assert.ok(h80 > h60 + 18, `80% (${h80}m) should clearly beat 60% (${h60}m)`);
  assert.ok(h100 > h80 + 18 && h100 <= 210, `100% (${h100}m) should be huge yet controllable`);

  assert.equal(getPowerTierLabel(0.1), 'CHARGING');
  assert.equal(getPowerTierLabel(0.2), 'CLASSIC');
  assert.equal(getPowerTierLabel(0.45), 'STRONG');
  assert.equal(getPowerTierLabel(0.65), 'VERY STRONG');
  assert.equal(getPowerTierLabel(0.85), 'EXCELLENT');
  assert.equal(getPowerTierLabel(1.0), 'MAX POWER!');
});

test('momentum contributes significantly to launch power even at identical angle', () => {
  const lowMom = calculateLaunchVelocity(Math.PI, 0.8, PHYSICS.SWING_BASE_SPEED, 0.1);
  const highMom = calculateLaunchVelocity(Math.PI, 0.8, PHYSICS.SWING_MAX_SPEED, 0.9);
  assert.ok(highMom.vy > lowMom.vy * 1.3, `expected high momentum to boost launch (${highMom.vy} vs ${lowMom.vy})`);
});

test('power is hard-capped at 1.0 and never accumulates infinitely', () => {
  const yeti = createInitialYeti();
  for (let i = 0; i < 600; i++) {
    updateYetiSwing(yeti, 1 / 60);
  }
  assert.equal(yeti.swingPower, 1);
  assert.equal(yeti.momentum, 1);
  assert.ok(yeti.swingSpeed <= PHYSICS.SWING_MAX_SPEED + 0.001);
});

test('badly timed downward release produces weaker launch than ideal upward release (CW spin)', () => {
  const perfect = calculateLaunchVelocity(Math.PI, 0.96, PHYSICS.SWING_MAX_SPEED, 0.96);
  const weak = calculateLaunchVelocity(0, 0.96, PHYSICS.SWING_MAX_SPEED, 0.96);
  assert.equal(perfect.quality, 'PERFECT');
  assert.equal(weak.quality, 'WEAK');
  assert.ok(perfect.vy > weak.vy * 5);
});

test('TEST C & D: seal bounce pops upward toward opposite wall, enforces cooldown, and missing seal lets gravity pull Pingu down', () => {
  const seals = generateSealsDynamic([], 1200, {
    currentHeightY: 0,
    vy: 700,
    vx: 150,
    lastSealHitY: null,
    lastSealHitSide: null,
    bounceCount: 0,
    seed: 42,
  });
  assert.ok(seals.length >= 3);
  const seal = seals[0];
  const yeti = createInitialYeti();
  const pingu = createInitialPingu(yeti);
  pingu.x = seal.x;
  pingu.y = seal.y + 16; // clean top-crown hit
  pingu.vx = seal.side === 'right' ? 180 : -180;
  pingu.vy = -120;

  const first = resolveSealCollision(pingu, seals, 0);
  assert.equal(first.hit, true);
  assert.equal(first.hitQuality, 'CROWN');
  assert.equal(first.newCombo, 1);
  assert.equal(first.pointsAwarded, RULES.SEAL_BASE_POINTS);
  assert.ok(pingu.vy > 550);
  if (seal.side === 'right') {
    assert.ok(pingu.vx < 0, 'right wall seal bounces Pingu left');
  } else {
    assert.ok(pingu.vx > 0, 'left wall seal bounces Pingu right');
  }

  // Immediate re-overlap blocked by cooldown
  pingu.x = seal.x;
  pingu.y = seal.y;
  assert.equal(resolveSealCollision(pingu, seals, first.newCombo).hit, false);

  // Advance timers past cooldown
  for (let i = 0; i < 40; i++) {
    updateSealTimers(seals, 1 / 60);
  }
  assert.equal(seal.hitCooldown, 0);

  // Simulate missing the next seal: gravity pulls Pingu down naturally to water
  let steps = 0;
  while (pingu.y > WORLD.WATER_Y && steps < 400) {
    stepPinguPhysics(pingu, 1 / 60);
    resolveWallCollision(pingu);
    steps++;
  }
  assert.equal(isWaterSplash(pingu), true);
  assert.ok(pingu.vy < 0);
});

test('TEST H: dynamic seal generation varies by seed, alternates walls, and widens spacing with height', () => {
  const ctxA = { currentHeightY: 0, vy: 650, vx: 200, lastSealHitY: null, lastSealHitSide: null, bounceCount: 0, seed: 1001 };
  const ctxB = { ...ctxA, seed: 7777 };

  const sealsA = generateSealsDynamic([], 3200, ctxA);
  const sealsB = generateSealsDynamic([], 3200, ctxB);

  // Layouts must genuinely differ across attempts/seeds
  const anyDiff = sealsA.some((s, i) => sealsB[i] && (Math.abs(s.y - sealsB[i].y) > 8 || s.side !== sealsB[i].side));
  assert.equal(anyDiff, true, 'different attempt seeds must generate different seal layouts');

  // Must alternate walls and never use one fixed distance
  const gapsA: number[] = [];
  for (let i = 1; i < sealsA.length; i++) {
    assert.notEqual(sealsA[i].side, sealsA[i - 1].side);
    gapsA.push(sealsA[i].y - sealsA[i - 1].y);
  }
  const uniqueRoundedGaps = new Set(gapsA.map((g) => Math.round(g / 15)));
  assert.ok(uniqueRoundedGaps.size >= 4, 'vertical spacing should vary significantly');

  // Average spacing in HIGH/VERY HIGH tiers must exceed LOW tier spacing
  const lowGaps = gapsA.filter((_, i) => sealsA[i].y < 490);
  const highGaps = gapsA.filter((_, i) => sealsA[i].y > 1400);
  assert.ok(lowGaps.length > 0 && highGaps.length > 0);
  const avgLow = lowGaps.reduce((a, b) => a + b, 0) / lowGaps.length;
  const avgHigh = highGaps.reduce((a, b) => a + b, 0) / highGaps.length;
  assert.ok(avgHigh > avgLow + 90, `expected higher seals to have wider gaps (${avgHigh.toFixed(0)} vs ${avgLow.toFixed(0)})`);

  // Newly generated seals above a climbing Pingu must NOT spawn underneath him
  const midFlightSeals = generateSealsDynamic(sealsA.slice(0, 2), 1800, {
    currentHeightY: 900,
    vy: 420,
    vx: 260,
    lastSealHitY: sealsA[1].y,
    lastSealHitSide: sealsA[1].side,
    bounceCount: 3,
    seed: 1001,
  });
  for (const s of midFlightSeals.slice(2)) {
    assert.ok(s.y >= 980, `new seal at ${s.y} spawned too close to/under Pingu at 900`);
  }
});

test('difficulty tiers progress accurately with height', () => {
  assert.equal(getDifficultyTier(10), DifficultyTier.LOW);
  assert.equal(getDifficultyTier(50), DifficultyTier.MEDIUM);
  assert.equal(getDifficultyTier(95), DifficultyTier.HIGH);
  assert.equal(getDifficultyTier(150), DifficultyTier.VERY_HIGH);
});

test('altitude penalty reduces bounce boost at very high heights to prevent effortless infinite bouncing', () => {
  const yeti = createInitialYeti();
  const lowSeal = { id: 1, side: 'right' as const, x: 165, y: 200, ledgeY: 178, radius: 36, variant: SealVariant.SPOT, bounceTimer: 0, hitCooldown: 0, idleOffset: 0, blinkTimer: 1, hitCount: 0 };
  const highSeal = { ...lowSeal, id: 2, y: 2400, ledgeY: 2378 };

  const pLow = createInitialPingu(yeti);
  pLow.x = lowSeal.x;
  pLow.y = lowSeal.y + 14;
  pLow.vy = -120;
  resolveSealCollision(pLow, [lowSeal], 0);

  const pHigh = createInitialPingu(yeti);
  pHigh.x = highSeal.x;
  pHigh.y = highSeal.y + 14;
  pHigh.vy = -120;
  resolveSealCollision(pHigh, [highSeal], 0);

  assert.ok(pLow.vy > pHigh.vy + 40, 'very high bounce must require more skill than low bounce');
});

test('scoring, combo cap, and attempt summary work accurately', () => {
  assert.equal(calculateBouncePoints(1), 100);
  assert.equal(calculateBouncePoints(3), 200);
  assert.equal(calculateBouncePoints(15), RULES.SEAL_COMBO_CAP);
  assert.equal(unitsToMetres(WORLD.UNITS_PER_METRE * 42.9), 42);

  const summary = buildAttemptSummary({
    attemptNumber: 2,
    maxHeightY: WORLD.UNITS_PER_METRE * 60,
    bounces: 4,
    bouncePoints: 700,
    maxCombo: 4,
    previousBestHeight: 50,
  });
  assert.equal(summary.heightMetres, 60);
  assert.equal(summary.score, 1300);
  assert.equal(summary.isNewBestHeight, true);
});

test('high score celebration trigger is based strictly on highest height and prevents duplicates', () => {
  const base = {
    celebratedThisAttempt: false,
    celebratedTotalScoreThisSession: false,
    celebratedFirstApexThisSession: false,
    attemptStartBestHeight: 50,
    attemptStartBestAttemptScore: 800,
    sessionStartBestTotal: 2000,
    currentHeight: 45,
    maxHeight: 45,
    liveAttemptScore: 600,
    liveTotalScore: 1400,
    prevVy: 200,
    vy: 150,
  };

  // Ordinary height/score must NOT trigger
  assert.equal(evaluateHighScoreTrigger(base).shouldTrigger, false);

  // Beating best height triggers HEIGHT
  const h = evaluateHighScoreTrigger({ ...base, currentHeight: 51, maxHeight: 51 });
  assert.equal(h.shouldTrigger, true);
  assert.equal(h.reason, 'HEIGHT');

  // Beating score alone without beating best height must NOT trigger
  const s = evaluateHighScoreTrigger({ ...base, liveAttemptScore: 1900, liveTotalScore: 5000 });
  assert.equal(s.shouldTrigger, false);

  // Duplicate trigger in same attempt is blocked
  const dup = evaluateHighScoreTrigger({
    ...base,
    celebratedThisAttempt: true,
    currentHeight: 99,
    maxHeight: 99,
    liveAttemptScore: 2500,
    liveTotalScore: 5000,
  });
  assert.equal(dup.shouldTrigger, false);

  // Brand-new profile (0m) triggers once cleanly at apex >= min height
  const firstRising = evaluateHighScoreTrigger({
    ...base,
    attemptStartBestHeight: 0,
    attemptStartBestAttemptScore: 0,
    sessionStartBestTotal: 0,
    currentHeight: 25,
    maxHeight: 25,
    prevVy: 100,
    vy: 80,
  });
  assert.equal(firstRising.shouldTrigger, false);

  const firstApex = evaluateHighScoreTrigger({
    ...base,
    attemptStartBestHeight: 0,
    attemptStartBestAttemptScore: 0,
    sessionStartBestTotal: 0,
    currentHeight: 40,
    maxHeight: 40,
    prevVy: 12,
    vy: -15,
  });
  assert.equal(firstApex.shouldTrigger, true);
  assert.equal(firstApex.reason, 'HEIGHT');
  assert.equal(firstApex.firstRecordAtApex, true);
});

test('high-speed 100% power launch stays stable with substepped seal collision & wall bounces', () => {
  const yeti = createInitialYeti();
  const launch = calculateLaunchVelocity(Math.PI, 1.0, PHYSICS.SWING_MAX_SPEED, 1.0);
  assert.ok(launch.vy > 1900 && launch.vy <= PHYSICS.MAX_VY);

  const pingu = createInitialPingu(yeti);
  pingu.x = 0;
  pingu.y = WORLD.YETI_PIVOT_Y;
  pingu.vx = launch.vx;
  pingu.vy = launch.vy;

  // Put a seal squarely along Pingu's fast upward path (CW release drifts slightly left)
  const pathSeal = {
    id: 99,
    side: 'left' as const,
    x: -40,
    y: 420,
    ledgeY: 398,
    radius: WORLD.SEAL_RADIUS,
    variant: SealVariant.SCARF,
    bounceTimer: 0,
    hitCooldown: 0,
    idleOffset: 0,
    blinkTimer: 1,
    hitCount: 0,
  };

  let hitSeal = false;
  for (let frame = 0; frame < 40; frame++) {
    const dt = PHYSICS.MAX_DT;
    const speed = Math.hypot(pingu.vx, pingu.vy);
    const subSteps = Math.max(1, Math.min(6, Math.ceil((speed * dt) / 22)));
    for (let s = 0; s < subSteps; s++) {
      stepPinguPhysics(pingu, dt / subSteps);
      const res = resolveSealCollision(pingu, [pathSeal], 0);
      if (res.hit) hitSeal = true;
      resolveWallCollision(pingu);
    }
    assert.ok(Number.isFinite(pingu.x) && Number.isFinite(pingu.y));
    assert.ok(Number.isFinite(pingu.vx) && Number.isFinite(pingu.vy));
    assert.ok(Math.abs(pingu.x) <= WORLD.HALF_GAP - WORLD.PINGU_RADIUS + 0.01);
  }
  assert.equal(hitSeal, true, 'substepping must detect seal collision even on a 100% power launch at MAX_DT');

  // Verify base seal bounce constant was not raised, while max allows realistic heavy-slam rebound
  assert.equal(PHYSICS.SEAL_BASE_BOUNCE_VY, 585);
  assert.equal(PHYSICS.SEAL_MAX_BOUNCE_VY, 1480);
});

test('hard downward impact onto a seal rebounds substantially higher than a gentle drop', () => {
  const yeti = createInitialYeti();
  const makeSeal = () => ({
    id: 10,
    side: 'right' as const,
    x: 165,
    y: 420,
    ledgeY: 398,
    radius: WORLD.SEAL_RADIUS,
    variant: SealVariant.SPOT,
    bounceTimer: 0,
    hitCooldown: 0,
    idleOffset: 0,
    blinkTimer: 1,
    hitCount: 0,
  });

  const hitWithFallVy = (fallVy: number) => {
    const p = createInitialPingu(yeti);
    p.x = 165;
    p.y = 420 + 16; // top crown
    p.vx = 140;
    p.vy = fallVy;
    const res = resolveSealCollision(p, [makeSeal()], 0);
    assert.equal(res.hit, true);
    return p.vy;
  };

  const softBounce = hitWithFallVy(-120);
  const mediumBounce = hitWithFallVy(-500);
  const hardBounce = hitWithFallVy(-980);

  assert.ok(mediumBounce > softBounce + 240, `medium fall (${mediumBounce.toFixed(0)}) should clearly beat soft (${softBounce.toFixed(0)})`);
  assert.ok(hardBounce > mediumBounce + 300, `hard fall (${hardBounce.toFixed(0)}) should clearly beat medium (${mediumBounce.toFixed(0)})`);
  assert.ok(hardBounce <= PHYSICS.SEAL_MAX_BOUNCE_VY);
});
