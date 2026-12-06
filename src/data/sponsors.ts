/** Made-up sponsors for the advertising boards, the half-time banner and the commentators. */
export interface Sponsor {
  name: string;
  /** Board background and text colours. */
  bg: string;
  fg: string;
  /** What the commentators say about them. */
  slogan: string;
}

export const SPONSORS: readonly Sponsor[] = [
  { name: 'BYTE BURGER', bg: '#d83a3a', fg: '#ffe45a', slogan: 'Byte Burger. Now with extra bits.' },
  { name: 'PIXEL POP', bg: '#2a5ad8', fg: '#ffffff', slogan: 'Pixel Pop. The fizzy drink with sharp edges.' },
  { name: 'TURBO SOCKS', bg: '#ffd23a', fg: '#1a1a1a', slogan: 'Turbo Socks. Run faster, smell worse.' },
  { name: 'NOODLE NET', bg: '#2e9e4a', fg: '#ffffff', slogan: 'Noodle Net. Internet as fast as instant noodles.' },
  { name: 'ROCKET GUM', bg: '#7a3ad8', fg: '#ffe45a', slogan: 'Rocket Gum. Chew it to the moon.' },
  { name: 'SPEEDY PIZZA', bg: '#f09040', fg: '#1a1a1a', slogan: 'Speedy Pizza. Hot, round, and mostly on time.' },
  { name: 'BLOCKY BANK', bg: '#1a1a1a', fg: '#5ad7ff', slogan: 'Blocky Bank. Your money, in very square piles.' },
  { name: 'WOBBLY JELLY', bg: '#e04890', fg: '#ffffff', slogan: 'Wobbly Jelly. It never stands still.' },
  { name: 'CHIP CHIPS', bg: '#f0f0f0', fg: '#d83a3a', slogan: 'Chip Chips. Crunchy, salty, eight bit.' },
];
