import { useState } from 'react';
import { COLOR_NAMES, type Move } from '../engine/types';
import type { SearchResult } from '../ai/search';
import { TILE_VISUALS } from './tileStyles';
import { TileArtwork } from './TileArtwork';

interface AdvisorPanelProps {
  isYourTurn: boolean;
  isThinking: boolean;
  analysis: SearchResult | null;
  currentPlayer: number;
  humanPlayer: number;
  onApplyMove: (move: Move) => void;
  onHoverMove: (move: Move | null) => void;
  onRequestAnalysis: () => void;
}

function formatMove(move: Move): string {
  const src = move.source === -1 ? 'Center' : `F${move.source + 1}`;
  const dst = move.targetRow === -1 ? 'Floor' : `Row ${move.targetRow + 1}`;
  return `${src} ${COLOR_NAMES[move.color]} → ${dst}`;
}

function formatScore(score: number): string {
  if (score >= 9000) return 'Forced Win';
  if (score <= -9000) return 'Forced Loss';
  const sign = score > 0 ? '+' : '';
  return `${sign}${score.toFixed(1)}`;
}

export function AdvisorPanel({
  isYourTurn,
  isThinking,
  analysis,
  currentPlayer,
  humanPlayer,
  onApplyMove,
  onHoverMove,
  onRequestAnalysis,
}: AdvisorPanelProps) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  return (
    <section className="advisor-panel">
      <div className="advisor-header">
        <div className="advisor-title-row">
          <h3>
            {isYourTurn
              ? 'Advisor — Top Recommendations'
              : "Opponent's Turn — Enter Their Move Below"}
          </h3>
          {analysis && !isThinking && (
            <span className="ai-telemetry">
              Depth {analysis.depthReached} ·{' '}
              {analysis.nodesSearched.toLocaleString()} nodes ·{' '}
              {analysis.elapsedMs} ms
            </span>
          )}
        </div>

        {!isYourTurn && (
          <button
            type="button"
            className="btn-outline"
            disabled={isThinking}
            onClick={onRequestAnalysis}
          >
            {isThinking ? 'Analyzing...' : 'Check Opponent Best'}
          </button>
        )}
      </div>

      {isThinking && (
        <div className="advisor-loading">
          Calculating top lines to end of round...
        </div>
      )}

      {!isThinking && analysis && analysis.topMoves.length > 0 && (
        <div className="advisor-list">
          {analysis.topMoves.map((item, idx) => {
            const visual = TILE_VISUALS[item.move.color];
            const isExpanded = expandedIdx === idx;
            const scoreClass =
              item.score > 0.5
                ? 'eval-pos'
                : item.score < -0.5
                  ? 'eval-neg'
                  : 'eval-even';

            return (
              <div
                key={idx}
                className={`advisor-card ${idx === 0 ? 'advisor-card-best' : ''}`}
                onMouseEnter={() => onHoverMove(item.move)}
                onMouseLeave={() => onHoverMove(null)}
              >
                <div className="advisor-card-main">
                  <span className="advisor-rank">#{idx + 1}</span>
                  <span
                    className="advisor-swatch bakelite-tile"
                    style={{
                      background: visual.bgGradient,
                      borderColor: visual.border,
                    }}
                  >
                    <TileArtwork color={item.move.color} />
                  </span>
                  <span className="advisor-move-text">
                    {formatMove(item.move)}
                  </span>
                  <span className={`eval-pill ${scoreClass}`}>
                    {formatScore(item.score)}
                  </span>

                  <div className="advisor-card-actions">
                    {item.pv.length > 1 && (
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => setExpandedIdx(isExpanded ? null : idx)}
                      >
                        {isExpanded ? 'Hide Line' : `Line (${item.pv.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-apply"
                      onClick={() => {
                        onHoverMove(null);
                        onApplyMove(item.move);
                      }}
                    >
                      Play
                    </button>
                  </div>
                </div>

                {isExpanded && item.pv.length > 1 && (
                  <div className="pv-strip">
                    {item.pv.map((pvMove, ply) => {
                      const actor =
                        (currentPlayer + ply) % 2 === humanPlayer
                          ? 'You'
                          : 'Opp';
                      return (
                        <span key={ply} className="pv-step">
                          <strong>{actor}:</strong> {formatMove(pvMove)}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}