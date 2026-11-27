import type { DataStore } from '@x10/shared/data';
import type { SeedContext } from '@x10/shared/runtime';

import type { LoadState, Schema, Spot, Trailer, TrailerKind } from './model';

/** Deterministic PRNG (Mulberry32) so seed is identical across runs. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addHours(base: Date, hours: number): string {
  return new Date(base.getTime() + hours * 3_600_000).toISOString();
}

const CARRIERS = [
  'Northstar Freight',
  'Timberline Cold Chain',
  'Redwood Express',
  'Kestrel Intermodal',
  'Clearwater Logistics',
  'Boreal Carriers',
  'Silverpine Haulage',
] as const;

const DRY_CONTENTS = [
  'Holiday apparel cartons',
  'Small appliances',
  'Toy assortment pallets',
  'Kitchen cookware',
  'Winter footwear',
  'Home textiles',
  'Packaging rolls',
];

const REEFER_CONTENTS = [
  'Chilled poultry',
  'Fresh berries',
  'Artisan cheeses',
  'Frozen pastries',
  'Dairy & cream',
  'Glazed hams',
];

/**
 * Fictional, deterministic seed for Trailer Yard:
 * - 96 spots (12 door-row, 8 plug bays, 48 two-deep staging spots across 4 blocks, 18 overflow, 10 long-term)
 * - 71 trailers (~74% occupancy), dwell 1 h to 6 days relative to ctx.now
 * - 3 unplugged reefers (with setpoints, arrived > 30 min ago)
 * - 5 blocked trailers (depth 2 departing sooner than depth 1 in same lane)
 * - 9 moves queued (including blocker-first pairs and priority 1–3 moves across the yard)
 */
