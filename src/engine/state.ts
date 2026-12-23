import {
  type ColorCounts,
  type GameState,
  NUM_COLORS,
  type PlayerState,
  TILES_PER_COLOR,
  type TileColor,
  WALL_SIZE,
  factoryCountForPlayers,
  hasWallTile,
} from './types';

export function emptyColorCounts(): ColorCounts {
  return [0, 0, 0, 0, 0];
}

export function fullBag(): ColorCounts {
  return [
    TILES_PER_COLOR,
    TILES_PER_COLOR,
    TILES_PER_COLOR,
    TILES_PER_COLOR,
    TILES_PER_COLOR,
  ];
}

export function totalInCounts(counts: ColorCounts): number {
  return counts[0] + counts[1] + counts[2] + counts[3] + counts[4];
}

/** Mulberry32 deterministic PRNG: returns [nextFloat0To1, nextRngState] */
export function nextRandom(rngState: number): [number, number] {
  const next = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

export function createEmptyPlayer(): PlayerState {
  return {
    score: 0,
    wall: 0,
    patternLines: [
      { color: null, count: 0 },
      { color: null, count: 0 },
      { color: null, count: 0 },
      { color: null, count: 0 },
      { color: null, count: 0 },
    ],
    floor: [],
    hasFirstPlayerToken: false,
  };
}

export function createEmptyGameState(
  playerCount = 2,
  seed = 1,
  firstPlayer = 0
): GameState {
  const numFactories = factoryCountForPlayers(playerCount);
  const factories: ColorCounts[] = Array.from({ length: numFactories }, () =>
    emptyColorCounts()
  );
  const players: PlayerState[] = Array.from({ length: playerCount }, () =>
    createEmptyPlayer()
  );

  return {
    playerCount,
    round: 1,
    phase: 'AWAITING_REFILL',
    currentPlayer: firstPlayer,
    nextFirstPlayer: firstPlayer,
    factories,
    center: emptyColorCounts(),
    centerHasFirstPlayerToken: true,
    bag: fullBag(),
    lid: emptyColorCounts(),
    players,
    rngState: seed | 0,
  };
}

export function cloneState(state: GameState): GameState {
  return {
    playerCount: state.playerCount,
    round: state.round,
    phase: state.phase,
    currentPlayer: state.currentPlayer,
    nextFirstPlayer: state.nextFirstPlayer,
    factories: state.factories.map((f) => [f[0], f[1], f[2], f[3], f[4]]),
    center: [
      state.center[0],
      state.center[1],
      state.center[2],
      state.center[3],
      state.center[4],
    ],
    centerHasFirstPlayerToken: state.centerHasFirstPlayerToken,
    bag: [state.bag[0], state.bag[1], state.bag[2], state.bag[3], state.bag[4]],
    lid: [state.lid[0], state.lid[1], state.lid[2], state.lid[3], state.lid[4]],
    players: state.players.map((p) => ({
      score: p.score,
      wall: p.wall,
      patternLines: [
        { ...p.patternLines[0] },
        { ...p.patternLines[1] },
        { ...p.patternLines[2] },
        { ...p.patternLines[3] },
        { ...p.patternLines[4] },
      ],
      floor: [...p.floor],
      hasFirstPlayerToken: p.hasFirstPlayerToken,
    })),
    rngState: state.rngState,
  };
}

/** Diagnostic helper for unit tests: counts all 100 tiles across every zone */
export function countAllTilesByColor(state: GameState): ColorCounts {
  const totals = emptyColorCounts();

  for (let c = 0; c < NUM_COLORS; c++) {
    totals[c] += state.bag[c] + state.lid[c] + state.center[c];
    for (const f of state.factories) {
      totals[c] += f[c];
    }
  }

  for (const p of state.players) {
    for (let r = 0; r < WALL_SIZE; r++) {
      const line = p.patternLines[r];
      if (line.color !== null) {
        totals[line.color] += line.count;
      }
      for (let col = 0; col < WALL_SIZE; col++) {
        if (hasWallTile(p.wall, r, col)) {
          const color = ((((col - r) % 5) + 5) % 5) as TileColor;
          totals[color] += 1;
        }
      }
    }
    for (const item of p.floor) {
      if (item !== 'FIRST_PLAYER') {
        totals[item] += 1;
      }
    }
  }

  return totals;
}