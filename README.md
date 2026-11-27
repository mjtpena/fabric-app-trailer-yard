# Trailer Yard

A digital yard desk for winter distribution centres: the gate checks trailers in with automatic bay assignment (shore-power plugs for reefers, door-adjacent bays for outbound loads, overflow for empties), orders yard jockey moves with blocker-first 2-opt routing, and calculates dwell charges past free time.

![Screenshot](apps/trailer-yard/docs/screenshot.png)


## This repository

```text
apps/trailer-yard/   the app: React + Vite frontend, Rayfin data model (rayfin/), tests, demo walkthrough
shared/         shared package (@x10/shared): data store, sign-in runtime, UI kit, charts
tools/          deploy, seed, SQL and secrets-check scripts
```

Quick start (no Fabric tenant needed, runs in demo mode with sample data):

```bash
npm install
npm run dev
```

## The problem & operational rules

When a hundred trailers sit in a distribution yard, drivers struggle to locate bays, unplugged reefers burn diesel overnight, empty trailers block loaded outbound units in two-deep lanes, and jockeys drive in circles executing moves in FIFO order. Trailer Yard enforces five deterministic rules in `src/domain/config.ts` and `src/domain/rules.ts`:

1. **Spot scoring (`suggestSpot`)**: Reefers require a plug bay (`hasPlug = true`) or are flagged unplugged when all 8 plugs are taken; loaded/partial trailers score by Manhattan distance to the door row; empties prefer overflow; blocking a sooner-departing depth-2 trailer adds `BLOCK_PENALTY` (60 m).
2. **Two-deep lane blocking (`blockedBy`)**: A depth-2 trailer is blocked by a depth-1 trailer in the same lane with a later (or open) departure; the move queue promotes the blocker's relocation ahead of the blocked trailer.
3. **Move queue optimisation (`orderMoveQueue`)**: Orders by priority class (1–3), blocker precedence, nearest-neighbour, and 2-opt refinement with Manhattan distance, reporting total metres against FIFO order.
4. **Dwell billing & reefer alerts (`computeDwell`, `isUnpluggedReeferAlert`)**: Free time is 48 h (loaded/partial) and 72 h (empty), then `$45` per started 24-hour day; an unplugged reefer with a setpoint sitting past 30 minutes raises an alert.
5. **Gate capacity & uniqueness**: Duplicate active plates are rejected; at or above 95% occupancy (`YARD_FULL`), new arrivals are held at the gate with nearest overflow bay suggestions.

## What it looks like

The home centrepiece is **the yard at night** rendered on an interactive HTML5 Canvas (lazy-loaded) with a full SVG yard plan fallback (`?nowebgl` and reduced motion). Warm floodlight pools illuminate 96 painted bays, trailers accumulate roof snow in direct proportion to hours since their last move, plugged reefers show glowing cyan shore-power cables while unplugged reefers pulse an amber exhaust halo, and dotted arrows trace the jockey's ordered route.

- **Lenses (`1`–`5`)**: Dwell, Kind, Load state, Carrier, Blocked.
- **View as (`V`)**: Yard manager (full yard) or Yard crew (next move highlighted).
- **Tools**: **Gatehouse**, **Jockey run**, **Yard plan**, **Dwell bill**, **Plug board**, and **About**.
- **Fallbacks**: Accessible List view (`L`) with exact hours-since-move parity, plus complete SVG fallback via `?nowebgl`.

## Prerequisites

- Microsoft Fabric Apps workload enabled on a Fabric workspace with capacity and Edit permission
- Node.js 20+
- Optional: Microsoft Entra guest accounts for carrier gate coordinators

## Run locally

```bash
npm install
npm run dev -w @x10/trailer-yard          # demo mode (port 5258) with deterministic seed & persona switcher
npm run dev:fabric -w @x10/trailer-yard   # local dev backed by Fabric
```

## Deploy to Microsoft Fabric

```bash
cd apps/trailer-yard
npx rayfin up --workspace-id <your-workspace-id>
```

## Seed & admin setup

```bash
npm run seed:fabric -w @x10/trailer-yard -- --admin-email you@org.com
```

The first persona (`Hannah Lindqvist`, `Yard manager`) is seeded as an admin; in Fabric mode, pass `--admin-email` to grant your Entra identity admin privileges in the `Person` table.

## How it works

| Entity | Purpose | Row-level security & domain checks |
| --- | --- | --- |
| `Spot` | 96 yard bays (`door-row`, `staging`, `overflow`, `long-term`), grid `(x, y)`, `lane`, `depth`, `hasPlug`, `active` | Authenticated read; admin-only edits enforced in `src/domain/yard.ts` |
| `Trailer` | Plate, carrier, kind, load state, setpoint, plug status, `arrivedAt`, `departBy`, `lastMovedAt`, `spotId`, `status` | Authenticated read/create/update; duplicate-plate and gate-hold rules enforced in domain |
| `YardMove` | Queued jockey relocations (`fromSpotId`, `toSpotId`, `priority`, `reason`, `requestedBy`, `assignedTo`, `doneAt`) | `create` & `delete` scoped by `claims.sub.eq(item.requestedBy)`; `update` excludes `requestedBy`/`requestedAt` and checks assignee or admin in domain |

## Known limits

- Rayfin's policy DSL cannot check `Person.isAdmin` or assignee-or-admin OR-conditions across tables, so `Spot` admin writes and `YardMove` assignee/admin completion checks are enforced in `src/domain/yard.ts`.
- Carrier names and trailer locations are visible to all authenticated users so both gate crew and yard managers share one live board.

## Later

- Gate camera ANPR integration and live tractor GPS telemetry.
- Automated carrier detention & dwell invoice export.

## Gallery

**12 Days of Fabric Apps: Day 3.6 – Trailer Yard**

A winter yard at night where snow settles on every trailer roof in proportion to hours since it last moved. Built on Microsoft Fabric Apps for AI at Work, Trailer Yard pairs a live floodlit yard map with gatehouse bay suggestions, shore-power reefer monitoring, blocker-first 2-opt jockey routing, and automated dwell billing past free time. Switch lenses to spot trapped depth-2 loads, tap once on mobile to complete a jockey move and sweep the roof clean, or inspect the accessible list view.

Tags: `Partner | 12 Days of Fabric Apps`

## License

MIT. See [LICENSE](LICENSE).
