import { TileColor } from '../engine/types';

export interface TileVisual {
  name: string;
  short: string;
  bg: string;
  border: string;
  text: string;
  symbol: string;
}

export const TILE_VISUALS: Record<TileColor, TileVisual> = {
  [TileColor.Blue]: {
    name: 'Blue',
    short: 'B',
    bg: '#1d6fd6',
    border: '#60a5fa',
    text: '#ffffff',
    symbol: '◆',
  },
  [TileColor.Yellow]: {
    name: 'Yellow',
    short: 'Y',
    bg: '#eab308',
    border: '#fde047',
    text: '#422006',
    symbol: '✦',
  },
  [TileColor.Red]: {
    name: 'Red',
    short: 'R',
    bg: '#dc2626',
    border: '#f87171',
    text: '#ffffff',
    symbol: '●',
  },
  [TileColor.Black]: {
    name: 'Black',
    short: 'K',
    bg: '#1e293b',
    border: '#64748b',
    text: '#94a3b8',
    symbol: '❖',
  },
  [TileColor.LightBlue]: {
    name: 'Light Blue',
    short: 'L',
    bg: '#06b6d4',
    border: '#67e8f9',
    text: '#083344',
    symbol: '❄',
  },
};