/**
 * Palette lifted 1:1 from the web scanner (`Scanner/src/app/page.tsx`,
 * `home/page.tsx`). Every value below appears in that app — do not introduce
 * new hues (in particular, no blue tints).
 */
export const colors = {
  white: '#FFFFFF',
  black: '#000000',
  ink: '#171717',
  text: '#111111',

  muted: '#686868',
  mutedSoft: '#AEAEAE',
  mutedLight: '#CECECE',
  mutedPurple: '#7E75A8',
  mutedHover: '#B5B5B5',

  // Tailwind v4 neutrals used by the web scanner (`text-gray-400` etc.).
  gray50: '#F9FAFB',
  gray100: '#F3F4F6',
  gray200: '#E5E7EB',
  gray300: '#D1D5DC',
  gray400: '#99A1AF',
  gray500: '#6A7282',
  gray700: '#364153',
  divider: '#F2F2F2',

  border: '#AEAEAE',
  borderSoft: '#D9D9D9',
  borderFaint: '#EBEBEB',
  borderHair: '#F0F0F0',
  borderLine: '#E0E0E0',

  bg: '#FFFFFF',
  bgGray: '#F5F7FB',
  bgCard: '#F5F5F5',
  bgSoft: '#F5F5F7',
  bgTrack: '#F2F2F7',
  bgPurple: '#0E0B1F',

  purple: '#5331EA',
  purpleDark: '#4323CB',
  purpleDarker: '#3D1BB8',
  purpleSoft: '#AC9BF7',
  purpleMid: '#9988E8',
  purpleDeep: '#8675D9',
  purplePale: '#BDB1F3',
  purpleTint: 'rgba(83,49,234,0.10)',
  purpleTintSoft: '#F5F7FB',
  purpleBorder: '#E0E0E0',
  lavenderHover: '#907EF0',
  lavenderTint: 'rgba(83,49,234,0.05)',

  // Tailwind v4 indigo scale — the web scanner's verifier badges/buttons.
  indigo50: '#EEF2FF',
  indigo100: 'rgba(224,231,255,0.5)',
  indigo200: '#C6D2FF',
  zinc100: '#F4F4F5',
  zinc600: '#52525C',

  darkPanel: '#201D30',
  darkLine: '#49455B',
  darkDeep: '#0A0132',
  darkDeepest: '#131121',

  green: '#0AC655',
  greenDark: '#009133',
  greenSoft: '#D6FAE5',
  greenBright: '#0AC655',
  greenText: '#009133',
  greenHover: '#09B24C',
  greenActive: '#089D43',
  emerald50: '#ECFDF5',
  emerald600: '#009966',
  emerald700: '#007A55',

  red: '#A33D3D',
  redSoft: '#FEF2F2',
  redDark: '#A33D3D',
  redText: '#FB2C36',
  red100: '#FFE2E2',
  red200: '#FFC9C9',
  redError: '#E7000B',

  orange: '#ED4D1B',
  amber: '#ED4D1B',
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
  card: 24,
  modal: 28,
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
