import { FIXED_NOW, testStore } from '@x10/shared/test';

import { personas } from '../app.config';
import { defs, type Spot, type Trailer, type YardMove } from '../model';
import { seed } from '../seed';
import { YARD_CONFIG } from './config';
import {
  blockedBy,
  computeDwell,
  hoursSinceLastMove,
  isUnpluggedReeferAlert,
  orderMoveQueue,
  snowDepthFraction,
  suggestSpot,
  yardOccupancy,
} from './rules';
import { checkInTrailer, completeMove, loadYard, requestMove, updateSpot } from './yard';

function makeSpot(overrides: Partial<Spot> & { id: string; code: string }): Spot {
  return {
    zone: 'staging',
    x: 20,
    y: 50,
    lane: 1,
    depth: 1,
    hasPlug: false,
    active: true,
    ...overrides,
  };
}

function makeTrailer(overrides: Partial<Trailer> & { id: string; plate: string }): Trailer {
  return {
    carrierName: 'Northstar Freight',
    kind: 'dry',
    loadState: 'loaded',
    contents: 'General freight',
    setpointC: null,
    plugged: false,
    arrivedAt: new Date(FIXED_NOW.getTime() - 4 * 3_600_000).toISOString(),
    departBy: new Date(FIXED_NOW.getTime() + 12 * 3_600_000).toISOString(),
    departedAt: null,
    spotId: null,
    status: 'parked',
    lastMovedAt: new Date(FIXED_NOW.getTime() - 4 * 3_600_000).toISOString(),
    ...overrides,
  };
}

