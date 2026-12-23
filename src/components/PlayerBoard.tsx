import {
  FLOOR_PENALTIES,
  MAX_FLOOR_SLOTS,
  type PlayerState,
  WALL_SIZE,
  hasWallTile,
  wallColorAt,
} from '../engine/types';
import { TILE_VISUALS } from './tileStyles';
import { FirstPlayerArtwork, TileArtwork } from './TileArtwork';

interface PlayerBoardProps {
  player: PlayerState;
  label: string;
  isCurrentTurn: boolean;
  isNextFirst: boolean;
  canPlaceHere: boolean;
  legalTargetRows: Set<number>;
  onSelectTarget: (targetRow: number) => void;
}

export function PlayerBoard({
  player,
  label,
  isCurrentTurn,
  isNextFirst,
  canPlaceHere,
  legalTargetRows,
  onSelectTarget,
}: PlayerBoardProps) {
  const floorLegal = canPlaceHere && legalTargetRows.has(-1);

  return (
    <div className={`player-board ${isCurrentTurn ? 'board-active' : ''}`}>
      <div className="board-header">
        <div className="board-title-group">
          <h3>{label}</h3>
          {isCurrentTurn && <span className="turn-badge">Your Turn</span>}
          {isNextFirst && <span className="next-first-badge">1st Next</span>}
        </div>
        <div className="score-box">
          <span className="score-label">Score</span>
          <span className="score-value">{player.score}</span>
        </div>
      </div>

      <div className="board-surface">
        <div className="board-main">
          {/* Pattern Lines (Rows 0..4, capacities 1..5) */}
          <div className="pattern-lines">
            {player.patternLines.map((line, row) => {
              const capacity = row + 1;
              const isLegal = canPlaceHere && legalTargetRows.has(row);
              const visual =
                line.color !== null ? TILE_VISUALS[line.color] : null;

              return (
                <button
                  key={row}
                  type="button"
                  disabled={!isLegal}
                  className={`pattern-row ${isLegal ? 'row-targetable' : ''}`}
                  onClick={() => onSelectTarget(row)}
                  title={isLegal ? `Place on Pattern Line ${row + 1}` : undefined}
                >
                  {Array.from({ length: capacity }).map((_, slotIdx) => {
                    const filled = slotIdx >= capacity - line.count;
                    return (
                      <span
                        key={slotIdx}
                        className={`slot-cell ${
                          filled ? 'slot-filled bakelite-tile' : ''
                        }`}
                        style={
                          filled && visual
                            ? {
                                background: visual.bgGradient,
                                borderColor: visual.border,
                              }
                            : undefined
                        }
                      >
                        {filled && line.color !== null && (
                          <TileArtwork color={line.color} />
                        )}
                      </span>
                    );
                  })}
                </button>
              );
            })}
          </div>

          <div className="arrow-column" aria-hidden="true">
            {Array.from({ length: WALL_SIZE }).map((_, r) => (
              <span key={r} className="wall-arrow">
                ▸
              </span>
            ))}
          </div>

          {/* 5x5 Standard Colored Wall */}
          <div className="wall-grid">
            {Array.from({ length: WALL_SIZE }).map((_, row) =>
              Array.from({ length: WALL_SIZE }).map((__, col) => {
                const color = wallColorAt(row, col);
                const visual = TILE_VISUALS[color];
                const placed = hasWallTile(player.wall, row, col);

                return (
                  <div
                    key={`${row}-${col}`}
                    className={`wall-cell ${
                      placed ? 'wall-placed bakelite-tile' : 'wall-ghost'
                    }`}
                    style={{
                      background: visual.bgGradient,
                      borderColor: visual.border,
                    }}
                  >
                    <TileArtwork color={color} />
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Floor Line (7 penalty slots) */}
        <button
          type="button"
          disabled={!floorLegal}
          className={`floor-line ${floorLegal ? 'floor-targetable' : ''}`}
          onClick={() => onSelectTarget(-1)}
          title={floorLegal ? 'Dump selected tiles to Floor Line' : undefined}
        >
          {Array.from({ length: MAX_FLOOR_SLOTS }).map((_, idx) => {
            const item = player.floor[idx];
            const visual =
              item !== undefined && item !== 'FIRST_PLAYER'
                ? TILE_VISUALS[item]
                : null;

            return (
              <div key={idx} className="floor-slot">
                <span className="floor-penalty">-{FLOOR_PENALTIES[idx]}</span>
                <span
                  className={`slot-cell ${
                    item === 'FIRST_PLAYER'
                      ? 'slot-first-player'
                      : visual
                        ? 'slot-filled bakelite-tile'
                        : ''
                  }`}
                  style={
                    visual
                      ? {
                          background: visual.bgGradient,
                          borderColor: visual.border,
                        }
                      : undefined
                  }
                >
                  {item === 'FIRST_PLAYER' ? (
                    <FirstPlayerArtwork />
                  ) : item !== undefined ? (
                    <TileArtwork color={item} />
                  ) : null}
                </span>
              </div>
            );
          })}
        </button>
      </div>
    </div>
  );
}