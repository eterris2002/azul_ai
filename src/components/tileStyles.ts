import { TileColor } from '../engine/types';

export interface TileVisual {
  name: string;
  bg: string;
  bgGradient: string;
  border: string;
}

export const TILE_VISUALS: Record<TileColor, TileVisual> = {
  [TileColor.Blue]: {
    name: 'Blue',
    bg: '#1663b8',
    bgGradient: 'linear-gradient(145deg, #2780db 0%, #145aa8 65%, #0e4380 100%)',
    border: '#0d3e78',
  },
  [TileColor.Yellow]: {
    name: 'Yellow',
    bg: '#f2b705',
    bgGradient: 'linear-gradient(145deg, #fcd138 0%, #eab008 65%, #cf9000 100%)',
    border: '#b57b00',
  },
  [TileColor.Red]: {
    name: 'Red',
    bg: '#d92626',
    bgGradient: 'linear-gradient(145deg, #ef3b32 0%, #d42020 65%, #a31515 100%)',
    border: '#8f1212',
  },
  [TileColor.Black]: {
    name: 'Black',
    bg: '#1c1f24',
    bgGradient: 'linear-gradient(145deg, #323740 0%, #191c21 65%, #0d0f12 100%)',
    border: '#0a0b0d',
  },
  [TileColor.LightBlue]: {
    name: 'Light Blue',
    bg: '#22b2c4',
    bgGradient: 'linear-gradient(145deg, #39cadb 0%, #1eaec0 65%, #158b9c 100%)',
    border: '#127a8a',
  },
};