import { boolean, date, decimal, entity, role, set, text, uuid } from '@microsoft/rayfin-core';

export type TrailerKind = 'dry' | 'reefer' | 'flatbed' | 'container';
export type LoadState = 'loaded' | 'empty' | 'partial';
export type TrailerStatus = 'at-gate' | 'parked' | 'moving' | 'at-door' | 'departed';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create')
@role('authenticated', 'update')
@role('authenticated', 'delete')
export class Trailer {
  @uuid()
  id!: string;

  @text({ min: 2, max: 12 })
  plate!: string;

  @text({ min: 2, max: 80 })
  carrierName!: string;

  @set('dry', 'reefer', 'flatbed', 'container')
  kind!: TrailerKind;

  @set('loaded', 'empty', 'partial')
  loadState!: LoadState;

  @text({ max: 60, optional: true })
  contents?: string;

  @decimal({ optional: true })
  setpointC?: number;

  @boolean()
  plugged!: boolean;

  @date()
  arrivedAt!: Date;

  @date({ optional: true })
  departBy?: Date;

  @date({ optional: true })
  departedAt?: Date;

  @uuid({ optional: true })
  spotId?: string;

  @set('at-gate', 'parked', 'moving', 'at-door', 'departed')
  status!: TrailerStatus;

  @date()
  lastMovedAt!: Date;
}
