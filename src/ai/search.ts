import { type GameState, type Move } from '../engine/types';
import { applyMove, getLegalMoves } from '../engine/rules';
import { evaluateState } from './evaluate';
import { computeZobristHash } from './zobrist';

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
  ttHits: number;
  elapsedMs: number;
}

export type MoveGrade = 'Best' | 'Good' | 'Inaccuracy' | 'Mistake' | 'Blunder';

export interface RecordedTurn {
  turnNumber: number;
  round: number;
  player: number;
  stateBefore: GameState;
  move: Move;
}

export interface ReviewedMove {
  turnNumber: number;
  round: number;
  stateBefore: GameState;
  playedMove: Move;
  bestMove: Move;
  playedScore: number;
  bestScore: number;
  evalLoss: number;
  grade: MoveGrade;
}

export interface GameReviewSummary {
  moves: ReviewedMove[];
  averageLoss: number;
  counts: Record<MoveGrade, number>;
  topBlunders: ReviewedMove[];
}

export const DIFFICULTY_PRESETS: Record<AIDifficulty, SearchOptions> = {
  easy: { maxDepth: 1, timeLimitMs: 30, topK: 1, noise: 3.0 },
  medium: { maxDepth: 4, timeLimitMs: 120, topK: 1, noise: 0 },
  hard: { maxDepth: 12, timeLimitMs: 500, topK: 1, noise: 0 },
  advisor: { maxDepth: 14, timeLimitMs: 900, topK: 3, noise: 0 },
};

const INF = 1_000_000;
const MAX_TT_ENTRIES = 120_000;

const TTFlag = {
  EXACT: 0,
  LOWER: 1,
  UPPER: 2,
} as const;

type TTFlag = (typeof TTFlag)[keyof typeof TTFlag];

interface TTEntry {
  depth: number;
  score: number;
  flag: TTFlag;
  bestMove?: Move;
}

interface SearchContext {
  deadline: number;
  nodes: number;
  ttHits: number;
  timedOut: boolean;
  tt: Map<number, TTEntry>;
}

export function movesEqual(a?: Move, b?: Move): boolean {
  if (!a || !b) return false;
  return (
    a.source === b.source &&
    a.color === b.color &&
    a.targetRow === b.targetRow
  );
}

