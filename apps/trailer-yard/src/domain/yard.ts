import { PermissionError, RuleError, type DataStore } from '@x10/shared/data';
import type { Person } from '@x10/shared/identity';

import {
  limits,
  type LoadState,
  type Schema,
  type Spot,
  type SpotZone,
  type Trailer,
  type TrailerKind,
  type YardMove,
} from '../model';
import { nearestOverflowSpots, suggestSpot, yardOccupancy } from './rules';

export interface YardSnapshot {
  spots: Spot[];
  trailers: Trailer[];
  moves: YardMove[];
}

export async function loadYard(store: DataStore<Schema>): Promise<YardSnapshot> {
  const [spots, trailers, moves] = await Promise.all([
    store.repo('Spot').list({ orderBy: { field: 'code', dir: 'asc' } }),
    store.repo('Trailer').list({ orderBy: { field: 'arrivedAt', dir: 'desc' } }),
    store.repo('YardMove').list({ orderBy: { field: 'requestedAt', dir: 'asc' } }),
  ]);
  return { spots, trailers, moves };
}

export interface CheckInInput {
  plate: string;
  carrierName: string;
  kind: TrailerKind;
  loadState: LoadState;
  contents?: string;
  setpointC?: number | null;
  departBy?: string | null;
  spotId?: string | null;
}

export interface CheckInResult {
  trailer: Trailer;
  heldAtGate: boolean;
  unpluggedFlag: boolean;
  overflowSuggestions: Spot[];
}

/** Rule 1 & Rule 5: Gate check-in. Rejects duplicate active plates; holds at >= 95% occupancy. */
export async function checkInTrailer(
  store: DataStore<Schema>,
  _me: Person,
  input: CheckInInput,
  now = new Date(),
): Promise<CheckInResult> {
  const plate = input.plate.trim().toUpperCase();
  const carrierName = input.carrierName.trim();
  const contents = input.contents?.trim() || null;

  if (plate.length < limits.plate.min || plate.length > limits.plate.max) {
    throw new RuleError(`Plate must be ${limits.plate.min}–${limits.plate.max} characters.`);
  }
  if (carrierName.length < limits.carrierName.min || carrierName.length > limits.carrierName.max) {
    throw new RuleError(`Carrier name must be ${limits.carrierName.min}–${limits.carrierName.max} characters.`);
  }
  if (contents && contents.length > limits.contents.max) {
    throw new RuleError(`Contents must be at most ${limits.contents.max} characters.`);
  }

  const [spots, trailers] = await Promise.all([
    store.repo('Spot').list(),
    store.repo('Trailer').list(),
  ]);

  // Rule 5: Reject plate already active in the yard
  const duplicate = trailers.find(
    (t) => t.status !== 'departed' && t.plate.trim().toUpperCase() === plate,
  );
  if (duplicate) {
    throw new RuleError(`Trailer ${plate} is already in the yard (${duplicate.status}).`);
  }

  // Rule 5: Occupancy >= 95% holds arrival at gate and returns nearest overflow spots
  const occ = yardOccupancy(spots, trailers);
  if (occ.isFull) {
    const overflowSuggestions = nearestOverflowSpots(spots, trailers, 3);
    const held = await store.repo('Trailer').create({
      plate,
      carrierName,
      kind: input.kind,
      loadState: input.loadState,
      contents,
      setpointC: input.kind === 'reefer' ? (input.setpointC ?? -18) : null,
      plugged: false,
      arrivedAt: now.toISOString(),
      departBy: input.departBy || null,
      departedAt: null,
      spotId: null,
      status: 'at-gate',
      lastMovedAt: now.toISOString(),
    });
    return { trailer: held, heldAtGate: true, unpluggedFlag: input.kind === 'reefer', overflowSuggestions };
  }

  // Choose requested spot or compute Rule 1 suggestion
  let chosenSpot: Spot | null = null;
  let unpluggedFlag = false;

  if (input.spotId) {
    const spot = spots.find((s) => s.id === input.spotId && s.active);
    if (!spot) throw new RuleError('Selected spot is not active.');
    const taken = trailers.some((t) => t.status !== 'departed' && t.spotId === spot.id);
    if (taken) throw new RuleError(`Spot ${spot.code} is already occupied.`);
    chosenSpot = spot;
    unpluggedFlag = input.kind === 'reefer' && !spot.hasPlug;
  } else {
    const suggestion = suggestSpot(
      { kind: input.kind, loadState: input.loadState, departBy: input.departBy || null },
      spots,
      trailers,
    );
    if (!suggestion) throw new RuleError('No active free spots available.');
    chosenSpot = suggestion.spot;
    unpluggedFlag = suggestion.unpluggedFlag;
  }

  const trailer = await store.repo('Trailer').create({
    plate,
    carrierName,
    kind: input.kind,
    loadState: input.loadState,
    contents,
    setpointC: input.kind === 'reefer' ? (input.setpointC ?? -18) : null,
    plugged: input.kind === 'reefer' && chosenSpot.hasPlug,
    arrivedAt: now.toISOString(),
    departBy: input.departBy || null,
    departedAt: null,
    spotId: chosenSpot.id,
    status: chosenSpot.zone === 'door-row' ? 'at-door' : 'parked',
    lastMovedAt: now.toISOString(),
  });

  return { trailer, heldAtGate: false, unpluggedFlag, overflowSuggestions: [] };
}

