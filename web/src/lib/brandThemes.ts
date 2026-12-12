export type BrandThemeId = 0 | 1 | 2 | 3;

export const BRAND_THEME_STORAGE_KEY = 'feral-podcast-brand-theme';
export const DEFAULT_BRAND_THEME_ID: BrandThemeId = 0;

export interface BrandThemeSwatch {
  name: string;
  hex: string;
}

export interface BrandThemeDefinition {
  id: BrandThemeId;
  xmlId: string;
  name: string;
  shortLabel: string;
  paletteName: string;
  description: string;
  isDark: boolean;
  swatches: BrandThemeSwatch[];
  mediaGuidelines: {
    print: string;
    video: string;
    movie: string;
    music: string;
  };
  chartColors: {
    primaryStroke: string;
    secondaryStroke: string;
    barFill: string;
    gridStroke: string;
    tickFill: string;
    tooltipBg: string;
    tooltipBorder: string;
    tooltipText: string;
  };
}

export const BRAND_THEMES: BrandThemeDefinition[] = [
  {
    id: 0,
    xmlId: 'kawaii-tech-base',
    name: 'Kawaii Orchestration',
    shortLabel: 'Kawaii',
    paletteName: 'Cloud Pink · Lavender Chassis · Ink Outline',
    description:
      'Soft, approachable, highly structured but rounded. Anthropomorphic accents bridge human warmth and patch-bay logic.',
    isDark: false,
    swatches: [
      {name: 'Cloud Pink', hex: '#FFD6E5'},
      {name: 'Mint Desk', hex: '#D7F0E7'},
      {name: 'Visual Yellow', hex: '#FCE38A'},
      {name: 'Text Peach', hex: '#FFB7B2'},
      {name: '3D Cyan', hex: '#9EE0D6'},
      {name: 'Lavender Chassis', hex: '#E2D9F3'},
      {name: 'Ink Outline', hex: '#4A3B52'},
    ],
    mediaGuidelines: {
      print:
        'Matte paper stocks to preserve pastel softness with spot UV highlights on active data streams.',
      video:
        'Flat shading with minimal gradients and gentle bounce easing when motion is enabled.',
      movie:
        'Diffused studio illumination eliminating harsh shadows across flat pastel apparatus.',
      music:
        'Chiptune mixed with lofi hip-hop, sine waves, soft synths, and warm rolled-off sub-bass.',
    },
    chartColors: {
      primaryStroke: '#7D2347',
      secondaryStroke: '#1D6B61',
      barFill: '#9B7DC9',
      gridStroke: '#B8A8CF',
      tickFill: '#4A3B52',
      tooltipBg: '#4A3B52',
      tooltipBorder: '#4A3B52',
      tooltipText: '#FFFDFB',
    },
  },
  {
    id: 1,
    xmlId: '90s-grunge',
    name: "90's Grunge",
    shortLabel: "90's Grunge",
    paletteName: 'Seattle Rain',
    description:
      'Raw, analog, disillusioned but authentic. Distressed dark tones paired with flannel red and weathered denim.',
    isDark: true,
    swatches: [
      {name: 'Flannel Red', hex: '#6B2D2A'},
      {name: 'Olive Drab', hex: '#4A5320'},
      {name: 'Ash Grey', hex: '#8B8C8A'},
      {name: 'Muddy Denim', hex: '#313E4B'},
      {name: 'Worn Black', hex: '#1A1A1A'},
    ],
    mediaGuidelines: {
      print:
        'High-contrast xerox degradation, newsprint textures, and stark registration lines.',
      video:
        '16mm desaturated film grain and raw analog tracking character.',
      movie:
        'Deep blacks, natural unmotivated lighting, and industrial broadcast booths.',
      music:
        'Fuzz pedals, heavy snare, drop-D tuning, feedback loops, and unpolished takes.',
    },
    chartColors: {
      primaryStroke: '#E38C85',
      secondaryStroke: '#B8C46A',
      barFill: '#8B8C8A',
      gridStroke: '#46505A',
      tickFill: '#C2C3BF',
      tooltipBg: '#121417',
      tooltipBorder: '#5C5E5C',
      tooltipText: '#F0ECE3',
    },
  },
  {
    id: 2,
    xmlId: '90s-empire-records',
    name: "90's Indie Record Store",
    shortLabel: 'Indie Record Store',
    paletteName: 'Sticker Slap',
    description:
      'Vibrant, energetic, heavily stickered. Bold sharpie borders over slatwall grey with highlighter yellow and jewel pink.',
    isDark: false,
    swatches: [
      {name: 'CD Jewel Pink', hex: '#FF007F'},
      {name: 'Neon Highlighter', hex: '#E0FF00'},
      {name: 'Plastic Cyan', hex: '#00E5FF'},
      {name: 'Sharpie Black', hex: '#0A0A0A'},
      {name: 'Slatwall Grey', hex: '#D3D3D3'},
    ],
    mediaGuidelines: {
      print:
        'Glossy flyers, overlapping collage framing, and retail barcode monospace tags.',
      video:
        'High-energy cuts and vibrant neon accents anchored in crisp black ink.',
      movie:
        'Bright independent record-shop racks covered in hand-written staff picks.',
      music:
        'Upbeat alternative rock, pop-punk, ska-punk basslines, and clean electric guitars.',
    },
    chartColors: {
      primaryStroke: '#B8005B',
      secondaryStroke: '#006B7A',
      barFill: '#0A0A0A',
      gridStroke: '#9E9E9E',
      tickFill: '#0A0A0A',
      tooltipBg: '#0A0A0A',
      tooltipBorder: '#0A0A0A',
      tooltipText: '#E0FF00',
    },
  },
  {
    id: 3,
    xmlId: '80s-breakfast-club',
    name: "80's Saturday Detention",
    shortLabel: "80's Detention",
    paletteName: 'Shermer High',
    description:
      'Institutional analog warmth contrasting locker beige, chalkboard green, letterman red, and typewriter stock.',
    isDark: false,
    swatches: [
      {name: 'Locker Beige', hex: '#D9D0C1'},
      {name: 'Letterman Red', hex: '#9E1B22'},
      {name: 'Denim Jacket Blue', hex: '#4B6E8C'},
      {name: 'Chalkboard Green', hex: '#2A4B3C'},
      {name: 'No. 2 Pencil Yellow', hex: '#E8B923'},
    ],
    mediaGuidelines: {
      print:
        'Typewriter headings, notebook paper stocks, polaroid frames, and dot-matrix logs.',
      video:
        '35mm film grain with locked-off wide shots and deliberate framing.',
      movie:
        'Institutional library light over muted lockers letting key accents stand out.',
      music:
        'Synthesizer-driven new wave, LinnDrum percussion, and gated reverb snares.',
    },
    chartColors: {
      primaryStroke: '#9E1B22',
      secondaryStroke: '#2A4B3C',
      barFill: '#4B6E8C',
      gridStroke: '#B7AD9B',
      tickFill: '#2E3832',
      tooltipBg: '#2A4B3C',
      tooltipBorder: '#1E2622',
      tooltipText: '#F7F3EA',
    },
  },
];

