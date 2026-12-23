import { type GameState, type Move } from '../engine/types';
import { applyMove, getLegalMoves } from '../engine/rules';
import { evaluateState } from './evaluate';

export type AIDifficulty = 'easy' | 'medium' | 'hard' | 'advisor';

export interface SearchOptions {
  maxDepth: number;
  timeLimitMs: number;
  topK?: number;
  /** Random jitter added to root scores (used for Easy difficulty) */
  noise?: number;
}

export interface ScoredMove {
  move: Move;
  score: number;
  pv: Move[];
}

export interface SearchResult {
  bestMove: Move;
  topMoves: ScoredMove[];
  depthReached: number;
  nodesSearched: number;
  elapsedMs: number;
}

export const DIFFICULTY_PRESETS: Record<AIDifficulty, SearchOptions> = {
  easy: { maxDepth: 1, timeLimitMs: 30, topK: 1, noise: 3.0 },
  medium: { maxDepth: 4, timeLimitMs: 120, topK: 1, noise: 0 },
  hard: { maxDepth: 12, timeLimitMs: 500, topK: 1, noise: 0 },
  advisor: { maxDepth: 14, timeLimitMs: 900, topK: 3, noise: 0 },
};

const INF = 1_000_000;

interface SearchContext {
  deadline: number;
  nodes: number;
  timedOut: boolean;
}

/** Fast heuristic move ordering to maximize alpha-beta cutoffs */
function scoreMoveForOrdering(state: GameState, move: Move): number {
  const player = state.players[state.currentPlayer];
  const counts = move.source === -1 ? state.center : state.factories[move.source];
  const taken = counts[move.color];

  // Dumping straight to floor is almost always the worst option -> search last
  if (move.targetRow === -1) {
    return -100 - taken * 10;
  }

  const line = player.patternLines[move.targetRow];
  const capacity = move.targetRow + 1;
  const spaceLeft = capacity - line.count;
  const overflow = Math.max(0, taken - spaceLeft);
  const completesLine = taken >= spaceLeft;

  let priority = 0;
  if (completesLine) priority += 50 + (5 - move.targetRow) * 4;
  priority += Math.min(taken, spaceLeft) * 8;
  priority -= overflow * 18;

  if (move.source === -1 && state.centerHasFirstPlayerToken) {
    priority -= 6;
  }
  return priority;
}

