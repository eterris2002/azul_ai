import {
  type ColorCounts,
  FLOOR_PENALTIES,
  type GameResult,
  type GameState,
  MAX_FLOOR_SLOTS,
  type Move,
  NUM_COLORS,
  type PlayerState,
  TILES_PER_FACTORY,
  type TileColor,
  WALL_SIZE,
  hasWallTile,
  setWallTile,
  wallColForColor,
} from './types';
import {
  cloneState,
  createEmptyGameState,
  emptyColorCounts,
  nextRandom,
  totalInCounts,
} from './state';

/** Starts a new game and deals the first round's factories */
export function createGame(
  playerCount = 2,
  seed = 1,
  firstPlayer = 0
): GameState {
  const state = createEmptyGameState(playerCount, seed, firstPlayer);
  return refillFactories(state);
}

/** Draws a single random tile from the bag (refilling from lid if needed) */
function drawTileInPlace(state: GameState): TileColor | null {
  let bagTotal = totalInCounts(state.bag);
  if (bagTotal === 0) {
    const lidTotal = totalInCounts(state.lid);
    if (lidTotal === 0) return null;
    for (let c = 0; c < NUM_COLORS; c++) {
      state.bag[c] += state.lid[c];
      state.lid[c] = 0;
    }
    bagTotal = lidTotal;
  }

  const [rand, nextSeed] = nextRandom(state.rngState);
  state.rngState = nextSeed;

  let pick = Math.floor(rand * bagTotal);
  for (let c = 0; c < NUM_COLORS; c++) {
    if (pick < state.bag[c]) {
      state.bag[c] -= 1;
      return c as TileColor;
    }
    pick -= state.bag[c];
  }
  return null;
}

/** Phase III: Refill factories randomly from bag/lid and start drafting */
export function refillFactories(state: GameState): GameState {
  const next = cloneState(state);
  next.center = emptyColorCounts();
  next.centerHasFirstPlayerToken = true;
  next.currentPlayer = next.nextFirstPlayer;

  for (let f = 0; f < next.factories.length; f++) {
    next.factories[f] = emptyColorCounts();
    for (let t = 0; t < TILES_PER_FACTORY; t++) {
      const tile = drawTileInPlace(next);
      if (tile === null) break;
      next.factories[f][tile] += 1;
    }
  }

  next.phase = 'DRAFTING';
  return next;
}

/** For In-Person Advisor Mode: set factories explicitly and deduct from bag/lid */
export function setFactoriesManually(
  state: GameState,
  factories: ColorCounts[]
): GameState {
  if (factories.length !== state.factories.length) {
    throw new Error(`Expected ${state.factories.length} factories.`);
  }
  const next = cloneState(state);
  next.center = emptyColorCounts();
  next.centerHasFirstPlayerToken = true;
  next.currentPlayer = next.nextFirstPlayer;

  for (let f = 0; f < factories.length; f++) {
    next.factories[f] = [
      factories[f][0],
      factories[f][1],
      factories[f][2],
      factories[f][3],
      factories[f][4],
    ];
    for (let c = 0; c < NUM_COLORS; c++) {
      let needed = factories[f][c];
      if (needed <= next.bag[c]) {
        next.bag[c] -= needed;
      } else {
        // Bag ran dry mid-refill: dump lid into bag first
        for (let k = 0; k < NUM_COLORS; k++) {
          next.bag[k] += next.lid[k];
          next.lid[k] = 0;
        }
        if (needed > next.bag[c]) {
          throw new Error(
            `Not enough tiles of color ${c} in bag+lid to populate factories.`
          );
        }
        next.bag[c] -= needed;
      }
    }
  }

  next.phase = 'DRAFTING';
  return next;
}

/** Returns true if a player can legally place `color` onto `row` (0..4) */
export function canPlaceOnPatternLine(
  player: PlayerState,
  row: number,
  color: TileColor
): boolean {
  const line = player.patternLines[row];
  const capacity = row + 1;

  // Already full -> no reason to allow as distinct move (equivalent to floor dump)
  if (line.count >= capacity) return false;

  // Must match existing color if non-empty
  if (line.color !== null && line.color !== color) return false;

  // Cannot place if wall already has this color in this row
  const wallCol = wallColForColor(row, color);
  if (hasWallTile(player.wall, row, wallCol)) return false;

  return true;
}

