import {
  type GameState,
  NUM_COLORS,
  type PlayerState,
  type TileColor,
  WALL_SIZE,
  hasWallTile,
  setWallTile,
  wallColForColor,
} from '../engine/types';
import {
  calculateEndGameBonus,
  calculateFloorPenalty,
  countCompletedRows,
  scoreWallPlacement,
} from '../engine/rules';

const COL_POSITION_WEIGHT = [0.4, 0.9, 1.2, 0.9, 0.4] as const;
const COL_PROGRESS_VALUE = [0, 0.2, 1.0, 2.8, 5.2, 7.0] as const;
const COLOR_PROGRESS_VALUE = [0, 0.2, 1.1, 3.0, 6.0, 10.0] as const;
const ROW_PROGRESS_VALUE = [0, 0.1, 0.3, 0.8, 1.4, 2.0] as const;

/** Evaluates a single player's board strength (score + projected tiling + positional equity) */
function evaluatePlayer(
  player: PlayerState,
  isNextFirstPlayer: boolean,
  isDrafting: boolean
): number {
  let score = player.score;
  let wall = player.wall;
  let patternHeuristic = 0;

  // If evaluating mid-round (depth cutoff), project completed pattern lines and floor penalties
  if (isDrafting) {
    for (let row = 0; row < WALL_SIZE; row++) {
      const line = player.patternLines[row];
      const capacity = row + 1;

      if (line.color !== null && line.count === capacity) {
        const col = wallColForColor(row, line.color);
        wall = setWallTile(wall, row, col);
        score += scoreWallPlacement(wall, row, col);
      } else if (line.color !== null && line.count > 0) {
        const fillRatio = line.count / capacity;
        if (row <= 2) {
          patternHeuristic += fillRatio * 1.1;
        } else {
          // Bottom rows (4 & 5) are risky if barely started
          patternHeuristic += line.count >= capacity - 1 ? 1.4 : -0.45 * (capacity - line.count);
        }
      }
    }
    score = Math.max(0, score - calculateFloorPenalty(player.floor.length));
  } else {
    // Post-tiling: only incomplete pattern lines remain
    for (let row = 0; row < WALL_SIZE; row++) {
      const line = player.patternLines[row];
      const capacity = row + 1;
      if (line.color !== null && line.count > 0) {
        const remaining = capacity - line.count;
        if (remaining === 1) {
          patternHeuristic += 1.2;
        } else if (row >= 3 && line.count === 1) {
          // Stranded single tile on row 4 or 5 blocks that line next round
          patternHeuristic -= 1.1;
        } else {
          patternHeuristic += 0.35 * line.count;
        }
      }
    }
  }

  // If this projected wall finishes the game, add exact end-game bonuses
  if (countCompletedRows(wall) > 0) {
    return score + calculateEndGameBonus(wall) + patternHeuristic * 0.1;
  }

  // Positional wall equity (center control + progress toward bonuses)
  let wallEquity = 0;
  const colCounts = [0, 0, 0, 0, 0];
  const colorCounts = [0, 0, 0, 0, 0];

  for (let r = 0; r < WALL_SIZE; r++) {
    let rowCount = 0;
    for (let c = 0; c < WALL_SIZE; c++) {
      if (hasWallTile(wall, r, c)) {
        rowCount++;
        colCounts[c]++;
        const color = ((((c - r) % NUM_COLORS) + NUM_COLORS) % NUM_COLORS) as TileColor;
        colorCounts[color]++;
        wallEquity += COL_POSITION_WEIGHT[c];
      }
    }
    wallEquity += ROW_PROGRESS_VALUE[rowCount];
  }

  for (let i = 0; i < WALL_SIZE; i++) {
    wallEquity += COL_PROGRESS_VALUE[colCounts[i]];
    wallEquity += COLOR_PROGRESS_VALUE[colorCounts[i]];
  }

  // Slight edge for going first next round
  const tempoBonus = isNextFirstPlayer ? 1.25 : 0;

  return score + wallEquity + patternHeuristic + tempoBonus;
}

/**
 * Evaluates a 2-player game state from `perspectivePlayer`'s point of view.
 * Positive = good for perspectivePlayer, Negative = good for opponent.
 */
export function evaluateState(
  state: GameState,
  perspectivePlayer: number
): number {
  const opp = 1 - perspectivePlayer;

  if (state.phase === 'GAME_OVER') {
    const myScore = state.players[perspectivePlayer].score;
    const oppScore = state.players[opp].score;
    const diff = myScore - oppScore;

    if (diff !== 0) {
      return (diff > 0 ? 10000 : -10000) + diff * 10;
    }

    // Tie-breaker: completed horizontal rows
    const myRows = countCompletedRows(state.players[perspectivePlayer].wall);
    const oppRows = countCompletedRows(state.players[opp].wall);
    if (myRows !== oppRows) {
      return myRows > oppRows ? 10000 : -10000;
    }
    return 0;
  }

  const isDrafting = state.phase === 'DRAFTING';
  const myFirst = isDrafting
    ? state.players[perspectivePlayer].hasFirstPlayerToken
    : state.nextFirstPlayer === perspectivePlayer;
  const oppFirst = isDrafting
    ? state.players[opp].hasFirstPlayerToken
    : state.nextFirstPlayer === opp;

  const myVal = evaluatePlayer(state.players[perspectivePlayer], myFirst, isDrafting);
  const oppVal = evaluatePlayer(state.players[opp], oppFirst, isDrafting);

  return myVal - oppVal;
}