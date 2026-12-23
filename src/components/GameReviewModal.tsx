import { COLOR_NAMES, type Move } from '../engine/types';
import type { GameReviewSummary, MoveGrade, ReviewedMove } from '../ai/search';
import { TILE_VISUALS } from './tileStyles';
import { TileArtwork } from './TileArtwork';

interface GameReviewModalProps {
  summary: GameReviewSummary | null;
  progress: { done: number; total: number } | null;
  onInspectMove: (item: ReviewedMove) => void;
  onClose: () => void;
}

function formatMove(move: Move): string {
  const src = move.source === -1 ? 'Center' : `F${move.source + 1}`;
  const dst = move.targetRow === -1 ? 'Floor' : `Row ${move.targetRow + 1}`;
  return `${src} ${COLOR_NAMES[move.color]} → ${dst}`;
}

function gradeClass(grade: MoveGrade): string {
  switch (grade) {
    case 'Best':
      return 'grade-best';
    case 'Good':
      return 'grade-good';
    case 'Inaccuracy':
      return 'grade-inaccuracy';
    case 'Mistake':
      return 'grade-mistake';
    case 'Blunder':
      return 'grade-blunder';
  }
}

export function GameReviewModal({
  summary,
  progress,
  onInspectMove,
  onClose,
}: GameReviewModalProps) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Post-Game Move Review"
      onClick={onClose}
    >
      <div
        className="recap-modal review-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="recap-header">
          <h2>Post-Game Move Review</h2>
          <button type="button" className="btn-outline" onClick={onClose}>
            Close
          </button>
        </div>

        {!summary ? (
          <div className="review-progress-box">
            <p>
              Analyzing your moves with Zobrist Alpha-Beta...{' '}
              {progress ? `${progress.done} / ${progress.total}` : ''}
            </p>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: progress && progress.total > 0
                    ? `${Math.round((progress.done / progress.total) * 100)}%`
                    : '10%',
                }}
              />
            </div>
          </div>
        ) : (
          <>
            <div className="review-stats-row">
              <div className="review-stat-card">
                <span className="review-stat-label">Avg Eval Loss</span>
                <strong className="review-stat-value">
                  {summary.averageLoss.toFixed(2)} pts
                </strong>
              </div>
              <div className="review-stat-card">
                <span className="review-stat-label">Best / Good</span>
                <strong className="review-stat-value">
                  {summary.counts.Best + summary.counts.Good} / {summary.moves.length}
                </strong>
              </div>
              <div className="review-stat-card">
                <span className="review-stat-label">Mistakes & Blunders</span>
                <strong className="review-stat-value">
                  {summary.counts.Mistake + summary.counts.Blunder}
                </strong>
              </div>
            </div>

            {summary.topBlunders.length > 0 && (
              <div className="review-section">
                <h3 className="review-section-title">Key Moments to Review</h3>
                <div className="review-list">
                  {summary.topBlunders.map((m) => (
                    <ReviewRow
                      key={`b-${m.turnNumber}`}
                      item={m}
                      onInspect={() => onInspectMove(m)}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="review-section">
              <h3 className="review-section-title">
                All Your Moves ({summary.moves.length})
              </h3>
              <div className="review-scroll-list">
                {summary.moves.map((m) => (
                  <ReviewRow
                    key={m.turnNumber}
                    item={m}
                    onInspect={() => onInspectMove(m)}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ReviewRow({
  item,
  onInspect,
}: {
  item: ReviewedMove;
  onInspect: () => void;
}) {
  const playedVis = TILE_VISUALS[item.playedMove.color];
  const isBest = item.grade === 'Best';

  return (
    <div className="review-row">
      <div className="review-row-meta">
        <span className="review-turn-tag">
          R{item.round} · T{item.turnNumber}
        </span>
        <span className={`grade-pill ${gradeClass(item.grade)}`}>
          {item.grade}
        </span>
        {item.evalLoss >= 0.5 && (
          <span className="loss-pill">-{item.evalLoss.toFixed(1)}</span>
        )}
      </div>

      <div className="review-row-moves">
        <span
          className="recap-swatch bakelite-tile"
          style={{
            background: playedVis.bgGradient,
            borderColor: playedVis.border,
          }}
        >
          <TileArtwork color={item.playedMove.color} />
        </span>
        <span>
          Played: <strong>{formatMove(item.playedMove)}</strong>
        </span>
        {!isBest && (
          <span className="review-best-alt">
            Best: <strong>{formatMove(item.bestMove)}</strong>
          </span>
        )}
      </div>

      <button type="button" className="btn-link" onClick={onInspect}>
        Inspect
      </button>
    </div>
  );
}