export async function seed(store: DataStore<Schema>, ctx: SeedContext): Promise<void> {
  const rand = mulberry32(3062026);
  const [manager, jockey1, jockey2] = ctx.people;
  const spotRepo = store.repo('Spot');
  const trailerRepo = store.repo('Trailer');
  const moveRepo = store.repo('YardMove');

  const spots: Spot[] = [];

  // 1. Door row: 12 spots along the north building wall (y = 14)
  for (let i = 0; i < 12; i++) {
    spots.push(
      await spotRepo.create({
        code: `D${String(i + 1).padStart(2, '0')}`,
        zone: 'door-row',
        x: 18 + i * 13,
        y: 14,
        lane: 101 + i,
        depth: 1,
        hasPlug: false,
        active: true,
      }),
    );
  }

  // 2. Reefer plug row: 8 powered bays along the west-north apron (y = 36)
  for (let i = 0; i < 8; i++) {
    spots.push(
      await spotRepo.create({
        code: `P${String(i + 1).padStart(2, '0')}`,
        zone: 'staging',
        x: 18 + i * 13,
        y: 36,
        lane: 201 + i,
        depth: 1,
        hasPlug: true,
        active: true,
      }),
    );
  }

  // 3. Four two-deep staging blocks: 24 lanes × 2 depths = 48 spots
  // Two horizontal bands of 12 lanes each, split into 4 visual blocks (A, B, C, D × 6 lanes)
  const blockLabels = ['A', 'B', 'C', 'D'];
  let laneNum = 1;
  for (let b = 0; b < 4; b++) {
    const isBottomBand = b >= 2;
    const isRightHalf = b % 2 === 1;
    const baseX = isRightHalf ? 100 : 18;
    const frontY = isBottomBand ? 84 : 56;
    const backY = isBottomBand ? 94 : 66;
    for (let col = 0; col < 6; col++) {
      const codePrefix = `${blockLabels[b]}${String(col + 1).padStart(2, '0')}`;
      const x = baseX + col * 12;
      spots.push(
        await spotRepo.create({
          code: `${codePrefix}F`,
          zone: 'staging',
          x,
          y: frontY,
          lane: laneNum,
          depth: 1,
          hasPlug: false,
          active: true,
        }),
      );
      spots.push(
        await spotRepo.create({
          code: `${codePrefix}B`,
          zone: 'staging',
          x,
          y: backY,
          lane: laneNum,
          depth: 2,
          hasPlug: false,
          active: true,
        }),
      );
      laneNum++;
    }
  }

  // 4. Overflow: 18 spots along the south apron (y = 112)
  for (let i = 0; i < 18; i++) {
    spots.push(
      await spotRepo.create({
        code: `O${String(i + 1).padStart(2, '0')}`,
        zone: 'overflow',
        x: 12 + i * 9,
        y: 112,
        lane: 301 + i,
        depth: 1,
        hasPlug: false,
        active: true,
      }),
    );
  }

  // 5. Long-term: 10 spots along the east fence (y = 36, right side)
  for (let i = 0; i < 10; i++) {
    const row = Math.floor(i / 5);
    const col = i % 5;
    spots.push(
      await spotRepo.create({
        code: `L${String(i + 1).padStart(2, '0')}`,
        zone: 'long-term',
        x: 128 + col * 10,
        y: 32 + row * 12,
        lane: 401 + i,
        depth: 1,
        hasPlug: false,
        active: true,
      }),
    );
  }

  const byCode = new Map(spots.map((s) => [s.code, s]));
  const occupiedSpotIds = new Set<string>();
  const createdTrailers: Trailer[] = [];

  async function placeTrailer(
    spotCode: string,
    opts: {
      plate: string;
      carrierName: string;
      kind: TrailerKind;
      loadState: LoadState;
      contents: string | null;
      setpointC: number | null;
      plugged: boolean;
      arrivedHoursAgo: number;
      lastMovedHoursAgo: number;
      departInHours: number | null;
    },
  ): Promise<Trailer> {
    const spot = byCode.get(spotCode)!;
    occupiedSpotIds.add(spot.id);
    const t = await trailerRepo.create({
      plate: opts.plate,
      carrierName: opts.carrierName,
      kind: opts.kind,
      loadState: opts.loadState,
      contents: opts.contents,
      setpointC: opts.setpointC,
      plugged: opts.plugged,
      arrivedAt: addHours(ctx.now, -opts.arrivedHoursAgo),
      departBy: opts.departInHours !== null ? addHours(ctx.now, opts.departInHours) : null,
      departedAt: null,
      spotId: spot.id,
      status: spot.zone === 'door-row' ? 'at-door' : 'parked',
      lastMovedAt: addHours(ctx.now, -opts.lastMovedHoursAgo),
    });
    createdTrailers.push(t);
    return t;
  }

  // --- A. 6 plugged reefers on P01-P06 (leaving P07 & P08 free for check-in / re-plugging) ---
  for (let i = 0; i < 6; i++) {
    await placeTrailer(`P0${i + 1}`, {
      plate: `RF-${410 + i}`,
      carrierName: i % 2 === 0 ? 'Timberline Cold Chain' : 'Boreal Carriers',
      kind: 'reefer',
      loadState: 'loaded',
      contents: REEFER_CONTENTS[i % REEFER_CONTENTS.length],
      setpointC: i % 2 === 0 ? -18 : 2,
      plugged: true,
      arrivedHoursAgo: 4 + i * 7,
      lastMovedHoursAgo: 3 + i * 6,
      departInHours: 6 + i * 4,
    });
  }

  // --- B. 3 unplugged reefers (alerting: arrived > 30 min ago with setpoint) ---
  const unplugged1 = await placeTrailer('B04F', {
    plate: 'RF-882',
    carrierName: 'Timberline Cold Chain',
    kind: 'reefer',
    loadState: 'loaded',
    contents: 'Fresh berries',
    setpointC: 2,
    plugged: false,
    arrivedHoursAgo: 2.5,
    lastMovedHoursAgo: 2.5,
    departInHours: 5,
  });
  await placeTrailer('C05F', {
    plate: 'RF-904',
    carrierName: 'Boreal Carriers',
    kind: 'reefer',
    loadState: 'loaded',
    contents: 'Frozen pastries',
    setpointC: -20,
    plugged: false,
    arrivedHoursAgo: 1.5,
    lastMovedHoursAgo: 1.5,
    departInHours: 7,
  });
  await placeTrailer('O04', {
    plate: 'RF-917',
    carrierName: 'Clearwater Logistics',
    kind: 'reefer',
    loadState: 'partial',
    contents: 'Artisan cheeses',
    setpointC: 4,
    plugged: false,
    arrivedHoursAgo: 3.2,
    lastMovedHoursAgo: 3.2,
    departInHours: 9,
  });

  // --- C. 5 blocked pairs (lanes 1..5 = A01..A05): back leaves soon, front leaves much later ---
  const blockedPairs: Array<{ blocker: Trailer; blocked: Trailer; laneCode: string }> = [];
  for (let i = 0; i < 5; i++) {
    const laneCode = `A0${i + 1}`;
    const blocked = await placeTrailer(`${laneCode}B`, {
      plate: `TR-${201 + i}`,
      carrierName: CARRIERS[i % CARRIERS.length],
      kind: i === 2 ? 'container' : 'dry',
      loadState: 'loaded',
      contents: DRY_CONTENTS[i % DRY_CONTENTS.length],
      setpointC: null,
      plugged: false,
      arrivedHoursAgo: 18 + i * 6,
      lastMovedHoursAgo: 16 + i * 5,
      departInHours: 1.5 + i * 1.2, // leaves SOON
    });
    const blocker = await placeTrailer(`${laneCode}F`, {
      plate: `EM-${301 + i}`,
      carrierName: CARRIERS[(i + 2) % CARRIERS.length],
      kind: 'dry',
      loadState: i % 2 === 0 ? 'empty' : 'loaded',
      contents: i % 2 === 0 ? null : 'Reserve cartons',
      setpointC: null,
      plugged: false,
      arrivedHoursAgo: 30 + i * 8,
      lastMovedHoursAgo: 28 + i * 7,
      departInHours: i % 2 === 0 ? null : 24 + i * 6, // leaves LATER
    });
    blockedPairs.push({ blocker, blocked, laneCode });
  }

  // --- D. 8 trailers at the door row (D01..D08) ---
  const doorTrailers: Trailer[] = [];
  for (let i = 0; i < 8; i++) {
    const t = await placeTrailer(`D${String(i + 1).padStart(2, '0')}`, {
      plate: `DR-${510 + i}`,
      carrierName: CARRIERS[(i + 1) % CARRIERS.length],
      kind: i === 3 ? 'container' : 'dry',
      loadState: i % 3 === 0 ? 'partial' : 'loaded',
      contents: DRY_CONTENTS[(i + 2) % DRY_CONTENTS.length],
      setpointC: null,
      plugged: false,
      arrivedHoursAgo: 1 + i * 2.5,
      lastMovedHoursAgo: 0.5 + i * 1.2,
      departInHours: 2 + i * 1.5,
    });
    doorTrailers.push(t);
  }

  // --- E. Fill remaining trailers up to 71 total (we have 6+3+10+8 = 27 so far -> add 44 more) ---
  const remainingSpots = spots.filter(
    (s) => !occupiedSpotIds.has(s.id) && s.code !== 'P07' && s.code !== 'P08' && s.code !== 'D09' && s.code !== 'D10' && s.code !== 'D11' && s.code !== 'D12' && s.code !== 'O16' && s.code !== 'O17' && s.code !== 'O18',
  );

  // Deterministic dwell profile from 1 h up to 144 h (6 days), including several past free time
  const extraCount = 71 - createdTrailers.length; // 44
  for (let i = 0; i < extraCount && i < remainingSpots.length; i++) {
    const spot = remainingSpots[i];
    const r = rand();
    const isLongTerm = spot.zone === 'long-term';
    const isOverflow = spot.zone === 'overflow';

    const loadState: LoadState = isOverflow
      ? 'empty'
      : isLongTerm
        ? r < 0.5
          ? 'empty'
          : 'loaded'
        : r < 0.65
          ? 'loaded'
          : r < 0.85
            ? 'partial'
            : 'empty';

    const kind: TrailerKind =
      r < 0.62 ? 'dry' : r < 0.82 ? 'container' : 'flatbed';

    // Dwell hours: long-term 72..144 h (3-6 days), overflow 20..110 h, staging 1..64 h
    let arrivedHoursAgo: number;
    if (isLongTerm) {
      arrivedHoursAgo = Math.round((78 + rand() * 66) * 10) / 10; // up to 144h (6 days)
    } else if (isOverflow) {
      arrivedHoursAgo = Math.round((16 + rand() * 88) * 10) / 10;
    } else {
      arrivedHoursAgo = Math.round((1 + rand() * 58) * 10) / 10;
    }

    const lastMovedHoursAgo = Math.max(
      1,
      Math.round(arrivedHoursAgo * (0.65 + rand() * 0.35) * 10) / 10,
    );

    await placeTrailer(spot.code, {
      plate: `${kind === 'flatbed' ? 'FB' : kind === 'container' ? 'CN' : 'TR'}-${600 + i}`,
      carrierName: CARRIERS[Math.floor(rand() * CARRIERS.length)],
      kind,
      loadState,
      contents: loadState === 'empty' ? null : DRY_CONTENTS[i % DRY_CONTENTS.length],
      setpointC: null,
      plugged: false,
      arrivedHoursAgo,
      lastMovedHoursAgo,
      departInHours: loadState === 'empty' ? null : Math.round((4 + rand() * 36) * 10) / 10,
    });
  }

  // --- F. 9 queued moves (including blocker + blocked pairs, unplugged reefer to plug, and door pulls) ---
  // Note: requests are ordered chronologically so FIFO bounces across the yard while 2-opt saves metres.
  const freeD09 = byCode.get('D09')!;
  const freeD10 = byCode.get('D10')!;
  const freeD11 = byCode.get('D11')!;
  const freeD12 = byCode.get('D12')!;
  const freeP07 = byCode.get('P07')!;
  const freeO16 = byCode.get('O16')!;
  const freeO17 = byCode.get('O17')!;
  const freeO18 = byCode.get('O18')!;
  const freeB06F = byCode.get('B06F')!;

  const jockeySub = jockey1?.sub ?? manager.sub;
  const jockey2Sub = jockey2?.sub ?? manager.sub;

  const queuedSpecs: Array<{
    trailer: Trailer;
    toSpot: Spot;
    priority: number;
    reason: string;
    minutesAgo: number;
    assignedTo: string | null;
  }> = [
    // Move 1: Blocked trailer A01B to D09 (requested BEFORE its blocker so queue must reorder blocker first!)
    {
      trailer: blockedPairs[0].blocked,
      toSpot: freeD09,
      priority: 1,
      reason: 'Pull loaded outbound to Door 09',
      minutesAgo: 42,
      assignedTo: jockeySub,
    },
    // Move 2: Blocker A01F to overflow O16
    {
      trailer: blockedPairs[0].blocker,
      toSpot: freeO16,
      priority: 2,
      reason: 'Relocate empty blocker to overflow',
      minutesAgo: 38,
      assignedTo: jockeySub,
    },
    // Move 3: Unplugged reefer RF-882 to free plug bay P07
    {
      trailer: unplugged1,
      toSpot: freeP07,
      priority: 1,
      reason: 'Plug in alerting reefer (setpoint 2°C)',
      minutesAgo: 34,
      assignedTo: jockeySub,
    },
    // Move 4: Blocked trailer A02B to D10
    {
      trailer: blockedPairs[1].blocked,
      toSpot: freeD10,
      priority: 2,
      reason: 'Stage outbound load at Door 10',
      minutesAgo: 29,
      assignedTo: jockey2Sub,
    },
    // Move 5: Blocker A02F to overflow O17
    {
      trailer: blockedPairs[1].blocker,
      toSpot: freeO17,
      priority: 2,
      reason: 'Clear lane A02 front blocker',
      minutesAgo: 25,
      assignedTo: jockey2Sub,
    },
    // Move 6: Pull finished door trailer D02 to overflow O18
    {
      trailer: doorTrailers[1],
      toSpot: freeO18,
      priority: 2,
      reason: 'Pull emptied trailer off Door 02',
      minutesAgo: 21,
      assignedTo: jockeySub,
    },
    // Move 7: Stage trailer from staging to Door 11
    {
      trailer: createdTrailers[34],
      toSpot: freeD11,
      priority: 2,
      reason: 'Spot inbound freight at Door 11',
      minutesAgo: 17,
      assignedTo: null,
    },
    // Move 8: Stage trailer to Door 12
    {
      trailer: createdTrailers[42],
      toSpot: freeD12,
      priority: 3,
      reason: 'Pre-stage afternoon wave at Door 12',
      minutesAgo: 12,
      assignedTo: null,
    },
    // Move 9: Reposition long-term trailer to staging B06F
    {
      trailer: createdTrailers[createdTrailers.length - 2],
      toSpot: freeB06F,
      priority: 3,
      reason: 'Bring long-term hold forward for audit',
      minutesAgo: 6,
      assignedTo: null,
    },
  ];

  for (const spec of queuedSpecs) {
    if (!spec.trailer) continue;
    await moveRepo.create({
      trailerId: spec.trailer.id,
      fromSpotId: spec.trailer.spotId,
      toSpotId: spec.toSpot.id,
      priority: spec.priority,
      reason: spec.reason,
      requestedBy: manager.sub,
      requestedAt: new Date(ctx.now.getTime() - spec.minutesAgo * 60_000).toISOString(),
      assignedTo: spec.assignedTo,
      startedAt: null,
      doneAt: null,
    });
  }
}