/** Gate check-out: marks trailer departed and frees its spot. */
export async function checkOutTrailer(
  store: DataStore<Schema>,
  _me: Person,
  trailerId: string,
  now = new Date(),
): Promise<Trailer> {
  const trailer = await store.repo('Trailer').get(trailerId);
  if (!trailer) throw new RuleError('Trailer not found.');
  if (trailer.status === 'departed') throw new RuleError('Trailer has already departed.');

  return store.repo('Trailer').update(trailer.id, {
    status: 'departed',
    spotId: null,
    plugged: false,
    departedAt: now.toISOString(),
    lastMovedAt: now.toISOString(),
  });
}

/** Toggle reefer shore-power plug state. */
export async function toggleReeferPlug(
  store: DataStore<Schema>,
  _me: Person,
  trailerId: string,
  plugged: boolean,
): Promise<Trailer> {
  const trailer = await store.repo('Trailer').get(trailerId);
  if (!trailer) throw new RuleError('Trailer not found.');
  if (trailer.kind !== 'reefer') throw new RuleError('Only reefer trailers use shore power.');

  if (plugged) {
    if (!trailer.spotId) throw new RuleError('Trailer must be parked at a plug bay first.');
    const spot = await store.repo('Spot').get(trailer.spotId);
    if (!spot?.hasPlug) {
      throw new RuleError(`Spot ${spot?.code ?? ''} has no power plug. Move trailer to a plug bay.`);
    }
  }
  return store.repo('Trailer').update(trailer.id, { plugged });
}

export interface RequestMoveInput {
  trailerId: string;
  toSpotId: string;
  priority: number;
  reason: string;
  assignedTo?: string | null;
}

/** Request a yard jockey move (YardMove create). */
export async function requestMove(
  store: DataStore<Schema>,
  me: Person,
  input: RequestMoveInput,
  now = new Date(),
): Promise<YardMove> {
  const reason = input.reason.trim();
  if (reason.length < limits.moveReason.min || reason.length > limits.moveReason.max) {
    throw new RuleError(`Reason must be ${limits.moveReason.min}–${limits.moveReason.max} characters.`);
  }
  const priority = Math.max(1, Math.min(3, Math.round(input.priority)));

  const [trailer, targetSpot, trailers] = await Promise.all([
    store.repo('Trailer').get(input.trailerId),
    store.repo('Spot').get(input.toSpotId),
    store.repo('Trailer').list(),
  ]);

  if (!trailer || trailer.status === 'departed') throw new RuleError('Trailer is not active in the yard.');
  if (!targetSpot || !targetSpot.active) throw new RuleError('Destination spot is not active.');
  if (trailer.spotId === targetSpot.id) throw new RuleError('Trailer is already in that spot.');

  const occupiedBy = trailers.find(
    (t) => t.status !== 'departed' && t.id !== trailer.id && t.spotId === targetSpot.id,
  );
  if (occupiedBy) {
    throw new RuleError(`Destination ${targetSpot.code} is occupied by ${occupiedBy.plate}.`);
  }

  return store.repo('YardMove').create({
    trailerId: trailer.id,
    fromSpotId: trailer.spotId,
    toSpotId: targetSpot.id,
    priority,
    reason,
    requestedBy: me.sub,
    requestedAt: now.toISOString(),
    assignedTo: input.assignedTo ?? null,
    startedAt: null,
    doneAt: null,
  });
}

