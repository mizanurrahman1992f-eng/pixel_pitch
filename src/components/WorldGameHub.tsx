import { useState } from 'react';
import { Award, Coins, Gem, PackageOpen, Shield, Star, Trophy, Users } from 'lucide-react';
import {
  DAILY_QUESTS,
  INITIAL_LEAGUES,
  STAR_PLAYER_CATALOG,
  WORLD_CLUBS_AND_NATIONS,
} from '../shared/worldGameCatalog.ts';
import type {
  CompetitionCategory,
  LeagueClubGroup,
  UltimatePlayerCard,
} from '../shared/worldGameCatalog.ts';
import { TeamCrestPreview } from './TeamCrestPreview.tsx';

export interface PlayerProgression {
  coins: number;
  gems: number;
  rivalsPoints: number;
  matchesPlayed: number;
  goalsScored: number;
  matchesWon: number;
  claimedQuests: string[];
  squad: UltimatePlayerCard[];
  joinedLeagueId: string | null;
}

interface WorldGameHubProps {
  progression: PlayerProgression;
  onUpdateProgression: (next: PlayerProgression) => void;
  selectedHomeId: string;
  selectedAwayId: string;
  onSelectHomeClub: (clubId: string) => void;
  onSelectAwayClub: (clubId: string) => void;
  onLaunchTournamentMatch: (nationId: string, opponentId: string) => void;
}

type HubTab = 'clubs' | 'ultimate' | 'tournament' | 'leagues';

const COMPETITION_FILTERS: ('All' | CompetitionCategory)[] = [
  'All',
  'Premier League',
  'LALIGA',
  'MLS',
  'Bundesliga',
  'Serie A',
  'Ligue 1',
  'National Teams',
];

const NATIONAL_BRACKET_IDS = [
  'nat-portugal',
  'nat-spain',
  'nat-usa',
  'nat-brazil',
  'nat-england',
  'nat-france',
  'nat-argentina',
  'nat-germany',
];

function getDivisionName(pts: number): string {
  if (pts >= 2200) return 'FC Champion';
  if (pts >= 1600) return 'World Class I';
  if (pts >= 1100) return 'Pro Division II';
  return 'Amateur Division III';
}

