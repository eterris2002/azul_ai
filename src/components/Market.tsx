import {
  type ColorCounts,
  type GameState,
  NUM_COLORS,
  type TileColor,
} from '../engine/types';
import { totalInCounts } from '../engine/state';
import { TILE_VISUALS } from './tileStyles';

export interface SelectedSource {
  source: number;
  color: TileColor;
}

interface MarketProps {
  state: GameState;
  selected: SelectedSource | null;
  canInteract: boolean;
  onSelect: (source: number, color: TileColor) => void;
}

function expandCounts(counts: ColorCounts): TileColor[] {
  const tiles: TileColor[] = [];
  for (let c = 0; c < NUM_COLORS; c++) {
    for (let i = 0; i < counts[c]; i++) {
      tiles.push(c as TileColor);
    }
  }
  return tiles;
}

export function Market({
  state,
  selected,
  canInteract,
  onSelect,
}: MarketProps) {
  const centerTiles = expandCounts(state.center);

  return (
    <section className="market-section">
      <div className="factories-row">
        {state.factories.map((counts, fIdx) => {
          const tiles = expandCounts(counts);
          const isEmpty = totalInCounts(counts) === 0;

          return (
            <div
              key={fIdx}
              className={`factory-disc ${isEmpty ? 'factory-empty' : ''}`}
            >
              <span className="factory-label">F{fIdx + 1}</span>
              <div className="factory-grid">
                {tiles.map((color, tIdx) => {
                  const visual = TILE_VISUALS[color];
                  const isSelected =
                    selected?.source === fIdx && selected?.color === color;
                  return (
                    <button
                      key={`${fIdx}-${tIdx}`}
                      type="button"
                      disabled={!canInteract}
                      className={`tile-btn ${isSelected ? 'tile-selected' : ''}`}
                      style={{
                        backgroundColor: visual.bg,
                        borderColor: visual.border,
                        color: visual.text,
                      }}
                      title={`${visual.name} (Factory ${fIdx + 1})`}
                      onClick={() => onSelect(fIdx, color)}
                    >
                      {visual.symbol}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="center-pool">
        <div className="center-header">
          <span>Center Pool</span>
          {state.centerHasFirstPlayerToken && (
            <span className="first-player-chip" title="First Player Token (-1)">
              1
            </span>
          )}
        </div>
        <div className="center-tiles">
          {centerTiles.length === 0 ? (
            <span className="muted-hint">
              {state.centerHasFirstPlayerToken
                ? 'Leftover factory tiles sweep here'
                : 'Empty'}
            </span>
          ) : (
            centerTiles.map((color, idx) => {
              const visual = TILE_VISUALS[color];
              const isSelected =
                selected?.source === -1 && selected?.color === color;
              return (
                <button
                  key={`c-${idx}`}
                  type="button"
                  disabled={!canInteract}
                  className={`tile-btn ${isSelected ? 'tile-selected' : ''}`}
                  style={{
                    backgroundColor: visual.bg,
                    borderColor: visual.border,
                    color: visual.text,
                  }}
                  title={`${visual.name} (Center)`}
                  onClick={() => onSelect(-1, color)}
                >
                  {visual.symbol}
                </button>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}