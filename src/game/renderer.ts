import { WORLD } from './constants';
import { calculateLaunchVelocity, clamp, getHeldPinguPosition, normalizeAngle, unitsToMetres } from './physics';
import {
  FloatingText,
  GamePhase,
  Particle,
  PinguState,
  Seal,
  SealVariant,
  YetiState,
} from './types';

export interface RenderState {
  phase: GamePhase;
  time: number;
  cameraY: number; // world Y at the vertical center of viewport
  shakeX: number;
  shakeY: number;
  yeti: YetiState;
  pingu: PinguState;
  seals: Seal[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  bestHeightMetres: number;
  swingTrail: Array<{ x: number; y: number }>;
  flightTrail: Array<{ x: number; y: number }>;
  splashTimer: number;
  isSubmerged: boolean;
}

interface Snowflake {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  size: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  alpha: number;
}

interface Cloud {
  x: number; // -1.2..1.2 normalized
  y: number; // world Y
  scale: number;
  speed: number;
}

interface Star {
  x: number; // 0..1
  y: number; // 0..1
  size: number;
  phase: number;
}

const OUTLINE = '#123150';

export class ArcticRenderer {
  private snowflakes: Snowflake[] = [];
  private clouds: Cloud[] = [];
  private stars: Star[] = [];

  // Cached offscreen sun sprite & resize-scoped gradients to avoid per-frame allocations
  private sunSprite: HTMLCanvasElement | null = null;
  private cachedW: number = 0;
  private cachedH: number = 0;
  private leftWallGrad: CanvasGradient | null = null;
  private rightWallGrad: CanvasGradient | null = null;
  private cachedSkyKey: number = -1;
  private cachedSkyGrad: CanvasGradient | null = null;

  constructor() {
    this.initAmbient();
  }

  private ensureSunSprite(): HTMLCanvasElement | null {
    if (this.sunSprite) return this.sunSprite;
    if (typeof document === 'undefined') return null;
    const size = 256;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (!octx) return null;
    const g = octx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 253, 238, 0.9)');
    g.addColorStop(0.35, 'rgba(220, 246, 255, 0.35)');
    g.addColorStop(1, 'rgba(210, 242, 255, 0)');
    octx.fillStyle = g;
    octx.fillRect(0, 0, size, size);
    this.sunSprite = off;
    return off;
  }

  private ensureSizeCaches(ctx: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
    if (width === this.cachedW && height === this.cachedH) return;
    this.cachedW = width;
    this.cachedH = height;
    this.cachedSkyKey = -1;

    const leftEdge = width * 0.5 - WORLD.HALF_GAP * scale;
    const rightEdge = width * 0.5 + WORLD.HALF_GAP * scale;

    const lg = ctx.createLinearGradient(leftEdge, 0, 0, 0);
    lg.addColorStop(0, '#c6edff');
    lg.addColorStop(0.22, '#8ad0f2');
    lg.addColorStop(0.6, '#59a6d9');
    lg.addColorStop(1, '#2b6ea6');
    this.leftWallGrad = lg;

    const rg = ctx.createLinearGradient(rightEdge, 0, width, 0);
    rg.addColorStop(0, '#c6edff');
    rg.addColorStop(0.22, '#8ad0f2');
    rg.addColorStop(0.6, '#59a6d9');
    rg.addColorStop(1, '#2b6ea6');
    this.rightWallGrad = rg;
  }

