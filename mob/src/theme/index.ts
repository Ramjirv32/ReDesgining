export const colors = {
  white: '#FFFFFF',
  black: '#000000',
  ink: '#111111',
  text: '#1A1A1A',

  muted: '#686868',
  mutedSoft: '#8E8E8E',
  mutedLight: '#AEAEAE',

  border: '#AEAEAE',
  borderSoft: '#E1E1E1',
  borderFaint: '#D9D9D9',
  borderHair: '#EFEFEF',

  bg: '#FFFFFF',
  bgGray: '#F5F5F5',
  bgCard: '#EFEFEF',
  bgImage: '#E4E4E4',
  bgPurple: '#110D2C',

  purple: '#5331EA',
  purpleSoft: '#866BFF',
  purpleMid: '#B26BE9',
  purplePale: '#AC9BF7',
  purpleTint: '#E2D9FF',
  purpleTintSoft: '#FAF8FF',
  purpleBorder: '#D8CCFF',

  yellow: '#E7C200',
  yellowTint: '#FFF4C1',
  yellowBg: '#FFF7CD',
  lime: '#DFFF00',

  green: '#65B54E',
  greenDark: '#009133',
  greenSoft: '#D6FAE5',
  greenBright: '#0AC655',
  greenText: '#16A34A',

  red: '#E53935',
  redSoft: '#FFD6D6',
  redDark: '#B12C2E',
  redText: '#DC2626',

  amber: '#F59E0B',
  grayPlaceholder: '#AEAEAE',
  overlay: 'rgba(0,0,0,0.6)',
  overlayLight: 'rgba(0,0,0,0.4)',
} as const;

export const fonts = {
  regular: 'AnekLatin_400Regular',
  medium: 'AnekLatin_500Medium',
  semibold: 'AnekLatin_600SemiBold',
  bold: 'AnekLatin_700Bold',
  black: 'AnekLatin_800ExtraBold',
  condensed: 'AnekTamilCondensed_700Bold',
  condensedMedium: 'AnekTamilCondensed_500Medium',
} as const;

export const radius = {
  xs: 5,
  sm: 8,
  md: 10,
  lg: 12,
  xl: 15,
  xxl: 20,
  pill: 40,
} as const;

export const shadow = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  soft: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  sheet: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
} as const;
