import { describe, it, expect } from 'vitest';
import {
  TileColor,
  TILES_PER_COLOR,
  setWallTile,
  wallColForColor,
  wallColorAt,
} from './types';
import { countAllTilesByColor, createEmptyGameState, totalInCounts } from './state';
import {
  applyMove,
  calculateEndGameBonus,
  calculateFloorPenalty,
  createGame,
  getGameResult,
  getLegalMoves,
  refillFactories,
  resolveRound,
  scoreWallPlacement,
  setFactoriesManually,
} from './rules';

describe('Azul Rules Engine', () => {
  it('initializes a 2-player game with 5 factories of 4 tiles and 100 total tiles', () => {
    const state = createGame(2, 42);
    expect(state.factories).toHaveLength(5);
    expect(state.phase).toBe('DRAFTING');
    expect(state.centerHasFirstPlayerToken).toBe(true);

    for (const f of state.factories) {
      expect(totalInCounts(f)).toBe(4);
    }
    expect(totalInCounts(state.bag)).toBe(80);
    expect(countAllTilesByColor(state)).toEqual([20, 20, 20, 20, 20]);
  });

  it('maps the standard colored wall diagonals accurately', () => {
    // Row 0: Blue, Yellow, Red, Black, LightBlue
    expect(wallColorAt(0, 0)).toBe(TileColor.Blue);
    expect(wallColorAt(0, 4)).toBe(TileColor.LightBlue);
    // Row 1: LightBlue, Blue, Yellow, Red, Black
    expect(wallColorAt(1, 0)).toBe(TileColor.LightBlue);
    expect(wallColForColor(1, TileColor.Blue)).toBe(1);
    // Row 4: Yellow, Red, Black, LightBlue, Blue
    expect(wallColorAt(4, 0)).toBe(TileColor.Yellow);
    expect(wallColForColor(4, TileColor.Blue)).toBe(4);
  });

  it('sweeps leftover factory tiles to center and assigns first-player token on first center draft', () => {
    const empty = createEmptyGameState(2, 1);
    const state = setFactoriesManually(empty, [
      [2, 1, 1, 0, 0], // Factory 0: 2 Blue, 1 Yellow, 1 Red
      [0, 0, 0, 4, 0],
      [0, 0, 0, 0, 4],
      [4, 0, 0, 0, 0],
      [0, 4, 0, 0, 0],
    ]);

    // P0 takes 2 Blue from Factory 0 onto row 0 (capacity 1 -> 1 overflow to floor)
    const s1 = applyMove(state, {
      source: 0,
      color: TileColor.Blue,
      targetRow: 0,
    });
    expect(s1.players[0].patternLines[0]).toEqual({
      color: TileColor.Blue,
      count: 1,
    });
    expect(s1.players[0].floor).toEqual([TileColor.Blue]);
    expect(s1.center).toEqual([0, 1, 1, 0, 0]);
    expect(s1.currentPlayer).toBe(1);

    // P1 takes 1 Yellow from center -> gets First Player marker on floor
    const s2 = applyMove(s1, {
      source: -1,
      color: TileColor.Yellow,
      targetRow: 0,
    });
    expect(s2.centerHasFirstPlayerToken).toBe(false);
    expect(s2.players[1].hasFirstPlayerToken).toBe(true);
    expect(s2.players[1].floor).toEqual(['FIRST_PLAYER']);
    expect(countAllTilesByColor(s2)).toEqual([20, 20, 20, 20, 20]);
  });

  it('scores wall placements accurately for isolated, linear, and cross-connected tiles', () => {
    let wall = 0;
    // Isolated tile at (1, 1) -> 1 pt
    wall = setWallTile(wall, 1, 1);
    expect(scoreWallPlacement(wall, 1, 1)).toBe(1);

    // Horizontal neighbor at (1, 2) -> 2 pts
    wall = setWallTile(wall, 1, 2);
    expect(scoreWallPlacement(wall, 1, 2)).toBe(2);

    // Vertical neighbor at (0, 1) -> 2 pts
    wall = setWallTile(wall, 0, 1);
    expect(scoreWallPlacement(wall, 0, 1)).toBe(2);

    // Cross placement at (0, 2): connects with (0,1) horizontally (2) AND (1,2) vertically (2) -> 4 pts
    wall = setWallTile(wall, 0, 2);
    expect(scoreWallPlacement(wall, 0, 2)).toBe(4);
  });

  it('caps floor penalties at -14, clamps score at 0, and discards floor overflow to lid', () => {
    expect(calculateFloorPenalty(0)).toBe(0);
    expect(calculateFloorPenalty(1)).toBe(1);
    expect(calculateFloorPenalty(2)).toBe(2);
    expect(calculateFloorPenalty(5)).toBe(8);
    expect(calculateFloorPenalty(7)).toBe(14);
    expect(calculateFloorPenalty(9)).toBe(14);

    const state = createEmptyGameState(2, 1);
    state.players[0].score = 3;
    state.players[0].floor = [
      TileColor.Red,
      TileColor.Red,
      TileColor.Red,
      TileColor.Red,
    ]; // -6 penalty -> clamped to 0
    state.bag[TileColor.Red] -= 4;

    const after = resolveRound(state, false);
    expect(after.players[0].score).toBe(0);
    expect(after.lid[TileColor.Red]).toBe(4);
    expect(countAllTilesByColor(after)).toEqual([20, 20, 20, 20, 20]);
  });

  it('computes end-game bonuses (+2 row, +7 col, +10 color set) and tie-breakers', () => {
    // Complete Row 0 (5 tiles) -> +2
    let wall = 0;
    for (let c = 0; c < 5; c++) wall = setWallTile(wall, 0, c);
    expect(calculateEndGameBonus(wall)).toBe(2);

    // Also complete Col 0 -> +2 + 7 = 9
    for (let r = 0; r < 5; r++) wall = setWallTile(wall, r, 0);
    expect(calculateEndGameBonus(wall)).toBe(9);

    // Also complete all 5 Blue tiles (main diagonal r === c) -> +2 + 7 + 10 = 19
    for (let r = 0; r < 5; r++) wall = setWallTile(wall, r, wallColForColor(r, TileColor.Blue));
    expect(calculateEndGameBonus(wall)).toBe(19);

    // Tie-breaker test: equal score, P1 has more completed rows
    const state = createEmptyGameState(2, 1);
    state.players[0].score = 50;
    state.players[1].score = 50;
    for (let c = 0; c < 5; c++) {
      state.players[0].wall = setWallTile(state.players[0].wall, 0, c);
      state.players[1].wall = setWallTile(state.players[1].wall, 0, c);
      state.players[1].wall = setWallTile(state.players[1].wall, 1, c);
    }
    const res = getGameResult(state);
    expect(res.winners).toEqual([1]);
  });

  it('refills bag from lid when empty and handles total tile exhaustion gracefully', () => {
    const state = createEmptyGameState(2, 7);
    state.bag = [2, 0, 0, 0, 0];
    state.lid = [0, 3, 0, 0, 0];
    // Only 5 tiles available in bag + lid total -> Factory 0 gets 4, Factory 1 gets 1, rest 0
    const next = refillFactories(state);
    expect(totalInCounts(next.factories[0])).toBe(4);
    expect(totalInCounts(next.factories[1])).toBe(1);
    expect(totalInCounts(next.factories[2])).toBe(0);
    expect(totalInCounts(next.bag)).toBe(0);
    expect(totalInCounts(next.lid)).toBe(0);
  });

  it('plays 20 complete random games while strictly conserving all 100 tiles on every turn', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let state = createGame(2, seed);
      let safetyTurns = 0;

      while (state.phase !== 'GAME_OVER' && safetyTurns < 500) {
        const moves = getLegalMoves(state);
        expect(moves.length).toBeGreaterThan(0);

        const move = moves[(seed * 31 + safetyTurns * 17) % moves.length];
        state = applyMove(state, move);

        // Every single tile must always be accounted for
        expect(countAllTilesByColor(state)).toEqual([
          TILES_PER_COLOR,
          TILES_PER_COLOR,
          TILES_PER_COLOR,
          TILES_PER_COLOR,
          TILES_PER_COLOR,
        ]);
        safetyTurns++;
      }

      expect(state.phase).toBe('GAME_OVER');
      const result = getGameResult(state);
      expect(result.winners.length).toBeGreaterThanOrEqual(1);
    }
  });
});