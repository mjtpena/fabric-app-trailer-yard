import { boolean, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

export type SpotZone = 'door-row' | 'staging' | 'overflow' | 'long-term';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create')
@role('authenticated', 'update')
@role('authenticated', 'delete')
export class Spot {
  @uuid()
  id!: string;

  @text({ min: 1, max: 8 })
  code!: string;

  @set('door-row', 'staging', 'overflow', 'long-term')
  zone!: SpotZone;

  @int()
  x!: number;

  @int()
  y!: number;

  @int()
  lane!: number;

  @int()
  depth!: number;

  @boolean()
  hasPlug!: boolean;

  @boolean()
  active!: boolean;
}
