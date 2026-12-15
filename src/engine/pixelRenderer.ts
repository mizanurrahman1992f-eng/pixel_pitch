import {
  FIELD_BOTTOM,
  FIELD_LEFT,
  FIELD_RIGHT,
  FIELD_TOP,
  GOAL_BOTTOM,
  GOAL_DEPTH,
  GOAL_TOP,
  PITCH_HEIGHT,
  PITCH_WIDTH,
} from '../shared/footballEngine.ts';
import type { MatchState, PlayerEntity } from '../shared/footballEngine.ts';
import type { TeamConfig } from '../shared/teamPresets.ts';

function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawPitch(ctx: CanvasRenderingContext2D, state: MatchState) {
  // Stadium perimeter concrete/track
  pxRect(ctx, 0, 0, PITCH_WIDTH, PITCH_HEIGHT, '#0E171D');

  // Outer grass border
  pxRect(ctx, 14, 12, PITCH_WIDTH - 28, PITCH_HEIGHT - 24, '#14532D');

  // Mowed vertical turf stripes inside field
  const stripeCount = 12;
  const fieldW = FIELD_RIGHT - FIELD_LEFT;
  const stripeW = fieldW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = FIELD_LEFT + i * stripeW;
    const color = i % 2 === 0 ? '#166534' : '#15803D';
    pxRect(ctx, sx, FIELD_TOP, Math.ceil(stripeW), FIELD_BOTTOM - FIELD_TOP, color);
  }

  // Subtle retro pixel dither dots along stripe edges
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = FIELD_TOP + 8; y < FIELD_BOTTOM; y += 16) {
    for (let x = FIELD_LEFT + 8; x < FIELD_RIGHT; x += 24) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Crisp pixel pitch lines
  const lineColor = '#ECFDF5';
  const lw = 2;

  // Outer boundary
  pxRect(ctx, FIELD_LEFT, FIELD_TOP, fieldW, lw, lineColor);
  pxRect(ctx, FIELD_LEFT, FIELD_BOTTOM - lw, fieldW, lw, lineColor);
  pxRect(ctx, FIELD_LEFT, FIELD_TOP, lw, FIELD_BOTTOM - FIELD_TOP, lineColor);
  pxRect(ctx, FIELD_RIGHT - lw, FIELD_TOP, lw, FIELD_BOTTOM - FIELD_TOP, lineColor);

  // Halfway line
  const midX = PITCH_WIDTH / 2;
  const midY = PITCH_HEIGHT / 2;
  pxRect(ctx, midX - 1, FIELD_TOP, lw, FIELD_BOTTOM - FIELD_TOP, lineColor);

  // Center circle (pixelated ring)
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(midX, midY, 54, 0, Math.PI * 2);
  ctx.stroke();
  pxRect(ctx, midX - 3, midY - 3, 6, 6, lineColor);

  // Left penalty box & 6-yard box
  const penW = 88;
  const penH = 196;
  const penTop = midY - penH / 2;
  pxRect(ctx, FIELD_LEFT, penTop, penW, lw, lineColor);
  pxRect(ctx, FIELD_LEFT, penTop + penH - lw, penW, lw, lineColor);
  pxRect(ctx, FIELD_LEFT + penW - lw, penTop, lw, penH, lineColor);
  pxRect(ctx, FIELD_LEFT + 60, midY - 2, 4, 4, lineColor);

  // Right penalty box
  pxRect(ctx, FIELD_RIGHT - penW, penTop, penW, lw, lineColor);
  pxRect(ctx, FIELD_RIGHT - penW, penTop + penH - lw, penW, lw, lineColor);
  pxRect(ctx, FIELD_RIGHT - penW, penTop, lw, penH, lineColor);
  pxRect(ctx, FIELD_RIGHT - 64, midY - 2, 4, 4, lineColor);

  // Corner flags
  const flagWave = Math.sin(state.tickCount * 0.14) * 2;
  const corners = [
    [FIELD_LEFT, FIELD_TOP],
    [FIELD_RIGHT, FIELD_TOP],
    [FIELD_LEFT, FIELD_BOTTOM],
    [FIELD_RIGHT, FIELD_BOTTOM],
  ];
  for (const [cx, cy] of corners) {
    pxRect(ctx, cx - 1, cy - 8, 2, 8, '#E2E8F0');
    pxRect(ctx, cx + 1, cy - 8, 5 + flagWave * 0.3, 4, '#F59E0B');
  }
}

