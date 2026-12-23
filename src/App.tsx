import { useEffect, useMemo, useState } from 'react';
import {
  COLOR_NAMES,
  type GameState,
  NUM_COLORS,
  type TileColor,
} from './engine/types';
import { totalInCounts } from './engine/state';
import {
  applyMove,
  calculateEndGameBonus,
  createGame,
  getGameResult,
  getLegalMoves,
} from './engine/rules';
import type { AIDifficulty, SearchResult } from './ai/search';
import { useAIWorker } from './ai/useAIWorker';
import { Market, type SelectedSource } from './components/Market';
import { PlayerBoard } from './components/PlayerBoard';
import { TILE_VISUALS } from './components/tileStyles';
import './App.css';

type PlayDifficulty = Exclude<AIDifficulty, 'advisor'>;

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000) + 1;
}

export default function App() {
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium');
  const [humanPlayer, setHumanPlayer] = useState<0 | 1>(0);
  const [history, setHistory] = useState<GameState[]>(() => [
    createGame(2, randomSeed(), 0),
  ]);
  const [selected, setSelected] = useState<SelectedSource | null>(null);
  const [lastAIStats, setLastAIStats] = useState<SearchResult | null>(null);
  const [statusLog, setStatusLog] = useState<string>(
    'Select a tile color from a factory or the center pool.'
  );

  const { runSearch, cancelSearch, isThinking } = useAIWorker();

  const state = history[history.length - 1];
  const aiPlayer = 1 - humanPlayer;
  const isHumanTurn =
    state.phase === 'DRAFTING' && state.currentPlayer === humanPlayer;

  const legalMoves = useMemo(() => getLegalMoves(state), [state]);

  const legalTargetRows = useMemo(() => {
    const rows = new Set<number>();
    if (!selected || !isHumanTurn) return rows;
    for (const m of legalMoves) {
      if (m.source === selected.source && m.color === selected.color) {
        rows.add(m.targetRow);
      }
    }
    return rows;
  }, [legalMoves, selected, isHumanTurn]);

  // Trigger AI move automatically in the Web Worker when it's the AI's turn
  useEffect(() => {
    if (state.phase !== 'DRAFTING' || state.currentPlayer !== aiPlayer) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      runSearch(state, difficulty)
        .then((res) => {
          if (cancelled) return;
          setLastAIStats(res);
          const { source, color, targetRow } = res.bestMove;
          const srcLabel = source === -1 ? 'Center' : `Factory ${source + 1}`;
          const dstLabel =
            targetRow === -1 ? 'Floor' : `Row ${targetRow + 1}`;
          setStatusLog(
            `AI (${difficulty}) took ${COLOR_NAMES[color]} from ${srcLabel} → ${dstLabel}`
          );
          setHistory((prev) => [...prev, applyMove(state, res.bestMove)]);
        })
        .catch(() => {
          // Ignore cancelled searches
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelSearch();
    };
  }, [state, aiPlayer, difficulty, runSearch, cancelSearch]);

  const startNewGame = (newHumanPlayer: 0 | 1 = humanPlayer) => {
    cancelSearch();
    setHumanPlayer(newHumanPlayer);
    setSelected(null);
    setLastAIStats(null);
    setHistory([createGame(2, randomSeed(), 0)]);
    setStatusLog(
      newHumanPlayer === 0
        ? 'Your turn — pick a color from any factory.'
        : 'AI goes first...'
    );
  };

  const handleSelectSource = (source: number, color: TileColor) => {
    if (!isHumanTurn) return;
    if (selected?.source === source && selected?.color === color) {
      setSelected(null);
    } else {
      setSelected({ source, color });
    }
  };

  const handleSelectTarget = (targetRow: number) => {
    if (!selected || !isHumanTurn || !legalTargetRows.has(targetRow)) return;

    const move = {
      source: selected.source,
      color: selected.color,
      targetRow,
    };
    const nextState = applyMove(state, move);
    setHistory((prev) => [...prev, nextState]);
    setSelected(null);

    const srcLabel =
      move.source === -1 ? 'Center' : `Factory ${move.source + 1}`;
    const dstLabel = targetRow === -1 ? 'Floor' : `Row ${targetRow + 1}`;
    setStatusLog(
      `You took ${COLOR_NAMES[move.color]} from ${srcLabel} → ${dstLabel}`
    );
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    cancelSearch();
    setSelected(null);
    // Step back to the most recent state where it was the human's turn
    let idx = history.length - 2;
    while (idx > 0 && history[idx].currentPlayer !== humanPlayer) {
      idx--;
    }
    setHistory(history.slice(0, idx + 1));
    setStatusLog('Undid last turn.');
  };

  const gameResult =
    state.phase === 'GAME_OVER' ? getGameResult(state) : null;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <h1>Azul AI</h1>
          <span className="round-pill">Round {state.round}</span>
        </div>

        <div className="controls">
          <label className="control-group">
            <span>AI</span>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as PlayDifficulty)}
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </label>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => startNewGame(humanPlayer === 0 ? 1 : 0)}
          >
            Play {humanPlayer === 0 ? '2nd' : '1st'}
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={history.length <= 1}
            onClick={handleUndo}
          >
            Undo
          </button>

          <button
            type="button"
            className="btn-primary"
            onClick={() => startNewGame(humanPlayer)}
          >
            New Game
          </button>
        </div>
      </header>

      <div className="status-strip">
        <span>{isThinking ? 'AI is calculating...' : statusLog}</span>
        {lastAIStats && (
          <span className="ai-telemetry">
            Depth {lastAIStats.depthReached} ·{' '}
            {lastAIStats.nodesSearched.toLocaleString()} nodes ·{' '}
            {lastAIStats.elapsedMs} ms
          </span>
        )}
      </div>

      {gameResult && (
        <div className="game-over-banner">
          <div>
            <h2>
              {gameResult.winners.length > 1
                ? 'Draw!'
                : gameResult.winners[0] === humanPlayer
                  ? 'You Win!'
                  : 'AI Wins!'}
            </h2>
            <p>
              You: <strong>{gameResult.scores[humanPlayer]}</strong> (bonus +
              {calculateEndGameBonus(state.players[humanPlayer].wall)}) · AI:{' '}
              <strong>{gameResult.scores[aiPlayer]}</strong> (bonus +
              {calculateEndGameBonus(state.players[aiPlayer].wall)})
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => startNewGame(humanPlayer)}
          >
            Play Again
          </button>
        </div>
      )}

      <Market
        state={state}
        selected={selected}
        canInteract={isHumanTurn}
        onSelect={handleSelectSource}
      />

      <main className="boards-grid">
        <PlayerBoard
          player={state.players[humanPlayer]}
          label="You"
          isCurrentTurn={isHumanTurn}
          isNextFirst={state.players[humanPlayer].hasFirstPlayerToken}
          canPlaceHere={isHumanTurn && selected !== null}
          legalTargetRows={legalTargetRows}
          onSelectTarget={handleSelectTarget}
        />

        <PlayerBoard
          player={state.players[aiPlayer]}
          label={`AI (${difficulty})`}
          isCurrentTurn={
            state.phase === 'DRAFTING' && state.currentPlayer === aiPlayer
          }
          isNextFirst={state.players[aiPlayer].hasFirstPlayerToken}
          canPlaceHere={false}
          legalTargetRows={new Set()}
          onSelectTarget={() => {}}
        />
      </main>

      <footer className="bag-tracker">
        <span className="tracker-label">
          Bag ({totalInCounts(state.bag)}) / Lid ({totalInCounts(state.lid)}):
        </span>
        <div className="tracker-pills">
          {Array.from({ length: NUM_COLORS }).map((_, c) => {
            const color = c as TileColor;
            const visual = TILE_VISUALS[color];
            return (
              <span key={c} className="tracker-pill">
                <span
                  className="tracker-dot"
                  style={{ backgroundColor: visual.bg }}
                />
                {state.bag[c]} / {state.lid[c]}
              </span>
            );
          })}
        </div>
      </footer>
    </div>
  );
}