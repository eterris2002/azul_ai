export const TileColor = {
  Blue: 0,
  Yellow: 1,
  Red: 2,
  Black: 3,
  LightBlue: 4,
} as const;

export type TileColor = (typeof TileColor)[keyof typeof TileColor];

export const NUM_COLORS = 5;
export const TILES_PER_COLOR = 20;
export const TOTAL_TILES = NUM_COLORS * TILES_PER_COLOR; // 100
export const WALL_SIZE = 5;
export const TILES_PER_FACTORY = 4;
export const MAX_FLOOR_SLOTS = 7;

export const FLOOR_PENALTIES = [1, 1, 2, 2, 2, 3, 3] as const;

export const COLOR_NAMES: readonly string[] = [
  'Blue',
  'Yellow',
  'Red',
  'Black',
  'LightBlue',
];

export type ColorCounts = [number, number, number, number, number];

export interface PatternLine {
  color: TileColor | null;
  count: number;
}

export type FloorItem = TileColor | 'FIRST_PLAYER';

export interface PlayerState {
  score: number;
  /** 25-bit bitmask: bit (row * 5 + col) is 1 if tile is placed */
  wall: number;
  /** 5 pattern lines with capacities 1, 2, 3, 4, 5 */
  patternLines: [PatternLine, PatternLine, PatternLine, PatternLine, PatternLine];
  /** Up to 7 items occupying the penalty track */
  floor: FloorItem[];
  /** Tracks who starts next round even if their floor was already full */
  hasFirstPlayerToken: boolean;
}

export type GamePhase = 'DRAFTING' | 'AWAITING_REFILL' | 'GAME_OVER';

export interface GameState {
  playerCount: number;
  round: number;
  phase: GamePhase;
  currentPlayer: number;
  nextFirstPlayer: number;
  /** Array of factory displays (5 for 2P, 7 for 3P, 9 for 4P) */
  factories: ColorCounts[];
  /** Center pool tile counts */
  center: ColorCounts;
  centerHasFirstPlayerToken: boolean;
  /** Remaining tiles in the draw bag */
  bag: ColorCounts;
  /** Discarded tiles in the box lid */
  lid: ColorCounts;
  players: PlayerState[];
  /** Seed state for deterministic PRNG */
  rngState: number;
}

/**
 * source: 0..(factories.length - 1) for a factory, or -1 for the center pool
 * targetRow: 0..4 for pattern lines, or -1 for dumping directly to the floor
 */
export interface Move {
  source: number;
  color: TileColor;
  targetRow: number;
}

export interface GameResult {
  winners: number[];
  scores: number[];
  completedRows: number[];
}

// --- Wall Bitmask & Layout Helpers ---

export function factoryCountForPlayers(playerCount: number): number {
  if (playerCount === 2) return 5;
  if (playerCount === 3) return 7;
  if (playerCount === 4) return 9;
  throw new Error(`Invalid playerCount: ${playerCount}. Must be 2, 3, or 4.`);
}

export function wallColForColor(row: number, color: TileColor): number {
  return (row + color) % WALL_SIZE;
}

export function wallColorAt(row: number, col: number): TileColor {
  return ((((col - row) % WALL_SIZE) + WALL_SIZE) % WALL_SIZE) as TileColor;
}

export function hasWallTile(wall: number, row: number, col: number): boolean {
  return (wall & (1 << (row * WALL_SIZE + col))) !== 0;
}

export function setWallTile(wall: number, row: number, col: number): number {
  return wall | (1 << (row * WALL_SIZE + col));
}