/** Generates all legal moves for the current player */
export function getLegalMoves(state: GameState): Move[] {
  if (state.phase !== 'DRAFTING') return [];

  const moves: Move[] = [];
  const player = state.players[state.currentPlayer];

  const addMovesForSource = (source: number, counts: ColorCounts) => {
    for (let c = 0; c < NUM_COLORS; c++) {
      if (counts[c] === 0) continue;
      const color = c as TileColor;

      for (let row = 0; row < WALL_SIZE; row++) {
        if (canPlaceOnPatternLine(player, row, color)) {
          moves.push({ source, color, targetRow: row });
        }
      }
      // Dumping all selected tiles directly to the floor is always legal
      moves.push({ source, color, targetRow: -1 });
    }
  };

  for (let f = 0; f < state.factories.length; f++) {
    addMovesForSource(f, state.factories[f]);
  }
  addMovesForSource(-1, state.center);

  return moves;
}

/** Adds tiles (or first-player marker) to floor; excess colored tiles go to lid */
function pushToFloorInPlace(
  player: PlayerState,
  lid: ColorCounts,
  item: TileColor | 'FIRST_PLAYER',
  count = 1
): void {
  for (let i = 0; i < count; i++) {
    if (player.floor.length < MAX_FLOOR_SLOTS) {
      player.floor.push(item);
    } else if (item !== 'FIRST_PLAYER') {
      lid[item] += 1;
    }
  }
}

/** Checks if all factories and center are empty */
export function isDraftingOver(state: GameState): boolean {
  if (totalInCounts(state.center) > 0) return false;
  for (const f of state.factories) {
    if (totalInCounts(f) > 0) return false;
  }
  return true;
}

/** Scores a single newly-placed wall tile at (row, col) */
export function scoreWallPlacement(
  wallAfterPlacement: number,
  row: number,
  col: number
): number {
  let horiz = 1;
  for (let c = col - 1; c >= 0 && hasWallTile(wallAfterPlacement, row, c); c--) {
    horiz++;
  }
  for (
    let c = col + 1;
    c < WALL_SIZE && hasWallTile(wallAfterPlacement, row, c);
    c++
  ) {
    horiz++;
  }

  let vert = 1;
  for (let r = row - 1; r >= 0 && hasWallTile(wallAfterPlacement, r, col); r--) {
    vert++;
  }
  for (
    let r = row + 1;
    r < WALL_SIZE && hasWallTile(wallAfterPlacement, r, col);
    r++
  ) {
    vert++;
  }

  if (horiz === 1 && vert === 1) return 1;
  if (horiz > 1 && vert > 1) return horiz + vert;
  return Math.max(horiz, vert);
}

export function calculateFloorPenalty(floorLength: number): number {
  let penalty = 0;
  const limit = Math.min(floorLength, MAX_FLOOR_SLOTS);
  for (let i = 0; i < limit; i++) {
    penalty += FLOOR_PENALTIES[i];
  }
  return penalty;
}

export function countCompletedRows(wall: number): number {
  let rows = 0;
  for (let r = 0; r < WALL_SIZE; r++) {
    const rowMask = 0b11111 << (r * WALL_SIZE);
    if ((wall & rowMask) === rowMask) rows++;
  }
  return rows;
}

export function countCompletedCols(wall: number): number {
  let cols = 0;
  for (let c = 0; c < WALL_SIZE; c++) {
    let complete = true;
    for (let r = 0; r < WALL_SIZE; r++) {
      if (!hasWallTile(wall, r, c)) {
        complete = false;
        break;
      }
    }
    if (complete) cols++;
  }
  return cols;
}

export function countCompletedColorSets(wall: number): number {
  let sets = 0;
  for (let color = 0; color < NUM_COLORS; color++) {
    let complete = true;
    for (let r = 0; r < WALL_SIZE; r++) {
      const col = wallColForColor(r, color as TileColor);
      if (!hasWallTile(wall, r, col)) {
        complete = false;
        break;
      }
    }
    if (complete) sets++;
  }
  return sets;
}

export function calculateEndGameBonus(wall: number): number {
  return (
    countCompletedRows(wall) * 2 +
    countCompletedCols(wall) * 7 +
    countCompletedColorSets(wall) * 10
  );
}

