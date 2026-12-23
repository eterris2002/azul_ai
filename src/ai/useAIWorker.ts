import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../engine/types';
import type {
  AIDifficulty,
  GameReviewSummary,
  RecordedTurn,
  SearchOptions,
  SearchResult,
} from './search';
import type { WorkerRequest, WorkerResponse } from './ai.worker';

export function useAIWorker() {
  const workerRef = useRef<Worker | null>(null);
  const activeIdRef = useRef(0);
  const pendingSearchRef = useRef<{
    id: number;
    resolve: (res: SearchResult) => void;
    reject: (err: Error) => void;
  } | null>(null);

  const pendingReviewRef = useRef<{
    id: number;
    resolve: (summary: GameReviewSummary) => void;
    reject: (err: Error) => void;
    onProgress?: (done: number, total: number) => void;
  } | null>(null);

  const [isThinking, setIsThinking] = useState(false);

  useEffect(() => {
    const worker = new Worker(new URL('./ai.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;

      if (msg.type === 'search') {
        const pending = pendingSearchRef.current;
        if (!pending || pending.id !== msg.id) return;
        pendingSearchRef.current = null;
        setIsThinking(false);

        if (msg.error) pending.reject(new Error(msg.error));
        else if (msg.result) pending.resolve(msg.result);
        return;
      }

      if (msg.type === 'review-progress') {
        const pending = pendingReviewRef.current;
        if (pending && pending.id === msg.id) {
          pending.onProgress?.(msg.done, msg.total);
        }
        return;
      }

      if (msg.type === 'review') {
        const pending = pendingReviewRef.current;
        if (!pending || pending.id !== msg.id) return;
        pendingReviewRef.current = null;
        setIsThinking(false);

        if (msg.error) pending.reject(new Error(msg.error));
        else if (msg.summary) pending.resolve(msg.summary);
      }
    };

    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = null;
      pendingSearchRef.current = null;
      pendingReviewRef.current = null;
    };
  }, []);

  const cancelSearch = useCallback(() => {
    activeIdRef.current += 1;
    pendingSearchRef.current = null;
    pendingReviewRef.current = null;
    setIsThinking(false);
  }, []);

  const runSearch = useCallback(
    (
      state: GameState,
      difficulty?: AIDifficulty,
      options?: SearchOptions
    ): Promise<SearchResult> => {
      return new Promise((resolve, reject) => {
        if (!workerRef.current) {
          reject(new Error('AI Worker not initialized'));
          return;
        }
        const id = ++activeIdRef.current;
        pendingSearchRef.current = { id, resolve, reject };
        setIsThinking(true);

        const req: WorkerRequest = {
          type: 'search',
          id,
          state,
          difficulty,
          options,
        };
        workerRef.current.postMessage(req);
      });
    },
    []
  );

  const runReview = useCallback(
    (
      turns: RecordedTurn[],
      onProgress?: (done: number, total: number) => void
    ): Promise<GameReviewSummary> => {
      return new Promise((resolve, reject) => {
        if (!workerRef.current) {
          reject(new Error('AI Worker not initialized'));
          return;
        }
        const id = ++activeIdRef.current;
        pendingReviewRef.current = { id, resolve, reject, onProgress };
        setIsThinking(true);

        const req: WorkerRequest = {
          type: 'review',
          id,
          turns,
        };
        workerRef.current.postMessage(req);
      });
    },
    []
  );

  return { runSearch, runReview, cancelSearch, isThinking };
}