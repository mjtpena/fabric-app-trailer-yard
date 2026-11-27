import { date, entity, int, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', { policy: (claims, item) => claims.sub.eq(item.requestedBy) })
@role('authenticated', 'update', { exclude: ['requestedBy', 'requestedAt'] })
@role('authenticated', 'delete', { policy: (claims, item) => claims.sub.eq(item.requestedBy) })
export class YardMove {
  @uuid()
  id!: string;

  @uuid()
  trailerId!: string;

  @uuid({ optional: true })
  fromSpotId?: string;

  @uuid()
  toSpotId!: string;

  @int()
  priority!: number;

  @text({ min: 2, max: 80 })
  reason!: string;

  @text({ min: 1, max: 80 })
  requestedBy!: string;

  @date()
  requestedAt!: Date;

  @text({ max: 80, optional: true })
  assignedTo?: string;

  @date({ optional: true })
  startedAt?: Date;

  @date({ optional: true })
  doneAt?: Date;
}
