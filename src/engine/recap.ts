import {
  type FloorItem,
  type GameState,
  MAX_FLOOR_SLOTS,
  type Move,
  type TileColor,
  WALL_SIZE,
  setWallTile,
  wallColForColor,
} from './types';
import { cloneState } from './state';
import { calculateFloorPenalty, scoreWallPlacement } from './rules';

export interface WallPlacementRecap {
  row: number;
  col: number;
  color: TileColor;
  points: number;
}

export interface PlayerRoundRecap {
  playerIndex: number;
  scoreBefore: number;
  placements: WallPlacementRecap[];
  wallPoints: number;
  floorItems: FloorItem[];
  floorPenalty: number;
  scoreAfter: number;
  netDelta: number;
}

export interface RoundRecap {
  round: number;
  players: PlayerRoundRecap[];
}

/**
 * Computes the exact wall-tiling and floor-penalty breakdown for a round
 * given the state immediately before the final drafting move and that move.
 */
export function computeRoundRecap(
  stateBeforeFinalMove: GameState,
  finalMove: Move
): RoundRecap {
  const sim = cloneState(stateBeforeFinalMove);
  const active = sim.players[sim.currentPlayer];

  // Apply the final drafting move onto the cloned state (matching rules.ts)
  const takenCount =
    finalMove.source === -1
      ? sim.center[finalMove.color]
      : sim.factories[finalMove.source][finalMove.color];

  const pushFloor = (item: FloorItem, count = 1) => {
    for (let i = 0; i < count; i++) {
      if (active.floor.length < MAX_FLOOR_SLOTS) {
        active.floor.push(item);
      }
    }
  };

  if (finalMove.source === -1 && sim.centerHasFirstPlayerToken) {
    pushFloor('FIRST_PLAYER', 1);
  }

  if (finalMove.targetRow === -1) {
    pushFloor(finalMove.color, takenCount);
  } else {
    const line = active.patternLines[finalMove.targetRow];
    const capacity = finalMove.targetRow + 1;
    const spaceLeft = capacity - line.count;
    const placed = Math.min(takenCount, spaceLeft);
    const overflow = takenCount - placed;
    line.color = finalMove.color;
    line.count += placed;
    if (overflow > 0) {
      pushFloor(finalMove.color, overflow);
    }
  }

  // Simulate Phase II (Wall-tiling + floor penalties) for each player
  const players: PlayerRoundRecap[] = sim.players.map((player, playerIndex) => {
    const scoreBefore = player.score;
    let wall = player.wall;
    const placements: WallPlacementRecap[] = [];
    let wallPoints = 0;

    for (let row = 0; row < WALL_SIZE; row++) {
      const line = player.patternLines[row];
      const capacity = row + 1;
      if (line.color !== null && line.count === capacity) {
        const col = wallColForColor(row, line.color);
        wall = setWallTile(wall, row, col);
        const points = scoreWallPlacement(wall, row, col);
        wallPoints += points;
        placements.push({ row, col, color: line.color, points });
      }
    }

    const floorPenalty = calculateFloorPenalty(player.floor.length);
    const scoreAfter = Math.max(0, scoreBefore + wallPoints - floorPenalty);

    return {
      playerIndex,
      scoreBefore,
      placements,
      wallPoints,
      floorItems: [...player.floor],
      floorPenalty,
      scoreAfter,
      netDelta: scoreAfter - scoreBefore,
    };
  });

  return {
    round: stateBeforeFinalMove.round,
    players,
  };
}