  private initAmbient(): void {
    for (let i = 0; i < 42; i++) {
      this.snowflakes.push({
        x: Math.random(),
        y: Math.random(),
        size: 1.8 + Math.random() * 2.8,
        speedY: 0.04 + Math.random() * 0.08,
        driftAmp: 0.008 + Math.random() * 0.015,
        driftFreq: 0.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.45 + Math.random() * 0.48,
      });
    }

    for (let i = 0; i < 16; i++) {
      this.clouds.push({
        x: -0.9 + Math.random() * 1.8,
        y: 180 + i * 260 + Math.random() * 120,
        scale: 0.65 + Math.random() * 0.85,
        speed: 0.008 + Math.random() * 0.014,
      });
    }

    for (let i = 0; i < 55; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random() * 0.72,
        size: 1 + Math.random() * 2.0,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public getScale(width: number, height: number): number {
    // Ensure the full canyon gap + comfortable wall margins fit on both mobile portrait and desktop landscape
    const widthScale = width / 600;
    const heightScale = height / 640;
    return clamp(Math.min(widthScale * 1.04, heightScale * 1.02), 0.58, 1.55);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: RenderState
  ): void {
    const scale = this.getScale(width, height);
    this.ensureSizeCaches(ctx, width, height, scale);

    const centerX = width * 0.5 + state.shakeX * scale;
    const centerY = height * 0.5 + state.shakeY * scale;

    const toScreenX = (wx: number) => centerX + wx * scale;
    const toScreenY = (wy: number) => centerY - (wy - state.cameraY) * scale;

    const worldTop = state.cameraY + height / (2 * scale) + 120;
    const worldBottom = state.cameraY - height / (2 * scale) - 120;

    // 1. Sky gradient (evolves with altitude!)
    this.drawSky(ctx, width, height, state.cameraY, state.time);

    // 2. Parallax clouds inside canyon gap
    this.drawClouds(ctx, width, height, scale, state.cameraY, state.time, toScreenY);

    // 3. Distant snow-capped mountain range near sea level
    this.drawMountains(ctx, width, height, scale, state.cameraY, toScreenX, toScreenY);

    // 4. Water background behind floating platform
    this.drawBackWater(ctx, width, height, scale, state.time, toScreenY);

    // 5. Towering faceted Left & Right Ice Walls + Altitude Markers
    this.drawIceWall(ctx, 'left', width, height, scale, worldBottom, worldTop, toScreenX, toScreenY, state.bestHeightMetres);
    this.drawIceWall(ctx, 'right', width, height, scale, worldBottom, worldTop, toScreenX, toScreenY, state.bestHeightMetres);

    // 6. Floating ice platform & Yeti
    if (worldBottom < WORLD.YETI_PIVOT_Y + 180) {
      this.drawIcePlatform(ctx, scale, state.time, toScreenX, toScreenY);
      this.drawYeti(ctx, scale, state, toScreenX, toScreenY);
    }

    // 7. Cute cartoon seals on snow ledges
    for (const seal of state.seals) {
      if (seal.y < worldBottom - 90 || seal.y > worldTop + 90) continue;
      this.drawSeal(ctx, seal, scale, state.time, toScreenX, toScreenY);
    }

    // 8. Swing motion trail & guide arc during SWINGING / READY
    if (state.phase === GamePhase.READY || state.phase === GamePhase.SWINGING) {
      this.drawSwingGuide(ctx, scale, state, toScreenX, toScreenY);
    }

    // 9. Flight trail behind Pingu
    if (state.phase === GamePhase.FLYING || state.phase === GamePhase.FALLING) {
      this.drawFlightTrail(ctx, scale, state.flightTrail, toScreenX, toScreenY);
    }

    // 10. Pingu (unless submerged deep after splash)
    if (!state.isSubmerged || state.splashTimer > 0.15) {
      this.drawPingu(ctx, scale, state, toScreenX, toScreenY);
    }

    // 11. Foreground ocean wave crest & cartoon splash ring
    this.drawFrontWater(ctx, width, height, scale, state.time, state.splashTimer, state.pingu.x, toScreenX, toScreenY);

    // 12. Pooled particles (snow puffs, sparks, water droplets, feathers)
    this.drawParticles(ctx, scale, state.particles, toScreenX, toScreenY);

    // 13. Ambient falling snow
    this.drawSnowflakes(ctx, width, height, state.time, state.cameraY);

    // 14. Comic floating score texts
    this.drawFloatingTexts(ctx, scale, state.floatingTexts, toScreenX, toScreenY);
  }

  private drawSky(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    cameraY: number,
    time: number
  ): void {
    const altitudeM = Math.max(0, cameraY / WORLD.UNITS_PER_METRE);
    const skyKey = Math.round(altitudeM / 4);
    if (skyKey !== this.cachedSkyKey || !this.cachedSkyGrad) {
      this.cachedSkyKey = skyKey;
      const highT = clamp((skyKey * 4) / 130, 0, 1);

      const topR = Math.round(lerp(56, 15, highT));
      const topG = Math.round(lerp(148, 38, highT));
      const topB = Math.round(lerp(214, 84, highT));

      const midR = Math.round(lerp(122, 34, highT));
      const midG = Math.round(lerp(198, 92, highT));
      const midB = Math.round(lerp(240, 148, highT));

      const botR = Math.round(lerp(218, 108, highT));
      const botG = Math.round(lerp(244, 174, highT));
      const botB = Math.round(lerp(255, 224, highT));

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, `rgb(${topR},${topG},${topB})`);
      grad.addColorStop(0.56, `rgb(${midR},${midG},${midB})`);
      grad.addColorStop(1, `rgb(${botR},${botG},${botB})`);
      this.cachedSkyGrad = grad;
    }

    ctx.fillStyle = this.cachedSkyGrad;
    ctx.fillRect(0, 0, width, height);

    const highT = clamp(altitudeM / 130, 0, 1);

    // Pre-rendered pale arctic sun halo (100x faster than per-frame radial gradient)
    const sunAlpha = (1 - highT * 0.88) * 0.65;
    if (sunAlpha > 0.04) {
      const sprite = this.ensureSunSprite();
      if (sprite) {
        const sunSize = Math.min(width, height) * 0.62;
        const sunX = width * 0.5 - sunSize * 0.5;
        const sunY = height * (0.28 + Math.min(0.45, altitudeM * 0.004)) - sunSize * 0.5;
        ctx.save();
        ctx.globalAlpha = sunAlpha;
        ctx.drawImage(sprite, sunX, sunY, sunSize, sunSize);
        ctx.restore();
      }
    }

    // Twinkling stars & gentle aurora borealis at higher altitudes
    const starAlpha = clamp((altitudeM - 32) / 55, 0, 0.9);
    if (starAlpha > 0.02) {
      ctx.fillStyle = '#ffffff';
      for (const s of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(time * 2.2 + s.phase);
        ctx.globalAlpha = starAlpha * twinkle;
        ctx.fillRect(s.x * width, s.y * height, s.size * 1.4, s.size * 1.4);
      }
      ctx.globalAlpha = 1;
    }

    const auroraAlpha = clamp((altitudeM - 48) / 70, 0, 0.24);
    if (auroraAlpha > 0.02) {
      ctx.save();
      for (let band = 0; band < 2; band++) {
        const baseY = height * (0.22 + band * 0.14);
        ctx.fillStyle = band === 0
          ? `rgba(88, 245, 206, ${auroraAlpha})`
          : `rgba(125, 212, 255, ${auroraAlpha * 0.78})`;
        ctx.beginPath();
        ctx.moveTo(0, baseY + 46);
        for (let x = 0; x <= width; x += 64) {
          const wave = Math.sin(x * 0.006 + time * 0.7 + band * 2.1) * 24;
          ctx.lineTo(x, baseY + wave - 22);
        }
        for (let x = width; x >= 0; x -= 64) {
          const wave = Math.sin(x * 0.006 + time * 0.7 + band * 2.1) * 24;
          ctx.lineTo(x, baseY + wave + 24);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawClouds(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scale: number,
    cameraY: number,
    time: number,
    _toScreenY: (wy: number) => number
  ): void {
    const parallax = 0.28;
    for (const c of this.clouds) {
      const wrappedX = ((((c.x + time * c.speed) + 1.2) % 2.4) + 2.4) % 2.4 - 1.2;
      const sx = width * 0.5 + wrappedX * width * 0.55;
      const sy = height * 0.5 - (c.y - cameraY * parallax) * scale;
      if (sy < -100 || sy > height + 100) continue;

      const r = 24 * c.scale * scale;
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(sx, sy, r * 1.15, 0, Math.PI * 2);
      ctx.arc(sx - r * 1.05, sy + r * 0.22, r * 0.85, 0, Math.PI * 2);
      ctx.arc(sx + r * 1.05, sy + r * 0.24, r * 0.88, 0, Math.PI * 2);
      ctx.arc(sx - r * 0.45, sy - r * 0.32, r * 0.82, 0, Math.PI * 2);
      ctx.arc(sx + r * 0.45, sy - r * 0.28, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawMountains(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scale: number,
    cameraY: number,
    toScreenX: (wx: number) => number,
    _toScreenY: (wy: number) => number
  ): void {
    // Parallax horizon shifts smoothly as camera rises
    const baseY = height * 0.5 - (WORLD.WATER_Y - cameraY * 0.42) * scale;
    if (baseY > height + 240) return;

    const peaks = [
      { x: -185, h: 170, w: 120 },
      { x: -75, h: 215, w: 135 },
      { x: 55, h: 185, w: 125 },
      { x: 175, h: 205, w: 130 },
    ];

    // Far pale ridge
    ctx.fillStyle = '#9dd0ee';
    ctx.beginPath();
    ctx.moveTo(0, baseY + 60);
    for (const p of peaks) {
      ctx.lineTo(toScreenX(p.x - p.w), baseY + 20);
      ctx.lineTo(toScreenX(p.x), baseY - p.h * scale);
      ctx.lineTo(toScreenX(p.x + p.w), baseY + 20);
    }
    ctx.lineTo(width, baseY + 60);
    ctx.closePath();
    ctx.fill();

    // Crisp sunlit right slope + snow caps
    for (const p of peaks) {
      const px = toScreenX(p.x);
      const py = baseY - p.h * scale;
      const rightX = toScreenX(p.x + p.w);
      const leftX = toScreenX(p.x - p.w);

      // Sunlit side
      ctx.fillStyle = '#c5e6f8';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(rightX, baseY + 20);
      ctx.lineTo(px + p.w * 0.1 * scale, baseY + 20);
      ctx.closePath();
      ctx.fill();

      // Snow cap
      ctx.fillStyle = '#f2fbff';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + (rightX - px) * 0.34, py + (baseY + 20 - py) * 0.32);
      ctx.lineTo(px + 4 * scale, py + (baseY + 20 - py) * 0.25);
      ctx.lineTo(px - (px - leftX) * 0.3, py + (baseY + 20 - py) * 0.31);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawBackWater(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scale: number,
    time: number,
    toScreenY: (wy: number) => number
  ): void {
    const waterTop = toScreenY(WORLD.WATER_Y + 6);
    if (waterTop > height + 40) return;

    // Horizon ocean body (layered bands — faster than per-frame gradient)
    const waterH = height - waterTop + 20;
    ctx.fillStyle = '#1c78b3';
    ctx.fillRect(0, waterTop - 4, width, waterH * 0.34);
    ctx.fillStyle = '#0e5288';
    ctx.fillRect(0, waterTop - 4 + waterH * 0.32, width, waterH * 0.42);
    ctx.fillStyle = '#062c52';
    ctx.fillRect(0, waterTop - 4 + waterH * 0.72, width, waterH * 0.34);

    // Subtle back wave crest
    ctx.fillStyle = '#2d93ce';
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width + 30; x += 28) {
      const wave = Math.sin(x * 0.018 + time * 1.6) * 4.5 * scale;
      ctx.lineTo(x, waterTop + wave);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Small background ice floes bobbing
    const floePositions = [0.34, 0.67];
    for (let i = 0; i < floePositions.length; i++) {
      const fx = width * floePositions[i];
      const bob = Math.sin(time * 1.9 + i * 2.4) * 2.5 * scale;
      const fy = waterTop + 6 * scale + bob;
      ctx.fillStyle = '#e7f8ff';
      ctx.beginPath();
      ctx.ellipse(fx, fy, 26 * scale, 6 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a4dcf5';
      ctx.beginPath();
      ctx.ellipse(fx, fy + 3 * scale, 24 * scale, 4 * scale, 0, 0, Math.PI);
      ctx.fill();
    }
  }

  private drawFrontWater(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scale: number,
    time: number,
    splashTimer: number,
    splashX: number,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    const waterTop = toScreenY(WORLD.WATER_Y - 10);
    if (waterTop > height + 40) return;

    ctx.fillStyle = 'rgba(14, 88, 142, 0.94)';

    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width + 32; x += 24) {
      const wave = Math.sin(x * 0.022 - time * 2.1) * 4 * scale;
      ctx.lineTo(x, waterTop + wave);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Crisp foamy top line
    ctx.strokeStyle = 'rgba(232, 249, 255, 0.72)';
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.beginPath();
    for (let x = 0; x <= width + 32; x += 24) {
      const wave = Math.sin(x * 0.022 - time * 2.1) * 4 * scale;
      if (x === 0) ctx.moveTo(x, waterTop + wave);
      else ctx.lineTo(x, waterTop + wave);
    }
    ctx.stroke();

    // Cartoon water splash crown when Pingu plunges in
    if (splashTimer > 0) {
      const t = 1 - clamp(splashTimer / 0.9, 0, 1);
      const sx = toScreenX(splashX);
      const sy = toScreenY(WORLD.WATER_Y - 2);
      const spread = (18 + t * 54) * scale;
      const crownH = Math.sin(t * Math.PI) * 58 * scale;
      const alpha = clamp(1 - t * 0.95, 0, 1);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#e7f9ff';
      ctx.strokeStyle = '#6ec3eb';
      ctx.lineWidth = Math.max(1.5, 2 * scale);

      ctx.beginPath();
      ctx.moveTo(sx - spread, sy + 4 * scale);
      ctx.quadraticCurveTo(sx - spread * 0.85, sy - crownH * 0.9, sx - spread * 0.45, sy - crownH * 0.35);
      ctx.quadraticCurveTo(sx - spread * 0.25, sy - crownH * 1.25, sx, sy - crownH * 0.42);
      ctx.quadraticCurveTo(sx + spread * 0.28, sy - crownH * 1.2, sx + spread * 0.46, sy - crownH * 0.35);
      ctx.quadraticCurveTo(sx + spread * 0.85, sy - crownH * 0.88, sx + spread, sy + 4 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawIceWall(
    ctx: CanvasRenderingContext2D,
    side: 'left' | 'right',
    width: number,
    height: number,
    scale: number,
    worldBottom: number,
    worldTop: number,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number,
    bestHeightMetres: number
  ): void {
    const isLeft = side === 'left';
    const wallEdgeX = toScreenX(isLeft ? -WORLD.HALF_GAP : WORLD.HALF_GAP);
    const outerX = isLeft ? -10 : width + 10;
    const dir = isLeft ? -1 : 1; // points into the wall mass

    ctx.fillStyle = (isLeft ? this.leftWallGrad : this.rightWallGrad) || '#6ab6e3';
    ctx.beginPath();
    ctx.moveTo(outerX, -20);
    ctx.lineTo(wallEdgeX, -20);
    ctx.lineTo(wallEdgeX, height + 20);
    ctx.lineTo(outerX, height + 20);
    ctx.closePath();
    ctx.fill();

    // Faceted repeating crystalline strata chunks
    const bandH = 140;
    const firstBand = Math.floor(worldBottom / bandH) - 1;
    const lastBand = Math.ceil(worldTop / bandH) + 1;

    for (let b = firstBand; b <= lastBand; b++) {
      const wy0 = b * bandH;
      const sy0 = toScreenY(wy0);
      const sy1 = toScreenY(wy0 + bandH);
      const seed = Math.abs((b * 37 + (isLeft ? 11 : 29)) % 100);
      const inset = (14 + (seed % 26)) * scale;

      // Translucent diagonal ice facet
      ctx.fillStyle = seed % 2 === 0 ? 'rgba(232, 249, 255, 0.36)' : 'rgba(26, 92, 148, 0.22)';
      ctx.beginPath();
      ctx.moveTo(wallEdgeX, sy0);
      ctx.lineTo(wallEdgeX + dir * inset * 2.8, sy0 - bandH * 0.42 * scale);
      ctx.lineTo(wallEdgeX + dir * inset * 1.4, sy1);
      ctx.lineTo(wallEdgeX, sy1);
      ctx.closePath();
      ctx.fill();

      // Deeper outer facet for desktop wide-screen richness
      const deepOffset = (55 + (seed % 48)) * scale;
      ctx.fillStyle = seed % 3 === 0 ? 'rgba(205, 240, 255, 0.16)' : 'rgba(18, 62, 108, 0.18)';
      ctx.beginPath();
      ctx.moveTo(wallEdgeX + dir * deepOffset, sy0);
      ctx.lineTo(outerX, sy0 - bandH * 0.28 * scale);
      ctx.lineTo(outerX, sy1);
      ctx.lineTo(wallEdgeX + dir * (deepOffset * 0.72), sy1);
      ctx.closePath();
      ctx.fill();

      // Crisp inner beveled edge bump
      ctx.fillStyle = '#e8f9ff';
      ctx.beginPath();
      ctx.moveTo(wallEdgeX, sy0);
      ctx.lineTo(wallEdgeX - dir * 5 * scale, (sy0 + sy1) * 0.5);
      ctx.lineTo(wallEdgeX, sy1);
      ctx.lineTo(wallEdgeX + dir * 10 * scale, sy1);
      ctx.lineTo(wallEdgeX + dir * 13 * scale, (sy0 + sy1) * 0.5);
      ctx.lineTo(wallEdgeX + dir * 10 * scale, sy0);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp outer cartoon contour along vertical cliff face
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.beginPath();
    ctx.moveTo(wallEdgeX, -10);
    ctx.lineTo(wallEdgeX, height + 10);
    ctx.stroke();

    // Subtle specular highlight strip just inside the cliff edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(2, 4 * scale);
    ctx.beginPath();
    ctx.moveTo(wallEdgeX + dir * 6 * scale, -10);
    ctx.lineTo(wallEdgeX + dir * 6 * scale, height + 10);
    ctx.stroke();

    // Altitude marker flags on the left wall every 10m
    if (isLeft) {
      const startM = Math.max(10, Math.floor(unitsToMetres(worldBottom) / 10) * 10);
      const endM = Math.ceil(unitsToMetres(worldTop) / 10) * 10;
      for (let m = startM; m <= endM; m += 10) {
        const wy = m * WORLD.UNITS_PER_METRE;
        const sy = toScreenY(wy);
        if (sy < -40 || sy > height + 40) continue;

        const isMajor = m % 50 === 0;
        const tickLen = (isMajor ? 34 : 20) * scale;
        ctx.strokeStyle = isMajor ? '#ff8b3d' : 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = Math.max(1.5, (isMajor ? 3 : 2) * scale);
        ctx.beginPath();
        ctx.moveTo(wallEdgeX, sy);
        ctx.lineTo(wallEdgeX - tickLen, sy);
        ctx.stroke();

        ctx.font = `700 ${Math.max(10, Math.round((isMajor ? 13 : 11) * scale))}px Fredoka, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isMajor ? '#ffe082' : '#f2fbff';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = Math.max(2, 3 * scale);
        ctx.strokeText(`${m}m`, wallEdgeX - tickLen - 6 * scale, sy);
        ctx.fillText(`${m}m`, wallEdgeX - tickLen - 6 * scale, sy);
      }

      // Personal best height banner line across canyon!
      if (bestHeightMetres > 0) {
        const bestY = toScreenY(bestHeightMetres * WORLD.UNITS_PER_METRE);
        if (bestY > -30 && bestY < height + 30) {
          ctx.save();
          ctx.setLineDash([8 * scale, 6 * scale]);
          ctx.strokeStyle = 'rgba(255, 211, 77, 0.85)';
          ctx.lineWidth = Math.max(1.5, 2.5 * scale);
          ctx.beginPath();
          ctx.moveTo(wallEdgeX, bestY);
          ctx.lineTo(toScreenX(WORLD.HALF_GAP), bestY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.font = `700 ${Math.max(11, Math.round(12 * scale))}px Fredoka, sans-serif`;
          ctx.textAlign = 'right';
          ctx.fillStyle = '#ffd34d';
          ctx.strokeStyle = OUTLINE;
          ctx.lineWidth = Math.max(2, 3 * scale);
          const label = `BEST ${bestHeightMetres}m`;
          ctx.strokeText(label, toScreenX(WORLD.HALF_GAP) - 10 * scale, bestY - 10 * scale);
          ctx.fillText(label, toScreenX(WORLD.HALF_GAP) - 10 * scale, bestY - 10 * scale);
          ctx.restore();
        }
      }
    }
  }

  private drawIcePlatform(
    ctx: CanvasRenderingContext2D,
    scale: number,
    time: number,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    const bob = Math.sin(time * 2.1) * 2.2;
    const cx = toScreenX(WORLD.YETI_X);
    const cy = toScreenY(WORLD.PLATFORM_Y + bob);
    const w = 154 * scale;
    const h = 34 * scale;

    ctx.save();
    // Submerged icy base
    ctx.fillStyle = '#6ec3ec';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.52, cy);
    ctx.lineTo(cx - w * 0.44, cy + h * 0.9);
    ctx.lineTo(cx - w * 0.14, cy + h * 1.15);
    ctx.lineTo(cx + w * 0.22, cy + h * 1.08);
    ctx.lineTo(cx + w * 0.46, cy + h * 0.85);
    ctx.lineTo(cx + w * 0.52, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Facet shadow on right side of block
    ctx.fillStyle = '#479fcf';
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.12, cy + h * 0.15);
    ctx.lineTo(cx + w * 0.22, cy + h * 1.06);
    ctx.lineTo(cx + w * 0.45, cy + h * 0.83);
    ctx.lineTo(cx + w * 0.5, cy + h * 0.05);
    ctx.closePath();
    ctx.fill();

    // Crisp snowy top surface
    ctx.fillStyle = '#f5fcff';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(2, 2.8 * scale);
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.55, 13 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawYeti(
    ctx: CanvasRenderingContext2D,
    scale: number,
    state: RenderState,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    const { yeti, pingu, phase, time } = state;
    const bob = Math.sin(time * 2.1) * 2.2;
    const breathe = Math.sin(time * 3.1) * 1.8;
    const swingTilt =
      phase === GamePhase.SWINGING
        ? Math.cos(yeti.swingAngle) * 0.08
        : yeti.throwFollowThrough * -0.18;

    const baseX = toScreenX(WORLD.YETI_X);
    const baseY = toScreenY(WORLD.PLATFORM_Y + bob);
    const shoulderX = toScreenX(WORLD.YETI_X);
    const shoulderY = toScreenY(WORLD.YETI_PIVOT_Y + bob);

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(swingTilt);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const lw = Math.max(2, 3 * scale);

    // Subtle soft ground shadow on ice floe
    ctx.fillStyle = 'rgba(20, 74, 118, 0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 2 * scale, 48 * scale, 10 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sturdy furry legs & blue feet
    ctx.fillStyle = '#5bb8e8';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    // Left foot
    ctx.beginPath();
    ctx.ellipse(-26 * scale, -4 * scale, 18 * scale, 11 * scale, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Right foot
    ctx.beginPath();
    ctx.ellipse(26 * scale, -4 * scale, 18 * scale, 11 * scale, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Main plump fluffy torso
    ctx.fillStyle = '#f4fafe';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(-48 * scale, -18 * scale);
    ctx.quadraticCurveTo(-60 * scale, (-68 + breathe) * scale, -42 * scale, (-104 + breathe) * scale);
    ctx.quadraticCurveTo(-24 * scale, (-126 + breathe) * scale, 0, (-126 + breathe) * scale);
    ctx.quadraticCurveTo(24 * scale, (-126 + breathe) * scale, 42 * scale, (-104 + breathe) * scale);
    ctx.quadraticCurveTo(60 * scale, (-68 + breathe) * scale, 48 * scale, -18 * scale);
    ctx.quadraticCurveTo(24 * scale, -8 * scale, 0, -10 * scale);
    ctx.quadraticCurveTo(-24 * scale, -8 * scale, -48 * scale, -18 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle cool belly shade
    ctx.fillStyle = '#d7eef9';
    ctx.beginPath();
    ctx.ellipse(0, (-52 + breathe) * scale, 31 * scale, 36 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fluffy shoulder fur tufts
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-26 * scale, (-120 + breathe) * scale);
    ctx.lineTo(-10 * scale, (-136 + breathe) * scale);
    ctx.lineTo(0, (-124 + breathe) * scale);
    ctx.lineTo(10 * scale, (-138 + breathe) * scale);
    ctx.lineTo(24 * scale, (-120 + breathe) * scale);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    ctx.fill();
    ctx.stroke();

    // Cute curved horns
    ctx.fillStyle = '#ffcb74';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    // Left horn
    ctx.beginPath();
    ctx.moveTo(-28 * scale, (-118 + breathe) * scale);
    ctx.quadraticCurveTo(-48 * scale, (-132 + breathe) * scale, -40 * scale, (-146 + breathe) * scale);
    ctx.quadraticCurveTo(-26 * scale, (-136 + breathe) * scale, -18 * scale, (-122 + breathe) * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Right horn
    ctx.beginPath();
    ctx.moveTo(28 * scale, (-118 + breathe) * scale);
    ctx.quadraticCurveTo(48 * scale, (-132 + breathe) * scale, 40 * scale, (-146 + breathe) * scale);
    ctx.quadraticCurveTo(26 * scale, (-136 + breathe) * scale, 18 * scale, (-122 + breathe) * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Blue friendly face patch
    ctx.fillStyle = '#6ec3ec';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.8, 2.4 * scale);
    ctx.beginPath();
    ctx.ellipse(0, (-98 + breathe) * scale, 31 * scale, 22 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rosy cheeks
    ctx.fillStyle = 'rgba(255, 138, 152, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-18 * scale, (-92 + breathe) * scale, 6 * scale, 3.8 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(18 * scale, (-92 + breathe) * scale, 6 * scale, 3.8 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes tracking Pingu
    const lookDx = clamp(pingu.x - WORLD.YETI_X, -200, 200) / 200;
    const lookDy = clamp(pingu.y - WORLD.YETI_PIVOT_Y, -120, 420) / 420;
    const isBlinking = yeti.blinkTimer < 0;

    for (const side of [-1, 1]) {
      const ex = side * 12 * scale;
      const ey = (-103 + breathe) * scale;
      if (isBlinking) {
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = Math.max(2, 2.6 * scale);
        ctx.beginPath();
        ctx.moveTo(ex - 6 * scale, ey);
        ctx.lineTo(ex + 6 * scale, ey);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = Math.max(1.6, 2 * scale);
        ctx.beginPath();
        ctx.arc(ex, ey, 7.5 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = OUTLINE;
        ctx.beginPath();
        ctx.arc(ex + lookDx * 2.5 * scale, ey - lookDy * 2.5 * scale, 3.5 * scale, 0, Math.PI * 2);
        ctx.fill();

        // Sparkle highlight
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + lookDx * 2.5 * scale - 1.2 * scale, ey - lookDy * 2.5 * scale - 1.2 * scale, 1.3 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Expressive eyebrows
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(2, 2.8 * scale);
    if (yeti.expression === 'effort') {
      ctx.beginPath();
      ctx.moveTo(-20 * scale, (-115 + breathe) * scale);
      ctx.lineTo(-6 * scale, (-111 + breathe) * scale);
      ctx.moveTo(20 * scale, (-115 + breathe) * scale);
      ctx.lineTo(6 * scale, (-111 + breathe) * scale);
      ctx.stroke();
    } else if (yeti.expression === 'cheer') {
      ctx.beginPath();
      ctx.arc(-12 * scale, (-112 + breathe) * scale, 7 * scale, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(12 * scale, (-112 + breathe) * scale, 7 * scale, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }

    // Mouth
    ctx.fillStyle = '#123150';
    if (yeti.expression === 'effort') {
      ctx.beginPath();
      ctx.ellipse(0, (-87 + breathe) * scale, 8 * scale, 6 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (yeti.expression === 'cheer') {
      ctx.beginPath();
      ctx.arc(0, (-90 + breathe) * scale, 11 * scale, 0.1, Math.PI - 0.1);
      ctx.closePath();
      ctx.fill();
      // Cute pink tongue
      ctx.fillStyle = '#ff7d91';
      ctx.beginPath();
      ctx.ellipse(0, (-83 + breathe) * scale, 6 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = Math.max(2, 2.5 * scale);
      ctx.beginPath();
      ctx.arc(0, (-92 + breathe) * scale, 10 * scale, 0.25, Math.PI - 0.25);
      ctx.stroke();
    }

    ctx.restore();

    // Both arms drawn in world space so Yeti holds, swings & throws Pingu with two hands!
    const isReleased =
      phase === GamePhase.FLYING || phase === GamePhase.FALLING || phase === GamePhase.RESULTS;
    const heldPos = getHeldPinguPosition(yeti);
    const followOffset = yeti.throwFollowThrough * 0.45;
    const armLenFollow = WORLD.YETI_ARM_LENGTH * 0.85;

    const arms: Array<{ shoulderOffX: number; targetX: number; targetY: number }> = isReleased
      ? [
          {
            // Right arm raised up-right in cheer follow-through
            shoulderOffX: 30,
            targetX: WORLD.YETI_X + Math.cos(0.95 - followOffset) * armLenFollow,
            targetY: WORLD.YETI_PIVOT_Y + Math.sin(0.95 - followOffset) * armLenFollow + bob,
          },
          {
            // Left arm raised up-left in cheer follow-through
            shoulderOffX: -30,
            targetX: WORLD.YETI_X + Math.cos(Math.PI - 0.95 + followOffset) * armLenFollow,
            targetY: WORLD.YETI_PIVOT_Y + Math.sin(Math.PI - 0.95 + followOffset) * armLenFollow + bob,
          },
        ]
      : [
          {
            // Right hand cupping right side of Pingu
            shoulderOffX: 30,
            targetX: heldPos.x + 11,
            targetY: heldPos.y + bob,
          },
          {
            // Left hand cupping left side of Pingu
            shoulderOffX: -30,
            targetX: heldPos.x - 11,
            targetY: heldPos.y + bob,
          },
        ];

    ctx.save();
    ctx.lineCap = 'round';
    for (const arm of arms) {
      const handX = toScreenX(arm.targetX);
      const handY = toScreenY(arm.targetY);
      const sx = shoulderX + arm.shoulderOffX * scale;
      const sy = shoulderY + 14 * scale;

      // Outline stroke
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 26 * scale;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      // Fluffy arm fill
      ctx.strokeStyle = '#f4fafe';
      ctx.lineWidth = 20 * scale;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      // Blue Yeti mitten hand
      ctx.fillStyle = '#5bb8e8';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = Math.max(2, 2.6 * scale);
      ctx.beginPath();
      ctx.arc(handX, handY, 11.5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSwingGuide(
    ctx: CanvasRenderingContext2D,
    scale: number,
    state: RenderState,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    const cx = toScreenX(WORLD.YETI_X);
    const cy = toScreenY(WORLD.YETI_PIVOT_Y);
    const r = WORLD.YETI_ARM_LENGTH * scale;

    ctx.save();

    if (state.phase === GamePhase.READY) {
      // Gentle dotted circular orbit hint showing swing path
      ctx.setLineDash([6 * scale, 7 * scale]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = Math.max(2, 2.6 * scale);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    // Golden sweet-spot arc around 3 o'clock (canvas angle -0.55 to +0.55 because Y is inverted)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = Math.max(4, 7 * scale);
    ctx.beginPath();
    ctx.arc(cx, cy, r + 14 * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Momentum build-up progress ring around Yeti (reflects real calibrated 0-100% power)
    const pwr = clamp(state.yeti.swingPower, 0, 1);
    const atMax = pwr >= 0.995;
    const momSweep = Math.min(Math.PI * 2, pwr * Math.PI * 2);
    if (momSweep > 0.05) {
      let ringColor = '#48c3f7';
      if (atMax) {
        ringColor = Math.sin(state.time * 24) > 0 ? '#fff3a1' : '#ffd33d';
      } else if (pwr >= 0.8) {
        ringColor = '#ff922b';
      } else if (pwr >= 0.6) {
        ringColor = '#ffd33d';
      } else if (pwr >= 0.4) {
        ringColor = '#7cf266';
      } else if (pwr >= 0.2) {
        ringColor = '#4bd49c';
      }

      ctx.strokeStyle = ringColor;
      ctx.lineWidth = Math.max(4, (atMax ? 9 : 6.5) * scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5 * scale, -Math.PI * 0.5, -Math.PI * 0.5 + momSweep);
      ctx.stroke();
    }

    // Thrilling pulsing aura & orbiting sparks when 100% MAX POWER is reached
    if (atMax) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 18);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 226, 98, ${0.42 + pulse * 0.45})`;
      ctx.lineWidth = Math.max(3, (5 + pulse * 5) * scale);
      ctx.beginPath();
      ctx.arc(cx, cy, r + (24 + pulse * 8) * scale, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 6; i++) {
        const sparkAngle = state.time * 5.2 + (i * Math.PI) / 3;
        const sr = r + (28 + Math.sin(state.time * 12 + i) * 5) * scale;
        const sx = cx + Math.cos(sparkAngle) * sr;
        const sy = cy + Math.sin(sparkAngle) * sr;
        ctx.fillStyle = i % 2 === 0 ? '#fff9c4' : '#ffd33d';
        ctx.beginPath();
        ctx.arc(sx, sy, (3.2 + pulse * 2.2) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Golden strongest-launch timing window on the left side (9 o'clock, CW tangent pointing UP)
    const angle = normalizeAngle(state.yeti.swingAngle);
    const inIdealWindow = -Math.cos(angle) >= 0.89;
    ctx.strokeStyle = inIdealWindow ? 'rgba(255, 240, 128, 1)' : 'rgba(255, 206, 56, 0.9)';
    ctx.lineWidth = Math.max(6, (inIdealWindow ? 14 : 10) * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 16 * scale, Math.PI - 0.46, Math.PI + 0.46);
    ctx.stroke();

    // Motion trail behind Pingu
    const trail = state.swingTrail;
    for (let i = 1; i < trail.length; i++) {
      const a = i / trail.length;
      ctx.strokeStyle = atMax
        ? `rgba(255, 224, 102, ${a * 0.72})`
        : `rgba(255, 255, 255, ${a * 0.6})`;
      ctx.lineWidth = Math.max(2, a * (atMax ? 15 : 12) * scale);
      ctx.beginPath();
      ctx.moveTo(toScreenX(trail[i - 1].x), toScreenY(trail[i - 1].y));
      ctx.lineTo(toScreenX(trail[i].x), toScreenY(trail[i].y));
      ctx.stroke();
    }

    // Launch arrow derived directly from the real launch velocity physics vector
    const preview = calculateLaunchVelocity(
      angle,
      state.yeti.swingPower,
      state.yeti.swingSpeed,
      state.yeti.momentum
    );
    const pMag = Math.hypot(preview.vx, preview.vy) || 1;
    const tx = preview.vx / pMag;
    const ty = preview.vy / pMag;
    const align = -Math.cos(angle);
    const arrowColor =
      align >= 0.89 ? '#ffd33d' : align >= 0.5 ? '#5be8a9' : align >= 0.08 ? '#75d4ff' : '#ff7b7b';

    const px = toScreenX(state.pingu.x);
    const py = toScreenY(state.pingu.y);
    const len = (28 + state.yeti.swingPower * 68) * scale;
    const ex = px + tx * len;
    const ey = py - ty * len;

    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(5, 8 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.strokeStyle = arrowColor;
    ctx.lineWidth = Math.max(3, 4.5 * scale);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Arrowhead
    const headAngle = Math.atan2(ey - py, ex - px);
    const headLen = 12 * scale;
    ctx.fillStyle = arrowColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - Math.cos(headAngle - 0.55) * headLen, ey - Math.sin(headAngle - 0.55) * headLen);
    ctx.lineTo(ex - Math.cos(headAngle + 0.55) * headLen, ey - Math.sin(headAngle + 0.55) * headLen);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawFlightTrail(
    ctx: CanvasRenderingContext2D,
    scale: number,
    trail: Array<{ x: number; y: number }>,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    if (trail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = i / trail.length;
      ctx.strokeStyle = `rgba(255, 255, 255, ${a * 0.42})`;
      ctx.lineWidth = Math.max(1.5, a * 11 * scale);
      ctx.beginPath();
      ctx.moveTo(toScreenX(trail[i - 1].x), toScreenY(trail[i - 1].y));
      ctx.lineTo(toScreenX(trail[i].x), toScreenY(trail[i].y));
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPingu(
    ctx: CanvasRenderingContext2D,
    scale: number,
    state: RenderState,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    const { pingu } = state;
    const bobOffset =
      state.phase === GamePhase.READY || state.phase === GamePhase.MENU
        ? Math.sin(state.time * 2.1) * 2.2
        : 0;
    const sx = toScreenX(pingu.x);
    const sy = toScreenY(pingu.y + bobOffset);
    const r = WORLD.PINGU_RADIUS * scale;
    const lw = Math.max(2, 2.6 * scale);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(pingu.angle);
    ctx.scale(pingu.squashX, pingu.squashY);

    // Flapping stubby wings
    const flap = Math.sin(pingu.flapPhase) * 0.45;
    ctx.fillStyle = '#1b2d45';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * r * 0.85, 0);
      ctx.rotate(side * (-0.35 + flap));
      ctx.beginPath();
      ctx.ellipse(side * r * 0.25, 0, r * 0.3, r * 0.56, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Bright orange webbed feet
    ctx.fillStyle = '#ff922b';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.42, r * 0.92, r * 0.36, r * 0.22, side * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Plump black-navy penguin body
    ctx.fillStyle = pingu.hitFlash > 0.14 ? '#ffffff' : '#1d324d';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.94, r * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft white belly
    ctx.fillStyle = '#f8fdff';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.15, r * 0.64, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive eyes
    for (const side of [-1, 1]) {
      const ex = side * r * 0.3;
      const ey = -r * 0.32;
      if (pingu.expression === 'excited') {
        ctx.strokeStyle = '#123150';
        ctx.lineWidth = Math.max(1.8, 2.4 * scale);
        ctx.beginPath();
        ctx.arc(ex, ey + r * 0.08, r * 0.18, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = Math.max(1.2, 1.8 * scale);
        ctx.beginPath();
        ctx.arc(ex, ey, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0f243a';
        const pxOff = pingu.expression === 'dizzy' ? Math.sin(state.time * 18 + side) * r * 0.07 : 0;
        ctx.beginPath();
        ctx.arc(ex + pxOff, ey, r * 0.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + pxOff - r * 0.04, ey - r * 0.04, r * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Rosy cheeks
    ctx.fillStyle = 'rgba(255, 130, 150, 0.52)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.48, -r * 0.14, r * 0.14, r * 0.08, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.48, -r * 0.14, r * 0.14, r * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute orange beak
    ctx.fillStyle = '#ff981a';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.4, 2 * scale);
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.12);
    ctx.lineTo(0, r * 0.14);
    ctx.lineTo(r * 0.24, -r * 0.12);
    ctx.quadraticCurveTo(0, -r * 0.24, -r * 0.24, -r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawSeal(
    ctx: CanvasRenderingContext2D,
    seal: Seal,
    scale: number,
    time: number,
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    const sx = toScreenX(seal.x);
    const sy = toScreenY(seal.y);
    const wallX = toScreenX(seal.side === 'left' ? -WORLD.HALF_GAP : WORLD.HALF_GAP);
    const facing = seal.side === 'left' ? 1 : -1;
    const lw = Math.max(1.8, 2.5 * scale);

    // 1. Sculpted snow-covered ice ledge anchored to wall
    const ledgeY = toScreenY(seal.ledgeY);
    const ledgeOuterX = sx + facing * 34 * scale;

    ctx.save();
    // Hanging icicles underneath ledge
    ctx.fillStyle = '#d4f3ff';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1.4, 2 * scale);
    for (let i = 0; i < 3; i++) {
      const ix = lerp(wallX + facing * 12 * scale, ledgeOuterX - facing * 8 * scale, i / 2);
      const icicleH = (12 + ((seal.id + i * 3) % 10)) * scale;
      ctx.beginPath();
      ctx.moveTo(ix - 5 * scale, ledgeY + 11 * scale);
      ctx.lineTo(ix, ledgeY + 11 * scale + icicleH);
      ctx.lineTo(ix + 5 * scale, ledgeY + 11 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Ledge ice wedge
    ctx.fillStyle = '#73c7ef';
    ctx.beginPath();
    ctx.moveTo(wallX, ledgeY - 4 * scale);
    ctx.lineTo(ledgeOuterX, ledgeY - 2 * scale);
    ctx.quadraticCurveTo(ledgeOuterX - facing * 14 * scale, ledgeY + 20 * scale, wallX, ledgeY + 26 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Thick snowy cap on top
    ctx.fillStyle = '#f5fcff';
    ctx.beginPath();
    ctx.moveTo(wallX, ledgeY - 7 * scale);
    ctx.lineTo(ledgeOuterX + facing * 4 * scale, ledgeY - 4 * scale);
    ctx.quadraticCurveTo(ledgeOuterX + facing * 2 * scale, ledgeY + 9 * scale, ledgeOuterX - facing * 12 * scale, ledgeY + 7 * scale);
    ctx.quadraticCurveTo(sx, ledgeY + 11 * scale, wallX, ledgeY + 7 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 2. Cute Cartoon Seal with springy bounce squash-and-stretch!
    const idleBob = Math.sin(time * 2.8 + seal.idleOffset) * 1.8 * scale;
    let squashX = 1;
    let squashY = 1;
    let lift = 0;

    if (seal.bounceTimer > 0) {
      const t = seal.bounceTimer / 0.55; // 1 -> 0
      const wobble = Math.sin((1 - t) * Math.PI * 3.5) * t;
      squashX = 1 + wobble * 0.36;
      squashY = 1 - wobble * 0.34;
      lift = -Math.sin(t * Math.PI) * 10 * scale;
    }

    const r = seal.radius * scale;

    ctx.save();
    ctx.translate(sx, sy + idleBob + lift + 12 * scale);
    ctx.scale(facing * squashX, squashY);
    ctx.translate(0, -12 * scale);

    // Body colors by variant
    const bodyColor =
      seal.variant === SealVariant.SCARF
        ? '#9aa8b8'
        : seal.variant === SealVariant.WHISKER
        ? '#8da3b8'
        : '#a6afb8';
    const bellyColor = '#e9eef2';

    // Perky tail flipper behind
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.ellipse(-r * 0.96, r * 0.14, r * 0.34, r * 0.2, -0.55 + Math.sin(time * 4 + seal.idleOffset) * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Round plump seal body (bouncy trampoline shape!)
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(-r * 0.08, r * 0.14, r * 0.94, r * 0.64, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Lighter soft belly
    ctx.fillStyle = bellyColor;
    ctx.beginPath();
    ctx.ellipse(r * 0.05, r * 0.34, r * 0.68, r * 0.34, -0.05, 0, Math.PI * 2);
    ctx.fill();

    // Spots for SPOT variant
    if (seal.variant === SealVariant.SPOT) {
      ctx.fillStyle = 'rgba(72, 86, 102, 0.42)';
      ctx.beginPath();
      ctx.arc(-r * 0.35, -r * 0.02, r * 0.13, 0, Math.PI * 2);
      ctx.arc(-r * 0.08, -r * 0.16, r * 0.1, 0, Math.PI * 2);
      ctx.arc(-r * 0.56, r * 0.18, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cozy knitted scarf for SCARF variant
    if (seal.variant === SealVariant.SCARF) {
      ctx.fillStyle = '#e8505b';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = Math.max(1.5, 2 * scale);
      ctx.beginPath();
      ctx.ellipse(r * 0.3, r * 0.12, r * 0.42, r * 0.16, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Fluttering scarf tail
      const wave = Math.sin(time * 5 + seal.idleOffset) * 3 * scale;
      ctx.beginPath();
      ctx.moveTo(r * 0.1, r * 0.16);
      ctx.quadraticCurveTo(-r * 0.18, r * 0.25 + wave, -r * 0.38, r * 0.45 + wave);
      ctx.lineTo(-r * 0.24, r * 0.56 + wave);
      ctx.quadraticCurveTo(-r * 0.04, r * 0.34 + wave, r * 0.2, r * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Round cute head tilted cheerfully upward
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(r * 0.5, -r * 0.32, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Plump snout/muzzle
    ctx.fillStyle = bellyColor;
    ctx.beginPath();
    ctx.ellipse(r * 0.72, -r * 0.2, r * 0.3, r * 0.2, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute dark button nose
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.ellipse(r * 0.9, -r * 0.27, r * 0.11, r * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive whiskers
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    const whiskerLen = seal.variant === SealVariant.WHISKER ? r * 0.48 : r * 0.36;
    ctx.beginPath();
    ctx.moveTo(r * 0.76, -r * 0.18);
    ctx.lineTo(r * 0.76 + whiskerLen, -r * 0.25);
    ctx.moveTo(r * 0.76, -r * 0.13);
    ctx.lineTo(r * 0.76 + whiskerLen * 0.95, -r * 0.08);
    ctx.stroke();

    // Rosy cheek
    ctx.fillStyle = 'rgba(255, 145, 165, 0.55)';
    ctx.beginPath();
    ctx.ellipse(r * 0.46, -r * 0.16, r * 0.11, r * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes (cheer ^ ^ when bouncing!)
    const isCheering = seal.bounceTimer > 0.05;
    const isBlinking = seal.blinkTimer < 0;
    const ex = r * 0.58;
    const ey = -r * 0.44;
    if (isCheering) {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = Math.max(1.8, 2.5 * scale);
      ctx.beginPath();
      ctx.arc(ex, ey + r * 0.06, r * 0.14, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (isBlinking) {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = Math.max(1.6, 2.2 * scale);
      ctx.beginPath();
      ctx.moveTo(ex - r * 0.1, ey);
      ctx.lineTo(ex + r * 0.1, ey);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#0f243a';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - r * 0.03, ey - r * 0.04, r * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }

    // Little front flipper waving cheerfully
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = lw;
    const flipperAngle = isCheering
      ? -0.9 + Math.sin(time * 22) * 0.28
      : 0.4 + Math.sin(time * 2.5 + seal.idleOffset) * 0.16;
    ctx.save();
    ctx.translate(r * 0.12, r * 0.34);
    ctx.rotate(flipperAngle);
    ctx.beginPath();
    ctx.ellipse(r * 0.18, r * 0.1, r * 0.32, r * 0.15, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    scale: number,
    particles: Particle[],
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    ctx.save();
    for (const p of particles) {
      if (!p.active) continue;
      const t = clamp(p.life / p.maxLife, 0, 1);
      const sx = toScreenX(p.x);
      const sy = toScreenY(p.y);

      ctx.globalAlpha = t;
      if (p.kind === 'ring') {
        const radius = p.size * (1.8 - t * 1.1) * scale;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 4 * t * scale);
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, p.size * t * scale, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, sy, p.size * (0.5 + 0.5 * t) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawSnowflakes(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    cameraY: number
  ): void {
    ctx.save();
    const camShift = (cameraY * 0.0005) % 1;
    for (const s of this.snowflakes) {
      const yNorm = (((s.y + time * s.speedY + camShift) % 1) + 1) % 1;
      const xNorm = s.x + Math.sin(time * s.driftFreq + s.phase) * s.driftAmp;
      ctx.fillStyle = `rgba(255, 255, 255, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(xNorm * width, yNorm * height, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFloatingTexts(
    ctx: CanvasRenderingContext2D,
    scale: number,
    texts: FloatingText[],
    toScreenX: (wx: number) => number,
    toScreenY: (wy: number) => number
  ): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const ft of texts) {
      const t = clamp(ft.life / ft.maxLife, 0, 1);
      const pop = t > 0.8 ? 1 + (1 - t) * 1.4 : 1;
      const alpha = clamp(t * 1.6, 0, 1);
      const sx = toScreenX(ft.x);
      const sy = toScreenY(ft.y);

      ctx.globalAlpha = alpha;
      const mainSize = Math.max(16, Math.round(22 * ft.scale * pop * scale));
      ctx.font = `700 ${mainSize}px Fredoka, sans-serif`;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = Math.max(3, 5 * scale);
      ctx.lineJoin = 'round';
      ctx.strokeText(ft.text, sx, sy);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, sx, sy);

      if (ft.subtext) {
        const subSize = Math.max(12, Math.round(14 * scale));
        ctx.font = `700 ${subSize}px Fredoka, sans-serif`;
        ctx.lineWidth = Math.max(2, 3.5 * scale);
        ctx.strokeText(ft.subtext, sx, sy + mainSize * 0.88);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(ft.subtext, sx, sy + mainSize * 0.88);
      }
    }
    ctx.restore();
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
