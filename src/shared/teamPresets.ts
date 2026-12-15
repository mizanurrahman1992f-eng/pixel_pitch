export type FormationId = '1-1-1' | '2-0-1' | '1-0-2';
export type KitPattern = 'solid' | 'stripes' | 'hoops' | 'sash' | 'halves';

export interface TeamConfig {
  id: string;
  name: string;
  shortName: string;
  formation: FormationId;
  pattern: KitPattern;
  primaryColor: string;
  secondaryColor: string;
  shortsColor: string;
  socksColor: string;
  skinTone: string;
  hairColor: string;
  /** 16x16 pixel grid (256 entries), '' means transparent */
  crest: string[];
}

export const CREST_SIZE = 16;

function buildCrestFromRows(rows: string[], palette: Record<string, string>): string[] {
  const pixels: string[] = [];
  for (let y = 0; y < CREST_SIZE; y++) {
    const row = rows[y] || '................';
    for (let x = 0; x < CREST_SIZE; x++) {
      const ch = row[x] || '.';
      pixels.push(palette[ch] || '');
    }
  }
  return pixels;
}

export const CREST_TEMPLATES: { id: string; label: string; rows: string[] }[] = [
  {
    id: 'shield',
    label: 'Classic Shield',
    rows: [
      '................',
      '..OOOOOOOOOOOO..',
      '.OPPPPPPPSSSSPO.',
      '.OPPPPPPPSSSSPO.',
      '.OPPPWWWWWWSSPO.',
      '.OPPWPPPPPPWSPO.',
      '.OPPWPPWWPPWSPO.',
      '.OPPWPPWWPPWSPO.',
      '.OPPWPPPPPPWSPO.',
      '..OPWWWWWWWWPO..',
      '..OPPPPPSSSSPO..',
      '...OPPPPSSSPO...',
      '....OPPPSSPO....',
      '.....OPPSPO.....',
      '......OOOO......',
      '................',
    ],
  },
  {
    id: 'crown',
    label: 'Royal Crown',
    rows: [
      '................',
      '.......OO.......',
      '..OO..OYYO..OO..',
      '.OYYO.OYYO.OYYO.',
      '.OYYOOYYYYOOYYO.',
      '.OYYYYYYYYYYYYO.',
      '.OYYPPPPPPPPYYO.',
      '.OYYPPWWWWPPYYO.',
      '.OYYPPPPPPPPYYO.',
      '.OSSSSSSSSSSSSO.',
      '.OPPPPPPPPPPPPO.',
      '..OPPPSSSSSSPO..',
      '...OPPPPPPPPO...',
      '....OOOOOOOO....',
      '................',
      '................',
    ],
  },
  {
    id: 'bolt',
    label: 'Thunder Crest',
    rows: [
      '................',
      '....OOOOOOOO....',
      '..OOPPPPPPPPOO..',
      '.OPPPPPPYYYYPPO.',
      '.OPPPPPYYYYPPPO.',
      '.OPPPPYYYYPPPPO.',
      '.OPPPYYYYYYYPO..',
      '.OPPPYYYYYYPPPO.',
      '.OPPPPPYYYYPPPO.',
      '.OPPPPPYYYPPPPO.',
      '.OPPPPYYPPPPPSO.',
      '..OOPPYPPPPSSOO.',
      '....OOPPPSSOO...',
      '......OOOOOO....',
      '................',
      '................',
    ],
  },
  {
    id: 'star',
    label: 'Pixel Star',
    rows: [
      '................',
      '.......OO.......',
      '......OYYO......',
      '.....OYYYYO.....',
      '.OOOOYYYYYYOOOO.',
      '.OYYYYYYYYYYYYO.',
      '..OYYYYPPYYYYO..',
      '...OYYPPPPYYO...',
      '...OYYPPPPYYO...',
      '..OYYYYYYYYYYO..',
      '.OYYYYO..OYYYYO.',
      '.OYYOO....OOYYO.',
      '.OOO........OOO.',
      '................',
      '................',
      '................',
    ],
  },
];

