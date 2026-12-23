/// <reference lib="webworker" />

import type { GameState } from '../engine/types';
import {
  analyzePosition,
  buildReviewSummary,
  DIFFICULTY_PRESETS,
  reviewSingleTurn,
  type AIDifficulty,
  type GameReviewSummary,
  type RecordedTurn,
  type ReviewedMove,
  type SearchOptions,
  type SearchResult,
} from './search';

export type WorkerRequest =
  | {
      type: 'search';
      id: number;
      state: GameState;
      difficulty?: AIDifficulty;
      options?: SearchOptions;
    }
  | {
      type: 'review';
      id: number;
      turns: RecordedTurn[];
    };

export type WorkerResponse =
  | {
      type: 'search';
      id: number;
      result?: SearchResult;
      error?: string;
    }
  | {
      type: 'review-progress';
      id: number;
      done: number;
      total: number;
    }
  | {
      type: 'review';
      id: number;
      summary?: GameReviewSummary;
      error?: string;
    };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'search') {
    try {
      const searchOptions =
        msg.options ?? DIFFICULTY_PRESETS[msg.difficulty ?? 'hard'];
      const result = analyzePosition(msg.state, searchOptions);
      self.postMessage({ type: 'search', id: msg.id, result } satisfies WorkerResponse);
    } catch (err) {
      self.postMessage({
        type: 'search',
        id: msg.id,
        error: err instanceof Error ? err.message : 'Unknown worker error',
      } satisfies WorkerResponse);
    }
    return;
  }

  if (msg.type === 'review') {
    try {
      const reviewed: ReviewedMove[] = [];
      const total = msg.turns.length;

      for (let i = 0; i < total; i++) {
        reviewed.push(reviewSingleTurn(msg.turns[i], 90));
        self.postMessage({
          type: 'review-progress',
          id: msg.id,
          done: i + 1,
          total,
        } satisfies WorkerResponse);
      }

      const summary = buildReviewSummary(reviewed);
      self.postMessage({
        type: 'review',
        id: msg.id,
        summary,
      } satisfies WorkerResponse);
    } catch (err) {
      self.postMessage({
        type: 'review',
        id: msg.id,
        error: err instanceof Error ? err.message : 'Review error',
      } satisfies WorkerResponse);
    }
  }
};