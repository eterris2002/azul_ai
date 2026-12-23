import { describe, it, expect } from 'vitest';
import { TileColor } from '../engine/types';
import { createEmptyGameState } from '../engine/state';
import {
  applyMove,
  createGame,
  getGameResult,
  getLegalMoves,
  setFactoriesManually,
} from '../engine/rules';
import { analyzePosition, chooseMove, reviewSingleTurn } from './search';
import { computeZobristHash } from './zobrist';

describe('Azul Alpha-Beta AI', () => {
  it('chooses a clean pattern-line completion over floor dumping', () => {
    const empty = createEmptyGameState(2, 1);
    const state = setFactoriesManually(empty, [
      [3, 1, 0, 0, 0], // Factory 0: 3 Blue, 1 Yellow
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ]);

    const res = chooseMove(state, 'hard');
    // Taking 3 Blue onto row 2 (capacity 3) completes it cleanly with 0 overflow
    expect(res.bestMove).toEqual({
      source: 0,
      color: TileColor.Blue,
      targetRow: 2,
    });
  });

  it('returns top 3 ranked legal moves with PVs in advisor mode', () => {
    const state = createGame(2, 101);
    const analysis = analyzePosition(state, {
      maxDepth: 5,
      timeLimitMs: 250,
      topK: 3,
    });

    expect(analysis.topMoves).toHaveLength(3);
    expect(analysis.topMoves[0].score).toBeGreaterThanOrEqual(
      analysis.topMoves[1].score
    );
    expect(analysis.topMoves[1].score).toBeGreaterThanOrEqual(
      analysis.topMoves[2].score
    );
    expect(analysis.topMoves[0].pv.length).toBeGreaterThanOrEqual(1);

    const legal = getLegalMoves(state);
    for (const item of analysis.topMoves) {
      const isLegal = legal.some(
        (m) =>
          m.source === item.move.source &&
          m.color === item.move.color &&
          m.targetRow === item.move.targetRow
      );
      expect(isLegal).toBe(true);
    }
  });

  it('produces identical Zobrist hashes for transposed move orders and records TT hits', () => {
    const empty = createEmptyGameState(2, 1);
    const state = setFactoriesManually(empty, [
      [2, 2, 0, 0, 0],
      [0, 0, 2, 2, 0],
      [0, 0, 0, 0, 4],
      [4, 0, 0, 0, 0],
      [0, 4, 0, 0, 0],
    ]);

    // Line A: P0 Blue F0 -> Row 1, P1 Red F1 -> Row 1, P0 LightBlue F2 -> Row 3
    const a1 = applyMove(
      state,
      { source: 0, color: TileColor.Blue, targetRow: 1 },
      false
    );
    const a2 = applyMove(
      a1,
      { source: 1, color: TileColor.Red, targetRow: 1 },
      false
    );
    const a3 = applyMove(
      a2,
      { source: 2, color: TileColor.LightBlue, targetRow: 3 },
      false
    );

    // Line B (transposed): P0 LightBlue F2 -> Row 3, P1 Red F1 -> Row 1, P0 Blue F0 -> Row 1
    const b1 = applyMove(
      state,
      { source: 2, color: TileColor.LightBlue, targetRow: 3 },
      false
    );
    const b2 = applyMove(
      b1,
      { source: 1, color: TileColor.Red, targetRow: 1 },
      false
    );
    const b3 = applyMove(
      b2,
      { source: 0, color: TileColor.Blue, targetRow: 1 },
      false
    );

    expect(computeZobristHash(a3)).toBe(computeZobristHash(b3));

    const res = analyzePosition(state, {
      maxDepth: 6,
      timeLimitMs: 150,
      topK: 1,
    });
    expect(res.ttHits).toBeGreaterThan(0);
  });

  it('flags a floor dump as a worse move than a clean completion in post-game review', () => {
    const empty = createEmptyGameState(2, 1);
    const state = setFactoriesManually(empty, [
      [3, 1, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ]);

    const reviewed = reviewSingleTurn(
      {
        turnNumber: 1,
        round: 1,
        player: 0,
        stateBefore: state,
        move: { source: 0, color: TileColor.Blue, targetRow: -1 },
      },
      80
    );

    expect(reviewed.bestMove).toEqual({
      source: 0,
      color: TileColor.Blue,
      targetRow: 2,
    });
    expect(reviewed.evalLoss).toBeGreaterThan(2);
    expect(['Inaccuracy', 'Mistake', 'Blunder']).toContain(reviewed.grade);
  });

  it('Hard AI decisively outperforms Easy AI in head-to-head self-play', () => {
    const numGames = 6;
    let hardWins = 0;
    let easyWins = 0;
    let totalHardScore = 0;
    let totalEasyScore = 0;
    let totalNodes = 0;
    let totalTTHits = 0;
    let hardTurns = 0;

    for (let g = 0; g < numGames; g++) {
      const hardPlayer = g % 2;
      let state = createGame(2, 1000 + g, 0);

      while (state.phase !== 'GAME_OVER') {
        if (state.currentPlayer === hardPlayer) {
          const res = analyzePosition(state, {
            maxDepth: 6,
            timeLimitMs: 60,
            topK: 1,
          });
          totalNodes += res.nodesSearched;
          totalTTHits += res.ttHits;
          hardTurns++;
          state = applyMove(state, res.bestMove);
        } else {
          const res = chooseMove(state, 'easy');
          state = applyMove(state, res.bestMove);
        }
      }

      const result = getGameResult(state);
      totalHardScore += result.scores[hardPlayer];
      totalEasyScore += result.scores[1 - hardPlayer];

      if (result.winners.includes(hardPlayer) && result.winners.length === 1) {
        hardWins++;
      } else if (result.winners.length === 1) {
        easyWins++;
      }
    }

    console.log(
      `[Benchmark] Hard vs Easy (${numGames} games): Hard ${hardWins}W - ${easyWins}L | ` +
        `Avg Score: ${(totalHardScore / numGames).toFixed(1)} vs ${(totalEasyScore / numGames).toFixed(1)} | ` +
        `Avg Nodes/Turn: ${Math.round(totalNodes / hardTurns)} | ` +
        `Avg TT Hits/Turn: ${Math.round(totalTTHits / hardTurns)}`
    );

    expect(hardWins).toBeGreaterThan(easyWins);
  }, 15000);
});