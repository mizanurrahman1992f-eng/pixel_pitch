import type { FormationId, TeamConfig } from './teamPresets.ts';

export const PITCH_WIDTH = 800;
export const PITCH_HEIGHT = 480;
export const FIELD_LEFT = 44;
export const FIELD_RIGHT = 756;
export const FIELD_TOP = 36;
export const FIELD_BOTTOM = 444;
export const GOAL_TOP = 190;
export const GOAL_BOTTOM = 290;
export const GOAL_DEPTH = 26;

export const PLAYER_RADIUS = 11;
export const BALL_RADIUS = 6;
export const DEFAULT_MATCH_DURATION = 90;

export type MatchPhase = 'WAITING' | 'KICKOFF' | 'PLAYING' | 'GOAL_CELEBRATION' | 'FULLTIME';

export type SoundEventType =
  | 'kick'
  | 'pass'
  | 'whistle'
  | 'goal'
  | 'post'
  | 'save'
  | 'tackle';

export interface PlayerInputState {
  dx: number;
  dy: number;
  sprint: boolean;
  pass: boolean;
  shoot: boolean;
  switchPlayer: boolean;
}

export const EMPTY_INPUT: PlayerInputState = {
  dx: 0,
  dy: 0,
  sprint: false,
  pass: false,
  shoot: false,
  switchPlayer: false,
};

export interface PlayerEntity {
  id: string;
  team: 0 | 1;
  role: 'GK' | 'DEF' | 'MID' | 'FWD';
  number: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  homeX: number;
  homeY: number;
  facingX: number;
  facingY: number;
  stamina: number;
  kickAnim: number;
  tackleCooldown: number;
  stunTimer: number;
  runCycle: number;
}

export interface BallEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  spin: number;
  ownerId: string | null;
  lastTouchTeam: 0 | 1 | null;
  pickupCooldown: number;
}

export interface GoalLogEntry {
  id: string;
  team: 0 | 1;
  teamShort: string;
  timeRemaining: number;
  elapsedSeconds: number;
  scorerNumber: number;
}

export interface MatchStats {
  possessionTicks: [number, number];
  shots: [number, number];
  shotsOnTarget: [number, number];
  passes: [number, number];
  tackles: [number, number];
}

export type GamePlan = 'attacking' | 'balanced' | 'defensive';

export interface MatchState {
  phase: MatchPhase;
  durationSeconds: number;
  timeRemaining: number;
  score: [number, number];
  players: PlayerEntity[];
  ball: BallEntity;
  controlledIds: [string, string];
  gamePlans: [GamePlan, GamePlan];
  vsAttackMode: boolean;
  phaseTimer: number;
  lastScorerTeam: 0 | 1 | null;
  netRipple: [number, number];
  shotCharge: [number, number];
  goalLog: GoalLogEntry[];
  stats: MatchStats;
  events: SoundEventType[];
  tickCount: number;
}

interface RoleAnchor {
  role: 'GK' | 'DEF' | 'MID' | 'FWD';
  number: number;
  rx: number;
  ry: number;
}

function getFormationAnchors(formation: FormationId): RoleAnchor[] {
  switch (formation) {
    case '2-0-1':
      return [
        { role: 'GK', number: 1, rx: 0.05, ry: 0.5 },
        { role: 'DEF', number: 4, rx: 0.25, ry: 0.3 },
        { role: 'DEF', number: 5, rx: 0.25, ry: 0.7 },
        { role: 'FWD', number: 9, rx: 0.56, ry: 0.5 },
      ];
    case '1-0-2':
      return [
        { role: 'GK', number: 1, rx: 0.05, ry: 0.5 },
        { role: 'DEF', number: 4, rx: 0.24, ry: 0.5 },
        { role: 'FWD', number: 9, rx: 0.54, ry: 0.31 },
        { role: 'FWD', number: 10, rx: 0.54, ry: 0.69 },
      ];
    case '1-1-1':
    default:
      return [
        { role: 'GK', number: 1, rx: 0.05, ry: 0.5 },
        { role: 'DEF', number: 4, rx: 0.23, ry: 0.5 },
        { role: 'MID', number: 8, rx: 0.41, ry: 0.32 },
        { role: 'FWD', number: 9, rx: 0.54, ry: 0.65 },
      ];
  }
}