function drawGoalNets(ctx: CanvasRenderingContext2D, state: MatchState) {
  const drawGoal = (side: 'left' | 'right', ripple: number) => {
    const isLeft = side === 'left';
    const xStart = isLeft ? FIELD_LEFT - GOAL_DEPTH : FIELD_RIGHT;
    const wobble = ripple > 0 ? Math.sin(state.tickCount * 0.8) * ripple * 5 : 0;

    // Goal turf shadow
    pxRect(
      ctx,
      xStart,
      GOAL_TOP,
      GOAL_DEPTH,
      GOAL_BOTTOM - GOAL_TOP,
      'rgba(10, 20, 15, 0.42)',
    );

    // Pixel net grid
    ctx.fillStyle = 'rgba(241, 245, 249, 0.34)';
    for (let y = GOAL_TOP + 4; y < GOAL_BOTTOM; y += 8) {
      pxRect(ctx, xStart + wobble * 0.5, y, GOAL_DEPTH, 1, 'rgba(241,245,249,0.28)');
    }
    for (let x = xStart + 4; x < xStart + GOAL_DEPTH; x += 6) {
      pxRect(ctx, x + wobble * 0.4, GOAL_TOP, 1, GOAL_BOTTOM - GOAL_TOP, 'rgba(241,245,249,0.28)');
    }

    // Outer net frame & goal posts
    const postX = isLeft ? FIELD_LEFT - 2 : FIELD_RIGHT - 2;
    const backX = isLeft ? FIELD_LEFT - GOAL_DEPTH : FIELD_RIGHT + GOAL_DEPTH - 2;
    pxRect(ctx, backX + wobble * 0.5, GOAL_TOP, 2, GOAL_BOTTOM - GOAL_TOP, '#CBD5E1');
    pxRect(ctx, xStart, GOAL_TOP - 2, GOAL_DEPTH, 3, '#E2E8F0');
    pxRect(ctx, xStart, GOAL_BOTTOM - 1, GOAL_DEPTH, 3, '#E2E8F0');

    // Crisp white posts
    pxRect(ctx, postX, GOAL_TOP - 3, 5, 6, '#FFFFFF');
    pxRect(ctx, postX, GOAL_BOTTOM - 3, 5, 6, '#FFFFFF');
  };

  drawGoal('left', state.netRipple[0]);
  drawGoal('right', state.netRipple[1]);
}