/** Claim / start a move as jockey. */
export async function startMove(
  store: DataStore<Schema>,
  me: Person,
  moveId: string,
  now = new Date(),
): Promise<YardMove> {
  const move = await store.repo('YardMove').get(moveId);
  if (!move) throw new RuleError('Move not found.');
  if (move.doneAt) throw new RuleError('Move is already completed.');
  if (move.assignedTo && move.assignedTo !== me.sub && !me.isAdmin) {
    throw new PermissionError('Only the assigned jockey or a yard manager can start this move.');
  }

  await store.repo('Trailer').update(move.trailerId, { status: 'moving' });
  return store.repo('YardMove').update(move.id, {
    assignedTo: move.assignedTo ?? me.sub,
    startedAt: move.startedAt ?? now.toISOString(),
  });
}

/** Complete a yard move: relocates trailer, resets lastMovedAt (sweeps snow), plugs reefer if plug bay. */
export async function completeMove(
  store: DataStore<Schema>,
  me: Person,
  moveId: string,
  now = new Date(),
): Promise<YardMove> {
  const move = await store.repo('YardMove').get(moveId);
  if (!move) throw new RuleError('Move not found.');
  if (move.doneAt) throw new RuleError('Move is already completed.');
  if (move.assignedTo && move.assignedTo !== me.sub && !me.isAdmin) {
    throw new PermissionError('Only the assigned jockey or a yard manager can complete this move.');
  }

  const [trailer, targetSpot] = await Promise.all([
    store.repo('Trailer').get(move.trailerId),
    store.repo('Spot').get(move.toSpotId),
  ]);
  if (!trailer) throw new RuleError('Trailer not found.');
  if (!targetSpot) throw new RuleError('Destination spot not found.');

  await store.repo('Trailer').update(trailer.id, {
    spotId: targetSpot.id,
    status: targetSpot.zone === 'door-row' ? 'at-door' : 'parked',
    plugged: trailer.kind === 'reefer' ? targetSpot.hasPlug : false,
    lastMovedAt: now.toISOString(),
  });

  return store.repo('YardMove').update(move.id, {
    assignedTo: move.assignedTo ?? me.sub,
    startedAt: move.startedAt ?? now.toISOString(),
    doneAt: now.toISOString(),
  });
}

/** Admin-only: toggle spot active/inactive or plug availability in Yard plan. */
export async function updateSpot(
  store: DataStore<Schema>,
  me: Person,
  spotId: string,
  patch: Partial<Pick<Spot, 'active' | 'hasPlug' | 'zone'>>,
): Promise<Spot> {
  if (!me.isAdmin) {
    throw new PermissionError('Only yard managers can edit yard spots.');
  }
  return store.repo('Spot').update(spotId, patch);
}

/** Admin-only: add a new spot to the yard plan. */
export async function createSpot(
  store: DataStore<Schema>,
  me: Person,
  input: { code: string; zone: SpotZone; x: number; y: number; lane: number; depth: number; hasPlug: boolean },
): Promise<Spot> {
  if (!me.isAdmin) {
    throw new PermissionError('Only yard managers can add yard spots.');
  }
  const code = input.code.trim().toUpperCase();
  if (code.length < limits.spotCode.min || code.length > limits.spotCode.max) {
    throw new RuleError(`Spot code must be ${limits.spotCode.min}–${limits.spotCode.max} characters.`);
  }
  return store.repo('Spot').create({
    code,
    zone: input.zone,
    x: input.x,
    y: input.y,
    lane: input.lane,
    depth: input.depth,
    hasPlug: input.hasPlug,
    active: true,
  });
}
