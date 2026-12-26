import { WORLD } from './constants';
import { clamp } from './physics';
import { HighScoreCelebration, HighScoreReason } from './types';

export interface CaptureCardParams {
  id: number;
  sourceCanvas: HTMLCanvasElement;
  viewportWidth: number;
  viewportHeight: number;
  scale: number;
  pinguScreenX: number; // CSS px on viewport
  pinguScreenY: number; // CSS px on viewport
  reason: HighScoreReason;
  heightMetres: number;
  score: number;
  attemptScore: number;
  attemptNumber: number;
  totalAttempts: number;
  bounces: number;
  previousBestHeight: number;
  previousBestScore: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  fill: string
): void {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

function getReasonBannerText(_reason: HighScoreReason): string {
  return 'NEW PERSONAL HEIGHT RECORD!';
}

/**
 * Composites a shareable PNG arcade achievement card directly from the live
 * gameplay canvas bitmap, framing Pingu and the Arctic ice walls clearly.
 */
export async function captureHighScoreCard(
  params: CaptureCardParams
): Promise<HighScoreCelebration> {
  const cardW = 900;
  const cardH = 1092;
  const card = document.createElement('canvas');
  card.width = cardW;
  card.height = cardH;
  const ctx = card.getContext('2d');

  if (!ctx) {
    throw new Error('Could not create screenshot canvas context');
  }

  // 1. Arcade backdrop gradient
  const bg = ctx.createLinearGradient(0, 0, 0, cardH);
  bg.addColorStop(0, '#0a2d54');
  bg.addColorStop(0.5, '#114d85');
  bg.addColorStop(1, '#082342');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cardW, cardH);

  // Subtle radial highlight behind title
  const topGlow = ctx.createRadialGradient(cardW * 0.5, 130, 10, cardW * 0.5, 130, 460);
  topGlow.addColorStop(0, 'rgba(130, 224, 255, 0.34)');
  topGlow.addColorStop(0.55, 'rgba(255, 211, 61, 0.14)');
  topGlow.addColorStop(1, 'rgba(10, 45, 84, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, cardW, 420);

  // Decorative background sparkles
  drawStar(ctx, 84, 92, 18, 6, 'rgba(255, 240, 148, 0.85)');
  drawStar(ctx, 816, 104, 16, 5, 'rgba(255, 240, 148, 0.85)');
  drawStar(ctx, 132, 146, 10, 3.5, 'rgba(180, 238, 255, 0.72)');
  drawStar(ctx, 768, 66, 11, 3.8, 'rgba(180, 238, 255, 0.72)');

  // Outer icy card border
  drawRoundedRect(ctx, 16, 16, cardW - 32, cardH - 32, 34);
  ctx.strokeStyle = '#6fd4ff';
  ctx.lineWidth = 6;
  ctx.stroke();

  drawRoundedRect(ctx, 24, 24, cardW - 48, cardH - 48, 28);
  ctx.strokeStyle = '#ffd33d';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 2. Game Title Header: ARCTIC SEAL BOUNCE
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  ctx.font = '700 44px Fredoka, Nunito, system-ui, sans-serif';
  ctx.strokeStyle = '#08203a';
  ctx.lineWidth = 10;
  ctx.strokeText('ARCTIC SEAL BOUNCE', cardW * 0.5, 76);
  const titleGrad = ctx.createLinearGradient(0, 52, 0, 96);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#d4f3ff');
  titleGrad.addColorStop(1, '#79d0f7');
  ctx.fillStyle = titleGrad;
  ctx.fillText('ARCTIC SEAL BOUNCE', cardW * 0.5, 76);

  // Golden NEW BEST HEIGHT ribbon
  const ribbonW = 560;
  const ribbonH = 68;
  const ribbonX = (cardW - ribbonW) * 0.5;
  const ribbonY = 112;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 5;
  drawRoundedRect(ctx, ribbonX, ribbonY, ribbonW, ribbonH, 22);
  const ribGrad = ctx.createLinearGradient(0, ribbonY, 0, ribbonY + ribbonH);
  ribGrad.addColorStop(0, '#ffe878');
  ribGrad.addColorStop(0.55, '#ffb92e');
  ribGrad.addColorStop(1, '#ff8e1a');
  ctx.fillStyle = ribGrad;
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, ribbonX, ribbonY, ribbonW, ribbonH, 22);
  ctx.strokeStyle = '#0c2d4d';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Crisp high-contrast white fill over dark navy outline (matches exact font size so text stays razor-sharp)
  const ribbonText = '★  NEW BEST HEIGHT  ★';
  const ribbonTextY = ribbonY + ribbonH * 0.5 + 1;
  ctx.font = '700 32px Fredoka, Nunito, system-ui, sans-serif';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.strokeStyle = '#0c2d4d';
  ctx.lineWidth = 8;
  ctx.strokeText(ribbonText, cardW * 0.5, ribbonTextY);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(ribbonText, cardW * 0.5, ribbonTextY);

  // Sub-banner showing exact record category beaten
  ctx.font = '800 18px Nunito, system-ui, sans-serif';
  ctx.fillStyle = '#a8e8ff';
  ctx.fillText(getReasonBannerText(params.reason), cardW * 0.5, 200);

  // 3. Real Gameplay Screenshot Window (synchronous bitmap copy from live canvas!)
  const frameX = 48;
  const frameY = 222;
  const frameW = cardW - 96; // 804
  const frameH = 626;
  const frameAspect = frameW / frameH;

  // Frame drop shadow + icy rim
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, frameX - 4, frameY - 4, frameW + 8, frameH + 8, 24);
  ctx.fillStyle = '#08203a';
  ctx.fill();
  ctx.restore();

  const srcW = Math.max(1, params.sourceCanvas.width);
  const srcH = Math.max(1, params.sourceCanvas.height);
  const dprX = srcW / Math.max(1, params.viewportWidth);
  const dprY = srcH / Math.max(1, params.viewportHeight);

  // Ideal crop includes full canyon width + rich ice wall margins on both sides
  const canyonHalfPx = (WORLD.HALF_GAP + 92) * params.scale * dprX;
  const desiredCropW = Math.min(srcW, Math.max(canyonHalfPx * 2, srcH * 0.65 * frameAspect));
  let cropW = desiredCropW;
  let cropH = cropW / frameAspect;
  if (cropH > srcH) {
    cropH = srcH;
    cropW = Math.min(srcW, cropH * frameAspect);
  }

  // Keep canyon center horizontal, and ensure Pingu's ACTUAL pixel position stays squarely visible
  const centerSrcX = srcW * 0.5;
  const pinguSrcX = params.pinguScreenX * dprX;
  const pinguSrcY = params.pinguScreenY * dprY;

  let sx = centerSrcX - cropW * 0.5;
  if (pinguSrcX < sx + cropW * 0.16) sx = pinguSrcX - cropW * 0.16;
  if (pinguSrcX > sx + cropW * 0.84) sx = pinguSrcX - cropW * 0.84;
  sx = clamp(sx, 0, Math.max(0, srcW - cropW));

  let sy = pinguSrcY - cropH * 0.48;
  sy = clamp(sy, 0, Math.max(0, srcH - cropH));

  ctx.save();
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 20);
  ctx.clip();

  // Draw the REAL live gameplay frame synchronously
  ctx.drawImage(params.sourceCanvas, sx, sy, cropW, cropH, frameX, frameY, frameW, frameH);

  // Tasteful golden spotlight halo directly aligned to Pingu's actual captured position
  const mappedPinguX = frameX + ((pinguSrcX - sx) / cropW) * frameW;
  const mappedPinguY = frameY + ((pinguSrcY - sy) / cropH) * frameH;
  const haloR = clamp(56 * (frameW / Math.max(1, cropW / dprX)) * (params.scale * 0.8), 42, 76);

  if (
    mappedPinguX >= frameX &&
    mappedPinguX <= frameX + frameW &&
    mappedPinguY >= frameY &&
    mappedPinguY <= frameY + frameH
  ) {
    const halo = ctx.createRadialGradient(
      mappedPinguX,
      mappedPinguY,
      haloR * 0.45,
      mappedPinguX,
      mappedPinguY,
      haloR * 1.45
    );
    halo.addColorStop(0, 'rgba(255, 224, 102, 0)');
    halo.addColorStop(0.55, 'rgba(255, 224, 102, 0.28)');
    halo.addColorStop(1, 'rgba(255, 224, 102, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mappedPinguX, mappedPinguY, haloR * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 226, 98, 0.92)';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.arc(mappedPinguX, mappedPinguY, haloR * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Subtle top/bottom vignette inside viewport frame for polish
  const vigTop = ctx.createLinearGradient(0, frameY, 0, frameY + 60);
  vigTop.addColorStop(0, 'rgba(8, 32, 58, 0.35)');
  vigTop.addColorStop(1, 'rgba(8, 32, 58, 0)');
  ctx.fillStyle = vigTop;
  ctx.fillRect(frameX, frameY, frameW, 60);

  const vigBot = ctx.createLinearGradient(0, frameY + frameH - 72, 0, frameY + frameH);
  vigBot.addColorStop(0, 'rgba(8, 32, 58, 0)');
  vigBot.addColorStop(1, 'rgba(8, 32, 58, 0.45)');
  ctx.fillStyle = vigBot;
  ctx.fillRect(frameX, frameY + frameH - 72, frameW, 72);

  // Corner height stamp pill directly on the screenshot frame
  const pillW = 198;
  const pillH = 50;
  drawRoundedRect(ctx, frameX + 18, frameY + 18, pillW, pillH, 16);
  ctx.fillStyle = 'rgba(10, 38, 68, 0.84)';
  ctx.fill();
  ctx.strokeStyle = '#ffd33d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = '700 24px Fredoka, Nunito, system-ui, sans-serif';
  ctx.fillStyle = '#ffe885';
  ctx.textAlign = 'center';
  ctx.fillText(`ALT: ${params.heightMetres}m`, frameX + 18 + pillW * 0.5, frameY + 18 + pillH * 0.5 + 1);

  ctx.restore();

  // Crisp gold border around the screenshot window
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 20);
  ctx.strokeStyle = '#eef9ff';
  ctx.lineWidth = 6;
  ctx.stroke();
  drawRoundedRect(ctx, frameX - 2, frameY - 2, frameW + 4, frameH + 4, 22);
  ctx.strokeStyle = '#0c2d4d';
  ctx.lineWidth = 4;
  ctx.stroke();

  // 4. Bottom Panel — HIGHEST HEIGHT only
  const panelX = 48;
  const panelY = 872;
  const panelW = cardW - 96; // 804
  const panelH = 148;

  drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 24);
  ctx.fillStyle = '#eef9ff';
  ctx.fill();
  ctx.strokeStyle = '#0c2d4d';
  ctx.lineWidth = 5;
  ctx.stroke();

  const tilePadX = 22;
  const tilePadY = 16;
  const tileX = panelX + tilePadX;
  const tileY = panelY + tilePadY;
  const tileW = panelW - tilePadX * 2;
  const tileH = panelH - tilePadY * 2;

  drawRoundedRect(ctx, tileX, tileY, tileW, tileH, 16);
  ctx.fillStyle = '#fff3c4';
  ctx.fill();
  ctx.strokeStyle = 'rgba(12, 45, 77, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '800 15px Nunito, system-ui, sans-serif';
  ctx.fillStyle = '#235780';
  ctx.fillText('HIGHEST HEIGHT', cardW * 0.5, tileY + 25);

  ctx.font = '700 54px Fredoka, Nunito, system-ui, sans-serif';
  ctx.fillStyle = '#b45309';
  ctx.fillText(`${params.heightMetres}m`, cardW * 0.5, tileY + 69);

  const subText =
    params.previousBestHeight > 0 && params.heightMetres > params.previousBestHeight
      ? `PREV ${params.previousBestHeight}m (+${params.heightMetres - params.previousBestHeight}m)`
      : 'PERSONAL RECORD';
  ctx.font = '800 13px Nunito, system-ui, sans-serif';
  ctx.fillStyle = '#335d80';
  ctx.fillText(subText, cardW * 0.5, tileY + 100);

  // Subtle bottom card prompt line (kept as the final footer text)
  ctx.font = '700 16px Nunito, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(204, 240, 255, 0.9)';
  ctx.fillText('Can you beat this Arctic Seal Bounce record?', cardW * 0.5, cardH - 42);

  const dataUrl = card.toDataURL('image/png');
  const blob = await canvasToBlob(card);
  const filename = `arctic-seal-bounce-${params.heightMetres}m.png`;
  const shareMessage = `I just reached a new personal best height of ${params.heightMetres}m (score: ${params.score}) in Arctic Seal Bounce! Can you fly higher?`;

  return {
    id: params.id,
    reason: params.reason,
    heightMetres: params.heightMetres,
    score: params.score,
    attemptScore: params.attemptScore,
    attemptNumber: params.attemptNumber,
    totalAttempts: params.totalAttempts,
    bounces: params.bounces,
    previousBestHeight: params.previousBestHeight,
    previousBestScore: params.previousBestScore,
    screenshotDataUrl: dataUrl,
    screenshotBlob: blob,
    filename,
    shareMessage,
  };
}
