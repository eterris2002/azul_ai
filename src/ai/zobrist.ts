import {
  type GameState,
  MAX_FLOOR_SLOTS,
  NUM_COLORS,
  TILES_PER_COLOR,
  TILES_PER_FACTORY,
  WALL_SIZE,
} from '../engine/types';

const MAX_FACTORIES = 9;
const MAX_PLAYERS = 2;

/** Deterministic SplitMix32 generator for Zobrist random keys */
function createKeyGen(seed: number) {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

interface HashPairTable {
  hi: Uint32Array;
  lo: Uint32Array;
}

function makeTable(size: number, next: () => number): HashPairTable {
  const hi = new Uint32Array(size);
  const lo = new Uint32Array(size);
  for (let i = 0; i < size; i++) {
    hi[i] = next();
    lo[i] = next();
  }
  return { hi, lo };
}

const nextKey = createKeyGen(0x5a0b1234);

// [factory * 5 * 5 + color * 5 + count]
const FACTORY_KEYS = makeTable(
  MAX_FACTORIES * NUM_COLORS * (TILES_PER_FACTORY + 1),
  nextKey
);

// [color * 21 + count]
const CENTER_KEYS = makeTable(NUM_COLORS * (TILES_PER_COLOR + 1), nextKey);

// [player * 5 * 5 * 6 + row * 5 * 6 + color * 6 + count]
const PATTERN_KEYS = makeTable(
  MAX_PLAYERS * WALL_SIZE * NUM_COLORS * (WALL_SIZE + 1),
  nextKey
);

// [player * 8 + floorLen]
const FLOOR_KEYS = makeTable(MAX_PLAYERS * (MAX_FLOOR_SLOTS + 1), nextKey);

// [player]
const HAS_FIRST_KEYS = makeTable(MAX_PLAYERS, nextKey);

const SIDE_TO_MOVE_HI = nextKey();
const SIDE_TO_MOVE_LO = nextKey();
const CENTER_FIRST_HI = nextKey();
const CENTER_FIRST_LO = nextKey();

/**
 * Computes a 53-bit Zobrist hash for a 2-player drafting state.
 * Safe as a JavaScript Map<number, T> key with negligible collision risk.
 */
export function computeZobristHash(state: GameState): number {
  let hi = 0;
  let lo = 0;

  if (state.currentPlayer === 1) {
    hi ^= SIDE_TO_MOVE_HI;
    lo ^= SIDE_TO_MOVE_LO;
  }

  if (state.centerHasFirstPlayerToken) {
    hi ^= CENTER_FIRST_HI;
    lo ^= CENTER_FIRST_LO;
  }

  for (let f = 0; f < state.factories.length; f++) {
    const factory = state.factories[f];
    const fBase = f * NUM_COLORS * (TILES_PER_FACTORY + 1);
    for (let c = 0; c < NUM_COLORS; c++) {
      const count = factory[c];
      if (count > 0) {
        const idx = fBase + c * (TILES_PER_FACTORY + 1) + count;
        hi ^= FACTORY_KEYS.hi[idx];
        lo ^= FACTORY_KEYS.lo[idx];
      }
    }
  }

  for (let c = 0; c < NUM_COLORS; c++) {
    const count = state.center[c];
    if (count > 0) {
      const idx = c * (TILES_PER_COLOR + 1) + count;
      hi ^= CENTER_KEYS.hi[idx];
      lo ^= CENTER_KEYS.lo[idx];
    }
  }

  for (let p = 0; p < Math.min(state.playerCount, MAX_PLAYERS); p++) {
    const player = state.players[p];

    if (player.hasFirstPlayerToken) {
      hi ^= HAS_FIRST_KEYS.hi[p];
      lo ^= HAS_FIRST_KEYS.lo[p];
    }

    const floorLen = Math.min(player.floor.length, MAX_FLOOR_SLOTS);
    const fIdx = p * (MAX_FLOOR_SLOTS + 1) + floorLen;
    hi ^= FLOOR_KEYS.hi[fIdx];
    lo ^= FLOOR_KEYS.lo[fIdx];

    const pBase = p * WALL_SIZE * NUM_COLORS * (WALL_SIZE + 1);
    for (let r = 0; r < WALL_SIZE; r++) {
      const line = player.patternLines[r];
      if (line.color !== null && line.count > 0) {
        const idx =
          pBase +
          r * NUM_COLORS * (WALL_SIZE + 1) +
          line.color * (WALL_SIZE + 1) +
          line.count;
        hi ^= PATTERN_KEYS.hi[idx];
        lo ^= PATTERN_KEYS.lo[idx];
      }
    }
  }

  // Combine top 32 bits and bottom 21 bits into an exact 53-bit integer
  return (hi >>> 0) * 0x200000 + (lo & 0x1fffff);
}