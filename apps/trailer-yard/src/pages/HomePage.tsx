import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Keyboard, PlugZap, Route, Truck, X } from 'lucide-react';

import { useAsync, usePolling } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  Dialog,
  FloatingPanel,
  Kbd,
  Legend,
  LensBar,
  StageMessage,
  StagePage,
  Table,
  TableWrap,
  Td,
  Th,
  TodayPanel,
  Tr,
  useHotkeys,
  useIsDesktop,
  useReducedMotion,
  ViewAsSwitch,
  ViewToggle,
  supportsWebGL,
  type LegendItem,
  type LensOption,
  type TodayItem,
} from '@x10/shared/ui';

import type { Schema } from '../model';
import {
  blockedBy,
  computeDwell,
  hoursSinceLastMove,
  isUnpluggedReeferAlert,
  orderMoveQueue,
  yardOccupancy,
} from '../domain/rules';
import { loadYard } from '../domain/yard';
import { YardSvg } from '../stage/YardSvg';
import type { YardLens, YardRole } from '../stage/yardVisuals';

const YardCanvas = lazy(() => import('../stage/YardCanvas'));

const LENSES: LensOption[] = [
  { value: 'dwell', label: 'Dwell', swatch: '#6366f1' },
  { value: 'kind', label: 'Kind', swatch: '#0891b2' },
  { value: 'load', label: 'Load', swatch: '#7c3aed' },
  { value: 'carrier', label: 'Carrier', swatch: '#0284c7' },
  { value: 'blocked', label: 'Blocked', swatch: '#f59e0b' },
];

const ROLES = [
  { value: 'manager', label: 'Manager' },
  { value: 'crew', label: 'Crew' },
];