/** Phase II: Wall-tiling, floor penalties, and end-game check */
export function resolveRound(
  state: GameState,
  autoRefill = true
): GameState {
  const next = cloneState(state);
  let gameEnded = false;

  for (let pIdx = 0; pIdx < next.playerCount; pIdx++) {
    const player = next.players[pIdx];

    // 1. Tile wall from top row (0) to bottom row (4)
    for (let row = 0; row < WALL_SIZE; row++) {
      const line = player.patternLines[row];
      const capacity = row + 1;

      if (line.color !== null && line.count === capacity) {
        const col = wallColForColor(row, line.color);
        player.wall = setWallTile(player.wall, row, col);
        player.score += scoreWallPlacement(player.wall, row, col);

        // Discard remaining (capacity - 1) tiles to box lid
        next.lid[line.color] += capacity - 1;
        line.color = null;
        line.count = 0;
      }
    }

    // 2. Subtract floor penalties (score cannot drop below 0)
    const penalty = calculateFloorPenalty(player.floor.length);
    player.score = Math.max(0, player.score - penalty);

    // 3. Clear floor: colored tiles go to lid; first-player token sets next starter
    for (const item of player.floor) {
      if (item !== 'FIRST_PLAYER') {
        next.lid[item] += 1;
      }
    }
    player.floor = [];
    if (player.hasFirstPlayerToken) {
      next.nextFirstPlayer = pIdx;
      player.hasFirstPlayerToken = false;
    }

    if (countCompletedRows(player.wall) > 0) {
      gameEnded = true;
    }
  }

  if (gameEnded) {
    for (const player of next.players) {
      player.score += calculateEndGameBonus(player.wall);
    }
    next.phase = 'GAME_OVER';
    return next;
  }

  next.round += 1;
  next.phase = 'AWAITING_REFILL';
  return autoRefill ? refillFactories(next) : next;
}

/** Applies a legal drafting move and resolves the round if drafting finishes */
export function applyMove(
  state: GameState,
  move: Move,
  autoRefill = true
): GameState {
  if (state.phase !== 'DRAFTING') {
    throw new Error(`Cannot apply move during phase ${state.phase}`);
  }

  const next = cloneState(state);
  const player = next.players[next.currentPlayer];
  const { source, color, targetRow } = move;

  let takenCount = 0;

  if (source === -1) {
    // Draft from center pool
    takenCount = next.center[color];
    if (takenCount === 0) {
      throw new Error(`No tiles of color ${color} in center.`);
    }
    next.center[color] = 0;

    if (next.centerHasFirstPlayerToken) {
      next.centerHasFirstPlayerToken = false;
      player.hasFirstPlayerToken = true;
      pushToFloorInPlace(player, next.lid, 'FIRST_PLAYER', 1);
    }
  } else {
    // Draft from factory display
    const factory = next.factories[source];
    if (!factory || factory[color] === 0) {
      throw new Error(`No tiles of color ${color} in factory ${source}.`);
    }
    takenCount = factory[color];
    factory[color] = 0;

    // Sweep remaining factory tiles to center
    for (let c = 0; c < NUM_COLORS; c++) {
      if (factory[c] > 0) {
        next.center[c] += factory[c];
        factory[c] = 0;
      }
    }
  }

  // Place tiles onto pattern line or floor
  if (targetRow === -1) {
    pushToFloorInPlace(player, next.lid, color, takenCount);
  } else {
    if (!canPlaceOnPatternLine(player, targetRow, color)) {
      throw new Error(
        `Illegal placement: color ${color} onto row ${targetRow}.`
      );
    }
    const line = player.patternLines[targetRow];
    const capacity = targetRow + 1;
    const spaceLeft = capacity - line.count;
    const placed = Math.min(takenCount, spaceLeft);
    const overflow = takenCount - placed;

    line.color = color;
    line.count += placed;

    if (overflow > 0) {
      pushToFloorInPlace(player, next.lid, color, overflow);
    }
  }

  // Advance turn or resolve round
  if (isDraftingOver(next)) {
    return resolveRound(next, autoRefill);
  }

  next.currentPlayer = (next.currentPlayer + 1) % next.playerCount;
  return next;
}

/** Computes final winner(s) using score and completed-row tie-breaker */
export function getGameResult(state: GameState): GameResult {
  const scores = state.players.map((p) => p.score);
  const completedRows = state.players.map((p) => countCompletedRows(p.wall));

  let bestScore = -1;
  let bestRows = -1;
  let winners: number[] = [];

  for (let i = 0; i < state.playerCount; i++) {
    if (
      scores[i] > bestScore ||
      (scores[i] === bestScore && completedRows[i] > bestRows)
    ) {
      bestScore = scores[i];
      bestRows = completedRows[i];
      winners = [i];
    } else if (scores[i] === bestScore && completedRows[i] === bestRows) {
      winners.push(i);
    }
  }

  return { winners, scores, completedRows };
}