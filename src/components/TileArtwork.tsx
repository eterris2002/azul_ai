import { TileColor } from '../engine/types';

interface TileArtworkProps {
  color: TileColor;
}

/** Authentic Azul bakelite tile motifs (Blue & Red are smooth solid glaze) */
export function TileArtwork({ color }: TileArtworkProps) {
  switch (color) {
    case TileColor.Blue:
    case TileColor.Red:
      return null;

    case TileColor.Yellow:
      // Warm golden-amber tile with terracotta-red arabesque cross motif
      return (
        <svg viewBox="0 0 40 40" className="tile-svg" aria-hidden="true">
          <g fill="none" stroke="#c83219" strokeWidth="2.2" strokeLinecap="round">
            <path d="M20 5 C23 11, 23 14, 20 17 C17 14, 17 11, 20 5 Z" fill="#c83219" />
            <path d="M20 35 C23 29, 23 26, 20 23 C17 26, 17 29, 20 35 Z" fill="#c83219" />
            <path d="M5 20 C11 17, 14 17, 17 20 C14 23, 11 23, 5 20 Z" fill="#c83219" />
            <path d="M35 20 C29 17, 26 17, 23 20 C26 23, 29 23, 35 20 Z" fill="#c83219" />
            <path d="M9 9 Q15 11 15 15 Q11 15 9 9 Z" />
            <path d="M31 9 Q25 11 25 15 Q29 15 31 9 Z" />
            <path d="M9 31 Q15 29 15 25 Q11 25 9 31 Z" />
            <path d="M31 31 Q25 29 25 25 Q29 25 31 31 Z" />
          </g>
          <circle cx="20" cy="20" r="2.6" fill="#c83219" />
        </svg>
      );

    case TileColor.Black:
      // Jet-black tile with pale aqua floral lattice
      return (
        <svg viewBox="0 0 40 40" className="tile-svg" aria-hidden="true">
          <g stroke="#7dd3dc" strokeWidth="1.6" fill="none">
            <line x1="20" y1="6" x2="20" y2="34" />
            <line x1="6" y1="20" x2="34" y2="20" />
            <rect
              x="14"
              y="14"
              width="12"
              height="12"
              transform="rotate(45 20 20)"
            />
          </g>
          <g fill="#7dd3dc">
            <circle cx="11" cy="11" r="2.2" />
            <circle cx="29" cy="11" r="2.2" />
            <circle cx="11" cy="29" r="2.2" />
            <circle cx="29" cy="29" r="2.2" />
            <circle cx="20" cy="7" r="1.8" />
            <circle cx="20" cy="33" r="1.8" />
            <circle cx="7" cy="20" r="1.8" />
            <circle cx="33" cy="20" r="1.8" />
            <circle cx="20" cy="20" r="2.5" />
          </g>
        </svg>
      );

    case TileColor.LightBlue:
      // White ceramic octagon framing an 8-pointed turquoise star
      return (
        <svg viewBox="0 0 40 40" className="tile-svg" aria-hidden="true">
          <polygon
            points="12,3 28,3 37,12 37,28 28,37 12,37 3,28 3,12"
            fill="#f7fbfc"
          />
          <g fill="#22b2c4">
            <polygon points="20,4 22.8,17.2 20,20 17.2,17.2" />
            <polygon points="20,36 22.8,22.8 20,20 17.2,22.8" />
            <polygon points="4,20 17.2,17.2 20,20 17.2,22.8" />
            <polygon points="36,20 22.8,17.2 20,20 22.8,22.8" />
            <polygon points="8.5,8.5 19.2,16.5 20,20 16.5,19.2" />
            <polygon points="31.5,8.5 23.5,19.2 20,20 20.8,16.5" />
            <polygon points="8.5,31.5 16.5,20.8 20,20 19.2,23.5" />
            <polygon points="31.5,31.5 20.8,23.5 20,20 23.5,20.8" />
          </g>
          <circle cx="20" cy="20" r="2.4" fill="#f7fbfc" />
        </svg>
      );
  }
}

/** Ivory ceramic First Player token with cobalt frame */
export function FirstPlayerArtwork() {
  return (
    <svg viewBox="0 0 40 40" className="tile-svg" aria-hidden="true">
      <rect
        x="4"
        y="4"
        width="32"
        height="32"
        rx="4"
        fill="none"
        stroke="#1c3f6e"
        strokeWidth="2.2"
      />
      <circle
        cx="20"
        cy="20"
        r="12"
        fill="none"
        stroke="#1c3f6e"
        strokeWidth="1.5"
      />
      <text
        x="20"
        y="26.5"
        textAnchor="middle"
        fontFamily="Cinzel, Georgia, serif"
        fontWeight="800"
        fontSize="19"
        fill="#1c3f6e"
      >
        1
      </text>
    </svg>
  );
}