export function HomePage() {
  const { store, me } = useApp<Schema>();
  const [view, setView] = useState<'stage' | 'list'>('stage');
  const [lens, setLens] = useState<YardLens>('dwell');
  const [role, setRole] = useState<YardRole>(me.isAdmin ? 'manager' : 'crew');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const isDesktop = useIsDesktop();
  const canUseCanvas = supportsWebGL();

  const state = useAsync(() => loadYard(store), [store]);
  const reload = useCallback(() => {
    void state.reload();
  }, [state]);
  usePolling(reload, 5000);

  useHotkeys({
    'shift+?': () => setHelpOpen((o) => !o),
    escape: () => {
      setSelectedId(null);
      setHelpOpen(false);
    },
  });

  const now = useMemo(() => new Date(), [state.data]);

  const derived = useMemo(() => {
    const data = state.data;
    if (!data) return null;
    const { spots, trailers, moves } = data;
    const spotMap = new Map(spots.map((s) => [s.id, s]));
    const active = trailers.filter((t) => t.status !== 'departed');
    const occ = yardOccupancy(spots, trailers);
    const queue = orderMoveQueue(moves, trailers, spots);

    const unplugged = active.filter((t) => isUnpluggedReeferAlert(t, now));
    const overFree = active.filter((t) => computeDwell(t, now).overFreeTime);
    const blockedList = active
      .map((t) => ({ trailer: t, blocker: blockedBy(t, spots, trailers) }))
      .filter((x) => x.blocker !== null);

    const today: TodayItem[] = [
      {
        id: 'unplugged',
        title: 'Unplugged reefers burning diesel',
        severity: unplugged.length > 0 ? 'bad' : 'ok',
        value: String(unplugged.length),
        unit: 'alerts',
        lens: 'kind',
        meta: unplugged[0] ? `${unplugged[0].plate} · ${unplugged[0].setpointC}°C` : 'All plugged',
      },
      {
        id: 'over-free',
        title: 'Trailers past free dwell time',
        severity: overFree.length > 0 ? 'warn' : 'ok',
        value: String(overFree.length),
        unit: 'billing',
        lens: 'dwell',
        meta: `$${overFree.reduce((acc, t) => acc + computeDwell(t, now).charge, 0)} accrued`,
      },
      {
        id: 'moves',
        title: 'Queued jockey moves',
        severity: queue.legs.length > 0 ? 'brand' : 'neutral',
        value: `${queue.legs.length}`,
        unit: `${queue.totalMetres} m`,
        lens: 'dwell',
        meta: `Saves ${queue.savedMetres} m vs FIFO`,
      },
      {
        id: 'blocked',
        title: 'Blocked depth-2 trailers',
        severity: blockedList.length > 0 ? 'warn' : 'ok',
        value: String(blockedList.length),
        unit: 'lanes',
        lens: 'blocked',
        meta: blockedList[0] ? `${blockedList[0].trailer.plate} behind ${blockedList[0].blocker?.plate}` : 'All clear',
      },
      {
        id: 'occupancy',
        title: 'Yard occupancy',
        severity: occ.isFull ? 'bad' : occ.percent >= 85 ? 'warn' : 'info',
        value: `${occ.percent}%`,
        unit: `${occ.occupied}/${occ.capacity}`,
        lens: 'load',
        meta: occ.isFull ? 'At gate hold threshold' : `${occ.capacity - occ.occupied} bays open`,
      },
    ];

    const selected = selectedId ? active.find((t) => t.id === selectedId) ?? null : null;

    return { spots, trailers, active, spotMap, occ, queue, unplugged, overFree, blockedList, today, selected };
  }, [state.data, now, selectedId]);

  const legendItems = useMemo<LegendItem[]>(() => {
    if (lens === 'kind') {
      return [
        { label: 'Dry van', color: '#4f46e5', shape: 'square' },
        { label: 'Reefer', color: '#0891b2', shape: 'square' },
        { label: 'Container', color: '#7c3aed', shape: 'square' },
        { label: 'Flatbed', color: '#b45309', shape: 'square' },
        { label: 'Roof snow = idle hrs', color: '#f1f5f9', shape: 'line' },
      ];
    }
    if (lens === 'load') {
      return [
        { label: 'Loaded', color: '#4f46e5', shape: 'square' },
        { label: 'Partial', color: '#0891b2', shape: 'square' },
        { label: 'Empty', color: '#64748b', shape: 'square' },
      ];
    }
    if (lens === 'blocked') {
      return [
        { label: 'Blocked (depth 2)', color: '#f59e0b', shape: 'square' },
        { label: 'Blocker (depth 1)', color: '#22d3ee', shape: 'square' },
        { label: 'Clear lane', color: '#475569', shape: 'square' },
      ];
    }
    if (lens === 'carrier') {
      return [
        { label: 'Carrier colour key', color: '#6366f1', shape: 'dot' },
        { label: 'Plugged cable', color: '#22d3ee', shape: 'line' },
        { label: 'Queued move', color: '#818cf8', shape: 'dash' },
      ];
    }
    return [
      { label: 'Fresh (<24h)', color: '#6366f1', shape: 'square' },
      { label: 'Mid (24–48h)', color: '#22d3ee', shape: 'square' },
      { label: 'Over free time', color: '#f59e0b', shape: 'square' },
      { label: 'Snow cap = hrs idle', color: '#f1f5f9', shape: 'line' },
      { label: 'Jockey route', color: '#818cf8', shape: 'dash' },
    ];
  }, [lens]);

  const handleTodaySelect = (item: TodayItem) => {
    if (!derived) return;
    if (item.lens) setLens(item.lens as YardLens);
    if (item.id === 'unplugged' && derived.unplugged[0]) {
      setSelectedId(derived.unplugged[0].id);
    } else if (item.id === 'over-free' && derived.overFree[0]) {
      setSelectedId(derived.overFree[0].id);
    } else if (item.id === 'blocked' && derived.blockedList[0]) {
      setSelectedId(derived.blockedList[0].trailer.id);
    } else if (item.id === 'moves' && derived.queue.legs[0]) {
      setSelectedId(derived.queue.legs[0].move.trailerId);
    } else {
      setSelectedId(null);
    }
  };

  const selectedInspector = derived?.selected ? (() => {
    const t = derived.selected;
    const spot = t.spotId ? derived.spotMap.get(t.spotId) : null;
    const dwell = computeDwell(t, now);
    const snowHrs = hoursSinceLastMove(t, now);
    const blocker = blockedBy(t, derived.spots, derived.trailers);
    const unpluggedAlert = isUnpluggedReeferAlert(t, now);

    return (
      <FloatingPanel
        className="absolute left-4 top-20 z-20 w-72 max-w-[calc(100%-2rem)]"
        padding="md"
        title={`${t.plate} · ${spot?.code ?? 'At gate'}`}
        actions={
          <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)} aria-label="Close inspector">
            <X size={14} />
          </Button>
        }
      >
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-fg">{t.carrierName}</span>
            <Badge tone={unpluggedAlert ? 'bad' : dwell.overFreeTime ? 'warn' : 'info'}>
              {t.kind} · {t.loadState}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-muted border-t border-line pt-2">
            <div>
              <div className="text-faint">Snow / idle</div>
              <div className="font-mono text-fg">{snowHrs} h</div>
            </div>
            <div>
              <div className="text-faint">Dwell bill</div>
              <div className="font-mono text-fg">
                {dwell.dwellHours} h ({dwell.charge > 0 ? `$${dwell.charge}` : 'free'})
              </div>
            </div>
          </div>
          {unpluggedAlert && (
            <div className="text-xs text-bad-text bg-bad-soft rounded-md px-2 py-1">
              Unplugged reefer ({t.setpointC}°C) burning diesel.
            </div>
          )}
          {blocker && (
            <div className="text-xs text-warn-text bg-warn-soft rounded-md px-2 py-1">
              Blocked by {blocker.plate} at depth 1.
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <Link to="/jockey" className="text-xs font-medium text-accent-11 hover:underline flex items-center gap-1">
              <Route size={13} /> Jockey run
            </Link>
            {t.kind === 'reefer' && (
              <Link to="/plugs" className="text-xs font-medium text-accent-11 hover:underline flex items-center gap-1">
                <PlugZap size={13} /> Plug board
              </Link>
            )}
          </div>
        </div>
      </FloatingPanel>
    );
  })() : null;

  return (
    <>
      <StagePage
        label="Trailer yard stage"
        view={view}
        title="The yard at night"
        meta={
          derived
            ? `${derived.occ.occupied} trailers · ${derived.occ.percent}% full · ${derived.queue.legs.length} moves (${derived.queue.totalMetres} m)`
            : 'Loading yard…'
        }
        breadcrumb={[{ label: 'Trailer Yard', onClick: () => setSelectedId(null) }]}
        topRight={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setHelpOpen(true)}
              aria-label="Keyboard shortcuts"
              className="hidden sm:inline-flex"
            >
              <Keyboard size={15} />
            </Button>
            <ViewToggle
              value={view}
              onChange={setView}
              stageLabel="Yard"
              listLabel="List"
              glass={view === 'stage'}
            />
          </div>
        }
        lenses={<LensBar lenses={LENSES} value={lens} onChange={(v) => setLens(v as YardLens)} />}
        legend={<Legend title="Yard key" items={legendItems} collapsible defaultOpen={isDesktop} />}
        bottomRight={
          <ViewAsSwitch
            options={ROLES}
            value={role}
            onChange={(v) => setRole(v as YardRole)}
          />
        }
        side={
          derived ? (
            <TodayPanel
              bare
              items={derived.today}
              activeId={undefined}
              onSelect={handleTodaySelect}
              title="Yard pulse"
            />
          ) : null
        }
        sideCount={derived?.today.length ?? 0}
        stage={
          <div className="relative h-full w-full md:w-[calc(100%-var(--side-w,0px))]">
            {!derived ? (
              <StageMessage icon={<Truck size={20} />} title="Lighting the yard…">
                Loading spots, trailers, and jockey routes.
              </StageMessage>
            ) : canUseCanvas ? (
              <Suspense
                fallback={
                  <YardSvg
                    spots={derived.spots}
                    trailers={derived.trailers}
                    legs={derived.queue.legs}
                    lens={lens}
                    role={role}
                    activeSub={me.sub}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    now={now}
                    reducedMotion={reducedMotion}
                  />
                }
              >
                <YardCanvas
                  spots={derived.spots}
                  trailers={derived.trailers}
                  legs={derived.queue.legs}
                  lens={lens}
                  role={role}
                  activeSub={me.sub}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  now={now}
                  reducedMotion={reducedMotion}
                />
              </Suspense>
            ) : (
              <YardSvg
                spots={derived.spots}
                trailers={derived.trailers}
                legs={derived.queue.legs}
                lens={lens}
                role={role}
                activeSub={me.sub}
                selectedId={selectedId}
                onSelect={setSelectedId}
                now={now}
                reducedMotion={reducedMotion}
              />
            )}
            {selectedInspector}
          </div>
        }
        list={
          <div className="mx-auto max-w-[var(--content-wide)] p-4 sm:p-6">
            <DataState state={state} isEmpty={() => !derived || derived.active.length === 0}>
              {() =>
                derived ? (
                  <TableWrap label="Active trailers in yard">
                    <Table density="compact" stickyHeader>
                      <thead>
                        <tr>
                          <Th>Plate</Th>
                          <Th>Spot</Th>
                          <Th>Carrier</Th>
                          <Th>Kind</Th>
                          <Th>Load</Th>
                          <Th numeric>Hours since move</Th>
                          <Th numeric>Dwell hrs</Th>
                          <Th numeric>Dwell bill</Th>
                          <Th>Flags</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {derived.active.map((t) => {
                          const spot = t.spotId ? derived.spotMap.get(t.spotId) : null;
                          const snowHrs = hoursSinceLastMove(t, now);
                          const dwell = computeDwell(t, now);
                          const blocker = blockedBy(t, derived.spots, derived.trailers);
                          const unpluggedAlert = isUnpluggedReeferAlert(t, now);
                          return (
                            <Tr
                              key={t.id}
                              selected={selectedId === t.id}
                              onClick={() => setSelectedId(t.id)}
                              data-plate={t.plate}
                              data-snow-hours={snowHrs}
                            >
                              <Td className="font-mono font-medium">{t.plate}</Td>
                              <Td className="font-mono">{spot?.code ?? 'Gate'}</Td>
                              <Td>{t.carrierName}</Td>
                              <Td className="capitalize">{t.kind}</Td>
                              <Td className="capitalize">{t.loadState}</Td>
                              <Td numeric>{snowHrs.toFixed(1)} h</Td>
                              <Td numeric>{dwell.dwellHours.toFixed(1)} h</Td>
                              <Td numeric>{dwell.charge > 0 ? `$${dwell.charge}` : '—'}</Td>
                              <Td>
                                <div className="flex flex-wrap gap-1">
                                  {unpluggedAlert && <Badge tone="bad">Unplugged</Badge>}
                                  {blocker && <Badge tone="warn">Blocked by {blocker.plate}</Badge>}
                                  {dwell.overFreeTime && <Badge tone="warn">Over free</Badge>}
                                  {!unpluggedAlert && !blocker && !dwell.overFreeTime && (
                                    <Badge tone="ok">Clear</Badge>
                                  )}
                                </div>
                              </Td>
                            </Tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  </TableWrap>
                ) : null
              }
            </DataState>
          </div>
        }
      />

      <Dialog open={helpOpen} onClose={() => setHelpOpen(false)} title="Keyboard shortcuts">
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted">Switch lens</span>
            <span><Kbd>1</Kbd> – <Kbd>5</Kbd></span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Switch view as (Manager / Crew)</span>
            <Kbd>V</Kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Toggle Yard / List view</span>
            <Kbd>L</Kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Close inspector / dialog</span>
            <Kbd>Esc</Kbd>
          </div>
        </div>
      </Dialog>
    </>
  );
}
