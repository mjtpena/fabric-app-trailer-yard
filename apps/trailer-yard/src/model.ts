/**
 * App data types and runtime entity definitions. Keep in step with rayfin/data/*.ts.
 */
import type { EntityDefs } from '@x10/shared/data';
import { AppMarkerDef, PersonDef, type AppMarker, type Person } from '@x10/shared/identity';

export type SpotZone = 'door-row' | 'staging' | 'overflow' | 'long-term';
export type TrailerKind = 'dry' | 'reefer' | 'flatbed' | 'container';
export type LoadState = 'loaded' | 'empty' | 'partial';
export type TrailerStatus = 'at-gate' | 'parked' | 'moving' | 'at-door' | 'departed';

export const limits = {
  spotCode: { min: 1, max: 8 },
  plate: { min: 2, max: 12 },
  carrierName: { min: 2, max: 80 },
  contents: { max: 60 },
  moveReason: { min: 2, max: 80 },
} as const;

export interface Spot {
  id: string;
  code: string;
  zone: SpotZone;
  x: number;
  y: number;
  lane: number;
  depth: number;
  hasPlug: boolean;
  active: boolean;
}

export interface Trailer {
  id: string;
  plate: string;
  carrierName: string;
  kind: TrailerKind;
  loadState: LoadState;
  contents: string | null;
  setpointC: number | null;
  plugged: boolean;
  arrivedAt: string;
  departBy: string | null;
  departedAt: string | null;
  spotId: string | null;
  status: TrailerStatus;
  lastMovedAt: string;
}

export interface YardMove {
  id: string;
  trailerId: string;
  fromSpotId: string | null;
  toSpotId: string;
  priority: number;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  assignedTo: string | null;
  startedAt: string | null;
  doneAt: string | null;
}

export type Schema = {
  Person: Person;
  AppMarker: AppMarker;
  Spot: Spot;
  Trailer: Trailer;
  YardMove: YardMove;
};

export const defs: EntityDefs<Schema> = {
  Person: PersonDef,
  AppMarker: AppMarkerDef,
  Spot: {
    name: 'Spot',
    fields: {
      id: 'uuid',
      code: 'text',
      zone: 'set',
      x: 'int',
      y: 'int',
      lane: 'int',
      depth: 'int',
      hasPlug: 'bool',
      active: 'bool',
    },
  },
  Trailer: {
    name: 'Trailer',
    fields: {
      id: 'uuid',
      plate: 'text',
      carrierName: 'text',
      kind: 'set',
      loadState: 'set',
      contents: 'text',
      setpointC: 'decimal',
      plugged: 'bool',
      arrivedAt: 'date',
      departBy: 'date',
      departedAt: 'date',
      spotId: 'uuid',
      status: 'set',
      lastMovedAt: 'date',
    },
  },
  YardMove: {
    name: 'YardMove',
    fields: {
      id: 'uuid',
      trailerId: 'uuid',
      fromSpotId: 'uuid',
      toSpotId: 'uuid',
      priority: 'int',
      reason: 'text',
      requestedBy: 'text',
      requestedAt: 'date',
      assignedTo: 'text',
      startedAt: 'date',
      doneAt: 'date',
    },
  },
};
