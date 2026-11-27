import { useMemo } from 'react';

import type { Spot, Trailer, TrailerKind } from '../model';
import {
  blockedBy,
  computeDwell,
  hoursSinceLastMove,
  isUnpluggedReeferAlert,
  snowDepthFraction,
  type MoveLeg,
} from '../domain/rules';

export type YardLens = 'dwell' | 'kind' | 'load' | 'carrier' | 'blocked';
export type YardRole = 'manager' | 'crew';

export interface YardPalette {
  dark: boolean;
  asphalt: string;
  asphaltPanel: string;
  bayStroke: string;
  bayFill: string;
  bayInactive: string;
  buildingFill: string;
  buildingStroke: string;
  floodlight: string;
  ink: string;
  inkMuted: string;
  snow: string;
  plugCyan: string;
  alertAmber: string;
  moveArrow: string;
  tractor: string;
  accent: string;
  kindColors: Record<TrailerKind, string>;
  loadColors: Record<Trailer['loadState'], string>;
  carrierColors: string[];
}

export function getYardPalette(dark: boolean): YardPalette {
  return dark
    ? {
        dark: true,
        asphalt: '#0c111b',
        asphaltPanel: '#121927',
        bayStroke: 'rgba(148, 163, 184, 0.22)',
        bayFill: 'rgba(30, 41, 59, 0.42)',
        bayInactive: 'rgba(15, 23, 42, 0.85)',
        buildingFill: '#171f30',
        buildingStroke: 'rgba(148, 163, 184, 0.35)',
        floodlight: 'rgba(251, 191, 36, 0.13)',
        ink: '#e2e8f0',
        inkMuted: '#94a3b8',
        snow: '#f1f5f9',
        plugCyan: '#22d3ee',
        alertAmber: '#f59e0b',
        moveArrow: '#818cf8',
        tractor: '#f8fafc',
        accent: '#6366f1',
        kindColors: {
          dry: '#4f46e5',
          reefer: '#0891b2',
          container: '#7c3aed',
          flatbed: '#b45309',
        },
        loadColors: {
          loaded: '#4f46e5',
          partial: '#0891b2',
          empty: '#475569',
        },
        carrierColors: ['#6366f1', '#06b6d4', '#8b5cf6', '#d97706', '#0ea5e9', '#a855f7', '#64748b'],
      }
    : {
        dark: false,
        asphalt: '#dce3ee',
        asphaltPanel: '#ced7e6',
        bayStroke: 'rgba(51, 65, 85, 0.25)',
        bayFill: 'rgba(255, 255, 255, 0.48)',
        bayInactive: 'rgba(148, 163, 184, 0.45)',
        buildingFill: '#b8c4d6',
        buildingStroke: 'rgba(51, 65, 85, 0.35)',
        floodlight: 'rgba(245, 158, 11, 0.11)',
        ink: '#0f172a',
        inkMuted: '#475569',
        snow: '#ffffff',
        plugCyan: '#0284c7',
        alertAmber: '#d97706',
        moveArrow: '#4338ca',
        tractor: '#1e1b4b',
        accent: '#4f46e5',
        kindColors: {
          dry: '#4338ca',
          reefer: '#0e7490',
          container: '#6d28d9',
          flatbed: '#b45309',
        },
        loadColors: {
          loaded: '#4338ca',
          partial: '#0e7490',
          empty: '#64748b',
        },
        carrierColors: ['#4338ca', '#0284c7', '#7c3aed', '#b45309', '#0369a1', '#9333ea', '#475569'],
      };
}

export interface DecoratedTrailer {
  trailer: Trailer;
  spot: Spot;
  snowHours: number;
  snowFraction: number;
  dwellHours: number;
  overFreeTime: boolean;
  dwellCharge: number;
  unpluggedAlert: boolean;
  blocker: Trailer | null;
  isBlocker: boolean;
  fillColor: string;
}

export function useDecoratedYard(
  spots: Spot[],
  trailers: Trailer[],
  lens: YardLens,
  palette: YardPalette,
  now: Date,
) {
  return useMemo(() => {
    const spotMap = new Map(spots.map((s) => [s.id, s]));
    const carriers = Array.from(new Set(trailers.map((t) => t.carrierName))).sort();
    const carrierIdx = new Map(carriers.map((c, i) => [c, i]));

    const blockerIds = new Set<string>();
    const blockerMap = new Map<string, Trailer | null>();
    for (const t of trailers) {
      const b = blockedBy(t, spots, trailers);
      blockerMap.set(t.id, b);
      if (b) blockerIds.add(b.id);
    }

    const items: DecoratedTrailer[] = [];
    for (const trailer of trailers) {
      if (trailer.status === 'departed' || !trailer.spotId) continue;
      const spot = spotMap.get(trailer.spotId);
      if (!spot) continue;
      const snowHours = hoursSinceLastMove(trailer, now);
      const snowFraction = snowDepthFraction(snowHours);
      const dwell = computeDwell(trailer, now);
      const unpluggedAlert = isUnpluggedReeferAlert(trailer, now);
      const blocker = blockerMap.get(trailer.id) ?? null;
      const isBlocker = blockerIds.has(trailer.id);

      let fillColor = palette.kindColors[trailer.kind];
      if (lens === 'dwell') {
        if (dwell.overFreeTime) fillColor = palette.alertAmber;
        else if (dwell.dwellHours >= 24) fillColor = palette.plugCyan;
        else fillColor = palette.accent;
      } else if (lens === 'load') {
        fillColor = palette.loadColors[trailer.loadState];
      } else if (lens === 'carrier') {
        const idx = carrierIdx.get(trailer.carrierName) ?? 0;
        fillColor = palette.carrierColors[idx % palette.carrierColors.length];
      } else if (lens === 'blocked') {
        if (blocker) fillColor = palette.alertAmber;
        else if (isBlocker) fillColor = palette.plugCyan;
        else fillColor = palette.dark ? '#283449' : '#94a3b8';
      }

      items.push({
        trailer,
        spot,
        snowHours,
        snowFraction,
        dwellHours: dwell.dwellHours,
        overFreeTime: dwell.overFreeTime,
        dwellCharge: dwell.charge,
        unpluggedAlert,
        blocker,
        isBlocker,
        fillColor,
      });
    }

    return { items, carriers };
  }, [spots, trailers, lens, palette, now]);
}

export interface YardSceneProps {
  spots: Spot[];
  trailers: Trailer[];
  legs: MoveLeg[];
  lens: YardLens;
  role: YardRole;
  activeSub: string;
  selectedId: string | null;
  onSelect: (trailerId: string | null) => void;
  now: Date;
  reducedMotion: boolean;
}
