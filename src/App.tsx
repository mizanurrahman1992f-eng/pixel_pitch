import { useCallback, useEffect, useMemo, useState } from 'react';
import { FootballArena } from './components/FootballArena.tsx';
import type { ArenaMode } from './components/FootballArena.tsx';
import { SoundtrackDeck } from './components/SoundtrackDeck.tsx';
import { TeamStudio } from './components/TeamStudio.tsx';
import { WorldGameHub } from './components/WorldGameHub.tsx';
import type { PlayerProgression } from './components/WorldGameHub.tsx';
import { PRESET_TEAMS } from './shared/teamPresets.ts';
import type { TeamConfig } from './shared/teamPresets.ts';
import { STAR_PLAYER_CATALOG, WORLD_CLUBS_AND_NATIONS } from './shared/worldGameCatalog.ts';

const STORAGE_TEAMS_KEY = 'pixel_pitch_custom_teams_v2';
const STORAGE_HOME_KEY = 'pixel_pitch_home_team_id_v2';
const STORAGE_AWAY_KEY = 'pixel_pitch_away_team_id_v2';
const STORAGE_PROG_KEY = 'pixel_pitch_progression_v1';

function loadSavedTeams(): TeamConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_TEAMS_KEY);
    if (!raw) return PRESET_TEAMS;
    const parsed = JSON.parse(raw) as TeamConfig[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to presets
  }
  return PRESET_TEAMS;
}

function loadProgression(): PlayerProgression {
  const defaultProg: PlayerProgression = {
    coins: 1200,
    gems: 160,
    rivalsPoints: 1120,
    matchesPlayed: 0,
    goalsScored: 0,
    matchesWon: 0,
    claimedQuests: [],
    squad: STAR_PLAYER_CATALOG.slice(0, 4),
    joinedLeagueId: 'lg-1',
  };
  try {
    const raw = localStorage.getItem(STORAGE_PROG_KEY);
    if (!raw) return defaultProg;
    const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
    return {
      ...defaultProg,
      ...parsed,
      squad: Array.isArray(parsed.squad) && parsed.squad.length > 0 ? parsed.squad : defaultProg.squad,
      claimedQuests: Array.isArray(parsed.claimedQuests) ? parsed.claimedQuests : [],
    };
  } catch {
    return defaultProg;
  }
}

