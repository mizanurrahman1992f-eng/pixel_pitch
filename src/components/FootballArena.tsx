import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Gamepad2,
  Globe,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Swords,
  Tv,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { chiptune } from '../audio/chiptuneAudio.ts';
import { renderMatchFrame } from '../engine/pixelRenderer.ts';
import { Stadium3DRenderer } from '../engine/stadium3d.ts';
import type { CameraPreset } from '../engine/stadium3d.ts';
import {
  createInitialMatchState,
  DEFAULT_MATCH_DURATION,
  EMPTY_INPUT,
  PITCH_HEIGHT,
  PITCH_WIDTH,
  stepMatchState,
} from '../shared/footballEngine.ts';
import type { GamePlan, MatchPhase, MatchState, PlayerInputState } from '../shared/footballEngine.ts';
import type { TeamConfig } from '../shared/teamPresets.ts';
import { TeamCrestPreview } from './TeamCrestPreview.tsx';

export type ArenaMode = 'solo' | 'vsattack' | 'local2p' | 'online';

interface PublicRoomSummary {
  code: string;
  hostTeamName: string;
  hostShortName: string;
  hostColor: string;
  players: number;
  duration: number;
  inProgress: boolean;
}

interface RoomSeatView {
  clientId: string;
  team: TeamConfig;
  ready: boolean;
}

interface PublicRoomView {
  code: string;
  isPublic: boolean;
  duration: number;
  seats: [RoomSeatView | null, RoomSeatView | null];
  inProgress: boolean;
}

interface FootballArenaProps {
  homeTeam: TeamConfig;
  awayTeam: TeamConfig;
  mode: ArenaMode;
  onModeChange: (mode: ArenaMode) => void;
  quickMatchTrigger: number;
  onMatchFinished?: (result: {
    homeGoals: number;
    awayGoals: number;
    won: boolean;
    mode: ArenaMode;
  }) => void;
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function FootballArena({
  homeTeam,
  awayTeam,
  mode,
  onModeChange,
  quickMatchTrigger,
  onMatchFinished,
}: FootballArenaProps) {
  const mount3dRef = useRef<HTMLDivElement | null>(null);
  const renderer3dRef = useRef<Stadium3DRenderer | null>(null);
  const canvas2dRef = useRef<HTMLCanvasElement | null>(null);

  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('broadcast');
  const [gamePlan, setGamePlan] = useState<GamePlan>('balanced');
  const [duration, setDuration] = useState<number>(DEFAULT_MATCH_DURATION);
  const [paused, setPaused] = useState<boolean>(false);
  const [crtEnabled, setCrtEnabled] = useState<boolean>(false);
  const [audioMuted, setAudioMuted] = useState<boolean>(() => chiptune.getState().muted);
  const [audioPlaying, setAudioPlaying] = useState<boolean>(() => chiptune.getState().playing);

  const localMatchRef = useRef<MatchState>(
    createInitialMatchState(homeTeam, awayTeam, DEFAULT_MATCH_DURATION, 'WAITING', mode === 'vsattack'),
  );
  const [hudSnapshot, setHudSnapshot] = useState<MatchState>(() => localMatchRef.current);

  const keysRef = useRef<Set<string>>(new Set());
  const touchInputRef = useRef<PlayerInputState>({ ...EMPTY_INPUT });
  const prevInput0Ref = useRef<PlayerInputState>({ ...EMPTY_INPUT });
  const prevInput1Ref = useRef<PlayerInputState>({ ...EMPTY_INPUT });
  const reportedFulltimeRef = useRef<boolean>(false);

  // Latest mutable refs for 3D/2D animation loop
  const latestPropsRef = useRef({
    homeTeam,
    awayTeam,
    mode,
    paused,
    viewMode,
    gamePlan,
    duration,
    onMatchFinished,
  });
  latestPropsRef.current = {
    homeTeam,
    awayTeam,
    mode,
    paused,
    viewMode,
    gamePlan,
    duration,
    onMatchFinished,
  };

  // Online Multiplayer WebSocket state
  const wsRef = useRef<WebSocket | null>(null);
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'unavailable'>('connecting');
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [roomView, setRoomView] = useState<PublicRoomView | null>(null);
  const [mySeat, setMySeat] = useState<0 | 1 | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [openRooms, setOpenRooms] = useState<PublicRoomSummary[]>([]);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);
  const onlineStateRef = useRef<MatchState | null>(null);
  const roomViewRef = useRef<PublicRoomView | null>(null);
  roomViewRef.current = roomView;
  const lastSoundTickRef = useRef<number>(-1);

  useEffect(() => {
    return chiptune.subscribe(() => {
      const s = chiptune.getState();
      setAudioMuted(s.muted);
      setAudioPlaying(s.playing);
    });
  }, []);

  // Reset waiting match preview when teams/mode/duration change
  useEffect(() => {
    if (mode !== 'online' && localMatchRef.current.phase === 'WAITING') {
      const dur = mode === 'vsattack' ? 60 : duration;
      const fresh = createInitialMatchState(homeTeam, awayTeam, dur, 'WAITING', mode === 'vsattack');
      fresh.gamePlans[0] = gamePlan;
      localMatchRef.current = fresh;
      setHudSnapshot({ ...fresh });
    }
  }, [homeTeam, awayTeam, duration, mode, gamePlan]);

