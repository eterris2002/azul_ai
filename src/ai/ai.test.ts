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
import { analyzePosition, chooseMove } from './search';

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

  it('Hard AI decisively outperforms Easy AI in head-to-head self-play', () => {
    const numGames = 6;
    let hardWins = 0;
    let easyWins = 0;
    let totalHardScore = 0;
    let totalEasyScore = 0;
    let totalNodes = 0;
    let hardTurns = 0;

    for (let g = 0; g < numGames; g++) {
      // Alternate who goes first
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
        `Avg Nodes/Turn: ${Math.round(totalNodes / hardTurns)}`
    );

    expect(hardWins).toBeGreaterThan(easyWins);
  }, 15000);
});