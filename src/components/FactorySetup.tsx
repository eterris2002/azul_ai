import { useMemo, useState } from 'react';
import {
  type ColorCounts,
  type GameState,
  NUM_COLORS,
  TILES_PER_FACTORY,
  type TileColor,
} from '../engine/types';
import { emptyColorCounts, totalInCounts } from '../engine/state';
import { TILE_VISUALS } from './tileStyles';
import { TileArtwork } from './TileArtwork';

interface FactorySetupProps {
  state: GameState;
  onConfirm: (factories: ColorCounts[]) => void;
  onRandomFill: () => void;
}

export function FactorySetup({
  state,
  onConfirm,
  onRandomFill,
}: FactorySetupProps) {
  const numFactories = state.factories.length;
  const [draft, setDraft] = useState<TileColor[][]>(() =>
    Array.from({ length: numFactories }, () => [])
  );
  const [activeFactory, setActiveFactory] = useState(0);

  const availablePool = useMemo<ColorCounts>(() => {
    return [
      state.bag[0] + state.lid[0],
      state.bag[1] + state.lid[1],
      state.bag[2] + state.lid[2],
      state.bag[3] + state.lid[3],
      state.bag[4] + state.lid[4],
    ];
  }, [state.bag, state.lid]);

  const usedCounts = useMemo<ColorCounts>(() => {
    const counts = emptyColorCounts();
    for (const factory of draft) {
      for (const color of factory) {
        counts[color] += 1;
      }
    }
    return counts;
  }, [draft]);

  const totalPlaced = totalInCounts(usedCounts);
  const totalAvailable = totalInCounts(availablePool);
  const targetTotal = Math.min(numFactories * TILES_PER_FACTORY, totalAvailable);
  const isReady = totalPlaced === targetTotal && totalPlaced > 0;

  const findNextOpenFactory = (
    nextDraft: TileColor[][],
    startIdx: number
  ): number => {
    for (let offset = 0; offset < numFactories; offset++) {
      const idx = (startIdx + offset) % numFactories;
      if (nextDraft[idx].length < TILES_PER_FACTORY) return idx;
    }
    return startIdx;
  };

  const handleAddColor = (color: TileColor) => {
    if (usedCounts[color] >= availablePool[color]) return;
    const targetIdx =
      draft[activeFactory].length < TILES_PER_FACTORY
        ? activeFactory
        : findNextOpenFactory(draft, activeFactory);

    if (draft[targetIdx].length >= TILES_PER_FACTORY) return;

    const nextDraft = draft.map((f, i) =>
      i === targetIdx ? [...f, color] : f
    );
    setDraft(nextDraft);

    if (nextDraft[targetIdx].length >= TILES_PER_FACTORY) {
      setActiveFactory(findNextOpenFactory(nextDraft, (targetIdx + 1) % numFactories));
    } else {
      setActiveFactory(targetIdx);
    }
  };

  const handleRemoveTile = (fIdx: number, tIdx: number) => {
    const nextDraft = draft.map((f, i) =>
      i === fIdx ? f.filter((_, idx) => idx !== tIdx) : f
    );
    setDraft(nextDraft);
    setActiveFactory(fIdx);
  };

  const handleClear = () => {
    setDraft(Array.from({ length: numFactories }, () => []));
    setActiveFactory(0);
  };

  const handleConfirm = () => {
    if (!isReady) return;
    const factories: ColorCounts[] = draft.map((tiles) => {
      const counts = emptyColorCounts();
      for (const c of tiles) counts[c] += 1;
      return counts;
    });
    onConfirm(factories);
  };

  return (
    <section className="setup-panel">
      <div className="setup-header">
        <div>
          <h2>Round {state.round} — Enter Factory Tiles</h2>
          <p className="setup-sub">
            Tap tile colors below ({totalPlaced}/{targetTotal} placed). Click any
            placed tile to remove it.
          </p>
        </div>
        <div className="setup-actions">
          <button
            type="button"
            className="btn-outline"
            onClick={onRandomFill}
            title="Auto-deal from bag for quick testing"
          >
            Random Fill
          </button>
          <button
            type="button"
            className="btn-outline"
            onClick={handleClear}
            disabled={totalPlaced === 0}
          >
            Clear
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!isReady}
            onClick={handleConfirm}
          >
            Start Round
          </button>
        </div>
      </div>

      <div className="factories-row">
        {draft.map((tiles, fIdx) => {
          const isActive = fIdx === activeFactory && tiles.length < TILES_PER_FACTORY;
          return (
            <div
              key={fIdx}
              className={`factory-disc factory-setup-disc ${
                isActive ? 'factory-active-input' : ''
              }`}
              onClick={() => setActiveFactory(fIdx)}
            >
              <span className="factory-label">F{fIdx + 1}</span>
              <div className="factory-grid">
                {Array.from({ length: TILES_PER_FACTORY }).map((_, slotIdx) => {
                  const color = tiles[slotIdx];
                  if (color === undefined) {
                    return <span key={slotIdx} className="setup-empty-slot" />;
                  }
                  const visual = TILE_VISUALS[color];
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      className="tile-btn bakelite-tile"
                      style={{
                        background: visual.bgGradient,
                        borderColor: visual.border,
                      }}
                      title="Click to remove tile"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveTile(fIdx, slotIdx);
                      }}
                    >
                      <TileArtwork color={color} />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="palette-bar">
        {Array.from({ length: NUM_COLORS }).map((_, c) => {
          const color = c as TileColor;
          const visual = TILE_VISUALS[color];
          const remaining = availablePool[c] - usedCounts[c];
          const disabled = remaining <= 0 || totalPlaced >= targetTotal;

          return (
            <button
              key={c}
              type="button"
              disabled={disabled}
              className="palette-btn"
              onClick={() => handleAddColor(color)}
            >
              <span
                className="palette-swatch bakelite-tile"
                style={{
                  background: visual.bgGradient,
                  borderColor: visual.border,
                }}
              >
                <TileArtwork color={color} />
              </span>
              <span className="palette-meta">
                <strong>{visual.name}</strong>
                <span>{remaining} left</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}