function createTeamPlayers(team: 0 | 1, config: TeamConfig): PlayerEntity[] {
  const anchors = getFormationAnchors(config.formation);
  const fieldW = FIELD_RIGHT - FIELD_LEFT;
  const fieldH = FIELD_BOTTOM - FIELD_TOP;

  return anchors.map((anchor, idx) => {
    const rx = team === 0 ? anchor.rx : 1 - anchor.rx;
    const ry = team === 0 ? anchor.ry : 1 - anchor.ry;
    const homeX = FIELD_LEFT + rx * fieldW;
    const homeY = FIELD_TOP + ry * fieldH;
    // Keep players on their own half at kickoff
    const startX =
      team === 0 ? Math.min(homeX, PITCH_WIDTH / 2 - 28) : Math.max(homeX, PITCH_WIDTH / 2 + 28);
    return {
      id: `t${team}_p${idx}`,
      team,
      role: anchor.role,
      number: anchor.number,
      x: startX,
      y: homeY,
      vx: 0,
      vy: 0,
      homeX,
      homeY,
      facingX: team === 0 ? 1 : -1,
      facingY: 0,
      stamina: 100,
      kickAnim: 0,
      tackleCooldown: 0,
      stunTimer: 0,
      runCycle: 0,
    };
  });
}

export function createInitialMatchState(
  homeTeam: TeamConfig,
  awayTeam: TeamConfig,
  durationSeconds = DEFAULT_MATCH_DURATION,
  initialPhase: MatchPhase = 'KICKOFF',
  vsAttackMode = false,
): MatchState {
  const homePlayers = createTeamPlayers(0, homeTeam);
  const awayPlayers = createTeamPlayers(1, awayTeam);
  const players = [...homePlayers, ...awayPlayers];

  if (vsAttackMode) {
    // Start Home attackers in final third with ball at striker's feet
    homePlayers[2].x = PITCH_WIDTH * 0.56;
    homePlayers[3].x = PITCH_WIDTH * 0.62;
    homePlayers[3].y = PITCH_HEIGHT / 2;
  }

  return {
    phase: initialPhase,
    durationSeconds,
    timeRemaining: durationSeconds,
    score: [0, 0],
    players,
    ball: {
      x: vsAttackMode ? PITCH_WIDTH * 0.62 + 15 : PITCH_WIDTH / 2,
      y: PITCH_HEIGHT / 2,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      spin: 0,
      ownerId: vsAttackMode ? homePlayers[3].id : null,
      lastTouchTeam: vsAttackMode ? 0 : null,
      pickupCooldown: 0,
    },
    controlledIds: [homePlayers[3].id, awayPlayers[3].id],
    gamePlans: ['balanced', 'balanced'],
    vsAttackMode,
    phaseTimer: initialPhase === 'KICKOFF' ? 0.9 : 0,
    lastScorerTeam: null,
    netRipple: [0, 0],
    shotCharge: [0, 0],
    goalLog: [],
    stats: {
      possessionTicks: [0, 0],
      shots: [0, 0],
      shotsOnTarget: [0, 0],
      passes: [0, 0],
      tackles: [0, 0],
    },
    events: initialPhase === 'KICKOFF' ? ['whistle'] : [],
    tickCount: 0,
  };
}