/** Fast heuristic move ordering to maximize alpha-beta cutoffs */
function scoreMoveForOrdering(state: GameState, move: Move): number {
  const player = state.players[state.currentPlayer];
  const counts = move.source === -1 ? state.center : state.factories[move.source];
  const taken = counts[move.color];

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

function orderMoves(state: GameState, moves: Move[], preferredMove?: Move): Move[] {
  const scored = moves.map((move) => {
    let score = scoreMoveForOrdering(state, move);
    if (movesEqual(move, preferredMove)) {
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

  if ((ctx.nodes & 511) === 0 && performance.now() >= ctx.deadline) {
    ctx.timedOut = true;
    return { score: evaluateState(state, playerToMove), pv: [] };
  }

  if (depth === 0 || state.phase !== 'DRAFTING') {
    return { score: evaluateState(state, playerToMove), pv: [] };
  }

  const origAlpha = alpha;
  let localAlpha = alpha;
  let localBeta = beta;

  const hash = computeZobristHash(state);
  const ttEntry = ctx.tt.get(hash);

  if (ttEntry && ttEntry.depth >= depth) {
    if (ttEntry.flag === TTFlag.EXACT) {
      ctx.ttHits++;
      return {
        score: ttEntry.score,
        pv: ttEntry.bestMove ? [ttEntry.bestMove] : [],
      };
    } else if (ttEntry.flag === TTFlag.LOWER) {
      if (ttEntry.score > localAlpha) localAlpha = ttEntry.score;
    } else if (ttEntry.flag === TTFlag.UPPER) {
      if (ttEntry.score < localBeta) localBeta = ttEntry.score;
    }

    if (localAlpha >= localBeta) {
      ctx.ttHits++;
      return {
        score: ttEntry.score,
        pv: ttEntry.bestMove ? [ttEntry.bestMove] : [],
      };
    }
  }

  const moves = orderMoves(state, getLegalMoves(state), ttEntry?.bestMove);
  if (moves.length === 0) {
    return { score: evaluateState(state, playerToMove), pv: [] };
  }

  let bestScore = -INF;
  let bestPv: Move[] = [];
  let bestMove: Move | undefined;

  for (const move of moves) {
    const child = applyMove(state, move, false);
    const res = negamax(
      child,
      depth - 1,
      -localBeta,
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
      bestMove = move;
      bestPv = [move, ...res.pv];
    }
    if (score > localAlpha) {
      localAlpha = score;
    }
    if (localAlpha >= localBeta) {
      break;
    }
  }

  // Store completed node in Transposition Table
  if (!ctx.timedOut) {
    let flag: TTFlag = TTFlag.EXACT;
    if (bestScore <= origAlpha) {
      flag = TTFlag.UPPER;
    } else if (bestScore >= beta) {
      flag = TTFlag.LOWER;
    }

    if (ctx.tt.size >= MAX_TT_ENTRIES && !ctx.tt.has(hash)) {
      ctx.tt.clear();
    }
    ctx.tt.set(hash, { depth, score: bestScore, flag, bestMove });
  }

  return { score: bestScore, pv: bestPv };
}

/**
 * Runs Iterative Deepening Alpha-Beta search with Zobrist Transposition Table
 * and returns the top K ranked moves with their Principal Variations.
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
    ttHits: 0,
    timedOut: false,
    tt: new Map<number, TTEntry>(),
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

      if (bestIterationMoves[0].score >= 9000) {
        break;
      }
    } else if (bestIterationMoves.length === 0 && currentTop.length > 0) {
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

  // Optional jitter for Easy AI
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
    ttHits: ctx.ttHits,
    elapsedMs: Math.round(performance.now() - startTime),
  };
}

export function chooseMove(
  state: GameState,
  difficulty: AIDifficulty = 'hard'
): SearchResult {
  return analyzePosition(state, DIFFICULTY_PRESETS[difficulty]);
}

function clampEvalForLoss(score: number): number {
  if (score >= 9000) return 30;
  if (score <= -9000) return -30;
  return Math.max(-30, Math.min(30, score));
}

export function classifyEvalLoss(loss: number): MoveGrade {
  if (loss < 0.6) return 'Best';
  if (loss < 2.2) return 'Good';
  if (loss < 4.5) return 'Inaccuracy';
  if (loss < 8.0) return 'Mistake';
  return 'Blunder';
}

/** Evaluates a single human move against the AI's optimal move */
export function reviewSingleTurn(
  turn: RecordedTurn,
  timeLimitMs = 90
): ReviewedMove {
  const bestRes = analyzePosition(turn.stateBefore, {
    maxDepth: 10,
    timeLimitMs,
    topK: 1,
  });

  const bestMove = bestRes.bestMove;
  const bestScore = bestRes.topMoves[0].score;
  let playedScore = bestScore;

  if (!movesEqual(turn.move, bestMove)) {
    const afterPlayed = applyMove(turn.stateBefore, turn.move, false);
    if (afterPlayed.phase !== 'DRAFTING') {
      playedScore = evaluateState(afterPlayed, turn.player);
    } else {
      const replyDepth = Math.max(1, bestRes.depthReached - 1);
      const oppRes = analyzePosition(afterPlayed, {
        maxDepth: replyDepth,
        timeLimitMs: Math.max(40, Math.round(timeLimitMs * 0.65)),
        topK: 1,
      });
      playedScore = -oppRes.topMoves[0].score;
    }
  }

  const evalLoss = Math.max(
    0,
    clampEvalForLoss(bestScore) - clampEvalForLoss(playedScore)
  );

  return {
    turnNumber: turn.turnNumber,
    round: turn.round,
    stateBefore: turn.stateBefore,
    playedMove: turn.move,
    bestMove,
    playedScore,
    bestScore,
    evalLoss,
    grade: classifyEvalLoss(evalLoss),
  };
}

export function buildReviewSummary(moves: ReviewedMove[]): GameReviewSummary {
  const counts: Record<MoveGrade, number> = {
    Best: 0,
    Good: 0,
    Inaccuracy: 0,
    Mistake: 0,
    Blunder: 0,
  };

  let totalLoss = 0;
  for (const m of moves) {
    counts[m.grade] += 1;
    totalLoss += m.evalLoss;
  }

  const averageLoss = moves.length > 0 ? totalLoss / moves.length : 0;
  const topBlunders = [...moves]
    .filter((m) => m.evalLoss >= 2.2)
    .sort((a, b) => b.evalLoss - a.evalLoss)
    .slice(0, 3);

  return { moves, averageLoss, counts, topBlunders };
}