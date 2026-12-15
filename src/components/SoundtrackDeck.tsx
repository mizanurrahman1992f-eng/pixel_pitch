import { useEffect, useState } from 'react';
import { Music, Pause, Play, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { CHIPTUNE_TRACKS, chiptune } from '../audio/chiptuneAudio.ts';

export function SoundtrackDeck() {
  const [audioState, setAudioState] = useState(() => chiptune.getState());

  useEffect(() => {
    return chiptune.subscribe(() => {
      setAudioState(chiptune.getState());
    });
  }, []);

  return (
    <section id="soundtrack" className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
      <div className="rounded-xl border border-slate-800 bg-[#161F29] p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-lg">
            <p className="text-xs font-medium tracking-wider text-emerald-400">
              Web Audio 16-Bit Chiptune Synthesizer
            </p>
            <h2 className="mt-1 font-[var(--font-display)] text-3xl font-bold tracking-tight text-slate-50">
              Retro Arcade Soundtrack Deck
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Synthesized live in-browser with square-wave leads, triangle basslines, and arcade match sound effects for kicks, referee whistles, and goals.
            </p>
          </div>

          {/* Visualizer + Primary Controls */}
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-800 bg-[#0D131A] p-4">
            {/* 8-Band Visualizer */}
            <div className="flex h-10 items-end gap-1 px-1" aria-hidden="true">
              {audioState.levels.map((lvl, idx) => (
                <div
                  key={idx}
                  style={{ height: `${Math.max(14, Math.round(lvl * 100))}%` }}
                  className={`w-2 rounded-xs transition-[height] duration-75 ${
                    audioState.playing && !audioState.muted ? 'bg-emerald-400' : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => chiptune.togglePlay()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
              >
                {audioState.playing ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause Music
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Play Soundtrack
                  </>
                )}
              </button>

              <button
                type="button"
                aria-label="Next Track"
                onClick={() => chiptune.selectTrack(audioState.trackIndex + 1)}
                className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-200 transition-colors hover:border-slate-600 hover:text-white"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label={audioState.muted ? 'Unmute Audio' : 'Mute Audio'}
                onClick={() => chiptune.toggleMute()}
                className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-200 transition-colors hover:border-slate-600 hover:text-white"
              >
                {audioState.muted ? (
                  <VolumeX className="h-4 w-4 text-amber-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-emerald-400" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-[var(--font-mono)] text-xs text-slate-400 tabular-nums">
                {Math.round(audioState.volume * 100)}%
              </span>
              <input
                type="range"
                aria-label="Master Volume"
                min={0}
                max={1}
                step={0.05}
                value={audioState.volume}
                onChange={(e) => chiptune.setVolume(Number(e.target.value))}
                className="h-1.5 w-24 accent-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Track List + SFX Board */}
        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-800 pt-5 md:grid-cols-12">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 md:col-span-8">
            {CHIPTUNE_TRACKS.map((track, idx) => {
              const active = idx === audioState.trackIndex;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    chiptune.selectTrack(idx);
                    if (!audioState.playing) chiptune.play();
                  }}
                  className={`flex items-start justify-between rounded-lg border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-slate-800 bg-[#0D131A] hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                      <Music className={`h-3.5 w-3.5 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                      {track.title}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{track.subtitle}</p>
                  </div>
                  <span className="font-[var(--font-mono)] text-xs text-slate-400 tabular-nums">
                    {track.bpm} BPM
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#0D131A] p-3.5 md:col-span-4">
            <span className="text-xs font-medium text-slate-400">Preview Arcade SFX</span>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(
                [
                  { id: 'whistle', label: 'Whistle' },
                  { id: 'kick', label: 'Power Shot' },
                  { id: 'post', label: 'Crossbar' },
                  { id: 'goal', label: 'Goal Fanfare' },
                ] as const
              ).map((sfx) => (
                <button
                  key={sfx.id}
                  type="button"
                  onClick={() => chiptune.playSfx(sfx.id)}
                  className="rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-emerald-500/60 hover:text-white whitespace-nowrap"
                >
                  {sfx.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