export function WorldGameHub({
  progression,
  onUpdateProgression,
  selectedHomeId,
  selectedAwayId,
  onSelectHomeClub,
  onSelectAwayClub,
  onLaunchTournamentMatch,
}: WorldGameHubProps) {
  const [activeTab, setActiveTab] = useState<HubTab>('clubs');
  const [compFilter, setCompFilter] = useState<'All' | CompetitionCategory>('All');
  const [packResult, setPackResult] = useState<UltimatePlayerCard | null>(null);
  const [packNotice, setPackNotice] = useState<string | null>(null);
  const [leagues, setLeagues] = useState<LeagueClubGroup[]>(INITIAL_LEAGUES);
  const [newLeagueName, setNewLeagueName] = useState('');

  // Tournament state (local interactive bracket)
  const [userNationId, setUserNationId] = useState<string>('nat-brazil');
  const [roundIndex, setRoundIndex] = useState<number>(0); // 0 = QF, 1 = SF, 2 = Final, 3 = Champion

  const filteredClubs = WORLD_CLUBS_AND_NATIONS.filter(
    (c) => compFilter === 'All' || c.competition === compFilter,
  );

  const tournamentOpponents = NATIONAL_BRACKET_IDS.filter((id) => id !== userNationId);
  const currentOpponentId = tournamentOpponents[roundIndex % tournamentOpponents.length];
  const currentOpponent =
    WORLD_CLUBS_AND_NATIONS.find((c) => c.id === currentOpponentId) || WORLD_CLUBS_AND_NATIONS[0];
  const userNation =
    WORLD_CLUBS_AND_NATIONS.find((c) => c.id === userNationId) || WORLD_CLUBS_AND_NATIONS[10];

  const handleOpenPack = (currency: 'coins' | 'gems') => {
    const cost = currency === 'coins' ? 400 : 120;
    if (currency === 'coins' && progression.coins < cost) {
      setPackNotice('Earn 400 virtual Coins from matches or daily quests to open a Star Pack.');
      return;
    }
    if (currency === 'gems' && progression.gems < cost) {
      setPackNotice('Earn 120 virtual Gems from quests to open an ICON Reserve Pack.');
      return;
    }

    const pool =
      currency === 'gems'
        ? STAR_PLAYER_CATALOG.filter((p) => p.rarity === 'ICON' || p.ovr >= 91)
        : STAR_PLAYER_CATALOG;
    const pulled = pool[Math.floor(Math.random() * pool.length)];

    const existing = progression.squad.find((s) => s.id === pulled.id);
    const updatedSquad = existing
      ? progression.squad.map((s) =>
          s.id === pulled.id ? { ...s, level: s.level + 1, ovr: Math.min(99, s.ovr + 1) } : s,
        )
      : [...progression.squad, { ...pulled }];

    onUpdateProgression({
      ...progression,
      coins: currency === 'coins' ? progression.coins - cost : progression.coins,
      gems: currency === 'gems' ? progression.gems - cost : progression.gems,
      squad: updatedSquad,
    });
    setPackResult(pulled);
    setPackNotice(
      existing
        ? `Duplicate star converted to +1 OVR training for ${pulled.name}.`
        : `${pulled.name} (${pulled.ovr} OVR) joined your Ultimate Squad.`,
    );
  };

  const handleTrainPlayer = (playerId: string) => {
    const cost = 250;
    if (progression.coins < cost) {
      setPackNotice('Need 250 virtual Coins to level up a squad star.');
      return;
    }
    const updatedSquad = progression.squad.map((s) =>
      s.id === playerId
        ? {
            ...s,
            level: s.level + 1,
            ovr: Math.min(99, s.ovr + 1),
            pac: Math.min(99, s.pac + 1),
            sho: Math.min(99, s.sho + 1),
          }
        : s,
    );
    onUpdateProgression({
      ...progression,
      coins: progression.coins - cost,
      squad: updatedSquad,
    });
  };

  const handleClaimQuest = (questId: string, coins: number, gems: number) => {
    if (progression.claimedQuests.includes(questId)) return;
    onUpdateProgression({
      ...progression,
      coins: progression.coins + coins,
      gems: progression.gems + gems,
      claimedQuests: [...progression.claimedQuests, questId],
    });
  };

  const handleCreateLeague = () => {
    const name = newLeagueName.trim();
    if (!name) return;
    const created: LeagueClubGroup = {
      id: `lg-${Date.now().toString(36)}`,
      name: name.slice(0, 24),
      region: 'Global',
      language: 'English',
      clubTag: 'Custom League',
      members: 1,
      maxMembers: 100,
      points: progression.rivalsPoints,
      rewardCoins: 2000,
    };
    setLeagues((prev) => [created, ...prev]);
    setNewLeagueName('');
    onUpdateProgression({ ...progression, joinedLeagueId: created.id });
  };

  return (
    <section id="world-hub" className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
      {/* Header + Virtual Currency Balance */}
      <div className="mb-6 flex flex-col gap-4 border-b border-slate-800 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-emerald-400">
            2026/2027 Season · World Clubs, Ultimate Squad & Division Rivals
          </p>
          <h2 className="mt-1 font-[var(--font-display)] text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">
            Competitions, Ultimate Squad & Leagues
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-4 font-[var(--font-mono)] text-xs tabular-nums">
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#161F29] px-3 py-2 text-amber-400">
            <Coins className="h-4 w-4" />
            <span>{progression.coins.toLocaleString()} Coins</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#161F29] px-3 py-2 text-sky-400">
            <Gem className="h-4 w-4" />
            <span>{progression.gems.toLocaleString()} Gems</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#161F29] px-3 py-2 text-emerald-400">
            <Trophy className="h-4 w-4" />
            <span>
              {getDivisionName(progression.rivalsPoints)} · {progression.rivalsPoints} RP
            </span>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="mb-6 flex flex-wrap gap-1.5 rounded-lg border border-slate-800 bg-[#161F29] p-1 w-fit">
        {(
          [
            { id: 'clubs', label: 'Clubs & National Teams', Icon: Shield },
            { id: 'ultimate', label: 'Ultimate Squad & Packs', Icon: Star },
            { id: 'tournament', label: "World's Game Tournament", Icon: Trophy },
            { id: 'leagues', label: 'Leagues, Rivals & Quests', Icon: Users },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === id
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Clubs & National Teams */}
      {activeTab === 'clubs' && (
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            {COMPETITION_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCompFilter(cat)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  compFilter === cat
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-800 bg-[#161F29] text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredClubs.map((club) => {
              const isHome = selectedHomeId === club.id;
              const isAway = selectedAwayId === club.id;
              return (
                <div
                  key={club.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#161F29] p-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TeamCrestPreview crest={club.crest} size={38} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-100">
                        {club.name}
                      </div>
                      <div className="mt-0.5 font-[var(--font-mono)] text-xs text-slate-400 tabular-nums">
                        {club.shortName} · {club.competition} · {club.ovr} OVR
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0 ml-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectHomeClub(club.id);
                        document.getElementById('arena')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isHome
                          ? 'bg-emerald-500 text-slate-950'
                          : 'border border-slate-700 bg-[#0D131A] text-slate-200 hover:border-emerald-500/60'
                      }`}
                    >
                      {isHome ? 'Home XI' : 'Play Home'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectAwayClub(club.id)}
                      className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isAway
                          ? 'bg-amber-400 text-slate-950'
                          : 'border border-slate-800 bg-[#0D131A] text-slate-400 hover:text-white'
                      }`}
                    >
                      {isAway ? 'Away XI' : 'Set Away'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Ultimate Squad & Virtual Pack Shop */}
      {activeTab === 'ultimate' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-[#161F29] p-5 md:grid-cols-12">
            <div className="md:col-span-7">
              <h3 className="font-[var(--font-display)] text-2xl font-bold text-slate-50">
                Virtual Squad Packs & Item Store
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Acquire a random selection of virtual football stars and ICONs using virtual Coins and Gems earned from matches and daily quests. No real-money transactions.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => handleOpenPack('coins')}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300"
                >
                  <PackageOpen className="h-4 w-4" />
                  Open Star Pack (400 Coins)
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPack('gems')}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-400 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-300"
                >
                  <PackageOpen className="h-4 w-4" />
                  Open ICON Reserve Pack (120 Gems)
                </button>
              </div>
              {packNotice && (
                <p className="mt-3 text-xs font-medium text-emerald-300">{packNotice}</p>
              )}
            </div>

            <div className="flex items-center justify-center rounded-lg border border-slate-800 bg-[#0D131A] p-4 md:col-span-5">
              {packResult ? (
                <div className="text-center">
                  <div className="font-[var(--font-mono)] text-xs font-bold text-amber-400">
                    {packResult.rarity} · {packResult.ovr} OVR · {packResult.position}
                  </div>
                  <div className="mt-1 font-[var(--font-display)] text-2xl font-bold text-white">
                    {packResult.name}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {packResult.club} · {packResult.nation}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Open a virtual pack to unlock or level up a star player.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {progression.squad.map((card) => (
              <div
                key={card.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#161F29] p-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-[var(--font-mono)] text-xs font-semibold text-amber-400">
                      {card.rarity} · {card.position} · LVL {card.level}
                    </div>
                    <h4 className="mt-0.5 font-[var(--font-display)] text-2xl font-bold text-slate-50">
                      {card.name}
                    </h4>
                    <p className="text-xs text-slate-400">
                      {card.club} · {card.nation}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-700 bg-[#0D131A] px-3 py-1.5 text-center font-[var(--font-mono)]">
                    <div className="text-xl font-bold text-emerald-400 tabular-nums">
                      {card.ovr}
                    </div>
                    <div className="text-[10px] text-slate-400">OVR</div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-800 pt-3 font-[var(--font-mono)] text-xs tabular-nums">
                  <div className="text-slate-300">PAC {card.pac}</div>
                  <div className="text-slate-300">SHO {card.sho}</div>
                  <div className="text-slate-300">PAS {card.pas}</div>
                  <div className="text-slate-300">DRI {card.dri}</div>
                  <div className="text-slate-300">DEF {card.def}</div>
                  <div className="text-slate-300">PHY {card.phy}</div>
                </div>

                <button
                  type="button"
                  onClick={() => handleTrainPlayer(card.id)}
                  className="mt-4 w-full rounded-lg border border-slate-700 bg-[#0D131A] py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-500/60 hover:text-white"
                >
                  Train +1 OVR (250 Coins)
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: The World's Game Tournament */}
      {activeTab === 'tournament' && (
        <div className="rounded-xl border border-slate-800 bg-[#161F29] p-6">
          <div className="flex flex-col gap-4 border-b border-slate-800 pb-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="font-[var(--font-display)] text-2xl font-bold text-slate-50">
                The World's Game Knockout Cup
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Select your national team and win three consecutive knockout rounds (Quarterfinal, Semifinal, Final) in the 3D Stadium.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {NATIONAL_BRACKET_IDS.map((natId) => {
                const nat = WORLD_CLUBS_AND_NATIONS.find((c) => c.id === natId)!;
                return (
                  <button
                    key={natId}
                    type="button"
                    onClick={() => {
                      setUserNationId(natId);
                      setRoundIndex(0);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      userNationId === natId
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-800 bg-[#0D131A] text-slate-400 hover:text-white'
                    }`}
                  >
                    <TeamCrestPreview crest={nat.crest} size={18} />
                    {nat.shortName}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
            {(['Quarterfinal', 'Semifinal', 'Championship Final'] as const).map((stage, idx) => {
              const isCurrent = roundIndex === idx;
              const isDone = roundIndex > idx;
              const oppId = tournamentOpponents[idx % tournamentOpponents.length];
              const opp = WORLD_CLUBS_AND_NATIONS.find((c) => c.id === oppId)!;
              return (
                <div
                  key={stage}
                  className={`rounded-xl border p-4 ${
                    isCurrent
                      ? 'border-emerald-500 bg-[#0D131A]'
                      : 'border-slate-800 bg-[#0D131A]/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className={isCurrent ? 'text-emerald-400' : 'text-slate-400'}>
                      {stage}
                    </span>
                    <span className="font-[var(--font-mono)] text-slate-400">
                      {isDone ? 'Won' : isCurrent ? 'Active Tie' : 'Upcoming'}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TeamCrestPreview crest={userNation.crest} size={28} />
                      <span className="font-[var(--font-display)] text-lg font-bold text-white">
                        {userNation.shortName}
                      </span>
                    </div>
                    <span className="font-[var(--font-mono)] text-xs text-slate-500">VS</span>
                    <div className="flex items-center gap-2">
                      <span className="font-[var(--font-display)] text-lg font-bold text-white">
                        {opp.shortName}
                      </span>
                      <TeamCrestPreview crest={opp.crest} size={28} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-5">
            <div className="text-xs text-slate-300">
              Next Tie:{' '}
              <span className="font-semibold text-white">
                {userNation.name} vs {currentOpponent.name}
              </span>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setRoundIndex((r) => (r + 1) % 3)}
                className="rounded-lg border border-slate-700 bg-[#0D131A] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Advance Stage
              </button>
              <button
                type="button"
                onClick={() => {
                  onLaunchTournamentMatch(userNation.id, currentOpponent.id);
                  document.getElementById('arena')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="rounded-lg bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Kick Off Tournament Tie
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Leagues, Division Rivals & Daily Quests */}
      {activeTab === 'leagues' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Leagues Browser */}
          <div className="rounded-xl border border-slate-800 bg-[#161F29] p-5 lg:col-span-7">
            <h3 className="font-[var(--font-display)] text-2xl font-bold text-slate-50">
              Leagues (Up to 100 Members)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Join a club league tagged by region and language or create your own to pool seasonal tournament points.
            </p>

            <div className="mt-4 flex gap-2">
              <input
                type="text"
                placeholder="New League Name..."
                maxLength={24}
                value={newLeagueName}
                onChange={(e) => setNewLeagueName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0D131A] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCreateLeague}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
              >
                Create League
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {leagues.map((lg) => {
                const joined = progression.joinedLeagueId === lg.id;
                return (
                  <div
                    key={lg.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0D131A] p-3.5"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-100">{lg.name}</div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {lg.region} · {lg.language} · {lg.clubTag} ·{' '}
                        <span className="font-[var(--font-mono)] tabular-nums">
                          {lg.members}/{lg.maxMembers} members
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-[var(--font-mono)] text-xs text-amber-400 tabular-nums">
                        {lg.points.toLocaleString()} pts
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProgression({
                            ...progression,
                            joinedLeagueId: joined ? null : lg.id,
                          })
                        }
                        className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                          joined
                            ? 'bg-emerald-500 text-slate-950'
                            : 'border border-slate-700 bg-slate-800 text-slate-200 hover:border-emerald-500/60'
                        }`}
                      >
                        {joined ? 'Joined' : 'Join'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Daily Quests & Rivals Leaderboard */}
          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-xl border border-slate-800 bg-[#161F29] p-5">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-amber-400" />
                <h3 className="font-[var(--font-display)] text-2xl font-bold text-slate-50">
                  Daily Training & Quests
                </h3>
              </div>
              <div className="mt-4 space-y-3">
                {DAILY_QUESTS.map((q) => {
                  const progressVal =
                    q.id === 'q-play'
                      ? progression.matchesPlayed
                      : q.id === 'q-score'
                        ? progression.goalsScored
                        : progression.matchesWon;
                  const ready = progressVal >= q.target;
                  const claimed = progression.claimedQuests.includes(q.id);
                  return (
                    <div
                      key={q.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0D131A] p-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-100">{q.title}</div>
                        <div className="mt-0.5 font-[var(--font-mono)] text-[11px] text-slate-400 tabular-nums">
                          {Math.min(progressVal, q.target)}/{q.target} · +{q.rewardCoins} Coins · +
                          {q.rewardGems} Gems
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!ready || claimed}
                        onClick={() => handleClaimQuest(q.id, q.rewardCoins, q.rewardGems)}
                        className={`rounded px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                          claimed
                            ? 'bg-slate-800 text-slate-500'
                            : ready
                              ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                              : 'border border-slate-800 bg-[#161F29] text-slate-500'
                        }`}
                      >
                        {claimed ? 'Claimed' : ready ? 'Claim' : 'In Progress'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#161F29] p-5">
              <h3 className="font-[var(--font-display)] text-xl font-bold text-slate-100">
                Weekly Division Rivals
              </h3>
              <div className="mt-3 space-y-2 font-[var(--font-mono)] text-xs tabular-nums">
                {[
                  { rank: 1, name: 'Madrid_XI', rp: 2480 },
                  { rank: 2, name: 'Liverpool99', rp: 2140 },
                  { rank: 3, name: 'You (Active Club)', rp: progression.rivalsPoints, isMe: true },
                  { rank: 4, name: 'USA_Strikers', rp: 980 },
                ]
                  .sort((a, b) => b.rp - a.rp)
                  .map((row, i) => (
                    <div
                      key={row.name}
                      className={`flex items-center justify-between rounded px-3 py-2 ${
                        row.isMe
                          ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'bg-[#0D131A] text-slate-300'
                      }`}
                    >
                      <span>
                        #{i + 1} · {row.name}
                      </span>
                      <span>{row.rp} RP</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