  // Apply mid-match GamePlan changes immediately
  useEffect(() => {
    if (mode === 'online') {
      if (wsRef.current?.readyState === WebSocket.OPEN && roomView?.inProgress) {
        wsRef.current.send(JSON.stringify({ type: 'set_game_plan', plan: gamePlan }));
      }
    } else {
      localMatchRef.current.gamePlans[0] = gamePlan;
    }
  }, [gamePlan, mode, roomView]);

  // Sync active team to multiplayer room when editing
  useEffect(() => {
    if (mode === 'online' && roomView && !roomView.inProgress && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'update_team', team: homeTeam }));
    }
  }, [homeTeam, mode, roomView]);

  const dispatchStateAudio = useCallback((state: MatchState) => {
    if (state.tickCount === lastSoundTickRef.current) return;
    lastSoundTickRef.current = state.tickCount;
    for (const ev of state.events) {
      chiptune.playSfx(ev);
    }
  }, []);

  const computeLocalInputs = useCallback((): { p0: PlayerInputState; p1: PlayerInputState } => {
    const keys = keysRef.current;
    const t = touchInputRef.current;

    if (latestPropsRef.current.mode === 'local2p') {
      const p0: PlayerInputState = {
        dx: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) || t.dx,
        dy: (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0) || t.dy,
        sprint: keys.has('ShiftLeft') || t.sprint,
        pass: keys.has('KeyF') || t.pass,
        shoot: keys.has('KeyG') || t.shoot,
        switchPlayer: keys.has('KeyR') || t.switchPlayer,
      };
      const p1: PlayerInputState = {
        dx: (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0),
        dy: (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0),
        sprint: keys.has('ShiftRight') || keys.has('Slash'),
        pass: keys.has('KeyK') || keys.has('Comma'),
        shoot: keys.has('KeyL') || keys.has('Period') || keys.has('Enter'),
        switchPlayer: keys.has('KeyP'),
      };
      return { p0, p1 };
    }

    const dx =
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) ||
      t.dx;
    const dy =
      (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) -
      (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) ||
      t.dy;

    return {
      p0: {
        dx,
        dy,
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || t.sprint,
        pass: keys.has('Space') || keys.has('KeyJ') || keys.has('KeyZ') || t.pass,
        shoot: keys.has('KeyK') || keys.has('KeyX') || keys.has('Enter') || t.shoot,
        switchPlayer: keys.has('KeyQ') || keys.has('KeyE') || t.switchPlayer,
      },
      p1: { ...EMPTY_INPUT },
    };
  }, []);

  // Keyboard listeners
  useEffect(() => {
    const gameKeys = new Set([
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Space',
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyF',
      'KeyG',
      'KeyR',
      'KeyJ',
      'KeyK',
      'KeyL',
      'KeyP',
      'KeyQ',
      'KeyE',
      'KeyX',
      'KeyZ',
      'ShiftLeft',
      'ShiftRight',
      'Enter',
      'Comma',
      'Period',
      'Slash',
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (gameKeys.has(e.code)) {
        const activePhase =
          latestPropsRef.current.mode === 'online'
            ? onlineStateRef.current?.phase
            : localMatchRef.current.phase;
        if (activePhase === 'PLAYING' || activePhase === 'KICKOFF') {
          if (e.code === 'Space' || e.code.startsWith('Arrow')) {
            e.preventDefault();
          }
        }
        keysRef.current.add(e.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    const onBlur = () => keysRef.current.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Mount isolated Three.js 3D Stadium Renderer once
  useEffect(() => {
    const container = mount3dRef.current;
    if (!container || viewMode !== '3d') return;

    let r3d: Stadium3DRenderer;
    try {
      r3d = new Stadium3DRenderer(container, () => {
        setViewMode('2d');
      });
    } catch {
      setViewMode('2d');
      return;
    }

    renderer3dRef.current = r3d;
    r3d.setCameraPreset(cameraPreset);

    const onResize = () => r3d.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      r3d.dispose();
      renderer3dRef.current = null;
    };
  }, [viewMode]);

  useEffect(() => {
    renderer3dRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  // Fetch public rooms
  const refreshPublicRooms = useCallback(async () => {
    try {
      const res = await fetch('./api/rooms');
      if (!res.ok) return;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return;
      const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
      if (Array.isArray(data.rooms)) {
        setOpenRooms(data.rooms);
      }
    } catch {
      // Static build / offline mode
    }
  }, []);

  // WebSocket Multiplayer Connection
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.protocol === 'file:') {
      setWsStatus('unavailable');
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    let ws: WebSocket;
    let pingTimer: number | null = null;
    let closedByCleanup = false;

    try {
      ws = new WebSocket(wsUrl);
      wsRef.current = ws;
    } catch {
      setWsStatus('unavailable');
      return;
    }

    const connectTimeout = window.setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        setWsStatus('unavailable');
      }
    }, 3500);

    ws.onopen = () => {
      window.clearTimeout(connectTimeout);
      setWsStatus('connected');
      setOnlineError(null);
      void refreshPublicRooms();

      const params = new URLSearchParams(window.location.search);
      const inviteCode = params.get('room');
      if (inviteCode && inviteCode.trim().length > 0) {
        onModeChange('online');
        ws.send(
          JSON.stringify({
            type: 'join_room',
            code: inviteCode.trim().toUpperCase(),
            team: latestPropsRef.current.homeTeam,
          }),
        );
      }

      pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        }
      }, 4000);
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (msg.type === 'pong' && typeof msg.ts === 'number') {
        setPingMs(Math.max(1, Date.now() - msg.ts));
        return;
      }
      if (msg.type === 'error' && typeof msg.message === 'string') {
        setOnlineError(msg.message);
        return;
      }
      if (msg.type === 'room_joined') {
        setOnlineError(null);
        setRoomView(msg.room as PublicRoomView);
        setMySeat(msg.seat as 0 | 1);
        onlineStateRef.current = null;
        reportedFulltimeRef.current = false;
        void refreshPublicRooms();
        return;
      }
      if (msg.type === 'room_updated') {
        setRoomView(msg.room as PublicRoomView);
        void refreshPublicRooms();
        return;
      }
      if (msg.type === 'opponent_left') {
        setOnlineError('Opponent disconnected from the match.');
        onlineStateRef.current = null;
        return;
      }
      if (msg.type === 'match_state') {
        const st = msg.state as MatchState;
        onlineStateRef.current = st;
        setHudSnapshot(st);
        dispatchStateAudio(st);
        if (st.phase === 'FULLTIME' && !reportedFulltimeRef.current) {
          reportedFulltimeRef.current = true;
          latestPropsRef.current.onMatchFinished?.({
            homeGoals: st.score[0],
            awayGoals: st.score[1],
            won: st.score[0] > st.score[1],
            mode: 'online',
          });
        }
      }
    };

    ws.onerror = () => {
      window.clearTimeout(connectTimeout);
      if (!closedByCleanup) setWsStatus('unavailable');
    };
    ws.onclose = () => {
      window.clearTimeout(connectTimeout);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (!closedByCleanup) setWsStatus('unavailable');
    };

    return () => {
      closedByCleanup = true;
      window.clearTimeout(connectTimeout);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      ws.close();
    };
  }, [dispatchStateAudio, onModeChange, refreshPublicRooms]);

  // Quick Match Trigger
  useEffect(() => {
    if (quickMatchTrigger === 0) return;
    if (wsStatus === 'connected' && wsRef.current?.readyState === WebSocket.OPEN) {
      onModeChange('online');
      wsRef.current.send(JSON.stringify({ type: 'quick_match', team: homeTeam }));
      if (!chiptune.getState().playing) chiptune.play();
    } else {
      onModeChange('solo');
      reportedFulltimeRef.current = false;
      const fresh = createInitialMatchState(homeTeam, awayTeam, duration, 'KICKOFF', false);
      fresh.gamePlans[0] = gamePlan;
      localMatchRef.current = fresh;
      setPaused(false);
      setHudSnapshot({ ...fresh });
      if (!chiptune.getState().playing) chiptune.play();
    }
  }, [quickMatchTrigger]);

  // Unified Simulation + 3D/2D Render Loop (respects Software WebGL pacing)
  useEffect(() => {
    let cancelled = false;
    let frameHandle = 0;
    let lastTime = performance.now();
    let hudCounter = 0;
    let netSendCounter = 0;

    const tick = () => {
      if (cancelled) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const {
        homeTeam: curHome,
        awayTeam: curAway,
        mode: curMode,
        paused: curPaused,
        viewMode: curView,
        duration: curDur,
        gamePlan: curPlan,
      } = latestPropsRef.current;

      if (curMode === 'online') {
        const activeRoom = roomViewRef.current;
        const netHome = activeRoom?.seats[0]?.team || curHome;
        const netAway = activeRoom?.seats[1]?.team || curAway;
        const netState =
          onlineStateRef.current ||
          createInitialMatchState(netHome, netAway, curDur, 'WAITING', false);

        netSendCounter += 1;
        if (
          activeRoom?.inProgress &&
          wsRef.current?.readyState === WebSocket.OPEN &&
          netSendCounter % 2 === 0
        ) {
          const { p0 } = computeLocalInputs();
          wsRef.current.send(JSON.stringify({ type: 'input', input: p0 }));
        }

        if (curView === '3d' && renderer3dRef.current) {
          renderer3dRef.current.renderFrame(netState, netHome, netAway);
        } else {
          const ctx = canvas2dRef.current?.getContext('2d');
          if (ctx) renderMatchFrame(ctx, netState, netHome, netAway);
        }
      } else {
        const st = localMatchRef.current;
        st.gamePlans[0] = curPlan;
        if (
          !curPaused &&
          (st.phase === 'KICKOFF' || st.phase === 'PLAYING' || st.phase === 'GOAL_CELEBRATION')
        ) {
          const { p0, p1 } = computeLocalInputs();
          stepMatchState(st, dt, curHome, curAway, {
            team0Human: true,
            team1Human: curMode === 'local2p',
            input0: p0,
            input1: p1,
            prevInput0: prevInput0Ref.current,
            prevInput1: prevInput1Ref.current,
          });
          prevInput0Ref.current = p0;
          prevInput1Ref.current = p1;
          dispatchStateAudio(st);

          hudCounter += 1;
          const postStepPhase = st.phase as MatchPhase;
          if (postStepPhase === 'FULLTIME' && !reportedFulltimeRef.current) {
            reportedFulltimeRef.current = true;
            latestPropsRef.current.onMatchFinished?.({
              homeGoals: st.score[0],
              awayGoals: st.score[1],
              won: st.score[0] > st.score[1],
              mode: curMode,
            });
          }

          if (st.events.length > 0 || hudCounter % 6 === 0 || postStepPhase === 'FULLTIME') {
            setHudSnapshot({
              ...st,
              score: [...st.score] as [number, number],
              goalLog: [...st.goalLog],
              stats: {
                possessionTicks: [...st.stats.possessionTicks] as [number, number],
                shots: [...st.stats.shots] as [number, number],
                shotsOnTarget: [...st.stats.shotsOnTarget] as [number, number],
                passes: [...st.stats.passes] as [number, number],
                tackles: [...st.stats.tackles] as [number, number],
              },
            });
          }
        }

        if (curView === '3d' && renderer3dRef.current) {
          renderer3dRef.current.renderFrame(st, curHome, curAway);
        } else {
          const ctx = canvas2dRef.current?.getContext('2d');
          if (ctx) renderMatchFrame(ctx, st, curHome, curAway);
        }
      }

      if (curView === '3d' && renderer3dRef.current?.getIsSoftwareGl()) {
        frameHandle = renderer3dRef.current.waitAfterDraw(tick);
      } else {
        frameHandle = requestAnimationFrame(tick);
      }
    };

    frameHandle = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.clearTimeout(frameHandle);
      cancelAnimationFrame(frameHandle);
    };
  }, [computeLocalInputs, dispatchStateAudio]);

  const startLocalMatch = () => {
    reportedFulltimeRef.current = false;
    const isVsAttack = mode === 'vsattack';
    const dur = isVsAttack ? 60 : duration;
    const fresh = createInitialMatchState(homeTeam, awayTeam, dur, 'KICKOFF', isVsAttack);
    fresh.gamePlans[0] = gamePlan;
    localMatchRef.current = fresh;
    setPaused(false);
    setHudSnapshot({ ...fresh });
    chiptune.playSfx('whistle');
    if (!chiptune.getState().playing) chiptune.play();
  };

  const handleCreateOnlineRoom = () => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    setOnlineError(null);
    wsRef.current.send(
      JSON.stringify({ type: 'create_room', team: homeTeam, duration, isPublic: true }),
    );
  };

  const handleJoinOnlineRoom = (codeToJoin?: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const code = (codeToJoin ?? joinCodeInput).trim().toUpperCase();
    if (!code) {
      setOnlineError('Enter a 4-character room code to join.');
      return;
    }
    setOnlineError(null);
    wsRef.current.send(JSON.stringify({ type: 'join_room', code, team: homeTeam }));
  };

  const handleQuickMatchOnline = () => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    setOnlineError(null);
    wsRef.current.send(JSON.stringify({ type: 'quick_match', team: homeTeam }));
  };

  const handleToggleReady = () => {
    if (!roomView || mySeat === null || wsRef.current?.readyState !== WebSocket.OPEN) return;
    const currentReady = roomView.seats[mySeat]?.ready ?? false;
    wsRef.current.send(JSON.stringify({ type: 'set_ready', ready: !currentReady }));
    if (!chiptune.getState().playing) chiptune.play();
  };

  const handleRematchOnline = () => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    reportedFulltimeRef.current = false;
    wsRef.current.send(JSON.stringify({ type: 'rematch' }));
  };

  const handleLeaveOnlineRoom = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'leave_room' }));
    }
    setRoomView(null);
    setMySeat(null);
    onlineStateRef.current = null;
    void refreshPublicRooms();
  };

  const copyInviteLink = () => {
    if (!roomView) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${roomView.code}`;
    void navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 1800);
  };

  const displayHomeTeam = mode === 'online' ? roomView?.seats[0]?.team || homeTeam : homeTeam;
  const displayAwayTeam = mode === 'online' ? roomView?.seats[1]?.team || awayTeam : awayTeam;

  const activeMatchState =
    mode === 'online'
      ? onlineStateRef.current ||
        createInitialMatchState(displayHomeTeam, displayAwayTeam, duration, 'WAITING', false)
      : hudSnapshot;

  const totalPossTicks =
    activeMatchState.stats.possessionTicks[0] + activeMatchState.stats.possessionTicks[1];
  const homePossPct =
    totalPossTicks > 0
      ? Math.round((activeMatchState.stats.possessionTicks[0] / totalPossTicks) * 100)
      : 50;
  const awayPossPct = 100 - homePossPct;

  return (
    <section id="arena" className="mx-auto max-w-[1200px] px-4 pt-6 pb-12 sm:px-6">
      {/* Mode Switcher & 3D Camera / Utility Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#161F29] p-1"
          role="tablist"
          aria-label="Game Mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'solo'}
            onClick={() => onModeChange('solo')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'solo' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            Quick Match
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'vsattack'}
            onClick={() => onModeChange('vsattack')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'vsattack'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            VS Attack
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'online'}
            onClick={() => {
              onModeChange('online');
              void refreshPublicRooms();
            }}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'online'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            1v1 H2H Online
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'local2p'}
            onClick={() => onModeChange('local2p')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'local2p'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Local 2P
          </button>
        </div>

        {/* 3D Camera Presets, View Toggle & Audio */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#161F29] p-1">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === '3d' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              3D Stadium
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === '2d' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              2D Retro
            </button>
          </div>

          {viewMode === '3d' ? (
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#161F29] p-1">
              <Camera className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
              {(
                [
                  { id: 'broadcast', label: 'Wide' },
                  { id: 'chase', label: 'Chase' },
                  { id: 'sideline', label: 'Angle' },
                  { id: 'top', label: 'Tactical' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => setCameraPreset(cam.id)}
                  className={`rounded px-2 py-1 text-xs transition-colors whitespace-nowrap ${
                    cameraPreset === cam.id
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCrtEnabled((c) => !c)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                crtEnabled
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-[#161F29] text-slate-400 hover:text-slate-200'
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              CRT Scanlines
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (!audioPlaying) chiptune.play();
              else chiptune.toggleMute();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#161F29] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-700 whitespace-nowrap shrink-0"
          >
            {audioMuted || !audioPlaying ? (
              <>
                <VolumeX className="h-3.5 w-3.5 text-amber-400" />
                {audioPlaying ? 'Muted' : 'Play Music'}
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                Sound On
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Arena Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Broadcast Scoreboard + 3D/2D Pitch */}
        <div className="lg:col-span-8">
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#161F29]">
            {/* Broadcast Scoreboard Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#101720] px-4 py-3">
              <div className="flex items-center gap-3">
                <TeamCrestPreview crest={displayHomeTeam.crest} size={28} />
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-1.5 rounded-xs"
                    style={{ backgroundColor: displayHomeTeam.primaryColor }}
                  />
                  <span className="font-[var(--font-display)] text-lg font-bold tracking-wide text-slate-100">
                    {displayHomeTeam.shortName}
                  </span>
                  {mode === 'online' && mySeat === 0 && (
                    <span className="text-[11px] font-medium text-emerald-400">(You)</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 rounded-md border border-slate-800 bg-[#0B1016] px-3.5 py-1 font-[var(--font-mono)] text-xl font-bold text-slate-50 tabular-nums">
                  <span>{activeMatchState.score[0]}</span>
                  <span className="text-slate-500">-</span>
                  <span>{activeMatchState.score[1]}</span>
                </div>
                <div className="font-[var(--font-mono)] text-sm font-bold text-amber-400 tabular-nums">
                  {formatClock(activeMatchState.timeRemaining)}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  {mode === 'online' && mySeat === 1 && (
                    <span className="text-[11px] font-medium text-emerald-400">(You)</span>
                  )}
                  <span className="font-[var(--font-display)] text-lg font-bold tracking-wide text-slate-100">
                    {displayAwayTeam.shortName}
                  </span>
                  <span
                    className="h-3 w-1.5 rounded-xs"
                    style={{ backgroundColor: displayAwayTeam.primaryColor }}
                  />
                </div>
                <TeamCrestPreview crest={displayAwayTeam.crest} size={28} />
              </div>
            </div>

            {/* Viewport Frame (Zero backdrop-blur over WebGL!) */}
            <div className="relative aspect-[5/3] w-full bg-[#0A1018]">
              {viewMode === '3d' ? (
                <div ref={mount3dRef} className="h-full w-full" />
              ) : (
                <>
                  <canvas
                    ref={canvas2dRef}
                    width={PITCH_WIDTH}
                    height={PITCH_HEIGHT}
                    className="pixelated block h-full w-full"
                  />
                  {crtEnabled && (
                    <div className="crt-scanlines pointer-events-none absolute inset-0 opacity-60" />
                  )}
                </>
              )}

              {/* Live 3D Goal Celebration Banner */}
              {viewMode === '3d' && activeMatchState.phase === 'GOAL_CELEBRATION' && (
                <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center">
                  <div className="rounded-lg border border-amber-400/60 bg-[#0B1016]/95 px-6 py-2.5 text-center shadow-lg">
                    <div className="font-[var(--font-display)] text-3xl font-bold tracking-wider text-amber-400">
                      GOAL!
                    </div>
                    <div className="font-[var(--font-mono)] text-xs text-slate-100 tabular-nums">
                      {(activeMatchState.lastScorerTeam === 0
                        ? displayHomeTeam.name
                        : displayAwayTeam.name
                      ).toUpperCase()}{' '}
                      · {activeMatchState.score[0]} - {activeMatchState.score[1]}
                    </div>
                  </div>
                </div>
              )}

              {/* Pre-Match Waiting Overlay */}
              {mode !== 'online' && activeMatchState.phase === 'WAITING' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A1018]/85 p-6 text-center">
                  <div className="mb-4 flex items-center gap-6">
                    <div className="flex flex-col items-center">
                      <TeamCrestPreview crest={homeTeam.crest} size={52} />
                      <span className="mt-2 font-[var(--font-display)] text-xl font-bold text-white">
                        {homeTeam.name}
                      </span>
                      <span className="text-xs text-slate-400">{homeTeam.formation}</span>
                    </div>
                    <span className="font-[var(--font-display)] text-3xl font-bold text-amber-400">
                      VS
                    </span>
                    <div className="flex flex-col items-center">
                      <TeamCrestPreview crest={awayTeam.crest} size={52} />
                      <span className="mt-2 font-[var(--font-display)] text-xl font-bold text-white">
                        {awayTeam.name}
                      </span>
                      <span className="text-xs text-slate-400">
                        {mode === 'solo'
                          ? `CPU · ${awayTeam.formation}`
                          : mode === 'vsattack'
                            ? 'VS Attack Waves'
                            : `Player 2 · ${awayTeam.formation}`}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={startLocalMatch}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
                  >
                    <Play className="h-4 w-4" />
                    {mode === 'vsattack' ? 'Start VS Attack (60s)' : 'Kick Off 3D Match'}
                  </button>
                </div>
              )}

              {/* Online Waiting Overlay */}
              {mode === 'online' && !roomView?.inProgress && activeMatchState.phase !== 'FULLTIME' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A1018]/85 p-6 text-center">
                  <Gamepad2 className="mb-3 h-10 w-10 text-emerald-400" />
                  <h3 className="font-[var(--font-display)] text-2xl font-bold text-white">
                    {roomView
                      ? `Room ${roomView.code} — Waiting for Kickoff`
                      : '3D Online Head-to-Head Pitch'}
                  </h3>
                  <p className="mt-1 max-w-md text-xs text-slate-300">
                    {roomView
                      ? 'Share the room code or invite link with a friend, then click Ready Up to start the live 3D match.'
                      : 'Create a match room, join via code, or hit Quick Match in the multiplayer panel to face another player live.'}
                  </p>
                  {roomView && mySeat !== null && (
                    <button
                      type="button"
                      onClick={handleToggleReady}
                      className={`mt-4 rounded-lg px-5 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                        roomView.seats[mySeat]?.ready
                          ? 'border border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      {roomView.seats[mySeat]?.ready ? 'Ready — Waiting for Opponent' : 'Ready Up'}
                    </button>
                  )}
                </div>
              )}

              {/* Pause Overlay */}
              {mode !== 'online' && paused && activeMatchState.phase === 'PLAYING' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A1018]/85">
                  <h3 className="font-[var(--font-display)] text-3xl font-bold text-white">
                    Match Paused
                  </h3>
                  <div className="mt-4 flex gap-3">
                    <button
                      type="button"
                      onClick={() => setPaused(false)}
                      className="rounded-lg bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      Resume Match
                    </button>
                    <button
                      type="button"
                      onClick={startLocalMatch}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      Restart
                    </button>
                  </div>
                </div>
              )}

              {/* Fulltime Summary Modal */}
              {activeMatchState.phase === 'FULLTIME' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0A1018]/92 p-6 text-center">
                  <p className="text-xs font-semibold tracking-wider text-amber-400">
                    Full Time Whistle
                  </p>
                  <h3 className="mt-1 font-[var(--font-display)] text-4xl font-bold text-white">
                    {activeMatchState.score[0] > activeMatchState.score[1]
                      ? `${displayHomeTeam.name} Wins`
                      : activeMatchState.score[1] > activeMatchState.score[0]
                        ? `${displayAwayTeam.name} Wins`
                        : 'Draw Match'}
                  </h3>
                  <div className="mt-2 font-[var(--font-mono)] text-2xl font-bold text-emerald-400 tabular-nums">
                    {displayHomeTeam.shortName} {activeMatchState.score[0]} -{' '}
                    {activeMatchState.score[1]} {displayAwayTeam.shortName}
                  </div>
                  <div className="mt-4 flex flex-wrap justify-center items-center gap-6 text-xs text-slate-300 font-[var(--font-mono)] tabular-nums">
                    <span>
                      Possession {homePossPct}% / {awayPossPct}%
                    </span>
                    <span>
                      Shots {activeMatchState.stats.shots[0]} / {activeMatchState.stats.shots[1]}
                    </span>
                    <span>
                      Passes {activeMatchState.stats.passes[0]} /{' '}
                      {activeMatchState.stats.passes[1]}
                    </span>
                  </div>
                  <div className="mt-5 flex gap-3">
                    <button
                      type="button"
                      onClick={mode === 'online' ? handleRematchOnline : startLocalMatch}
                      className="rounded-lg bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
                    >
                      Play Again
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Action Bar: Mid-Match Game Plan + Match Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#101720] px-4 py-2.5 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-400">Game Plan:</span>
                {(
                  [
                    { id: 'defensive', label: 'Defensive', Icon: Shield },
                    { id: 'balanced', label: 'Balanced', Icon: Gamepad2 },
                    { id: 'attacking', label: 'Attacking', Icon: Swords },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setGamePlan(id)}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      gamePlan === id
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                        : 'border border-slate-800 bg-[#0D131A] text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    {label}
                  </button>
                ))}

                {mode !== 'online' && activeMatchState.phase !== 'WAITING' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPaused((p) => !p)}
                      className="ml-1 inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white"
                    >
                      {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                      {paused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={startLocalMatch}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restart
                    </button>
                  </>
                )}
              </div>

              {mode === 'online' ? (
                <div className="flex items-center gap-2 font-[var(--font-mono)] text-xs tabular-nums">
                  {wsStatus === 'connected' ? (
                    <>
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
                      <span className="text-emerald-300">
                        Server Connected{pingMs !== null ? ` · ${pingMs}ms` : ''}
                      </span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                      <span className="text-amber-300">Static / Offline Mode</span>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  {mode !== 'vsattack' &&
                    [60, 90, 120].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDuration(sec)}
                        className={`rounded px-2 py-0.5 font-[var(--font-mono)] text-[11px] tabular-nums ${
                          duration === sec
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Mobile Touch Controls */}
          <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-800 bg-[#161F29] p-4 md:hidden">
            <div className="grid grid-cols-3 gap-1.5">
              <div />
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.dy = -1)}
                onTouchEnd={() => (touchInputRef.current.dy = 0)}
                onMouseDown={() => (touchInputRef.current.dy = -1)}
                onMouseUp={() => (touchInputRef.current.dy = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-[#0D131A] text-xs font-bold text-slate-200 active:bg-emerald-500 active:text-slate-950"
              >
                Up
              </button>
              <div />
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.dx = -1)}
                onTouchEnd={() => (touchInputRef.current.dx = 0)}
                onMouseDown={() => (touchInputRef.current.dx = -1)}
                onMouseUp={() => (touchInputRef.current.dx = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-[#0D131A] text-xs font-bold text-slate-200 active:bg-emerald-500 active:text-slate-950"
              >
                Lt
              </button>
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.dy = 1)}
                onTouchEnd={() => (touchInputRef.current.dy = 0)}
                onMouseDown={() => (touchInputRef.current.dy = 1)}
                onMouseUp={() => (touchInputRef.current.dy = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-[#0D131A] text-xs font-bold text-slate-200 active:bg-emerald-500 active:text-slate-950"
              >
                Dn
              </button>
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.dx = 1)}
                onTouchEnd={() => (touchInputRef.current.dx = 0)}
                onMouseDown={() => (touchInputRef.current.dx = 1)}
                onMouseUp={() => (touchInputRef.current.dx = 0)}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-[#0D131A] text-xs font-bold text-slate-200 active:bg-emerald-500 active:text-slate-950"
              >
                Rt
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.pass = true)}
                onTouchEnd={() => (touchInputRef.current.pass = false)}
                onMouseDown={() => (touchInputRef.current.pass = true)}
                onMouseUp={() => (touchInputRef.current.pass = false)}
                className="h-12 rounded-lg border border-slate-700 bg-slate-800 px-4 text-xs font-bold text-white active:bg-emerald-500 active:text-slate-950"
              >
                Pass
              </button>
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.shoot = true)}
                onTouchEnd={() => (touchInputRef.current.shoot = false)}
                onMouseDown={() => (touchInputRef.current.shoot = true)}
                onMouseUp={() => (touchInputRef.current.shoot = false)}
                className="h-12 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-slate-950 active:bg-emerald-400"
              >
                Shoot
              </button>
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.sprint = true)}
                onTouchEnd={() => (touchInputRef.current.sprint = false)}
                className="h-10 rounded-lg border border-slate-700 bg-[#0D131A] px-3 text-xs font-medium text-slate-300"
              >
                Sprint
              </button>
              <button
                type="button"
                onTouchStart={() => (touchInputRef.current.switchPlayer = true)}
                onTouchEnd={() => (touchInputRef.current.switchPlayer = false)}
                className="h-10 rounded-lg border border-slate-700 bg-[#0D131A] px-3 text-xs font-medium text-slate-300"
              >
                Switch
              </button>
            </div>
          </div>
        </div>

        {/* Right Panel: Online Matchmaking OR Matchup + Live Telemetry */}
        <div id="multiplayer" className="flex flex-col gap-4 lg:col-span-4">
          {mode === 'online' ? (
            <div className="rounded-xl border border-slate-800 bg-[#161F29] p-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="font-[var(--font-display)] text-2xl font-bold text-slate-50">
                  Online 1v1 H2H
                </h3>
                <Wifi
                  className={`h-4 w-4 ${
                    wsStatus === 'connected' ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
              </div>

              {wsStatus !== 'connected' ? (
                <div className="mt-4 space-y-3 text-sm text-slate-300">
                  <p className="text-xs leading-relaxed text-slate-400">
                    Real-time WebSocket rooms require the Node server (
                    <code className="font-[var(--font-mono)] text-slate-200">server.ts</code>). In
                    static GitHub Pages builds, Quick Match, VS Attack, World Tournament, and Local
                    2P run 100% in your browser.
                  </p>
                  <button
                    type="button"
                    onClick={() => onModeChange('solo')}
                    className="w-full rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    Play 3D Quick Match vs AI
                  </button>
                </div>
              ) : roomView ? (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0D131A] p-3">
                    <div>
                      <span className="text-xs text-slate-400">Room Code</span>
                      <div className="font-[var(--font-mono)] text-xl font-bold tracking-widest text-amber-400">
                        {roomView.code}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={copyInviteLink}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white"
                    >
                      {copiedInvite ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied Link
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Invite Link
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-2">
                    {[0, 1].map((idx) => {
                      const seat = roomView.seats[idx];
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0D131A] px-3 py-2.5"
                        >
                          {seat ? (
                            <>
                              <div className="flex items-center gap-2.5">
                                <TeamCrestPreview crest={seat.team.crest} size={26} />
                                <div>
                                  <div className="text-xs font-semibold text-slate-100">
                                    {seat.team.name} {mySeat === idx ? '(You)' : ''}
                                  </div>
                                  <div className="font-[var(--font-mono)] text-[11px] text-slate-400">
                                    {seat.team.shortName} · {seat.team.formation}
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`text-xs font-semibold ${
                                  seat.ready ? 'text-emerald-400' : 'text-slate-400'
                                }`}
                              >
                                {seat.ready ? 'Ready' : 'Not Ready'}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-slate-500">
                              Waiting for Player {idx + 1}...
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    {!roomView.inProgress && (
                      <button
                        type="button"
                        onClick={handleToggleReady}
                        className="flex-1 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        {mySeat !== null && roomView.seats[mySeat]?.ready
                          ? 'Cancel Ready'
                          : 'Ready Up'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLeaveOnlineRoom}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      Leave
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <button
                    type="button"
                    onClick={handleQuickMatchOnline}
                    className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                  >
                    Quick Match (Auto-Join)
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleCreateOnlineRoom}
                      className="rounded-lg border border-slate-700 bg-[#0D131A] px-3 py-2 text-xs font-semibold text-slate-100 hover:border-emerald-500/60"
                    >
                      Create Room
                    </button>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        maxLength={4}
                        placeholder="CODE"
                        aria-label="Room Code"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        className="w-full rounded-lg border border-slate-700 bg-[#0D131A] px-2.5 py-2 text-center font-[var(--font-mono)] text-xs font-bold uppercase text-white focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleJoinOnlineRoom()}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                      >
                        Join
                      </button>
                    </div>
                  </div>

                  {onlineError && (
                    <p className="text-xs font-medium text-amber-400">{onlineError}</p>
                  )}

                  <div className="border-t border-slate-800 pt-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-400">Open Public Rooms</span>
                      <button
                        type="button"
                        onClick={() => void refreshPublicRooms()}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Refresh
                      </button>
                    </div>
                    {openRooms.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No open rooms yet. Create one or start Quick Match.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {openRooms.map((rm) => (
                          <div
                            key={rm.code}
                            className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0D131A] px-3 py-2"
                          >
                            <div>
                              <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                                <span
                                  className="h-2.5 w-2.5 rounded-xs"
                                  style={{ backgroundColor: rm.hostColor }}
                                />
                                {rm.hostTeamName}
                              </div>
                              <div className="font-[var(--font-mono)] text-[11px] text-slate-400 tabular-nums">
                                {rm.code} · {rm.players}/2 players · {rm.duration}s
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={rm.players >= 2}
                              onClick={() => handleJoinOnlineRoom(rm.code)}
                              className="rounded bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40"
                            >
                              {rm.players >= 2 ? 'Full' : 'Join'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-[#161F29] p-5">
              <h3 className="font-[var(--font-display)] text-2xl font-bold text-slate-50">
                Matchup & Squads
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Select any Club, National Team, or your custom squad below.
              </p>
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0D131A] p-3">
                  <div className="flex items-center gap-2.5">
                    <TeamCrestPreview crest={homeTeam.crest} size={30} />
                    <div>
                      <div className="text-xs font-semibold text-slate-100">{homeTeam.name}</div>
                      <div className="text-[11px] text-emerald-400">Home · Player 1</div>
                    </div>
                  </div>
                  <span className="font-[var(--font-mono)] text-xs text-slate-400">
                    {homeTeam.formation}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0D131A] p-3">
                  <div className="flex items-center gap-2.5">
                    <TeamCrestPreview crest={awayTeam.crest} size={30} />
                    <div>
                      <div className="text-xs font-semibold text-slate-100">{awayTeam.name}</div>
                      <div className="text-[11px] text-amber-400">
                        Away · {mode === 'local2p' ? 'Player 2' : 'Retro AI'}
                      </div>
                    </div>
                  </div>
                  <span className="font-[var(--font-mono)] text-xs text-slate-400">
                    {awayTeam.formation}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onModeChange('online')}
                className="mt-4 w-full rounded-lg border border-slate-700 bg-[#0D131A] px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-500/60"
              >
                Switch to 1v1 H2H Online
              </button>
            </div>
          )}

          {/* Live Digital Match Telemetry */}
          <div className="rounded-xl border border-slate-800 bg-[#161F29] p-5">
            <h3 className="font-[var(--font-display)] text-xl font-bold text-slate-100">
              Live Match Telemetry
            </h3>
            <div className="mt-3 space-y-2.5 font-[var(--font-mono)] text-xs tabular-nums">
              {[
                { label: 'Possession', v0: `${homePossPct}%`, v1: `${awayPossPct}%` },
                {
                  label: 'Shots (On Target)',
                  v0: `${activeMatchState.stats.shots[0]} (${activeMatchState.stats.shotsOnTarget[0]})`,
                  v1: `${activeMatchState.stats.shots[1]} (${activeMatchState.stats.shotsOnTarget[1]})`,
                },
                {
                  label: 'Completed Passes',
                  v0: String(activeMatchState.stats.passes[0]),
                  v1: String(activeMatchState.stats.passes[1]),
                },
                {
                  label: 'Tackles Won',
                  v0: String(activeMatchState.stats.tackles[0]),
                  v1: String(activeMatchState.stats.tackles[1]),
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between border-b border-slate-800/80 pb-2 last:border-b-0 last:pb-0"
                >
                  <span className="font-semibold text-emerald-400">{row.v0}</span>
                  <span className="font-sans text-slate-400">{row.label}</span>
                  <span className="font-semibold text-amber-400">{row.v1}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 border-t border-slate-800 pt-3">
              <span className="text-xs font-medium text-slate-400">Goal Log</span>
              {activeMatchState.goalLog.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-500">No goals scored yet.</p>
              ) : (
                <ul className="mt-1.5 space-y-1 font-[var(--font-mono)] text-xs tabular-nums">
                  {activeMatchState.goalLog.map((g) => (
                    <li key={g.id} className="flex items-center justify-between text-slate-200">
                      <span>
                        {g.teamShort} #{g.scorerNumber}
                      </span>
                      <span className="text-amber-400">{formatClock(g.elapsedSeconds)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
