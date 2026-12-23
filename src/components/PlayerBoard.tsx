import { useState } from 'react';
import {
  FLOOR_PENALTIES,
  type FloorItem,
  MAX_FLOOR_SLOTS,
  type PlayerState,
  type TileColor,
  WALL_SIZE,
  hasWallTile,
  wallColorAt,
} from '../engine/types';
import {
  calculateEndGameBonus,
  calculateFloorPenalty,
  countCompletedColorSets,
  countCompletedCols,
  countCompletedRows,
} from '../engine/rules';
import { TILE_VISUALS } from './tileStyles';
import { FirstPlayerArtwork, TileArtwork } from './TileArtwork';

export interface SelectedDraftInfo {
  color: TileColor;
  count: number;
  takesFirstPlayer: boolean;
}

interface PlayerBoardProps {
  player: PlayerState;
  label: string;
  isCurrentTurn: boolean;
  isNextFirst: boolean;
  canPlaceHere: boolean;
  selectedDraft: SelectedDraftInfo | null;
  legalTargetRows: Set<number>;
  highlightedTargetRow?: number | null;
  onSelectTarget: (targetRow: number) => void;
}

export function PlayerBoard({
  player,
  label,
  isCurrentTurn,
  isNextFirst,
  canPlaceHere,
  selectedDraft,
  legalTargetRows,
  highlightedTargetRow = null,
  onSelectTarget,
}: PlayerBoardProps) {
  const [hoveredTarget, setHoveredTarget] = useState<number | null>(null);

  const floorLegal = canPlaceHere && legalTargetRows.has(-1);
  const activeHover =
    canPlaceHere &&
    selectedDraft !== null &&
    hoveredTarget !== null &&
    legalTargetRows.has(hoveredTarget)
      ? hoveredTarget
      : null;

  // Live End-Game Bonus Tracker
  const completedRows = countCompletedRows(player.wall);
  const completedCols = countCompletedCols(player.wall);
  const completedSets = countCompletedColorSets(player.wall);
  const bonusTotal = calculateEndGameBonus(player.wall);
  const projectedScore = player.score + bonusTotal;

  // Compute Floor Overflow Preview when hovering a legal target
  const previewFloorItems: FloorItem[] = [];
  let excessToLid = 0;
  let addedFloorPenalty = 0;

  if (activeHover !== null && selectedDraft !== null) {
    let overflowCount = 0;
    if (activeHover === -1) {
      overflowCount = selectedDraft.count;
    } else {
      const line = player.patternLines[activeHover];
      const capacity = activeHover + 1;
      const spaceLeft = capacity - line.count;
      overflowCount = Math.max(0, selectedDraft.count - spaceLeft);
    }

    const incoming: FloorItem[] = [];
    if (selectedDraft.takesFirstPlayer) {
      incoming.push('FIRST_PLAYER');
    }
    for (let i = 0; i < overflowCount; i++) {
      incoming.push(selectedDraft.color);
    }

    const freeSlots = MAX_FLOOR_SLOTS - player.floor.length;
    previewFloorItems.push(...incoming.slice(0, freeSlots));
    excessToLid = Math.max(0, incoming.length - freeSlots);

    const newFloorLen = Math.min(
      MAX_FLOOR_SLOTS,
      player.floor.length + incoming.length
    );
    addedFloorPenalty =
      calculateFloorPenalty(newFloorLen) -
      calculateFloorPenalty(player.floor.length);
  }

  return (
    <div className={`player-board ${isCurrentTurn ? 'board-active' : ''}`}>
      <div className="board-header">
        <div className="board-title-group">
          <h3>{label}</h3>
          {isCurrentTurn && <span className="turn-badge">Turn</span>}
          {isNextFirst && <span className="next-first-badge">1st Next</span>}
        </div>
        <div className="score-box">
          <span className="score-label">Score</span>
          <span className="score-value">{player.score}</span>
          {bonusTotal > 0 && (
            <span
              className="projected-badge"
              title="Current Score + End-Game Wall Bonuses"
            >
              ({projectedScore})
            </span>
          )}
        </div>
      </div>

      {/* Live End-Game Bonus Strip */}
      <div className="bonus-strip">
        <span className="bonus-item" title="+2 per completed horizontal row">
          Rows: <strong>{completedRows}</strong> (+{completedRows * 2})
        </span>
        <span className="bonus-item" title="+7 per completed vertical column">
          Cols: <strong>{completedCols}</strong> (+{completedCols * 7})
        </span>
        <span className="bonus-item" title="+10 per completed 5-tile color set">
          Sets: <strong>{completedSets}</strong> (+{completedSets * 10})
        </span>
        <span className="bonus-total">
          Proj: <strong>{projectedScore}</strong>
        </span>
      </div>

      <div className="board-surface">
        <div className="board-main">
          {/* Pattern Lines (Rows 0..4, capacities 1..5) */}
          <div className="pattern-lines">
            {player.patternLines.map((line, row) => {
              const capacity = row + 1;
              const isLegal = canPlaceHere && legalTargetRows.has(row);
              const isAdvisorRow = highlightedTargetRow === row;
              const isHoveringThis = activeHover === row && selectedDraft !== null;

              const previewCount = isHoveringThis
                ? Math.min(selectedDraft.count, capacity - line.count)
                : 0;

              const existingVisual =
                line.color !== null ? TILE_VISUALS[line.color] : null;
              const previewVisual =
                isHoveringThis && selectedDraft !== null
                  ? TILE_VISUALS[selectedDraft.color]
                  : null;

              return (
                <button
                  key={row}
                  type="button"
                  disabled={!isLegal}
                  className={`pattern-row ${isLegal ? 'row-targetable' : ''} ${
                    isAdvisorRow ? 'row-advisor-highlight' : ''
                  }`}
                  onMouseEnter={() => isLegal && setHoveredTarget(row)}
                  onMouseLeave={() => setHoveredTarget(null)}
                  onClick={() => {
                    setHoveredTarget(null);
                    onSelectTarget(row);
                  }}
                  title={isLegal ? `Place on Pattern Line ${row + 1}` : undefined}
                >
                  {Array.from({ length: capacity }).map((_, slotIdx) => {
                    const filledStart = capacity - line.count;
                    const previewStart = filledStart - previewCount;
                    const isFilled = slotIdx >= filledStart;
                    const isPreview =
                      !isFilled && isHoveringThis && slotIdx >= previewStart;

                    const visual = isFilled
                      ? existingVisual
                      : isPreview
                        ? previewVisual
                        : null;
                    const tileColor = isFilled
                      ? line.color
                      : isPreview && selectedDraft !== null
                        ? selectedDraft.color
                        : null;

                    return (
                      <span
                        key={slotIdx}
                        className={`slot-cell ${
                          isFilled
                            ? 'slot-filled bakelite-tile'
                            : isPreview
                              ? 'slot-preview bakelite-tile'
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
                        {tileColor !== null && <TileArtwork color={tileColor} />}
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

        {/* Floor Line (7 penalty slots + live overflow preview) */}
        <div className="floor-wrapper">
          <button
            type="button"
            disabled={!floorLegal}
            className={`floor-line ${floorLegal ? 'floor-targetable' : ''} ${
              highlightedTargetRow === -1 ? 'floor-advisor-highlight' : ''
            }`}
            onMouseEnter={() => floorLegal && setHoveredTarget(-1)}
            onMouseLeave={() => setHoveredTarget(null)}
            onClick={() => {
              setHoveredTarget(null);
              onSelectTarget(-1);
            }}
            title={floorLegal ? 'Dump selected tiles to Floor Line' : undefined}
          >
            {Array.from({ length: MAX_FLOOR_SLOTS }).map((_, idx) => {
              const existingItem = player.floor[idx];
              const previewIdx = idx - player.floor.length;
              const previewItem =
                existingItem === undefined &&
                previewIdx >= 0 &&
                previewIdx < previewFloorItems.length
                  ? previewFloorItems[previewIdx]
                  : undefined;

              const item = existingItem ?? previewItem;
              const isPreview = existingItem === undefined && previewItem !== undefined;
              const visual =
                item !== undefined && item !== 'FIRST_PLAYER'
                  ? TILE_VISUALS[item]
                  : null;

              return (
                <div key={idx} className="floor-slot">
                  <span
                    className={`floor-penalty ${
                      isPreview ? 'floor-penalty-preview' : ''
                    }`}
                  >
                    -{FLOOR_PENALTIES[idx]}
                  </span>
                  <span
                    className={`slot-cell ${
                      item === 'FIRST_PLAYER'
                        ? isPreview
                          ? 'slot-first-player slot-preview'
                          : 'slot-first-player'
                        : visual
                          ? isPreview
                            ? 'slot-preview bakelite-tile'
                            : 'slot-filled bakelite-tile'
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

          {addedFloorPenalty > 0 && (
            <div className="overflow-warning">
              Floor penalty: <strong>-{addedFloorPenalty} pts</strong>
              {excessToLid > 0 ? ` (+${excessToLid} to lid)` : ''}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}