function resetPositionsForKickoff(state: MatchState, homeTeam: TeamConfig, awayTeam: TeamConfig) {
  const freshHome = createTeamPlayers(0, homeTeam);
  const freshAway = createTeamPlayers(1, awayTeam);
  const fresh = [...freshHome, ...freshAway];

  if (state.vsAttackMode) {
    freshHome[2].x = PITCH_WIDTH * 0.56;
    freshHome[3].x = PITCH_WIDTH * 0.62;
    freshHome[3].y = PITCH_HEIGHT / 2;
  }

  state.players = fresh;
  state.ball = {
    x: state.vsAttackMode ? PITCH_WIDTH * 0.62 + 15 : PITCH_WIDTH / 2,
    y: PITCH_HEIGHT / 2,
    vx: 0,
    vy: 0,
    z: 0,
    vz: 0,
    spin: 0,
    ownerId: state.vsAttackMode ? freshHome[3].id : null,
    lastTouchTeam: state.vsAttackMode ? 0 : null,
    pickupCooldown: 0,
  };
  state.controlledIds = [freshHome[3].id, freshAway[3].id];
  state.shotCharge = [0, 0];
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface StepInputMap {
  team0Human: boolean;
  team1Human: boolean;
  input0: PlayerInputState;
  input1: PlayerInputState;
  prevInput0?: PlayerInputState;
  prevInput1?: PlayerInputState;
}

function findClosestOutfieldPlayer(
  players: PlayerEntity[],
  team: 0 | 1,
  targetX: number,
  targetY: number,
  excludeId?: string,
): PlayerEntity | null {
  let best: PlayerEntity | null = null;
  let bestDist = Infinity;
  for (const p of players) {
    if (p.team !== team || p.role === 'GK' || p.id === excludeId) continue;
    const d = dist(p.x, p.y, targetX, targetY);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

function computeAiInputForPlayer(
  player: PlayerEntity,
  state: MatchState,
  isActiveTeamBot: boolean,
): PlayerInputState {
  const ball = state.ball;
  const attackDir = player.team === 0 ? 1 : -1;
  const enemyGoalX = player.team === 0 ? FIELD_RIGHT : FIELD_LEFT;
  const ownGoalX = player.team === 0 ? FIELD_LEFT : FIELD_RIGHT;

  // Goalkeeper AI
  if (player.role === 'GK') {
    const gkX = player.team === 0 ? FIELD_LEFT + 16 : FIELD_RIGHT - 16;
    const desiredY = clamp(ball.y, GOAL_TOP + 14, GOAL_BOTTOM - 14);
    const dx = clamp((gkX - player.x) / 10, -1, 1);
    const dy = clamp((desiredY - player.y) / 10, -1, 1);
    const hasBall = ball.ownerId === player.id;
    // If GK catches ball, immediately clear/pass upfield
    if (hasBall) {
      return {
        dx: attackDir,
        dy: player.y < PITCH_HEIGHT / 2 ? 0.25 : -0.25,
        sprint: false,
        pass: true,
        shoot: false,
        switchPlayer: false,
      };
    }
    return {
      dx: Math.abs(gkX - player.x) > 3 ? dx : 0,
      dy: Math.abs(desiredY - player.y) > 3 ? dy : 0,
      sprint: Math.abs(desiredY - player.y) > 25,
      pass: false,
      shoot: false,
      switchPlayer: false,
    };
  }

  // Player owns ball (either full AI team bot or AI teammate)
  if (ball.ownerId === player.id) {
    const distToGoal = dist(player.x, player.y, enemyGoalX, PITCH_HEIGHT / 2);
    // Shoot when within range
    if (distToGoal < 225) {
      const aimY = (PITCH_HEIGHT / 2 - player.y) / 160;
      return {
        dx: attackDir,
        dy: clamp(aimY, -0.7, 0.7),
        sprint: false,
        pass: false,
        shoot: true,
        switchPlayer: false,
      };
    }

    // Check if pressured by opponent
    const pressured = state.players.some(
      (opp) => opp.team !== player.team && dist(opp.x, opp.y, player.x, player.y) < 42,
    );
    if (pressured && Math.random() < 0.08) {
      return {
        dx: attackDir,
        dy: 0,
        sprint: false,
        pass: true,
        shoot: false,
        switchPlayer: false,
      };
    }

    // Dribble toward enemy goal with gentle weave
    const targetY = PITCH_HEIGHT / 2 + Math.sin(state.tickCount * 0.04 + player.number) * 55;
    const vx = enemyGoalX - player.x;
    const vy = targetY - player.y;
    const len = Math.hypot(vx, vy) || 1;
    return {
      dx: vx / len,
      dy: vy / len,
      sprint: distToGoal > 260,
      pass: false,
      shoot: false,
      switchPlayer: false,
    };
  }

  // Off-the-ball movement
  const ballOwner = state.players.find((p) => p.id === ball.ownerId);
  const teamHasBall = ballOwner?.team === player.team;

  // Should this player press the ball?
  const closestTeammate = findClosestOutfieldPlayer(state.players, player.team, ball.x, ball.y);
  const isClosest = closestTeammate?.id === player.id;

  if (!teamHasBall && (isClosest || isActiveTeamBot)) {
    const vx = ball.x - player.x;
    const vy = ball.y - player.y;
    const len = Math.hypot(vx, vy) || 1;
    const closeEnoughToTackle = len < 26 && ball.ownerId !== null;
    return {
      dx: vx / len,
      dy: vy / len,
      sprint: len > 60,
      pass: closeEnoughToTackle && Math.random() < 0.12,
      shoot: false,
      switchPlayer: false,
    };
  }

  // Tactical positioning relative to ball + active GamePlan
  const plan = state.gamePlans[player.team];
  const planOffset = plan === 'attacking' ? 68 : plan === 'defensive' ? -58 : 0;
  const ballShiftX = (ball.x - PITCH_WIDTH / 2) * (teamHasBall ? 0.35 : 0.25);
  const ballShiftY = (ball.y - PITCH_HEIGHT / 2) * 0.3;
  let targetX = clamp(
    player.homeX + attackDir * planOffset + ballShiftX,
    ownGoalX > PITCH_WIDTH / 2 ? PITCH_WIDTH * 0.22 : FIELD_LEFT + 45,
    ownGoalX > PITCH_WIDTH / 2 ? FIELD_RIGHT - 45 : PITCH_WIDTH * 0.8,
  );
  if (teamHasBall) {
    targetX = clamp(
      player.homeX + attackDir * (115 + planOffset * 0.6) + ballShiftX * 0.5,
      FIELD_LEFT + 55,
      FIELD_RIGHT - 55,
    );
  }
  const targetY = clamp(player.homeY + ballShiftY, FIELD_TOP + 28, FIELD_BOTTOM - 28);

  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 8) {
    return EMPTY_INPUT;
  }
  return {
    dx: dx / d,
    dy: dy / d,
    sprint: d > 95,
    pass: false,
    shoot: false,
    switchPlayer: false,
  };
}

function executePass(
  state: MatchState,
  passer: PlayerEntity,
  input: PlayerInputState,
) {
  const ball = state.ball;
  // Find best teammate in direction of input/facing
  const aimX = Math.abs(input.dx) > 0.1 || Math.abs(input.dy) > 0.1 ? input.dx : passer.facingX;
  const aimY = Math.abs(input.dx) > 0.1 || Math.abs(input.dy) > 0.1 ? input.dy : passer.facingY;
  const aimLen = Math.hypot(aimX, aimY) || 1;
  const dirX = aimX / aimLen;
  const dirY = aimY / aimLen;

  let bestMate: PlayerEntity | null = null;
  let bestScore = -Infinity;

  for (const mate of state.players) {
    if (mate.team !== passer.team || mate.id === passer.id) continue;
    const vx = mate.x - passer.x;
    const vy = mate.y - passer.y;
    const d = Math.hypot(vx, vy) || 1;
    const dot = (vx / d) * dirX + (vy / d) * dirY;
    const score = dot * 2.2 - d / 550 - (mate.role === 'GK' ? 0.6 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestMate = mate;
    }
  }

  let kickVx = dirX * 430;
  let kickVy = dirY * 430;

  if (bestMate) {
    const leadX = bestMate.x + bestMate.vx * 0.18 - passer.x;
    const leadY = bestMate.y + bestMate.vy * 0.18 - passer.y;
    const d = Math.hypot(leadX, leadY) || 1;
    const speed = clamp(290 + d * 0.68, 320, 520);
    kickVx = (leadX / d) * speed;
    kickVy = (leadY / d) * speed;
    if (bestMate.role !== 'GK') {
      state.controlledIds[passer.team] = bestMate.id;
    }
  }

  ball.ownerId = null;
  ball.pickupCooldown = 0.16;
  ball.vx = kickVx;
  ball.vy = kickVy;
  ball.vz = 65;
  ball.lastTouchTeam = passer.team;
  passer.kickAnim = 0.22;
  state.stats.passes[passer.team] += 1;
  state.events.push('pass');
}

function executeShot(
  state: MatchState,
  shooter: PlayerEntity,
  input: PlayerInputState,
  powerNorm: number,
) {
  const ball = state.ball;
  const targetGoalX = shooter.team === 0 ? FIELD_RIGHT : FIELD_LEFT;
  // Bias shot toward goal center + player's Y steering
  const targetY = clamp(
    PITCH_HEIGHT / 2 + input.dy * 42 + (Math.random() - 0.5) * 14,
    GOAL_TOP + 8,
    GOAL_BOTTOM - 8,
  );
  const vx = targetGoalX - shooter.x;
  const vy = targetY - shooter.y;
  const len = Math.hypot(vx, vy) || 1;

  const speed = 510 + clamp(powerNorm, 0.2, 1) * 230;
  ball.ownerId = null;
  ball.pickupCooldown = 0.18;
  ball.vx = (vx / len) * speed;
  ball.vy = (vy / len) * speed;
  ball.vz = 110 + powerNorm * 75;
  ball.spin = input.dy * 4;
  ball.lastTouchTeam = shooter.team;
  shooter.kickAnim = 0.28;

  state.stats.shots[shooter.team] += 1;
  if (Math.abs(targetY - PITCH_HEIGHT / 2) <= 46) {
    state.stats.shotsOnTarget[shooter.team] += 1;
  }
  state.events.push('kick');
}

export function stepMatchState(
  state: MatchState,
  dt: number,
  homeTeam: TeamConfig,
  awayTeam: TeamConfig,
  inputs: StepInputMap,
): void {
  state.events = [];
  state.tickCount += 1;

  // Decay net ripples
  state.netRipple[0] = Math.max(0, state.netRipple[0] - dt * 2.2);
  state.netRipple[1] = Math.max(0, state.netRipple[1] - dt * 2.2);

  if (state.phase === 'WAITING' || state.phase === 'FULLTIME') {
    return;
  }

  if (state.phase === 'KICKOFF') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'PLAYING';
      state.events.push('whistle');
    }
    return;
  }

  if (state.phase === 'GOAL_CELEBRATION') {
    state.phaseTimer -= dt;
    // Let ball bounce gently inside net
    state.ball.x += state.ball.vx * dt;
    state.ball.y += state.ball.vy * dt;
    state.ball.vx *= 0.9;
    state.ball.vy *= 0.9;
    if (state.phaseTimer <= 0) {
      resetPositionsForKickoff(state, homeTeam, awayTeam);
      state.phase = 'KICKOFF';
      state.phaseTimer = 0.8;
    }
    return;
  }

  // Active PLAYING phase
  state.timeRemaining = Math.max(0, state.timeRemaining - dt);
  if (state.timeRemaining <= 0) {
    state.phase = 'FULLTIME';
    state.events.push('whistle');
    return;
  }

  const ball = state.ball;
  ball.pickupCooldown = Math.max(0, ball.pickupCooldown - dt);

  // Track possession
  if (ball.ownerId) {
    const owner = state.players.find((p) => p.id === ball.ownerId);
    if (owner) state.stats.possessionTicks[owner.team] += 1;
  } else if (ball.lastTouchTeam !== null) {
    state.stats.possessionTicks[ball.lastTouchTeam] += 1;
  }

  // Handle manual player switching when team doesn't have the ball
  for (const team of [0, 1] as const) {
    const isHuman = team === 0 ? inputs.team0Human : inputs.team1Human;
    const inp = team === 0 ? inputs.input0 : inputs.input1;
    const prevInp = team === 0 ? inputs.prevInput0 : inputs.prevInput1;

    if (isHuman) {
      const switchEdge = inp.switchPlayer && !(prevInp?.switchPlayer ?? false);
      const passEdgeWithoutBall =
        inp.pass &&
        !(prevInp?.pass ?? false) &&
        ball.ownerId !== state.controlledIds[team];

      const currentControlled = state.players.find((p) => p.id === state.controlledIds[team]);
      const farFromBall = currentControlled
        ? dist(currentControlled.x, currentControlled.y, ball.x, ball.y) > 48
        : true;

      if (switchEdge || (passEdgeWithoutBall && farFromBall)) {
        const nextP = findClosestOutfieldPlayer(
          state.players,
          team,
          ball.x,
          ball.y,
          state.controlledIds[team],
        );
        if (nextP) {
          state.controlledIds[team] = nextP.id;
        }
      }
    } else {
      // Bot auto-selects closest outfield player to ball (unless someone on team already owns ball)
      const owner = state.players.find((p) => p.id === ball.ownerId && p.team === team && p.role !== 'GK');
      if (owner) {
        state.controlledIds[team] = owner.id;
      } else {
        const closest = findClosestOutfieldPlayer(state.players, team, ball.x, ball.y);
        if (closest) state.controlledIds[team] = closest.id;
      }
    }
  }

  // Update each player
  for (const p of state.players) {
    p.kickAnim = Math.max(0, p.kickAnim - dt);
    p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    p.stunTimer = Math.max(0, p.stunTimer - dt);

    const isHumanControlled =
      (p.team === 0 ? inputs.team0Human : inputs.team1Human) &&
      state.controlledIds[p.team] === p.id;

    let inp: PlayerInputState;
    let prevInp: PlayerInputState | undefined;

    if (isHumanControlled) {
      inp = p.team === 0 ? inputs.input0 : inputs.input1;
      prevInp = p.team === 0 ? inputs.prevInput0 : inputs.prevInput1;
    } else {
      inp = computeAiInputForPlayer(
        p,
        state,
        !(p.team === 0 ? inputs.team0Human : inputs.team1Human) &&
          state.controlledIds[p.team] === p.id,
      );
    }

    if (p.stunTimer > 0) {
      p.vx *= 0.85;
      p.vy *= 0.85;
    } else {
      const mag = Math.hypot(inp.dx, inp.dy);
      const nx = mag > 0.05 ? inp.dx / Math.max(1, mag) : 0;
      const ny = mag > 0.05 ? inp.dy / Math.max(1, mag) : 0;

      const canSprint = inp.sprint && p.stamina > 5;
      const baseSpeed = p.role === 'GK' ? 148 : 178;
      const dribbleFactor = ball.ownerId === p.id ? 0.91 : 1.0;
      const speed = baseSpeed * (canSprint ? 1.32 : 1.0) * dribbleFactor;

      if (canSprint && mag > 0.1) {
        p.stamina = Math.max(0, p.stamina - 28 * dt);
      } else {
        p.stamina = Math.min(100, p.stamina + 18 * dt);
      }

      p.vx = nx * speed;
      p.vy = ny * speed;

      if (mag > 0.1) {
        p.facingX = nx;
        p.facingY = ny;
        p.runCycle += dt * (canSprint ? 14 : 10);
      }
    }

    p.x = clamp(p.x + p.vx * dt, FIELD_LEFT - 4, FIELD_RIGHT + 4);
    p.y = clamp(p.y + p.vy * dt, FIELD_TOP - 4, FIELD_BOTTOM + 4);

    // Handle Ball Actions (Pass / Shoot / Tackle)
    if (ball.ownerId === p.id) {
      const passEdge = inp.pass && !(prevInp?.pass ?? false);
      if (passEdge) {
        executePass(state, p, inp);
        state.shotCharge[p.team] = 0;
      } else if (isHumanControlled) {
        // Charge shot while holding shoot, release to fire
        if (inp.shoot) {
          state.shotCharge[p.team] = Math.min(1, state.shotCharge[p.team] + dt * 2.4);
          if (state.shotCharge[p.team] >= 1) {
            executeShot(state, p, inp, 1);
            state.shotCharge[p.team] = 0;
          }
        } else if (prevInp?.shoot && state.shotCharge[p.team] > 0) {
          executeShot(state, p, inp, Math.max(0.35, state.shotCharge[p.team]));
          state.shotCharge[p.team] = 0;
        }
      } else if (inp.shoot) {
        executeShot(state, p, inp, 0.72);
      }
    } else if (isHumanControlled || inp.pass) {
      // Attempt tackle if near ball owner or loose ball
      const tacklePressed =
        (inp.shoot && !(prevInp?.shoot ?? false)) ||
        (inp.pass && !(prevInp?.pass ?? false));
      if (tacklePressed && p.tackleCooldown <= 0 && p.stunTimer <= 0) {
        const dBall = dist(p.x, p.y, ball.x, ball.y);
        if (dBall < 32 && ball.pickupCooldown <= 0) {
          p.tackleCooldown = 0.55;
          p.kickAnim = 0.22;
          if (ball.ownerId) {
            const oldOwner = state.players.find((o) => o.id === ball.ownerId);
            if (oldOwner && oldOwner.team !== p.team) {
              oldOwner.stunTimer = 0.35;
              ball.ownerId = p.id;
              ball.lastTouchTeam = p.team;
              ball.pickupCooldown = 0.12;
              state.stats.tackles[p.team] += 1;
              state.events.push('tackle');
            }
          }
        }
      }
    }
  }

  // Soft player-player separation so sprites don't stack completely
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i];
      const b = state.players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minDist = PLAYER_RADIUS * 1.75;
      if (d > 0.001 && d < minDist) {
        const push = (minDist - d) * 0.5;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
      }
    }
  }

  // Update Ball Physics
  if (ball.ownerId) {
    const owner = state.players.find((p) => p.id === ball.ownerId);
    if (owner) {
      ball.x = owner.x + owner.facingX * (PLAYER_RADIUS + 4);
      ball.y = owner.y + owner.facingY * (PLAYER_RADIUS + 4);
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      ball.z = 0;
      ball.vz = 0;
    } else {
      ball.ownerId = null;
    }
  } else {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.vx *= Math.pow(0.28, dt);
    ball.vy *= Math.pow(0.28, dt);
    ball.spin *= Math.pow(0.4, dt);

    // Simple vertical bounce arc
    if (ball.z > 0 || ball.vz !== 0) {
      ball.vz -= 460 * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        if (Math.abs(ball.vz) > 45) {
          ball.vz = -ball.vz * 0.45;
        } else {
          ball.vz = 0;
        }
      }
    }

    // Check Goal Scoring (Left Goal = Away scores, Right Goal = Home scores)
    const inGoalMouthY = ball.y > GOAL_TOP + BALL_RADIUS && ball.y < GOAL_BOTTOM - BALL_RADIUS;

    if (ball.x <= FIELD_LEFT && inGoalMouthY) {
      // Away (Team 1) scored!
      state.score[1] += 1;
      state.lastScorerTeam = 1;
      state.netRipple[0] = 1;
      state.phase = 'GOAL_CELEBRATION';
      state.phaseTimer = 2.2;
      state.ball.vx = -60;
      state.goalLog.push({
        id: `g_${state.tickCount}`,
        team: 1,
        teamShort: awayTeam.shortName,
        timeRemaining: Math.ceil(state.timeRemaining),
        elapsedSeconds: Math.round(state.durationSeconds - state.timeRemaining),
        scorerNumber: 9,
      });
      state.events.push('goal');
      return;
    }

    if (ball.x >= FIELD_RIGHT && inGoalMouthY) {
      // Home (Team 0) scored!
      state.score[0] += 1;
      state.lastScorerTeam = 0;
      state.netRipple[1] = 1;
      state.phase = 'GOAL_CELEBRATION';
      state.phaseTimer = 2.2;
      state.ball.vx = 60;
      state.goalLog.push({
        id: `g_${state.tickCount}`,
        team: 0,
        teamShort: homeTeam.shortName,
        timeRemaining: Math.ceil(state.timeRemaining),
        elapsedSeconds: Math.round(state.durationSeconds - state.timeRemaining),
        scorerNumber: 9,
      });
      state.events.push('goal');
      return;
    }

    // Goalpost collisions
    const posts = [
      { x: FIELD_LEFT, y: GOAL_TOP },
      { x: FIELD_LEFT, y: GOAL_BOTTOM },
      { x: FIELD_RIGHT, y: GOAL_TOP },
      { x: FIELD_RIGHT, y: GOAL_BOTTOM },
    ];
    for (const post of posts) {
      const dx = ball.x - post.x;
      const dy = ball.y - post.y;
      const d = Math.hypot(dx, dy);
      if (d < BALL_RADIUS + 4 && d > 0.01) {
        const ux = dx / d;
        const uy = dy / d;
        ball.x = post.x + ux * (BALL_RADIUS + 5);
        ball.y = post.y + uy * (BALL_RADIUS + 5);
        const dot = ball.vx * ux + ball.vy * uy;
        ball.vx = (ball.vx - 2 * dot * ux) * 0.78;
        ball.vy = (ball.vy - 2 * dot * uy) * 0.78;
        state.events.push('post');
      }
    }

    // Pitch touchline / goal-line rebound (fast arcade play, keeps action flowing)
    if (ball.y - BALL_RADIUS < FIELD_TOP) {
      ball.y = FIELD_TOP + BALL_RADIUS;
      ball.vy = Math.abs(ball.vy) * 0.78;
    } else if (ball.y + BALL_RADIUS > FIELD_BOTTOM) {
      ball.y = FIELD_BOTTOM - BALL_RADIUS;
      ball.vy = -Math.abs(ball.vy) * 0.78;
    }

    if (!inGoalMouthY) {
      if (ball.x - BALL_RADIUS < FIELD_LEFT) {
        ball.x = FIELD_LEFT + BALL_RADIUS;
        ball.vx = Math.abs(ball.vx) * 0.78;
      } else if (ball.x + BALL_RADIUS > FIELD_RIGHT) {
        ball.x = FIELD_RIGHT - BALL_RADIUS;
        ball.vx = -Math.abs(ball.vx) * 0.78;
      }
    }

    // Loose ball pickup / Goalkeeper save
    if (ball.pickupCooldown <= 0 && ball.z < 22) {
      for (const p of state.players) {
        if (p.stunTimer > 0) continue;
        const pickupRange = p.role === 'GK' ? PLAYER_RADIUS + BALL_RADIUS + 7 : PLAYER_RADIUS + BALL_RADIUS + 2;
        if (dist(p.x, p.y, ball.x, ball.y) <= pickupRange) {
          const ballSpeed = Math.hypot(ball.vx, ball.vy);
          if (p.role === 'GK' && ballSpeed > 260 && ball.lastTouchTeam !== p.team) {
            state.events.push('save');
          }
          ball.ownerId = p.id;
          ball.lastTouchTeam = p.team;
          if (p.role !== 'GK') {
            state.controlledIds[p.team] = p.id;
          }
          break;
        }
      }
    }
  }
}