describe('Trailer Yard pure rules', () => {
  it('AC1: reefers are only suggested plug spots while any plug is free, and flagged when all plugs are taken', () => {
    const spots: Spot[] = [
      makeSpot({ id: 'd1', code: 'D01', zone: 'door-row', x: 10, y: 10, lane: 101, hasPlug: false }),
      makeSpot({ id: 'p1', code: 'P01', zone: 'staging', x: 100, y: 80, lane: 201, hasPlug: true }),
      makeSpot({ id: 's1', code: 'A01F', zone: 'staging', x: 15, y: 20, lane: 1, hasPlug: false }),
    ];

    // Even though P01 is farther than D01/A01F, reefer MUST be suggested P01
    const withFreePlug = suggestSpot({ kind: 'reefer', loadState: 'loaded', departBy: null }, spots, []);
    expect(withFreePlug?.spot.id).toBe('p1');
    expect(withFreePlug?.unpluggedFlag).toBe(false);

    // Occupy P01 -> reefer falls back to non-plug spot and is flagged unplugged
    const occupyingReefer = makeTrailer({ id: 't1', plate: 'RF-100', kind: 'reefer', spotId: 'p1', plugged: true });
    const noFreePlug = suggestSpot(
      { kind: 'reefer', loadState: 'loaded', departBy: null },
      spots,
      [occupyingReefer],
    );
    expect(noFreePlug).not.toBeNull();
    expect(noFreePlug?.spot.hasPlug).toBe(false);
    expect(noFreePlug?.unpluggedFlag).toBe(true);
  });

  it('Rule 1: empties prefer overflow and blocking a sooner-departing depth-2 trailer adds BLOCK_PENALTY', () => {
    const spots: Spot[] = [
      makeSpot({ id: 'a1f', code: 'A01F', zone: 'staging', x: 20, y: 20, lane: 1, depth: 1 }),
      makeSpot({ id: 'a1b', code: 'A01B', zone: 'staging', x: 20, y: 30, lane: 1, depth: 2 }),
      makeSpot({ id: 'a2f', code: 'A02F', zone: 'staging', x: 40, y: 20, lane: 2, depth: 1 }),
      makeSpot({ id: 'o1', code: 'O01', zone: 'overflow', x: 120, y: 110, lane: 301, depth: 1 }),
    ];
    const backTrailer = makeTrailer({
      id: 'tb',
      plate: 'TR-10',
      spotId: 'a1b',
      departBy: new Date(FIXED_NOW.getTime() + 2 * 3_600_000).toISOString(),
    });

    // Loaded trailer departing in 24h should avoid A01F (would block TR-10) and choose A02F
    const loadedSuggestion = suggestSpot(
      {
        kind: 'dry',
        loadState: 'loaded',
        departBy: new Date(FIXED_NOW.getTime() + 24 * 3_600_000).toISOString(),
      },
      spots,
      [backTrailer],
      { ...spots[0], x: 20, y: 10 },
    );
    expect(loadedSuggestion?.spot.id).toBe('a2f');
    expect(loadedSuggestion?.wouldBlock).toBe(false);

    // Empty trailer prefers overflow O01
    const emptySuggestion = suggestSpot(
      { kind: 'dry', loadState: 'empty', departBy: null },
      spots,
      [backTrailer],
    );
    expect(emptySuggestion?.spot.id).toBe('o1');
  });

  it('AC2: detects blocked depth-2 trailers and orders the blocker move before the blocked trailer move', () => {
    const spots: Spot[] = [
      makeSpot({ id: 'a1f', code: 'A01F', lane: 1, depth: 1, x: 20, y: 56 }),
      makeSpot({ id: 'a1b', code: 'A01B', lane: 1, depth: 2, x: 20, y: 66 }),
      makeSpot({ id: 'd1', code: 'D01', zone: 'door-row', lane: 101, depth: 1, x: 20, y: 14 }),
      makeSpot({ id: 'o1', code: 'O01', zone: 'overflow', lane: 301, depth: 1, x: 120, y: 112 }),
    ];
    const blocked = makeTrailer({
      id: 't-back',
      plate: 'TR-BACK',
      spotId: 'a1b',
      departBy: new Date(FIXED_NOW.getTime() + 2 * 3_600_000).toISOString(),
    });
    const blocker = makeTrailer({
      id: 't-front',
      plate: 'EM-FRONT',
      loadState: 'empty',
      spotId: 'a1f',
      departBy: new Date(FIXED_NOW.getTime() + 18 * 3_600_000).toISOString(),
    });

    expect(blockedBy(blocked, spots, [blocked, blocker])?.id).toBe('t-front');
    expect(blockedBy(blocker, spots, [blocked, blocker])).toBeNull();

    // Even when blocked trailer's move is requested earlier & higher priority, blocker precedes it
    const moves: YardMove[] = [
      {
        id: 'm-blocked',
        trailerId: 't-back',
        fromSpotId: 'a1b',
        toSpotId: 'd1',
        priority: 1,
        reason: 'Pull to door',
        requestedBy: 'demo-admin',
        requestedAt: new Date(FIXED_NOW.getTime() - 20 * 60_000).toISOString(),
        assignedTo: null,
        startedAt: null,
        doneAt: null,
      },
      {
        id: 'm-blocker',
        trailerId: 't-front',
        fromSpotId: 'a1f',
        toSpotId: 'o1',
        priority: 3,
        reason: 'Clear blocker',
        requestedBy: 'demo-admin',
        requestedAt: new Date(FIXED_NOW.getTime() - 10 * 60_000).toISOString(),
        assignedTo: null,
        startedAt: null,
        doneAt: null,
      },
    ];

    const queue = orderMoveQueue(moves, [blocked, blocker], spots);
    expect(queue.legs.map((l) => l.move.id)).toEqual(['m-blocker', 'm-blocked']);
    expect(queue.legs[0].unblocksTrailerId).toBe('t-back');
  });

  it('AC3: move queue total metres are no more than FIFO order for the seeded yard', async () => {
    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const { spots, trailers, moves } = await loadYard(store);

    expect(spots.length).toBe(96);
    expect(trailers.length).toBe(71);
    expect(moves.filter((m) => !m.doneAt).length).toBe(9);

    const queue = orderMoveQueue(moves, trailers, spots);
    expect(queue.legs.length).toBe(9);
    expect(queue.totalMetres).toBeLessThanOrEqual(queue.fifoMetres);
  });

  it('AC4: dwell charges start only after free hours for each load state (loaded 48h, empty 72h)', () => {
    // Loaded at exactly 48h -> $0
    const loaded48 = makeTrailer({
      id: 'l48',
      plate: 'TR-48',
      loadState: 'loaded',
      arrivedAt: new Date(FIXED_NOW.getTime() - 48 * 3_600_000).toISOString(),
    });
    expect(computeDwell(loaded48, FIXED_NOW).charge).toBe(0);
    expect(computeDwell(loaded48, FIXED_NOW).overFreeTime).toBe(false);

    // Loaded at 49h -> 1 started day = DWELL_RATE
    const loaded49 = makeTrailer({
      id: 'l49',
      plate: 'TR-49',
      loadState: 'loaded',
      arrivedAt: new Date(FIXED_NOW.getTime() - 49 * 3_600_000).toISOString(),
    });
    expect(computeDwell(loaded49, FIXED_NOW).billableDays).toBe(1);
    expect(computeDwell(loaded49, FIXED_NOW).charge).toBe(YARD_CONFIG.DWELL_RATE);

    // Empty at 72h -> $0; Empty at 97h -> 2 started days
    const empty72 = makeTrailer({
      id: 'e72',
      plate: 'EM-72',
      loadState: 'empty',
      arrivedAt: new Date(FIXED_NOW.getTime() - 72 * 3_600_000).toISOString(),
    });
    expect(computeDwell(empty72, FIXED_NOW).charge).toBe(0);

    const empty97 = makeTrailer({
      id: 'e97',
      plate: 'EM-97',
      loadState: 'empty',
      arrivedAt: new Date(FIXED_NOW.getTime() - 97 * 3_600_000).toISOString(),
    });
    expect(computeDwell(empty97, FIXED_NOW).billableDays).toBe(2);
    expect(computeDwell(empty97, FIXED_NOW).charge).toBe(2 * YARD_CONFIG.DWELL_RATE);
  });

  it('Rule 4 & AC5: unplugged reefer alert threshold and snow depth equals hours since last move', () => {
    const freshUnplugged = makeTrailer({
      id: 'r1',
      plate: 'RF-1',
      kind: 'reefer',
      plugged: false,
      setpointC: -18,
      arrivedAt: new Date(FIXED_NOW.getTime() - 20 * 60_000).toISOString(),
    });
    const staleUnplugged = makeTrailer({
      id: 'r2',
      plate: 'RF-2',
      kind: 'reefer',
      plugged: false,
      setpointC: -18,
      arrivedAt: new Date(FIXED_NOW.getTime() - 45 * 60_000).toISOString(),
    });
    expect(isUnpluggedReeferAlert(freshUnplugged, FIXED_NOW)).toBe(false);
    expect(isUnpluggedReeferAlert(staleUnplugged, FIXED_NOW)).toBe(true);

    const moved24 = makeTrailer({
      id: 's24',
      plate: 'TR-24',
      lastMovedAt: new Date(FIXED_NOW.getTime() - 24 * 3_600_000).toISOString(),
    });
    expect(hoursSinceLastMove(moved24, FIXED_NOW)).toBe(24);
    expect(snowDepthFraction(24)).toBeCloseTo(0.5, 2);
    expect(snowDepthFraction(48)).toBe(1);
  });

  it('Rule 5 & domain permissions: duplicate plate rejected, jockey move completes & resets snow, non-admin blocked from spot edits', async () => {
    const store = await testStore(defs, { personas, fn: seed, now: FIXED_NOW });
    const [manager, crew] = await store.repo('Person').list();
    const { spots, trailers, moves } = await loadYard(store);

    // Seed occupancy ~74%
    expect(yardOccupancy(spots, trailers).percent).toBe(74);

    // Duplicate plate rejected
    await expect(
      checkInTrailer(
        store,
        crew,
        { plate: trailers[0].plate, carrierName: 'Test', kind: 'dry', loadState: 'loaded' },
        FIXED_NOW,
      ),
    ).rejects.toThrow(/already in the yard/i);

    // Non-admin cannot edit spot
    await expect(updateSpot(store, crew, spots[0].id, { active: false })).rejects.toThrow(/yard managers/i);

    // Completing a move moves the trailer and resets lastMovedAt (snow swept)
    const firstMove = moves[0];
    await completeMove(store, manager, firstMove.id, FIXED_NOW);
    const movedTrailer = await store.repo('Trailer').get(firstMove.trailerId);
    expect(movedTrailer?.spotId).toBe(firstMove.toSpotId);
    expect(hoursSinceLastMove(movedTrailer!, FIXED_NOW)).toBe(0);

    // Requesting a move to an occupied spot fails
    const freeSpot = spots.find((s) => !trailers.some((t) => t.spotId === s.id))!;
    expect(freeSpot).toBeDefined();
    await expect(
      requestMove(
        store,
        crew,
        { trailerId: trailers[0].id, toSpotId: trailers[1].spotId!, priority: 2, reason: 'Bad move' },
        FIXED_NOW,
      ),
    ).rejects.toThrow(/occupied/i);
  });
});