export function parseBrandThemeId(value: unknown): BrandThemeId {
  const n = Number(value);
  if (n === 0 || n === 1 || n === 2 || n === 3) {
    return n;
  }
  return DEFAULT_BRAND_THEME_ID;
}

export function readStoredBrandThemeId(): BrandThemeId {
  if (typeof window === 'undefined') return DEFAULT_BRAND_THEME_ID;
  try {
    const raw = window.localStorage.getItem(BRAND_THEME_STORAGE_KEY);
    if (raw === null) return DEFAULT_BRAND_THEME_ID;
    return parseBrandThemeId(raw);
  } catch {
    return DEFAULT_BRAND_THEME_ID;
  }
}

export function applyBrandTheme(id: BrandThemeId): void {
  if (typeof document === 'undefined') return;
  const theme = BRAND_THEMES[id] ?? BRAND_THEMES[DEFAULT_BRAND_THEME_ID];
  const root = document.documentElement;
  root.dataset.brandTheme = String(theme.id);
  root.classList.toggle('dark', theme.isDark);
  root.style.colorScheme = theme.isDark ? 'dark' : 'light';
  try {
    window.localStorage.setItem(BRAND_THEME_STORAGE_KEY, String(theme.id));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getBrandThemeById(id: BrandThemeId): BrandThemeDefinition {
  return BRAND_THEMES[id] ?? BRAND_THEMES[DEFAULT_BRAND_THEME_ID];
}
