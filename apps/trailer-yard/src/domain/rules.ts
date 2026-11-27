import type { LoadState, Spot, Trailer, TrailerKind, YardMove } from '../model';
import { YARD_CONFIG } from './config';

export interface Point {
  x: number;
  y: number;
}

export function manhattan(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Hours elapsed since the trailer last moved (used for snow depth on canvas and list view). */
export function hoursSinceLastMove(trailer: Pick<Trailer, 'lastMovedAt'>, now: Date): number {
  const diffMs = Math.max(0, now.getTime() - new Date(trailer.lastMovedAt).getTime());
  return Math.round((diffMs / 3_600_000) * 10) / 10;
}

/** Normalized 0..1 snow depth derived strictly from hoursSinceLastMove. */
export function snowDepthFraction(hours: number): number {
  return Math.max(0, Math.min(1, hours / YARD_CONFIG.SNOW_FULL_HOURS));
}

export interface DwellInfo {
  dwellHours: number;
  freeHours: number;
  billableHours: number;
  billableDays: number;
  charge: number;
  overFreeTime: boolean;
}

/** Rule 4: Dwell charges start only after FREE_HOURS for the trailer's load state. */
export function computeDwell(
  trailer: Pick<Trailer, 'loadState' | 'arrivedAt' | 'departedAt'>,
  now: Date,
): DwellInfo {
  const endMs = trailer.departedAt ? new Date(trailer.departedAt).getTime() : now.getTime();
  const startMs = new Date(trailer.arrivedAt).getTime();
  const dwellHours = Math.max(0, (endMs - startMs) / 3_600_000);
  const freeHours = YARD_CONFIG.FREE_HOURS[trailer.loadState];
  const billableHours = Math.max(0, dwellHours - freeHours);
  const billableDays = billableHours > 0 ? Math.ceil(billableHours / 24) : 0;
  return {
    dwellHours: Math.round(dwellHours * 10) / 10,
    freeHours,
    billableHours: Math.round(billableHours * 10) / 10,
    billableDays,
    charge: billableDays * YARD_CONFIG.DWELL_RATE,
    overFreeTime: billableHours > 0,
  };
}

/** Rule 4: Unplugged reefer with a setpoint sitting past UNPLUGGED_ALERT_MIN raises an alert. */
export function isUnpluggedReeferAlert(
  trailer: Pick<Trailer, 'kind' | 'plugged' | 'setpointC' | 'status' | 'arrivedAt'>,
  now: Date,
): boolean {
  if (trailer.kind !== 'reefer' || trailer.plugged || trailer.status === 'departed') return false;
  if (trailer.setpointC === null) return false;
  const elapsedMin = (now.getTime() - new Date(trailer.arrivedAt).getTime()) / 60_000;
  return elapsedMin > YARD_CONFIG.UNPLUGGED_ALERT_MIN;
}

/** Rule 2: A trailer at depth 2 is blocked by any trailer at depth 1 in the same lane whose departBy is later (or unset). */
export function blockedBy(trailer: Trailer, spots: Spot[], trailers: Trailer[]): Trailer | null {
  if (!trailer.spotId || trailer.status === 'departed') return null;
  const spotMap = new Map(spots.map((s) => [s.id, s]));
  const mySpot = spotMap.get(trailer.spotId);
  if (!mySpot || mySpot.depth !== 2) return null;

  const frontSpot = spots.find((s) => s.lane === mySpot.lane && s.depth === 1);
  if (!frontSpot) return null;

  const frontTrailer = trailers.find(
    (t) => t.id !== trailer.id && t.spotId === frontSpot.id && t.status !== 'departed',
  );
  if (!frontTrailer) return null;

  if (!trailer.departBy) return null;
  const myDepart = new Date(trailer.departBy).getTime();
  if (!frontTrailer.departBy) {
    // Front trailer has no departure scheduled, so it stays indefinitely past the back trailer.
    return frontTrailer;
  }
  const frontDepart = new Date(frontTrailer.departBy).getTime();
  return frontDepart > myDepart ? frontTrailer : null;
}

export interface SpotSuggestionInput {
  kind: TrailerKind;
  loadState: LoadState;
  departBy: string | null;
}

export interface SpotSuggestion {
  spot: Spot;
  score: number;
  distance: number;
  wouldBlock: boolean;
  unpluggedFlag: boolean;
  reason: string;
}

/**
 * Rule 1: Spot eligibility and score.
 * - Reefers need a plug spot (or are flagged "unplugged" when none are free).
 * - Loaded/partial trailers score by Manhattan distance to target door spot.
 * - Empties prefer overflow / long-term.
 * - Score adds BLOCK_PENALTY (60) if placing here would block a depth-2 trailer leaving sooner.
 */
export function suggestSpot(
  input: SpotSuggestionInput,
  spots: Spot[],
  trailers: Trailer[],
  targetDoorSpot?: Spot | null,
): SpotSuggestion | null {
  const occupied = new Set(
    trailers.filter((t) => t.status !== 'departed' && t.spotId).map((t) => t.spotId as string),
  );
  const freeSpots = spots.filter((s) => s.active && !occupied.has(s.id));
  if (freeSpots.length === 0) return null;

  const isReefer = input.kind === 'reefer';
  const freePlugSpots = freeSpots.filter((s) => s.hasPlug);
  const unpluggedFlag = isReefer && freePlugSpots.length === 0;
  const candidates = isReefer && !unpluggedFlag ? freePlugSpots : freeSpots;

  // Target door anchor for loaded/partial trailers
  const doorAnchor: Point =
    targetDoorSpot ??
    spots.find((s) => s.zone === 'door-row' && s.active) ?? { x: 80, y: 14 };

  // Overflow anchor for empties
  const overflowAnchor: Point =
    spots.find((s) => s.zone === 'overflow' && s.active) ?? { x: 140, y: 112 };

  const spotByLaneDepth = new Map<string, Spot>();
  for (const s of spots) {
    spotByLaneDepth.set(`${s.lane}:${s.depth}`, s);
  }
  const trailerBySpot = new Map<string, Trailer>();
  for (const t of trailers) {
    if (t.status !== 'departed' && t.spotId) trailerBySpot.set(t.spotId, t);
  }

  let best: SpotSuggestion | null = null;

  for (const spot of candidates) {
    // Check if placing this trailer at depth 1 would block a depth 2 trailer leaving sooner
    let wouldBlock = false;
    if (spot.depth === 1) {
      const backSpot = spotByLaneDepth.get(`${spot.lane}:2`);
      if (backSpot) {
        const backTrailer = trailerBySpot.get(backSpot.id);
        if (backTrailer?.departBy) {
          const backDepart = new Date(backTrailer.departBy).getTime();
          const myDepart = input.departBy ? new Date(input.departBy).getTime() : Number.POSITIVE_INFINITY;
          if (myDepart > backDepart) {
            wouldBlock = true;
          }
        }
      }
    }

    const distance =
      input.loadState === 'empty'
        ? manhattan(spot, overflowAnchor)
        : manhattan(spot, doorAnchor);

    // Zone preference weighting
    let zonePenalty = 0;
    if (input.loadState === 'empty') {
      if (spot.zone === 'overflow') zonePenalty = 0;
      else if (spot.zone === 'long-term') zonePenalty = 12;
      else if (spot.zone === 'staging') zonePenalty = 35;
      else zonePenalty = 80; // avoid wasting door-row on empties
    } else {
      if (spot.zone === 'door-row') zonePenalty = 0;
      else if (spot.zone === 'staging') zonePenalty = 8;
      else if (spot.zone === 'overflow') zonePenalty = 32;
      else zonePenalty = 45;
    }

    // Don't waste plug spots on non-reefers when non-plug spots exist
    const plugWastePenalty = !isReefer && spot.hasPlug ? 40 : 0;

    const score =
      distance +
      zonePenalty +
      plugWastePenalty +
      (wouldBlock ? YARD_CONFIG.BLOCK_PENALTY : 0);

    const reasonParts: string[] = [];
    if (isReefer && !unpluggedFlag) reasonParts.push('Powered plug bay');
    if (unpluggedFlag) reasonParts.push('All plugs full — flagged unplugged');
    if (input.loadState === 'empty' && spot.zone === 'overflow') reasonParts.push('Overflow for empty');
    else if (input.loadState !== 'empty') reasonParts.push(`${distance} m to door row`);
    if (wouldBlock) reasonParts.push(`+${YARD_CONFIG.BLOCK_PENALTY} blocking penalty`);

    if (!best || score < best.score || (score === best.score && spot.code.localeCompare(best.spot.code) < 0)) {
      best = {
        spot,
        score,
        distance,
        wouldBlock,
        unpluggedFlag,
        reason: reasonParts.join(' · ') || 'Best available bay',
      };
    }
  }

  return best;
}

/** Rule 5: Yard occupancy stats & full threshold check. */
export function yardOccupancy(spots: Spot[], trailers: Trailer[]) {
  const activeSpots = spots.filter((s) => s.active);
  const activeTrailers = trailers.filter((t) => t.status !== 'departed' && t.spotId);
  const ratio = activeSpots.length > 0 ? activeTrailers.length / activeSpots.length : 0;
  return {
    occupied: activeTrailers.length,
    capacity: activeSpots.length,
    ratio,
    percent: Math.round(ratio * 100),
    isFull: ratio >= YARD_CONFIG.YARD_FULL,
  };
}

/** Nearest free overflow spots (used when yard >= YARD_FULL). */
export function nearestOverflowSpots(spots: Spot[], trailers: Trailer[], limit = 3): Spot[] {
  const occupied = new Set(
    trailers.filter((t) => t.status !== 'departed' && t.spotId).map((t) => t.spotId as string),
  );
  return spots
    .filter((s) => s.active && (s.zone === 'overflow' || s.zone === 'long-term') && !occupied.has(s.id))
    .sort((a, b) => manhattan(a, YARD_CONFIG.GATE_POS) - manhattan(b, YARD_CONFIG.GATE_POS))
    .slice(0, limit);
}

export interface MoveLeg {
  move: YardMove;
  trailer: Trailer | null;
  fromPos: Point;
  toPos: Point;
  deadheadMetres: number;
  loadedMetres: number;
  totalLegMetres: number;
  unblocksTrailerId: string | null;
}

export interface OrderedMoveQueue {
  legs: MoveLeg[];
  totalMetres: number;
  fifoMetres: number;
  savedMetres: number;
}

function resolveMoveEndpoints(
  move: YardMove,
  spotMap: Map<string, Spot>,
): { fromPos: Point; toPos: Point } {
  const fromSpot = move.fromSpotId ? spotMap.get(move.fromSpotId) : null;
  const toSpot = spotMap.get(move.toSpotId);
  return {
    fromPos: fromSpot ? { x: fromSpot.x, y: fromSpot.y } : YARD_CONFIG.GATE_POS,
    toPos: toSpot ? { x: toSpot.x, y: toSpot.y } : YARD_CONFIG.GATE_POS,
  };
}

function routeMetres(sequence: YardMove[], spotMap: Map<string, Spot>, startPos: Point): number {
  let cursor = startPos;
  let total = 0;
  for (const m of sequence) {
    const { fromPos, toPos } = resolveMoveEndpoints(m, spotMap);
    total += manhattan(cursor, fromPos) + manhattan(fromPos, toPos);
    cursor = toPos;
  }
  return total;
}

/**
 * Checks whether a sequence satisfies all blocker-before-blocked constraints:
 * if move A's trailer blocks move B's trailer, A must appear before B.
 */
function respectsBlocking(sequence: YardMove[], blockerPairs: Array<[string, string]>): boolean {
  if (blockerPairs.length === 0) return true;
  const idx = new Map(sequence.map((m, i) => [m.id, i]));
  for (const [blockerMoveId, blockedMoveId] of blockerPairs) {
    const bi = idx.get(blockerMoveId);
    const di = idx.get(blockedMoveId);
    if (bi !== undefined && di !== undefined && bi > di) return false;
  }
  return true;
}

/**
 * Rule 2 & Rule 3: Order queued moves by:
 * 1) Priority class (1 highest -> 3 lowest), promoting blockers ahead of the blocked trailer.
 * 2) Nearest-neighbour from jockey's current position within each priority class.
 * 3) 2-opt refinement with Manhattan travel while respecting blocker precedence.
 * Reports total metres vs FIFO order.
 */
export function orderMoveQueue(
  moves: YardMove[],
  trailers: Trailer[],
  spots: Spot[],
  jockeyPos: Point = YARD_CONFIG.JOCKEY_HOME,
): OrderedMoveQueue {
  const pending = moves.filter((m) => !m.doneAt);
  const spotMap = new Map(spots.map((s) => [s.id, s]));
  const trailerMap = new Map(trailers.map((t) => [t.id, t]));

  // FIFO order: sorted by requestedAt ascending
  const fifoOrder = [...pending].sort(
    (a, b) => new Date(a.requestedAt).getTime() - new Date(b.requestedAt).getTime(),
  );
  const fifoMetres = routeMetres(fifoOrder, spotMap, jockeyPos);

  if (pending.length === 0) {
    return { legs: [], totalMetres: 0, fifoMetres: 0, savedMetres: 0 };
  }

  // Detect blocking relationships among queued moves
  const moveByTrailer = new Map<string, YardMove>();
  for (const m of pending) moveByTrailer.set(m.trailerId, m);

  const blockerPairs: Array<[string, string]> = [];
  const unblocksMap = new Map<string, string>(); // blockerMoveId -> blockedTrailerId
  const effectivePriority = new Map<string, number>(pending.map((m) => [m.id, m.priority]));

  for (const m of pending) {
    const t = trailerMap.get(m.trailerId);
    if (!t) continue;
    const blocker = blockedBy(t, spots, trailers);
    if (blocker) {
      const blockerMove = moveByTrailer.get(blocker.id);
      if (blockerMove && blockerMove.id !== m.id) {
        blockerPairs.push([blockerMove.id, m.id]);
        unblocksMap.set(blockerMove.id, t.id);
        // Ensure blocker has priority at least as urgent as the blocked trailer
        const curPrio = effectivePriority.get(blockerMove.id) ?? blockerMove.priority;
        effectivePriority.set(blockerMove.id, Math.min(curPrio, m.priority));
      }
    }
  }

  // Group by effective priority class (1, 2, 3)
  const priorities = Array.from(new Set(pending.map((m) => effectivePriority.get(m.id) ?? m.priority))).sort(
    (a, b) => a - b,
  );

  const combined: YardMove[] = [];
  let cursor = jockeyPos;

  for (const prio of priorities) {
    const group = pending.filter((m) => (effectivePriority.get(m.id) ?? m.priority) === prio);
    const groupSet = new Set(group.map((m) => m.id));
    const localPairs = blockerPairs.filter(([a, b]) => groupSet.has(a) && groupSet.has(b));

    // Nearest-neighbour respecting localPairs
    const remaining = [...group];
    const nn: YardMove[] = [];
    let localCursor = cursor;
    const placed = new Set<string>();

    while (remaining.length > 0) {
      // Eligible = no unplaced blocker in remaining
      const eligible = remaining.filter(
        (m) => !localPairs.some(([blockerId, blockedId]) => blockedId === m.id && !placed.has(blockerId)),
      );
      const pool = eligible.length > 0 ? eligible : remaining;

      let bestIdx = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < pool.length; i++) {
        const { fromPos } = resolveMoveEndpoints(pool[i], spotMap);
        const d = manhattan(localCursor, fromPos);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const chosen = pool[bestIdx];
      nn.push(chosen);
      placed.add(chosen.id);
      remaining.splice(remaining.indexOf(chosen), 1);
      localCursor = resolveMoveEndpoints(chosen, spotMap).toPos;
    }

    // 2-opt refinement within this priority class
    let bestSeq = nn;
    let bestDist = routeMetres(bestSeq, spotMap, cursor);
    let improved = true;
    while (improved && bestSeq.length >= 3) {
      improved = false;
      for (let i = 0; i < bestSeq.length - 1; i++) {
        for (let k = i + 1; k < bestSeq.length; k++) {
          const candidate = [
            ...bestSeq.slice(0, i),
            ...bestSeq.slice(i, k + 1).reverse(),
            ...bestSeq.slice(k + 1),
          ];
          if (!respectsBlocking(candidate, localPairs)) continue;
          const d = routeMetres(candidate, spotMap, cursor);
          if (d < bestDist) {
            bestSeq = candidate;
            bestDist = d;
            improved = true;
          }
        }
      }
    }

    for (const m of bestSeq) {
      combined.push(m);
      cursor = resolveMoveEndpoints(m, spotMap).toPos;
    }
  }

  // Final guard: ensure totalMetres <= fifoMetres when FIFO also respects blocking & priority
  let finalSeq = combined;
  let totalMetres = routeMetres(finalSeq, spotMap, jockeyPos);
  if (totalMetres > fifoMetres && respectsBlocking(fifoOrder, blockerPairs)) {
    const fifoMatchesPriority = fifoOrder.every(
      (m, i) =>
        i === 0 ||
        (effectivePriority.get(fifoOrder[i - 1].id) ?? fifoOrder[i - 1].priority) <=
          (effectivePriority.get(m.id) ?? m.priority),
    );
    if (fifoMatchesPriority) {
      finalSeq = fifoOrder;
      totalMetres = fifoMetres;
    }
  }

  // Build MoveLegs
  const legs: MoveLeg[] = [];
  let legCursor = jockeyPos;
  for (const move of finalSeq) {
    const { fromPos, toPos } = resolveMoveEndpoints(move, spotMap);
    const deadheadMetres = manhattan(legCursor, fromPos);
    const loadedMetres = manhattan(fromPos, toPos);
    legs.push({
      move,
      trailer: trailerMap.get(move.trailerId) ?? null,
      fromPos,
      toPos,
      deadheadMetres,
      loadedMetres,
      totalLegMetres: deadheadMetres + loadedMetres,
      unblocksTrailerId: unblocksMap.get(move.id) ?? null,
    });
    legCursor = toPos;
  }

  return {
    legs,
    totalMetres,
    fifoMetres,
    savedMetres: Math.max(0, fifoMetres - totalMetres),
  };
}
