/**
 * One place for the library's colours, so the whole scene stays in key.
 *
 * The walls are a deep library green on purpose. When the walls, the shelving
 * and the floor were all the same orange-brown nothing stood out from anything,
 * and the books were lost against the wood they stood on. Green behind warm
 * wood is the oldest trick in library design because it works: the shelves
 * read as furniture and the covers read as colour.
 */
export const PALETTE = {
  floor: '#4a3322',
  rug: '#6b2b2a',
  rugTrim: '#a87b3f',
  runner: '#5a2426',
  wall: '#2d4638',
  ceiling: '#2a211a',
  woodDark: '#4e3627',
  woodMid: '#74523a',
  woodLight: '#96704a',
  brass: '#c39a4e',
  paper: '#e8dcc4',
  lampWarm: '#ffc98a',
  leather: '#6d4030',
  velvet: '#6a2c2e',
  cushion: '#a5763f',
  bankerGreen: '#2f7a4f',
  iron: '#2b2724',
  terracotta: '#96543a',
  foliage: '#4a6b48',
  foliageDeep: '#33513a',
  signInk: '#21170f',
  bookSpines: ['#7a3b32', '#3f5a4a', '#2f4358', '#6b4a7a', '#8a6a2f', '#5a3b2a', '#37474f'],
} as const;
