import { IMAGES } from './images';

/** Static category artwork — purely presentational, not product data. */
export const EVENT_CATEGORIES = [
  { name: 'Music', icon: IMAGES.catMusic, gradient: ['#FFFFFF', '#D0DFFF'] as const },
  { name: 'Comedy', icon: IMAGES.catComedy, gradient: ['#FFFFFF', '#FFE4B9'] as const },
  { name: 'Shows', icon: IMAGES.catShows, gradient: ['#FFFFFF', '#FFE6E6'] as const },
  { name: 'Fests & Fairs', icon: IMAGES.catFests, gradient: ['#FFFFFF', '#FFE4B9'] as const },
  { name: 'Fitness', icon: IMAGES.catFitness, gradient: ['#FFFFFF', '#D0DFFF'] as const },
  { name: 'Sports', icon: IMAGES.catSports, gradient: ['#FFFFFF', '#FFF2C4'] as const },
  { name: 'Food & Drinks', icon: IMAGES.catFood, gradient: ['#FFFFFF', '#C0C8EA'] as const },
  { name: 'Night Life', icon: IMAGES.catNightlife, gradient: ['#FFFFFF', '#FCFED4'] as const },
  { name: 'Screenings', icon: IMAGES.catScreenings, gradient: ['#FFFFFF', '#C0C8EA'] as const },
  { name: 'Open Mic', icon: IMAGES.catOpenMic, gradient: ['#FFFFFF', '#FFF2C4'] as const },
];

export const SPORTS_CATEGORIES = [
  { name: 'Cricket', image: IMAGES.playCricket },
  { name: 'Football', image: IMAGES.playFootball },
  { name: 'Pickleball', image: IMAGES.playPickleball },
  { name: 'Tennis', image: IMAGES.playTennis },
  { name: 'Badminton', image: IMAGES.playBadminton },
  { name: 'Table Tennis', image: IMAGES.playTableTennis },
  { name: 'Basketball', image: IMAGES.playBasketball },
];