export function renderCrestTemplate(
  templateId: string,
  primary: string,
  secondary: string,
  accent = '#F59E0B',
): string[] {
  const tpl = CREST_TEMPLATES.find((t) => t.id === templateId) || CREST_TEMPLATES[0];
  return buildCrestFromRows(tpl.rows, {
    '.': '',
    O: '#0B1016',
    P: primary,
    S: secondary,
    W: '#F8FAFC',
    Y: accent,
  });
}

export const PRESET_TEAMS: TeamConfig[] = [
  {
    id: 'emerald-rovers',
    name: 'Emerald Rovers',
    shortName: 'EMR',
    formation: '1-1-1',
    pattern: 'stripes',
    primaryColor: '#10B981',
    secondaryColor: '#064E3B',
    shortsColor: '#F8FAFC',
    socksColor: '#10B981',
    skinTone: '#F1C27D',
    hairColor: '#271911',
    crest: renderCrestTemplate('shield', '#10B981', '#064E3B', '#F59E0B'),
  },
  {
    id: 'crimson-united',
    name: 'Crimson Athletic',
    shortName: 'CRM',
    formation: '1-0-2',
    pattern: 'solid',
    primaryColor: '#EF4444',
    secondaryColor: '#F8FAFC',
    shortsColor: '#1E293B',
    socksColor: '#EF4444',
    skinTone: '#E0AC69',
    hairColor: '#111827',
    crest: renderCrestTemplate('crown', '#EF4444', '#991B1B', '#FBBF24'),
  },
  {
    id: 'cobalt-city',
    name: 'Cobalt City',
    shortName: 'CBC',
    formation: '2-0-1',
    pattern: 'hoops',
    primaryColor: '#3B82F6',
    secondaryColor: '#E0F2FE',
    shortsColor: '#0F172A',
    socksColor: '#3B82F6',
    skinTone: '#8D5524',
    hairColor: '#090D16',
    crest: renderCrestTemplate('bolt', '#3B82F6', '#1D4ED8', '#FACC15'),
  },
  {
    id: 'amber-strikers',
    name: 'Amber Strikers',
    shortName: 'AMB',
    formation: '1-1-1',
    pattern: 'sash',
    primaryColor: '#F59E0B',
    secondaryColor: '#1E293B',
    shortsColor: '#1E293B',
    socksColor: '#F59E0B',
    skinTone: '#FFDBAC',
    hairColor: '#7C2D12',
    crest: renderCrestTemplate('star', '#F59E0B', '#B45309', '#FDE047'),
  },
  {
    id: 'violet-dynamo',
    name: 'Dynamo North',
    shortName: 'DYN',
    formation: '1-1-1',
    pattern: 'halves',
    primaryColor: '#8B5CF6',
    secondaryColor: '#F8FAFC',
    shortsColor: '#1E1B4B',
    socksColor: '#8B5CF6',
    skinTone: '#C68642',
    hairColor: '#1F2937',
    crest: renderCrestTemplate('shield', '#8B5CF6', '#4C1D95', '#FCD34D'),
  },
  {
    id: 'arcade-fc',
    name: 'Retro 16 FC',
    shortName: 'R16',
    formation: '1-0-2',
    pattern: 'stripes',
    primaryColor: '#14B8A6',
    secondaryColor: '#0F172A',
    shortsColor: '#F8FAFC',
    socksColor: '#14B8A6',
    skinTone: '#F1C27D',
    hairColor: '#451A03',
    crest: renderCrestTemplate('bolt', '#14B8A6', '#115E59', '#F59E0B'),
  },
];

export const KIT_PALETTE_SWATCHES = [
  '#10B981',
  '#EF4444',
  '#3B82F6',
  '#F59E0B',
  '#8B5CF6',
  '#14B8A6',
  '#EC4899',
  '#F8FAFC',
  '#0F172A',
  '#1E293B',
  '#064E3B',
  '#991B1B',
  '#1D4ED8',
  '#FACC15',
  '#FB923C',
  '#38BDF8',
];

export const SKIN_TONES = ['#FFDBAC', '#F1C27D', '#E0AC69', '#C68642', '#8D5524', '#5C3818'];
export const HAIR_COLORS = ['#090D16', '#271911', '#7C2D12', '#D97706', '#94A3B8', '#FDE047'];
