import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../engine/types';
import type { AIDifficulty, SearchOptions, SearchResult } from './search';
import type { WorkerRequest, WorkerResponse } from './ai.worker';

export function useAIWorker() {
  const workerRef = useRef<Worker | null>(null);
  const activeIdRef = useRef(0);
  const pendingRef = useRef<{
    id: number;
    resolve: (res: SearchResult) => void;
    reject: (err: Error) => void;
  } | null>(null);

  const [isThinking, setIsThinking] = useState(false);

  useEffect(() => {
    const worker = new Worker(new URL('./ai.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const { id, result, error } = event.data;
      const pending = pendingRef.current;
      if (!pending || pending.id !== id) return;

      pendingRef.current = null;
      setIsThinking(false);

      if (error) {
        pending.reject(new Error(error));
      } else if (result) {
        pending.resolve(result);
      }
    };

    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = null;
      pendingRef.current = null;
    };
  }, []);

  const cancelSearch = useCallback(() => {
    activeIdRef.current += 1;
    pendingRef.current = null;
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
        pendingRef.current = { id, resolve, reject };
        setIsThinking(true);

        const req: WorkerRequest = { id, state, difficulty, options };
        workerRef.current.postMessage(req);
      });
    },
    []
  );

  return { runSearch, cancelSearch, isThinking };
}