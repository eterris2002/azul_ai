import { useEffect, useMemo, useState } from 'react';
import {
  COLOR_NAMES,
  type ColorCounts,
  type GameState,
  type Move,
  NUM_COLORS,
  type TileColor,
} from './engine/types';
import { createEmptyGameState, totalInCounts } from './engine/state';
import {
  applyMove,
  calculateEndGameBonus,
  createGame,
  getGameResult,
  getLegalMoves,
  refillFactories,
  setFactoriesManually,
} from './engine/rules';
import { computeRoundRecap, type RoundRecap } from './engine/recap';
import type { AIDifficulty, SearchResult } from './ai/search';
import { useAIWorker } from './ai/useAIWorker';
import { Market, type SelectedSource } from './components/Market';
import {
  PlayerBoard,
  type SelectedDraftInfo,
} from './components/PlayerBoard';
import { FactorySetup } from './components/FactorySetup';
import { AdvisorPanel } from './components/AdvisorPanel';
import { RoundRecapModal } from './components/RoundRecapModal';
import { TILE_VISUALS } from './components/tileStyles';
import './App.css';

type AppMode = 'play' | 'advisor';
type PlayDifficulty = Exclude<AIDifficulty, 'advisor'>;

const ADVISOR_STORAGE_KEY = 'azul-ai-advisor-history-v1';

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000) + 1;
}