export default function App() {
  const [customTeams, setCustomTeams] = useState<TeamConfig[]>(() => loadSavedTeams());
  const [homeId, setHomeId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_HOME_KEY) || 'club-realmadrid';
    } catch {
      return 'club-realmadrid';
    }
  });
  const [awayId, setAwayId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_AWAY_KEY) || 'club-liverpool';
    } catch {
      return 'club-liverpool';
    }
  });
  const [arenaMode, setArenaMode] = useState<ArenaMode>('solo');
  const [quickMatchTrigger, setQuickMatchTrigger] = useState<number>(0);
  const [progression, setProgression] = useState<PlayerProgression>(() => loadProgression());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TEAMS_KEY, JSON.stringify(customTeams));
    } catch {
      // Ignore quota errors
    }
  }, [customTeams]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HOME_KEY, homeId);
      localStorage.setItem(STORAGE_AWAY_KEY, awayId);
    } catch {
      // Ignore quota errors
    }
  }, [homeId, awayId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROG_KEY, JSON.stringify(progression));
    } catch {
      // Ignore quota errors
    }
  }, [progression]);

  const allSelectableTeams = useMemo(
    () => [...customTeams, ...WORLD_CLUBS_AND_NATIONS],
    [customTeams],
  );

  const homeTeam = allSelectableTeams.find((t) => t.id === homeId) || WORLD_CLUBS_AND_NATIONS[3];
  const awayTeam = allSelectableTeams.find((t) => t.id === awayId) || WORLD_CLUBS_AND_NATIONS[0];

  const handleSaveTeam = (updated: TeamConfig) => {
    setCustomTeams((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleCreateTeam = (newTeam: TeamConfig) => {
    setCustomTeams((prev) => [...prev, newTeam]);
  };

  const handleQuickMatch = () => {
    setQuickMatchTrigger((n) => n + 1);
    document.getElementById('arena')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleMatchFinished = useCallback(
    (result: { homeGoals: number; awayGoals: number; won: boolean; mode: ArenaMode }) => {
      setProgression((prev) => {
        const rewardCoins = 200 + result.homeGoals * 50 + (result.won ? 250 : 0);
        const rewardRp = result.won ? 45 : result.homeGoals === result.awayGoals ? 10 : -15;
        return {
          ...prev,
          coins: prev.coins + rewardCoins,
          rivalsPoints: Math.max(500, prev.rivalsPoints + rewardRp),
          matchesPlayed: prev.matchesPlayed + 1,
          goalsScored: prev.goalsScored + result.homeGoals,
          matchesWon: prev.matchesWon + (result.won ? 1 : 0),
        };
      });
    },
    [],
  );

  const handleLaunchTournamentMatch = (nationId: string, opponentId: string) => {
    setHomeId(nationId);
    setAwayId(opponentId);
    setArenaMode('solo');
    setQuickMatchTrigger((n) => n + 1);
  };

  return (
    <div className="min-h-screen bg-[#0D131A] text-slate-100">
      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#0D131A]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="#top"
            className="font-[var(--font-display)] text-2xl font-bold tracking-wide text-slate-50 whitespace-nowrap shrink-0"
          >
            Pixel Pitch
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a
              href="#arena"
              className="transition-colors hover:text-white hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              3D Arena
            </a>
            <a
              href="#world-hub"
              className="transition-colors hover:text-white hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              World Hub
            </a>
            <a
              href="#team-studio"
              className="transition-colors hover:text-white hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Team Studio
            </a>
            <a
              href="#soundtrack"
              className="transition-colors hover:text-white hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Soundtrack
            </a>
          </nav>

          <button
            type="button"
            onClick={handleQuickMatch}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
          >
            Quick Match
          </button>
        </div>
      </header>

      <main id="top">
        {/* Heading Section */}
        <section className="mx-auto max-w-[1200px] px-4 pt-10 pb-2 sm:px-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-medium tracking-wider text-emerald-400">
                2026/2027 Season · 3D Stadium Football · Online 1v1 H2H & VS Attack
              </p>
              <h1 className="mt-1.5 font-[var(--font-display)] text-4xl font-bold tracking-tight text-balance text-slate-50 sm:text-5xl">
                3D Online Soccer Built for the World's Game
              </h1>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-slate-400">
              Take the pitch in a full 3D WebGL stadium as Premier League, LALIGA, MLS, or National Team squads. Swap mid-match Game Plans, climb Division Rivals, unlock ICON stars, and customize kits.
            </p>
          </div>
        </section>

        {/* Interactive 3D Stadium & Online Multiplayer Arena */}
        <FootballArena
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          mode={arenaMode}
          onModeChange={setArenaMode}
          quickMatchTrigger={quickMatchTrigger}
          onMatchFinished={handleMatchFinished}
        />

        {/* World Clubs, Ultimate Squad, Tournament & Leagues Hub */}
        <WorldGameHub
          progression={progression}
          onUpdateProgression={setProgression}
          selectedHomeId={homeTeam.id}
          selectedAwayId={awayTeam.id}
          onSelectHomeClub={setHomeId}
          onSelectAwayClub={setAwayId}
          onLaunchTournamentMatch={handleLaunchTournamentMatch}
        />

        {/* Customizable Pixel Art Team Studio */}
        <TeamStudio
          teams={customTeams}
          selectedHomeId={customTeams.some((t) => t.id === homeId) ? homeId : customTeams[0].id}
          selectedAwayId={customTeams.some((t) => t.id === awayId) ? awayId : customTeams[1]?.id || customTeams[0].id}
          onSelectHome={setHomeId}
          onSelectAway={setAwayId}
          onSaveTeam={handleSaveTeam}
          onCreateTeam={handleCreateTeam}
        />

        {/* Retro Chiptune Soundtrack Deck */}
        <SoundtrackDeck />
      </main>

      {/* Footer */}
      <footer className="mt-8 border-t border-slate-800 bg-[#0A0F15]">
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div>
              <div className="font-[var(--font-display)] text-2xl font-bold text-slate-50">
                Pixel Pitch
              </div>
              <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-400">
                3D WebGL stadium football featuring online 1v1 H2H rooms, VS Attack waves, club and national team tournaments, custom pixel crests, and a live chiptune synthesizer.
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold tracking-wider text-slate-300">
                Navigation
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-400">
                <li>
                  <a href="#arena" className="hover:text-white">
                    3D Stadium Arena
                  </a>
                </li>
                <li>
                  <a href="#world-hub" className="hover:text-white">
                    Clubs, Ultimate Squad & Leagues
                  </a>
                </li>
                <li>
                  <a href="#team-studio" className="hover:text-white">
                    Team & Crest Studio
                  </a>
                </li>
                <li>
                  <a href="#soundtrack" className="hover:text-white">
                    Chiptune Soundtrack
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold tracking-wider text-slate-300">
                Match Controls
              </h3>
              <ul className="mt-3 space-y-1.5 font-[var(--font-mono)] text-xs text-slate-400">
                <li>Move: WASD or Arrow Keys</li>
                <li>Pass / Steal: Space or J</li>
                <li>Charge Shot / Tackle: K or Enter</li>
                <li>Sprint: Shift · Switch Player: Q</li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-6 text-xs text-slate-500">
            <span>© 2026 Pixel Pitch · 3D WebGL & Browser Play</span>
            <span>Virtual currency and random pack items are in-game only with no real-money purchases.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
