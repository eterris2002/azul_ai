import { COLOR_NAMES } from '../engine/types';
import type { RoundRecap } from '../engine/recap';
import { TILE_VISUALS } from './tileStyles';
import { TileArtwork } from './TileArtwork';

interface RoundRecapModalProps {
  recap: RoundRecap;
  labels: [string, string];
  onClose: () => void;
}

export function RoundRecapModal({
  recap,
  labels,
  onClose,
}: RoundRecapModalProps) {
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Round ${recap.round} Scoring Recap`}
      onClick={onClose}
    >
      <div className="recap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="recap-header">
          <h2>Round {recap.round} Scoring Recap</h2>
          <button
            type="button"
            className="btn-primary"
            onClick={onClose}
          >
            Continue
          </button>
        </div>

        <div className="recap-grid">
          {recap.players.map((p) => {
            const deltaSign = p.netDelta > 0 ? '+' : '';
            const deltaClass =
              p.netDelta > 0
                ? 'eval-pos'
                : p.netDelta < 0
                  ? 'eval-neg'
                  : 'eval-even';

            return (
              <div key={p.playerIndex} className="recap-card">
                <div className="recap-card-header">
                  <h3>{labels[p.playerIndex]}</h3>
                  <div className="recap-score-summary">
                    <span>
                      {p.scoreBefore} → <strong>{p.scoreAfter}</strong>
                    </span>
                    <span className={`eval-pill ${deltaClass}`}>
                      {deltaSign}
                      {p.netDelta}
                    </span>
                  </div>
                </div>

                <div className="recap-section">
                  <div className="recap-section-label">
                    Wall Placements (+{p.wallPoints})
                  </div>
                  {p.placements.length === 0 ? (
                    <span className="muted-hint">No completed lines</span>
                  ) : (
                    <ul className="recap-list">
                      {p.placements.map((pl) => {
                        const visual = TILE_VISUALS[pl.color];
                        return (
                          <li key={pl.row} className="recap-item">
                            <span
                              className="recap-swatch bakelite-tile"
                              style={{
                                background: visual.bgGradient,
                                borderColor: visual.border,
                              }}
                            >
                              <TileArtwork color={pl.color} />
                            </span>
                            <span>
                              Row {pl.row + 1} ({COLOR_NAMES[pl.color]})
                            </span>
                            <strong className="recap-pts-pos">
                              +{pl.points}
                            </strong>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="recap-section recap-floor-row">
                  <span className="recap-section-label">
                    Floor Penalties ({p.floorItems.length} item
                    {p.floorItems.length === 1 ? '' : 's'})
                  </span>
                  <strong
                    className={
                      p.floorPenalty > 0 ? 'recap-pts-neg' : 'muted-hint'
                    }
                  >
                    {p.floorPenalty > 0 ? `-${p.floorPenalty}` : '0'}
                  </strong>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}