function drawJerseyPixelArt(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  teamCfg: TeamConfig,
  isGk: boolean,
) {
  const primary = isGk ? '#1E293B' : teamCfg.primaryColor;
  const secondary = isGk ? '#FACC15' : teamCfg.secondaryColor;

  // Base torso 12x10 px
  pxRect(ctx, bx - 6, by - 4, 12, 10, primary);

  if (isGk) {
    // Keeper chest band & bright sleeves
    pxRect(ctx, bx - 6, by - 1, 12, 3, secondary);
    pxRect(ctx, bx - 8, by - 3, 2, 6, secondary);
    pxRect(ctx, bx + 6, by - 3, 2, 6, secondary);
    return;
  }

  // Sleeves
  pxRect(ctx, bx - 8, by - 4, 2, 5, primary);
  pxRect(ctx, bx + 6, by - 4, 2, 5, primary);

  switch (teamCfg.pattern) {
    case 'stripes':
      pxRect(ctx, bx - 4, by - 4, 2, 10, secondary);
      pxRect(ctx, bx, by - 4, 2, 10, secondary);
      pxRect(ctx, bx + 4, by - 4, 2, 10, secondary);
      break;
    case 'hoops':
      pxRect(ctx, bx - 6, by - 2, 12, 2, secondary);
      pxRect(ctx, bx - 6, by + 2, 12, 2, secondary);
      break;
    case 'sash':
      for (let i = 0; i < 5; i++) {
        pxRect(ctx, bx - 6 + i * 2, by - 4 + i * 2, 3, 2, secondary);
      }
      break;
    case 'halves':
      pxRect(ctx, bx, by - 4, 6, 10, secondary);
      pxRect(ctx, bx + 6, by - 4, 2, 5, secondary);
      break;
    case 'solid':
    default:
      pxRect(ctx, bx - 2, by - 4, 4, 2, secondary);
      break;
  }
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  p: PlayerEntity,
  teamCfg: TeamConfig,
  isControlled: boolean,
  shotCharge: number,
  tickCount: number,
) {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  const isMoving = Math.hypot(p.vx, p.vy) > 12;
  const stride = isMoving ? Math.sin(p.runCycle) * 2.5 : 0;
  const kickOffset = p.kickAnim > 0 ? 3 : 0;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x - 7, y + 9, 14, 4);

  // Controlled player ground ring
  if (isControlled) {
    const ringColor = p.team === 0 ? '#10B981' : '#F59E0B';
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y + 10, 11, 5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Legs / socks / boots
  const leftLegY = y + 7 + stride;
  const rightLegY = y + 7 - stride - (p.facingX > 0 ? kickOffset : 0);

  // Shorts
  pxRect(ctx, x - 5, y + 4, 10, 4, teamCfg.shortsColor);

  // Socks & Boots
  pxRect(ctx, x - 5, leftLegY, 3, 4, teamCfg.socksColor);
  pxRect(ctx, x - 5, leftLegY + 4, 4, 2, '#0F172A');

  pxRect(ctx, x + 2, rightLegY, 3, 4, teamCfg.socksColor);
  pxRect(ctx, x + 1, rightLegY + 4, 4, 2, '#0F172A');

  // Torso / Kit
  drawJerseyPixelArt(ctx, x, y - 2, teamCfg, p.role === 'GK');

  // Arms / Hands (or GK gloves)
  const handColor = p.role === 'GK' ? '#FACC15' : teamCfg.skinTone;
  pxRect(ctx, x - 8, y + 1 - stride * 0.4, 2, 3, handColor);
  pxRect(ctx, x + 6, y + 1 + stride * 0.4, 2, 3, handColor);

  // Head + Hair
  pxRect(ctx, x - 4, y - 13, 8, 8, teamCfg.skinTone);
  pxRect(ctx, x - 4, y - 15, 8, 3, teamCfg.hairColor);
  if (p.facingX >= 0) {
    pxRect(ctx, x + 1, y - 10, 2, 2, '#0F172A');
  } else {
    pxRect(ctx, x - 3, y - 10, 2, 2, '#0F172A');
  }

  // Controlled player pointer chevron + shot power meter
  if (isControlled) {
    const bob = Math.sin(tickCount * 0.2) * 1.5;
    const triColor = p.team === 0 ? '#34D399' : '#FBBF24';
    pxRect(ctx, x - 4, y - 23 + bob, 8, 2, triColor);
    pxRect(ctx, x - 2, y - 21 + bob, 4, 2, triColor);
    pxRect(ctx, x - 1, y - 19 + bob, 2, 1, triColor);

    if (shotCharge > 0.05) {
      pxRect(ctx, x - 10, y + 16, 20, 4, '#0F172A');
      const fillW = Math.round(18 * Math.min(1, shotCharge));
      const barColor = shotCharge > 0.75 ? '#EF4444' : '#F59E0B';
      pxRect(ctx, x - 9, y + 17, fillW, 2, barColor);
    }
  }
}