function orderMoves(state: GameState, moves: Move[], pvMove?: Move): Move[] {
  const scored = moves.map((move) => {
    let score = scoreMoveForOrdering(state, move);
    if (
      pvMove &&
      move.source === pvMove.source &&
      move.color === pvMove.color &&
      move.targetRow === pvMove.targetRow
    ) {
      score += 10_000;
    }
    return { move, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.move);
}

interface NegamaxNode {
  score: number;
  pv: Move[];
}

function negamax(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  playerToMove: number,
  ctx: SearchContext
): NegamaxNode {
  ctx.nodes++;

  // Check time budget periodically to avoid Date.now() overhead on every node
  if ((ctx.nodes & 511) === 0 && performance.now() >= ctx.deadline) {
    ctx.timedOut = true;
    return { score: evaluateState(state, playerToMove), pv: [] };
  }

  if (depth === 0 || state.phase !== 'DRAFTING') {
    return { score: evaluateState(state, playerToMove), pv: [] };
  }

  const moves = orderMoves(state, getLegalMoves(state));
  if (moves.length === 0) {
    return { score: evaluateState(state, playerToMove), pv: [] };
  }

  let bestScore = -INF;
  let bestPv: Move[] = [];
  let localAlpha = alpha;

  for (const move of moves) {
    // autoRefill = false pauses at AWAITING_REFILL so search stops cleanly at round end
    const child = applyMove(state, move, false);
    const res = negamax(
      child,
      depth - 1,
      -beta,
      -localAlpha,
      1 - playerToMove,
      ctx
    );

    if (ctx.timedOut) {
      return { score: bestScore === -INF ? 0 : bestScore, pv: bestPv };
    }

    const score = -res.score;
    if (score > bestScore) {
      bestScore = score;
      bestPv = [move, ...res.pv];
    }
    if (score > localAlpha) {
      localAlpha = score;
    }
    if (localAlpha >= beta) {
      break;
    }
  }

  return { score: bestScore, pv: bestPv };
}

/**
 * Runs Iterative Deepening Alpha-Beta search and returns the top K ranked moves
 * with their predicted Principal Variations.
 */
export function analyzePosition(
  state: GameState,
  options: SearchOptions = DIFFICULTY_PRESETS.hard
): SearchResult {
  const startTime = performance.now();
  const legalMoves = getLegalMoves(state);

  if (legalMoves.length === 0) {
    throw new Error('No legal moves available in current state.');
  }

  const topK = Math.min(options.topK ?? 1, legalMoves.length);
  const rootPlayer = state.currentPlayer;
  const ctx: SearchContext = {
    deadline: startTime + options.timeLimitMs,
    nodes: 0,
    timedOut: false,
  };

  let bestIterationMoves: ScoredMove[] = [];
  let depthReached = 0;

  for (let depth = 1; depth <= options.maxDepth; depth++) {
    const orderedRoot = orderMoves(
      state,
      legalMoves,
      bestIterationMoves[0]?.move
    );

    const currentTop: ScoredMove[] = [];
    let completedFullDepth = true;

    for (const move of orderedRoot) {
      // Root cutoff is the K-th best score so all top-K moves get exact scores
      const rootAlpha =
        currentTop.length < topK ? -INF : currentTop[topK - 1].score;

      const child = applyMove(state, move, false);
      const res = negamax(
        child,
        depth - 1,
        -INF,
        -rootAlpha,
        1 - rootPlayer,
        ctx
      );

      if (ctx.timedOut) {
        completedFullDepth = false;
        break;
      }

      const score = -res.score;
      if (currentTop.length < topK || score > rootAlpha) {
        currentTop.push({ move, score, pv: [move, ...res.pv] });
        currentTop.sort((a, b) => b.score - a.score);
        if (currentTop.length > topK) {
          currentTop.length = topK;
        }
      }
    }

    if (completedFullDepth && currentTop.length > 0) {
      bestIterationMoves = currentTop;
      depthReached = depth;

      // Early exit if a forced game-over win was found
      if (bestIterationMoves[0].score >= 9000) {
        break;
      }
    } else if (bestIterationMoves.length === 0 && currentTop.length > 0) {
      // Fallback if depth 1 somehow timed out
      bestIterationMoves = currentTop;
      depthReached = depth;
      break;
    } else {
      break;
    }

    if (performance.now() >= ctx.deadline) {
      break;
    }
  }

  // Optional jitter for Easy AI so it feels human and varied
  if (options.noise && options.noise > 0 && bestIterationMoves.length === 1) {
    const noisyScores = legalMoves.map((move) => {
      const child = applyMove(state, move, false);
      const base = evaluateState(child, rootPlayer);
      const jitter = (Math.random() * 2 - 1) * options.noise!;
      return { move, score: base + jitter, pv: [move] };
    });
    noisyScores.sort((a, b) => b.score - a.score);
    bestIterationMoves = noisyScores.slice(0, topK);
  }

  return {
    bestMove: bestIterationMoves[0].move,
    topMoves: bestIterationMoves,
    depthReached,
    nodesSearched: ctx.nodes,
    elapsedMs: Math.round(performance.now() - startTime),
  };
}

/** Convenience wrapper for picking a single move at a preset difficulty */
export function chooseMove(
  state: GameState,
  difficulty: AIDifficulty = 'hard'
): SearchResult {
  return analyzePosition(state, DIFFICULTY_PRESETS[difficulty]);
}