function loadAdvisorHistory(): GameState[] {
  try {
    const raw = window.localStorage.getItem(ADVISOR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GameState[];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].players) {
        return parsed;
      }
    }
  } catch {
    // Ignore invalid storage
  }
  return [createEmptyGameState(2, randomSeed(), 0)];
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('play');
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium');
  const [humanPlayer, setHumanPlayer] = useState<0 | 1>(0);

  const [playHistory, setPlayHistory] = useState<GameState[]>(() => [
    createGame(2, randomSeed(), 0),
  ]);
  const [advisorHistory, setAdvisorHistory] = useState<GameState[]>(() =>
    loadAdvisorHistory()
  );

  const [selected, setSelected] = useState<SelectedSource | null>(null);
  const [hoveredAdvisorMove, setHoveredAdvisorMove] = useState<Move | null>(
    null
  );
  const [roundRecap, setRoundRecap] = useState<RoundRecap | null>(null);
  const [lastAIStats, setLastAIStats] = useState<SearchResult | null>(null);
  const [advisorResult, setAdvisorResult] = useState<SearchResult | null>(null);
  const [statusLog, setStatusLog] = useState<string>(
    'Select a tile color from a factory or the center pool.'
  );

  const { runSearch, cancelSearch, isThinking } = useAIWorker();

  const history = mode === 'play' ? playHistory : advisorHistory;
  const setHistory = mode === 'play' ? setPlayHistory : setAdvisorHistory;
  const state = history[history.length - 1];

  const oppPlayer = 1 - humanPlayer;
  const isHumanTurn =
    state.phase === 'DRAFTING' && state.currentPlayer === humanPlayer;
  const canInteractMarket =
    state.phase === 'DRAFTING' && (mode === 'advisor' || isHumanTurn);

  // Persist advisor session automatically
  useEffect(() => {
    try {
      window.localStorage.setItem(
        ADVISOR_STORAGE_KEY,
        JSON.stringify(advisorHistory)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [advisorHistory]);

  const legalMoves = useMemo(() => getLegalMoves(state), [state]);

  const legalTargetRows = useMemo(() => {
    const rows = new Set<number>();
    if (!selected || !canInteractMarket) return rows;
    for (const m of legalMoves) {
      if (m.source === selected.source && m.color === selected.color) {
        rows.add(m.targetRow);
      }
    }
    return rows;
  }, [legalMoves, selected, canInteractMarket]);

  const selectedDraft = useMemo<SelectedDraftInfo | null>(() => {
    if (!selected || state.phase !== 'DRAFTING') return null;
    const count =
      selected.source === -1
        ? state.center[selected.color]
        : state.factories[selected.source][selected.color];
    if (count === 0) return null;
    return {
      color: selected.color,
      count,
      takesFirstPlayer:
        selected.source === -1 && state.centerHasFirstPlayerToken,
    };
  }, [selected, state]);

  // Play vs AI: automatically execute AI turn in Web Worker
  useEffect(() => {
    if (
      mode !== 'play' ||
      state.phase !== 'DRAFTING' ||
      state.currentPlayer !== oppPlayer ||
      roundRecap !== null
    ) {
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

          const nextState = applyMove(state, res.bestMove);
          if (nextState.round > state.round || nextState.phase === 'GAME_OVER') {
            setRoundRecap(computeRoundRecap(state, res.bestMove));
          }
          setPlayHistory((prev) => [...prev, nextState]);
        })
        .catch(() => {});
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelSearch();
    };
  }, [mode, state, oppPlayer, difficulty, roundRecap, runSearch, cancelSearch]);

  // Advisor Mode: automatically compute Top 3 moves on Your turn
  useEffect(() => {
    if (mode !== 'advisor' || state.phase !== 'DRAFTING') {
      setAdvisorResult(null);
      setHoveredAdvisorMove(null);
      return;
    }
    if (state.currentPlayer !== humanPlayer) {
      setAdvisorResult(null);
      setHoveredAdvisorMove(null);
      return;
    }

    let cancelled = false;
    runSearch(state, 'advisor')
      .then((res) => {
        if (!cancelled) setAdvisorResult(res);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      cancelSearch();
    };
  }, [mode, state, humanPlayer, runSearch, cancelSearch]);

  const switchMode = (nextMode: AppMode) => {
    if (nextMode === mode) return;
    cancelSearch();
    setSelected(null);
    setHoveredAdvisorMove(null);
    setRoundRecap(null);
    setAdvisorResult(null);
    setMode(nextMode);
    setStatusLog(
      nextMode === 'advisor'
        ? 'Tabletop Advisor: enter factory tiles each round and track both players.'
        : 'Play vs. AI: select a tile color from a factory or the center pool.'
    );
  };

  const startNewGame = (newHumanPlayer: 0 | 1 = humanPlayer) => {
    cancelSearch();
    setHumanPlayer(newHumanPlayer);
    setSelected(null);
    setHoveredAdvisorMove(null);
    setRoundRecap(null);
    setLastAIStats(null);
    setAdvisorResult(null);

    if (mode === 'play') {
      setPlayHistory([createGame(2, randomSeed(), 0)]);
      setStatusLog(
        newHumanPlayer === 0
          ? 'Your turn — pick a color from any factory.'
          : 'AI goes first...'
      );
    } else {
      setAdvisorHistory([createEmptyGameState(2, randomSeed(), 0)]);
      setStatusLog(
        newHumanPlayer === 0
          ? 'Advisor ready (You go 1st) — enter Round 1 factory tiles.'
          : 'Advisor ready (Opponent goes 1st) — enter Round 1 factory tiles.'
      );
    }
  };

  const handleSelectSource = (source: number, color: TileColor) => {
    if (!canInteractMarket) return;
    if (selected?.source === source && selected?.color === color) {
      setSelected(null);
    } else {
      setSelected({ source, color });
    }
  };

  const commitMove = (move: Move) => {
    const autoRefill = mode === 'play';
    const nextState = applyMove(state, move, autoRefill);

    if (nextState.round > state.round || nextState.phase === 'GAME_OVER') {
      setRoundRecap(computeRoundRecap(state, move));
    }

    const actor =
      state.currentPlayer === humanPlayer
        ? 'You'
        : mode === 'play'
          ? 'AI'
          : 'Opponent';
    const srcLabel =
      move.source === -1 ? 'Center' : `Factory ${move.source + 1}`;
    const dstLabel =
      move.targetRow === -1 ? 'Floor' : `Row ${move.targetRow + 1}`;

    setHistory((prev) => [...prev, nextState]);
    setSelected(null);
    setHoveredAdvisorMove(null);
    setStatusLog(
      `${actor} took ${COLOR_NAMES[move.color]} from ${srcLabel} → ${dstLabel}`
    );
  };

  const handleSelectTarget = (targetRow: number) => {
    if (!selected || !canInteractMarket || !legalTargetRows.has(targetRow)) {
      return;
    }
    commitMove({
      source: selected.source,
      color: selected.color,
      targetRow,
    });
  };

  const handleConfirmFactories = (factories: ColorCounts[]) => {
    const next = setFactoriesManually(state, factories);
    setAdvisorHistory((prev) => [...prev, next]);
    setStatusLog(`Round ${state.round} started.`);
  };

  const handleRandomFill = () => {
    const next = refillFactories(state);
    setAdvisorHistory((prev) => [...prev, next]);
    setStatusLog(`Round ${state.round} randomly dealt.`);
  };

  const handleAnalyzeOpponent = () => {
    if (state.phase !== 'DRAFTING') return;
    runSearch(state, 'advisor')
      .then((res) => setAdvisorResult(res))
      .catch(() => {});
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    cancelSearch();
    setSelected(null);
    setHoveredAdvisorMove(null);
    setRoundRecap(null);
    setAdvisorResult(null);

    if (mode === 'advisor') {
      setAdvisorHistory((prev) => prev.slice(0, -1));
      setStatusLog('Undid last action.');
      return;
    }

    let idx = history.length - 2;
    while (idx > 0 && history[idx].currentPlayer !== humanPlayer) {
      idx--;
    }
    setPlayHistory(history.slice(0, idx + 1));
    setStatusLog('Undid last turn.');
  };

  const gameResult =
    state.phase === 'GAME_OVER' ? getGameResult(state) : null;

  const oppLabel = mode === 'play' ? `AI (${difficulty})` : 'Opponent';
  const recapLabels: [string, string] =
    humanPlayer === 0 ? ['You', oppLabel] : [oppLabel, 'You'];

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <h1>Azul AI</h1>
          <span className="round-pill">Round {state.round}</span>
        </div>

        <div className="mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'play'}
            className={`mode-tab ${mode === 'play' ? 'mode-tab-active' : ''}`}
            onClick={() => switchMode('play')}
          >
            Play vs. AI
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'advisor'}
            className={`mode-tab ${mode === 'advisor' ? 'mode-tab-active' : ''}`}
            onClick={() => switchMode('advisor')}
          >
            Tabletop Advisor
          </button>
        </div>

        <div className="controls">
          {mode === 'play' && (
            <label className="control-group">
              <span>AI</span>
              <select
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as PlayDifficulty)
                }
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => startNewGame(humanPlayer === 0 ? 1 : 0)}
          >
            You: {humanPlayer === 0 ? '1st' : '2nd'}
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
        <span>
          {isThinking && mode === 'play' ? 'AI is calculating...' : statusLog}
        </span>
        {mode === 'play' && lastAIStats && (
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
                  : mode === 'play'
                    ? 'AI Wins!'
                    : 'Opponent Wins!'}
            </h2>
            <p>
              You: <strong>{gameResult.scores[humanPlayer]}</strong> (bonus +
              {calculateEndGameBonus(state.players[humanPlayer].wall)}) ·{' '}
              {oppLabel}:{' '}
              <strong>{gameResult.scores[oppPlayer]}</strong> (bonus +
              {calculateEndGameBonus(state.players[oppPlayer].wall)})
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

      {mode === 'advisor' && state.phase === 'AWAITING_REFILL' ? (
        <FactorySetup
          key={`setup-r${state.round}-h${history.length}`}
          state={state}
          onConfirm={handleConfirmFactories}
          onRandomFill={handleRandomFill}
        />
      ) : (
        <>
          {mode === 'advisor' && state.phase === 'DRAFTING' && (
            <AdvisorPanel
              isYourTurn={isHumanTurn}
              isThinking={isThinking}
              analysis={advisorResult}
              currentPlayer={state.currentPlayer}
              humanPlayer={humanPlayer}
              onApplyMove={commitMove}
              onHoverMove={setHoveredAdvisorMove}
              onRequestAnalysis={handleAnalyzeOpponent}
            />
          )}

          <Market
            state={state}
            selected={selected}
            highlightedMove={hoveredAdvisorMove}
            canInteract={canInteractMarket}
            onSelect={handleSelectSource}
          />
        </>
      )}

      <main className="boards-grid">
        <PlayerBoard
          player={state.players[humanPlayer]}
          label="You"
          isCurrentTurn={isHumanTurn}
          isNextFirst={state.players[humanPlayer].hasFirstPlayerToken}
          canPlaceHere={isHumanTurn && selected !== null}
          selectedDraft={isHumanTurn ? selectedDraft : null}
          legalTargetRows={legalTargetRows}
          highlightedTargetRow={
            isHumanTurn && hoveredAdvisorMove
              ? hoveredAdvisorMove.targetRow
              : null
          }
          onSelectTarget={handleSelectTarget}
        />

        <PlayerBoard
          player={state.players[oppPlayer]}
          label={oppLabel}
          isCurrentTurn={
            state.phase === 'DRAFTING' && state.currentPlayer === oppPlayer
          }
          isNextFirst={state.players[oppPlayer].hasFirstPlayerToken}
          canPlaceHere={
            mode === 'advisor' &&
            state.phase === 'DRAFTING' &&
            state.currentPlayer === oppPlayer &&
            selected !== null
          }
          selectedDraft={
            mode === 'advisor' && state.currentPlayer === oppPlayer
              ? selectedDraft
              : null
          }
          legalTargetRows={legalTargetRows}
          highlightedTargetRow={
            mode === 'advisor' &&
            state.currentPlayer === oppPlayer &&
            hoveredAdvisorMove
              ? hoveredAdvisorMove.targetRow
              : null
          }
          onSelectTarget={handleSelectTarget}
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

      {roundRecap && (
        <RoundRecapModal
          recap={roundRecap}
          labels={recapLabels}
          onClose={() => setRoundRecap(null)}
        />
      )}
    </div>
  );
}