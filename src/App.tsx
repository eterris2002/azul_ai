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
import type {
  AIDifficulty,
  GameReviewSummary,
  RecordedTurn,
  ReviewedMove,
  SearchResult,
} from './ai/search';
import { useAIWorker } from './ai/useAIWorker';
import { Market, type SelectedSource } from './components/Market';
import {
  PlayerBoard,
  type SelectedDraftInfo,
} from './components/PlayerBoard';
import { FactorySetup } from './components/FactorySetup';
import { AdvisorPanel } from './components/AdvisorPanel';
import { RoundRecapModal } from './components/RoundRecapModal';
import { GameReviewModal } from './components/GameReviewModal';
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

function formatMoveShort(move: Move): string {
  const src = move.source === -1 ? 'Center' : `F${move.source + 1}`;
  const dst = move.targetRow === -1 ? 'Floor' : `Row ${move.targetRow + 1}`;
  return `${src} ${COLOR_NAMES[move.color]} → ${dst}`;
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('play');
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium');
  const [humanPlayer, setHumanPlayer] = useState<0 | 1>(0);

  const [playHistory, setPlayHistory] = useState<GameState[]>(() => [
    createGame(2, randomSeed(), 0),
  ]);
  const [playTurns, setPlayTurns] = useState<RecordedTurn[]>([]);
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

  // Post-Game Review state
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewSummary, setReviewSummary] = useState<GameReviewSummary | null>(
    null
  );
  const [reviewProgress, setReviewProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [inspectedMove, setInspectedMove] = useState<ReviewedMove | null>(null);

  const [statusLog, setStatusLog] = useState<string>(
    'Select a tile color from a factory or the center pool.'
  );

  const { runSearch, runReview, cancelSearch, isThinking } = useAIWorker();

  const history = mode === 'play' ? playHistory : advisorHistory;
  const setHistory = mode === 'play' ? setPlayHistory : setAdvisorHistory;
  const liveState = history[history.length - 1];
  const state = inspectedMove ? inspectedMove.stateBefore : liveState;

  const oppPlayer = 1 - humanPlayer;
  const isHumanTurn =
    !inspectedMove &&
    state.phase === 'DRAFTING' &&
    state.currentPlayer === humanPlayer;
  const canInteractMarket =
    !inspectedMove &&
    state.phase === 'DRAFTING' &&
    (mode === 'advisor' || isHumanTurn);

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
    if (!selected || state.phase !== 'DRAFTING' || inspectedMove) return null;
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
  }, [selected, state, inspectedMove]);

  // Play vs AI: automatically execute AI turn in Web Worker
  useEffect(() => {
    if (
      mode !== 'play' ||
      inspectedMove !== null ||
      liveState.phase !== 'DRAFTING' ||
      liveState.currentPlayer !== oppPlayer ||
      roundRecap !== null
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      runSearch(liveState, difficulty)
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

          const nextState = applyMove(liveState, res.bestMove);
          if (
            nextState.round > liveState.round ||
            nextState.phase === 'GAME_OVER'
          ) {
            setRoundRecap(computeRoundRecap(liveState, res.bestMove));
          }
          setPlayTurns((prev) => [
            ...prev,
            {
              turnNumber: prev.length + 1,
              round: liveState.round,
              player: oppPlayer,
              stateBefore: liveState,
              move: res.bestMove,
            },
          ]);
          setPlayHistory((prev) => [...prev, nextState]);
        })
        .catch(() => {});
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelSearch();
    };
  }, [
    mode,
    liveState,
    oppPlayer,
    difficulty,
    roundRecap,
    inspectedMove,
    runSearch,
    cancelSearch,
  ]);

  // Advisor Mode: automatically compute Top 3 moves on Your turn
  useEffect(() => {
    if (mode !== 'advisor' || liveState.phase !== 'DRAFTING') {
      setAdvisorResult(null);
      setHoveredAdvisorMove(null);
      return;
    }
    if (liveState.currentPlayer !== humanPlayer) {
      setAdvisorResult(null);
      setHoveredAdvisorMove(null);
      return;
    }

    let cancelled = false;
    runSearch(liveState, 'advisor')
      .then((res) => {
        if (!cancelled) setAdvisorResult(res);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      cancelSearch();
    };
  }, [mode, liveState, humanPlayer, runSearch, cancelSearch]);

  const switchMode = (nextMode: AppMode) => {
    if (nextMode === mode) return;
    cancelSearch();
    setSelected(null);
    setHoveredAdvisorMove(null);
    setRoundRecap(null);
    setAdvisorResult(null);
    setShowReviewModal(false);
    setInspectedMove(null);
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
    setShowReviewModal(false);
    setReviewSummary(null);
    setReviewProgress(null);
    setInspectedMove(null);

    if (mode === 'play') {
      setPlayHistory([createGame(2, randomSeed(), 0)]);
      setPlayTurns([]);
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
    const nextState = applyMove(liveState, move, autoRefill);

    if (nextState.round > liveState.round || nextState.phase === 'GAME_OVER') {
      setRoundRecap(computeRoundRecap(liveState, move));
    }

    const actor =
      liveState.currentPlayer === humanPlayer
        ? 'You'
        : mode === 'play'
          ? 'AI'
          : 'Opponent';
    const srcLabel =
      move.source === -1 ? 'Center' : `Factory ${move.source + 1}`;
    const dstLabel =
      move.targetRow === -1 ? 'Floor' : `Row ${move.targetRow + 1}`;

    if (mode === 'play') {
      setPlayTurns((prev) => [
        ...prev,
        {
          turnNumber: prev.length + 1,
          round: liveState.round,
          player: liveState.currentPlayer,
          stateBefore: liveState,
          move,
        },
      ]);
    }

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
    const next = setFactoriesManually(liveState, factories);
    setAdvisorHistory((prev) => [...prev, next]);
    setStatusLog(`Round ${liveState.round} started.`);
  };

  const handleRandomFill = () => {
    const next = refillFactories(liveState);
    setAdvisorHistory((prev) => [...prev, next]);
    setStatusLog(`Round ${liveState.round} randomly dealt.`);
  };

  const handleAnalyzeOpponent = () => {
    if (liveState.phase !== 'DRAFTING') return;
    runSearch(liveState, 'advisor')
      .then((res) => setAdvisorResult(res))
      .catch(() => {});
  };

  const handleOpenReview = () => {
    setShowReviewModal(true);
    setInspectedMove(null);
    if (reviewSummary) return;

    const humanTurns = playTurns.filter((t) => t.player === humanPlayer);
    setReviewProgress({ done: 0, total: humanTurns.length });
    runReview(humanTurns, (done, total) => {
      setReviewProgress({ done, total });
    })
      .then((summary) => {
        setReviewSummary(summary);
      })
      .catch(() => {});
  };

  const handleUndo = () => {
    if (history.length <= 1 || inspectedMove) return;
    cancelSearch();
    setSelected(null);
    setHoveredAdvisorMove(null);
    setRoundRecap(null);
    setAdvisorResult(null);
    setReviewSummary(null);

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
    setPlayTurns((prev) => prev.slice(0, idx));
    setStatusLog('Undid last turn.');
  };

  const gameResult =
    !inspectedMove && liveState.phase === 'GAME_OVER'
      ? getGameResult(liveState)
      : null;

  const oppLabel = mode === 'play' ? `AI (${difficulty})` : 'Opponent';
  const recapLabels: [string, string] =
    humanPlayer === 0 ? ['You', oppLabel] : [oppLabel, 'You'];

  const activeHighlightMove = inspectedMove
    ? inspectedMove.bestMove
    : hoveredAdvisorMove;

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
            disabled={history.length <= 1 || inspectedMove !== null}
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

      {inspectedMove && (
        <div className="inspect-banner">
          <div>
            <strong>
              Inspecting Round {inspectedMove.round}, Turn{' '}
              {inspectedMove.turnNumber} ({inspectedMove.grade})
            </strong>
            <span>
              {' '}
              — Played: {formatMoveShort(inspectedMove.playedMove)} · Highlighted
              Best: {formatMoveShort(inspectedMove.bestMove)}
            </span>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setInspectedMove(null);
              setShowReviewModal(true);
            }}
          >
            Back to Review
          </button>
        </div>
      )}

      <div className="status-strip">
        <span>
          {isThinking && mode === 'play' ? 'AI is calculating...' : statusLog}
        </span>
        {mode === 'play' && lastAIStats && (
          <span className="ai-telemetry">
            Depth {lastAIStats.depthReached} ·{' '}
            {lastAIStats.nodesSearched.toLocaleString()} nodes ·{' '}
            {lastAIStats.ttHits.toLocaleString()} TT hits ·{' '}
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
              {calculateEndGameBonus(liveState.players[humanPlayer].wall)}) ·{' '}
              {oppLabel}: <strong>{gameResult.scores[oppPlayer]}</strong> (bonus
              +{calculateEndGameBonus(liveState.players[oppPlayer].wall)})
            </p>
          </div>
          <div className="game-over-actions">
            {mode === 'play' && playTurns.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleOpenReview}
              >
                Review Game
              </button>
            )}
            <button
              type="button"
              className="btn-primary"
              onClick={() => startNewGame(humanPlayer)}
            >
              Play Again
            </button>
          </div>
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
            highlightedMove={activeHighlightMove}
            canInteract={canInteractMarket}
            onSelect={handleSelectSource}
          />
        </>
      )}

      <main className="boards-grid">
        <PlayerBoard
          player={state.players[humanPlayer]}
          label="You"
          isCurrentTurn={
            inspectedMove !== null || isHumanTurn
          }
          isNextFirst={state.players[humanPlayer].hasFirstPlayerToken}
          canPlaceHere={isHumanTurn && selected !== null}
          selectedDraft={isHumanTurn ? selectedDraft : null}
          legalTargetRows={legalTargetRows}
          highlightedTargetRow={
            (inspectedMove !== null || isHumanTurn) && activeHighlightMove
              ? activeHighlightMove.targetRow
              : null
          }
          onSelectTarget={handleSelectTarget}
        />

        <PlayerBoard
          player={state.players[oppPlayer]}
          label={oppLabel}
          isCurrentTurn={
            !inspectedMove &&
            state.phase === 'DRAFTING' &&
            state.currentPlayer === oppPlayer
          }
          isNextFirst={state.players[oppPlayer].hasFirstPlayerToken}
          canPlaceHere={
            !inspectedMove &&
            mode === 'advisor' &&
            state.phase === 'DRAFTING' &&
            state.currentPlayer === oppPlayer &&
            selected !== null
          }
          selectedDraft={
            !inspectedMove &&
            mode === 'advisor' &&
            state.currentPlayer === oppPlayer
              ? selectedDraft
              : null
          }
          legalTargetRows={legalTargetRows}
          highlightedTargetRow={
            !inspectedMove &&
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

      {showReviewModal && (
        <GameReviewModal
          summary={reviewSummary}
          progress={reviewProgress}
          onInspectMove={(item) => {
            setShowReviewModal(false);
            setInspectedMove(item);
          }}
          onClose={() => setShowReviewModal(false)}
        />
      )}
    </div>
  );
}