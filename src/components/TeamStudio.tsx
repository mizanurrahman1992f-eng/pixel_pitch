import React, { useState } from 'react';
import { Eraser, PaintBucket, Pencil, Plus, RotateCcw, Sparkles, SplitSquareHorizontal } from 'lucide-react';
import {
  CREST_SIZE,
  CREST_TEMPLATES,
  HAIR_COLORS,
  KIT_PALETTE_SWATCHES,
  renderCrestTemplate,
  SKIN_TONES,
} from '../shared/teamPresets.ts';
import type { FormationId, KitPattern, TeamConfig } from '../shared/teamPresets.ts';
import { TeamCrestPreview, TeamKitSprite } from './TeamCrestPreview.tsx';

interface TeamStudioProps {
  teams: TeamConfig[];
  selectedHomeId: string;
  selectedAwayId: string;
  onSelectHome: (id: string) => void;
  onSelectAway: (id: string) => void;
  onSaveTeam: (team: TeamConfig) => void;
  onCreateTeam: (team: TeamConfig) => void;
}

type CrestTool = 'pencil' | 'eraser' | 'fill';

const FORMATIONS: { id: FormationId; label: string; desc: string }[] = [
  { id: '1-1-1', label: '1-1-1 Balanced', desc: '1 DEF · 1 MID · 1 FWD' },
  { id: '2-0-1', label: '2-0-1 Counter', desc: '2 DEF · 1 FWD' },
  { id: '1-0-2', label: '1-0-2 Attack', desc: '1 DEF · 2 FWD' },
];

const PATTERNS: { id: KitPattern; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'hoops', label: 'Hoops' },
  { id: 'sash', label: 'Sash' },
  { id: 'halves', label: 'Halves' },
];

