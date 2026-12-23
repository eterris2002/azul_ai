import type { GameState } from '../engine/types';
import {
  analyzePosition,
  DIFFICULTY_PRESETS,
  type AIDifficulty,
  type SearchOptions,
  type SearchResult,
} from './search';

export interface WorkerRequest {
  id: number;
  state: GameState;
  difficulty?: AIDifficulty;
  options?: SearchOptions;
}

export interface WorkerResponse {
  id: number;
  result?: SearchResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, state, difficulty, options } = event.data;
  try {
    const searchOptions =
      options ?? DIFFICULTY_PRESETS[difficulty ?? 'hard'];
    const result = analyzePosition(state, searchOptions);
    const response: WorkerResponse = { id, result };
    self.postMessage(response);
  } catch (err) {
    const response: WorkerResponse = {
      id,
      error: err instanceof Error ? err.message : 'Unknown worker error',
    };
    self.postMessage(response);
  }
};