function drawBall(ctx: CanvasRenderingContext2D, state: MatchState) {
  const { ball } = state;
  const bx = Math.round(ball.x);
  const by = Math.round(ball.y - ball.z * 0.45);
  const shadowScale = Math.max(0.55, 1 - ball.z / 120);

  // Shadow on pitch
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(
    Math.round(ball.x - 5 * shadowScale),
    Math.round(ball.y + 3),
    Math.round(10 * shadowScale),
    Math.round(4 * shadowScale),
  );

  // Pixelated classic football
  pxRect(ctx, bx - 5, by - 5, 10, 10, '#0F172A');
  pxRect(ctx, bx - 4, by - 4, 8, 8, '#F8FAFC');
  // Alternating pentagon pixel patches
  const patchShift = Math.round(Math.sin(state.tickCount * 0.25 + ball.x * 0.1) * 1);
  pxRect(ctx, bx - 1 + patchShift, by - 2, 3, 3, '#1E293B');
  pxRect(ctx, bx - 4, by - 4, 2, 2, '#1E293B');
  pxRect(ctx, bx + 2, by + 2, 2, 2, '#1E293B');
}

function drawGoalCelebrationOverlay(
  ctx: CanvasRenderingContext2D,
  state: MatchState,
  homeTeam: TeamConfig,
  awayTeam: TeamConfig,
) {
  if (state.phase !== 'GOAL_CELEBRATION' || state.lastScorerTeam === null) return;
  const scoringTeam = state.lastScorerTeam === 0 ? homeTeam : awayTeam;

  // Pixel confetti bursts
  const colors = [scoringTeam.primaryColor, scoringTeam.secondaryColor, '#FACC15', '#F8FAFC'];
  for (let i = 0; i < 28; i++) {
    const seed = i * 97 + state.tickCount * 3;
    const cx = (seed * 37) % PITCH_WIDTH;
    const cy = ((seed * 53 + state.tickCount * 4) % (PITCH_HEIGHT - 80)) + 40;
    pxRect(ctx, cx, cy, 5, 5, colors[i % colors.length]);
  }

  // Crisp arcade banner
  const bw = 340;
  const bh = 74;
  const bx = (PITCH_WIDTH - bw) / 2;
  const by = (PITCH_HEIGHT - bh) / 2 - 10;

  pxRect(ctx, bx - 4, by - 4, bw + 8, bh + 8, '#0B1016');
  pxRect(ctx, bx, by, bw, bh, scoringTeam.primaryColor);
  pxRect(ctx, bx + 4, by + 4, bw - 8, bh - 8, '#0F172A');

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FACC15';
  ctx.font = '700 34px "Barlow Condensed", sans-serif';
  ctx.fillText('GOAL!', PITCH_WIDTH / 2, by + 38);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText(
    `${scoringTeam.name.toUpperCase()}  ${state.score[0]} - ${state.score[1]}`,
    PITCH_WIDTH / 2,
    by + 60,
  );
}

export function renderMatchFrame(
  ctx: CanvasRenderingContext2D,
  state: MatchState,
  homeTeam: TeamConfig,
  awayTeam: TeamConfig,
) {
  ctx.imageSmoothingEnabled = false;
  drawPitch(ctx, state);
  drawGoalNets(ctx, state);

  // Depth-sort players by Y position so overlapping sprites render cleanly
  const sortedPlayers = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sortedPlayers) {
    const teamCfg = p.team === 0 ? homeTeam : awayTeam;
    const isControlled = state.controlledIds[p.team] === p.id;
    drawPlayer(ctx, p, teamCfg, isControlled, state.shotCharge[p.team], state.tickCount);
  }

  drawBall(ctx, state);
  drawGoalCelebrationOverlay(ctx, state, homeTeam, awayTeam);
}