export function TeamStudio({
  teams,
  selectedHomeId,
  selectedAwayId,
  onSelectHome,
  onSelectAway,
  onSaveTeam,
  onCreateTeam,
}: TeamStudioProps) {
  const [editingId, setEditingId] = useState<string>(selectedHomeId);
  const activeTeam = teams.find((t) => t.id === editingId) || teams[0];

  const [tool, setTool] = useState<CrestTool>('pencil');
  const [brushColor, setBrushColor] = useState<string>(activeTeam.primaryColor);
  const [mirrorMode, setMirrorMode] = useState<boolean>(true);
  const [isPainting, setIsPainting] = useState<boolean>(false);

  const updateField = <K extends keyof TeamConfig>(key: K, value: TeamConfig[K]) => {
    onSaveTeam({ ...activeTeam, [key]: value });
  };

  const handleCrestCellAction = (index: number) => {
    const x = index % CREST_SIZE;
    const y = Math.floor(index / CREST_SIZE);
    const nextCrest = [...activeTeam.crest];

    if (tool === 'fill') {
      const targetColor = nextCrest[index];
      const replacement = brushColor;
      if (targetColor === replacement) return;
      const queue: number[] = [index];
      const visited = new Set<number>();
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (visited.has(cur)) continue;
        visited.add(cur);
        if (nextCrest[cur] !== targetColor) continue;
        nextCrest[cur] = replacement;
        const cx = cur % CREST_SIZE;
        const cy = Math.floor(cur / CREST_SIZE);
        if (cx > 0) queue.push(cur - 1);
        if (cx < CREST_SIZE - 1) queue.push(cur + 1);
        if (cy > 0) queue.push(cur - CREST_SIZE);
        if (cy < CREST_SIZE - 1) queue.push(cur + CREST_SIZE);
      }
      updateField('crest', nextCrest);
      return;
    }

    const paintVal = tool === 'eraser' ? '' : brushColor;
    nextCrest[index] = paintVal;
    if (mirrorMode) {
      const mx = CREST_SIZE - 1 - x;
      nextCrest[y * CREST_SIZE + mx] = paintVal;
    }
    updateField('crest', nextCrest);
  };

  const handleNewCustomClub = () => {
    const newId = `custom-${Date.now().toString(36)}`;
    const newTeam: TeamConfig = {
      ...activeTeam,
      id: newId,
      name: 'Pixel Strikers',
      shortName: 'PXS',
      crest: renderCrestTemplate('bolt', '#10B981', '#064E3B', '#F59E0B'),
    };
    onCreateTeam(newTeam);
    setEditingId(newId);
    onSelectHome(newId);
  };

  const applyCrestTemplate = (tplId: string) => {
    updateField(
      'crest',
      renderCrestTemplate(tplId, activeTeam.primaryColor, activeTeam.secondaryColor, '#F59E0B'),
    );
  };

  return (
    <section id="team-studio" className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
      <div className="mb-8 flex flex-col gap-4 border-b border-slate-800 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-emerald-400">
            Pixel Art Kit & Crest Designer
          </p>
          <h2 className="mt-1 font-[var(--font-display)] text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">
            Customize Your Pixel Art Squad
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            Paint a 16x16 pixel crest, dial in retro kit stripes, and set tactical formations. Your active Home squad syncs directly into online multiplayer rooms.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleNewCustomClub}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-emerald-500/60 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-emerald-400" />
            New Club
          </button>
          <button
            type="button"
            onClick={() => onSelectHome(activeTeam.id)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              selectedHomeId === activeTeam.id
                ? 'bg-emerald-500 text-slate-950'
                : 'border border-emerald-500/50 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
            }`}
          >
            {selectedHomeId === activeTeam.id ? 'Active Home Squad' : 'Set as Home Squad'}
          </button>
          <button
            type="button"
            onClick={() => onSelectAway(activeTeam.id)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              selectedAwayId === activeTeam.id
                ? 'bg-amber-400 text-slate-950'
                : 'border border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-400/50'
            }`}
          >
            {selectedAwayId === activeTeam.id ? 'Active Away Squad' : 'Set as Away Squad'}
          </button>
        </div>
      </div>

      {/* Club Roster Selector Strip */}
      <div className="mb-8 flex flex-wrap items-center gap-2">
        {teams.map((t) => {
          const isEditing = t.id === activeTeam.id;
          const isHome = t.id === selectedHomeId;
          const isAway = t.id === selectedAwayId;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setEditingId(t.id);
                setBrushColor(t.primaryColor);
              }}
              className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors whitespace-nowrap shrink-0 ${
                isEditing
                  ? 'border-emerald-500 bg-slate-800 text-slate-50'
                  : 'border-slate-800 bg-[#161F29] text-slate-300 hover:border-slate-700 hover:text-slate-100'
              }`}
            >
              <TeamCrestPreview crest={t.crest} size={24} />
              <div className="min-w-0">
                <div className="text-xs font-semibold leading-tight">{t.name}</div>
                <div className="mt-0.5 font-[var(--font-mono)] text-[11px] text-slate-400 tabular-nums">
                  {t.shortName}
                  {isHome ? ' · HOME' : ''}
                  {isAway ? ' · AWAY' : ''}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Studio Main 3-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live Animated Player & Scoreboard Preview */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#161F29] p-5 lg:col-span-4">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <TeamCrestPreview crest={activeTeam.crest} size={44} />
                <div>
                  <h3 className="font-[var(--font-display)] text-2xl font-bold tracking-wide text-slate-50">
                    {activeTeam.name}
                  </h3>
                  <p className="font-[var(--font-mono)] text-xs text-slate-400">
                    {activeTeam.shortName} · {activeTeam.formation} · {activeTeam.pattern}
                  </p>
                </div>
              </div>
            </div>

            <div className="my-6 flex flex-col items-center justify-center rounded-lg border border-slate-800/80 bg-[#14532D]/40 py-8">
              <TeamKitSprite team={activeTeam} animate={true} scale={4} />
              <span className="mt-3 text-xs text-slate-400">Live 16-Bit Match Sprite</span>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300" htmlFor="team-name-input">
                Club Name
              </label>
              <div className="flex gap-2">
                <input
                  id="team-name-input"
                  type="text"
                  maxLength={18}
                  value={activeTeam.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0D131A] px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
                <input
                  aria-label="3-Letter Club Code"
                  type="text"
                  maxLength={3}
                  value={activeTeam.shortName}
                  onChange={(e) => updateField('shortName', e.target.value.toUpperCase())}
                  className="w-20 rounded-lg border border-slate-700 bg-[#0D131A] px-2.5 py-2 text-center font-[var(--font-mono)] text-sm font-bold uppercase text-amber-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-300">Formation</span>
              <div className="grid grid-cols-3 gap-2">
                {FORMATIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => updateField('formation', f.id)}
                    className={`rounded-lg border px-2 py-2 text-center transition-colors ${
                      activeTeam.formation === f.id
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 bg-[#0D131A] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="font-[var(--font-mono)] text-xs font-bold">{f.id}</div>
                    <div className="text-[11px] opacity-80">{f.label.split(' ')[1]}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Middle: Kit Colors & Pattern Designer */}
        <div className="rounded-xl border border-slate-800 bg-[#161F29] p-5 lg:col-span-4">
          <h3 className="font-[var(--font-display)] text-xl font-bold tracking-wide text-slate-100">
            Kit Pattern & Colors
          </h3>

          <div className="mt-4">
            <span className="mb-2 block text-xs font-medium text-slate-400">Jersey Pattern</span>
            <div className="grid grid-cols-5 gap-1.5">
              {PATTERNS.map((pat) => (
                <button
                  key={pat.id}
                  type="button"
                  onClick={() => updateField('pattern', pat.id)}
                  className={`rounded-md border py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTeam.pattern === pat.id
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-[#0D131A] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {pat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {(
              [
                { key: 'primaryColor', label: 'Primary Jersey' },
                { key: 'secondaryColor', label: 'Secondary Trim' },
                { key: 'shortsColor', label: 'Shorts' },
                { key: 'socksColor', label: 'Socks' },
              ] as const
            ).map(({ key, label }) => (
              <div key={key}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">{label}</span>
                  <span className="font-[var(--font-mono)] text-[11px] text-slate-400">
                    {activeTeam[key]}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {KIT_PALETTE_SWATCHES.slice(0, 10).map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      aria-label={`${label} ${swatch}`}
                      onClick={() => updateField(key, swatch)}
                      style={{ backgroundColor: swatch }}
                      className={`h-6 w-6 rounded border transition-transform hover:scale-110 ${
                        activeTeam[key].toUpperCase() === swatch.toUpperCase()
                          ? 'border-white ring-2 ring-emerald-400'
                          : 'border-slate-700'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label={`Custom ${label}`}
                    value={activeTeam[key]}
                    onChange={(e) => updateField(key, e.target.value)}
                    className="h-6 w-7 cursor-pointer rounded border border-slate-700 bg-transparent p-0"
                  />
                </div>
              </div>
            ))}

            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-300">Skin Tone</span>
                <div className="flex flex-wrap gap-1.5">
                  {SKIN_TONES.map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      aria-label={`Skin ${tone}`}
                      onClick={() => updateField('skinTone', tone)}
                      style={{ backgroundColor: tone }}
                      className={`h-5 w-5 rounded border ${
                        activeTeam.skinTone === tone ? 'border-white ring-2 ring-emerald-400' : 'border-slate-700'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-300">Hair Color</span>
                <div className="flex flex-wrap gap-1.5">
                  {HAIR_COLORS.map((hair) => (
                    <button
                      key={hair}
                      type="button"
                      aria-label={`Hair ${hair}`}
                      onClick={() => updateField('hairColor', hair)}
                      style={{ backgroundColor: hair }}
                      className={`h-5 w-5 rounded border ${
                        activeTeam.hairColor === hair ? 'border-white ring-2 ring-emerald-400' : 'border-slate-700'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: 16x16 Pixel Crest Editor */}
        <div
          className="rounded-xl border border-slate-800 bg-[#161F29] p-5 lg:col-span-4"
          onMouseUp={() => setIsPainting(false)}
          onMouseLeave={() => setIsPainting(false)}
        >
          <div className="flex items-center justify-between">
            <h3 className="font-[var(--font-display)] text-xl font-bold tracking-wide text-slate-100">
              16x16 Pixel Crest Editor
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Pencil"
                onClick={() => setTool('pencil')}
                className={`rounded-md p-2 transition-colors ${
                  tool === 'pencil'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#0D131A] text-slate-300 hover:text-white'
                }`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Fill Bucket"
                onClick={() => setTool('fill')}
                className={`rounded-md p-2 transition-colors ${
                  tool === 'fill'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#0D131A] text-slate-300 hover:text-white'
                }`}
              >
                <PaintBucket className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Eraser"
                onClick={() => setTool('eraser')}
                className={`rounded-md p-2 transition-colors ${
                  tool === 'eraser'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#0D131A] text-slate-300 hover:text-white'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Mirror Horizontal"
                onClick={() => setMirrorMode((m) => !m)}
                className={`rounded-md p-2 transition-colors ${
                  mirrorMode
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-[#0D131A] text-slate-300 hover:text-white'
                }`}
              >
                <SplitSquareHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 16x16 Interactive Grid */}
          <div
            className="mx-auto mt-4 grid aspect-square w-full max-w-[264px] select-none grid-cols-16 overflow-hidden rounded-lg border border-slate-700 bg-[#0D131A]"
            style={{ gridTemplateColumns: `repeat(${CREST_SIZE}, minmax(0, 1fr))` }}
          >
            {activeTeam.crest.map((cellColor, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Crest pixel ${idx}`}
                onMouseDown={() => {
                  setIsPainting(true);
                  handleCrestCellAction(idx);
                }}
                onMouseEnter={() => {
                  if (isPainting && tool !== 'fill') {
                    handleCrestCellAction(idx);
                  }
                }}
                style={{
                  backgroundColor: cellColor || ((Math.floor(idx / CREST_SIZE) + (idx % CREST_SIZE)) % 2 === 0 ? '#111822' : '#0D131A'),
                }}
                className="aspect-square w-full border-[0.5px] border-slate-800/40 focus:outline-none"
              />
            ))}
          </div>

          {/* Crest Brush Swatches */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                activeTeam.primaryColor,
                activeTeam.secondaryColor,
                '#FACC15',
                '#F8FAFC',
                '#0B1016',
                '#EF4444',
                '#3B82F6',
                '#10B981',
              ].map((col, idx) => (
                <button
                  key={`${col}-${idx}`}
                  type="button"
                  onClick={() => {
                    setBrushColor(col);
                    if (tool === 'eraser') setTool('pencil');
                  }}
                  style={{ backgroundColor: col }}
                  className={`h-6 w-6 rounded border ${
                    brushColor === col && tool !== 'eraser'
                      ? 'border-white ring-2 ring-emerald-400'
                      : 'border-slate-700'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => updateField('crest', new Array(CREST_SIZE * CREST_SIZE).fill(''))}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" />
              Clear
            </button>
          </div>

          {/* Crest Quick Templates */}
          <div className="mt-4 border-t border-slate-800 pt-3">
            <span className="mb-2 flex items-center gap-1.5 text-xs text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Preset Crest Shapes
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {CREST_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyCrestTemplate(tpl.id)}
                  className="rounded-md border border-slate-700 bg-[#0D131A] px-2.5 py-1.5 text-left text-xs text-slate-300 transition-colors hover:border-emerald-500/50 hover:text-white"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
