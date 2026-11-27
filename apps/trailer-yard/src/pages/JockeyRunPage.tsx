import { useCallback, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Play, Plus } from 'lucide-react';

import { useAsync, usePolling } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Card,
  DataState,
  Dialog,
  EmptyState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Stat,
  StatStrip,
  Toast,
} from '@x10/shared/ui';

import type { Schema } from '../model';
import { orderMoveQueue } from '../domain/rules';
import { completeMove, loadYard, requestMove, startMove } from '../domain/yard';

export function JockeyRunPage() {
  const { store, me } = useApp<Schema>();
  const state = useAsync(() => loadYard(store), [store]);
  const reload = useCallback(() => {
    void state.reload();
  }, [state]);
  usePolling(reload, 5000);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [trailerId, setTrailerId] = useState('');
  const [toSpotId, setToSpotId] = useState('');
  const [priority, setPriority] = useState('2');
  const [reason, setReason] = useState('');

  const derived = useMemo(() => {
    if (!state.data) return null;
    const { spots, trailers, moves } = state.data;
    const spotMap = new Map(spots.map((s) => [s.id, s]));
    const trailerMap = new Map(trailers.map((t) => [t.id, t]));
    const queue = orderMoveQueue(moves, trailers, spots);
    const occupied = new Set(trailers.filter((t) => t.status !== 'departed' && t.spotId).map((t) => t.spotId!));
    const freeSpots = spots.filter((s) => s.active && !occupied.has(s.id));
    const activeTrailers = trailers.filter((t) => t.status !== 'departed');
    return { spotMap, trailerMap, queue, freeSpots, activeTrailers };
  }, [state.data]);

  const handleComplete = async (moveId: string, plate: string) => {
    setBusyId(moveId);
    setError(null);
    try {
      await completeMove(store, me, moveId);
      await state.reload();
      setToast(`Moved ${plate} — roof snow cleared.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleStart = async (moveId: string) => {
    setBusyId(moveId);
    setError(null);
    try {
      await startMove(store, me, moveId);
      await state.reload();
      setToast('Move started — tractor en route.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestMove = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await requestMove(store, me, {
        trailerId,
        toSpotId,
        priority: Number(priority),
        reason,
      });
      setNewOpen(false);
      setReason('');
      await state.reload();
      setToast('Move added and route re-optimised.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const nextLeg = derived?.queue.legs[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Jockey run"
        subtitle="2-opt ordered move queue with blocker-first precedence."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setNewOpen(true)}>
            Request move
          </Button>
        }
      />

      {derived && (
        <StatStrip>
          <Stat label="Moves queued" value={String(derived.queue.legs.length)} />
          <Stat label="Optimised route" value={`${derived.queue.totalMetres} m`} tone="brand" />
          <Stat label="FIFO route" value={`${derived.queue.fifoMetres} m`} />
          <Stat
            label="Saved driving"
            value={`${derived.queue.savedMetres} m`}
            tone={derived.queue.savedMetres > 0 ? 'ok' : 'neutral'}
          />
        </StatStrip>
      )}

      <InlineError error={error} />

      <DataState
        state={state}
        isEmpty={() => !derived || derived.queue.legs.length === 0}
        empty={
          <EmptyState title="No moves queued">
            All yard moves are complete. Request a move when a door opens.
          </EmptyState>
        }
      >
        {() => (
          <div className="space-y-6">
            {derived && nextLeg && (
              <Section title="Next move">
                <Card className="p-5 border-accent-7" data-testid="next-move-card">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={nextLeg.move.priority === 1 ? 'bad' : 'brand'}>
                          Priority {nextLeg.move.priority}
                        </Badge>
                        {nextLeg.unblocksTrailerId && (
                          <Badge tone="warn">
                            Unblocks {derived.trailerMap.get(nextLeg.unblocksTrailerId)?.plate ?? 'lane'}
                          </Badge>
                        )}
                        <span className="text-xs font-mono text-muted">
                          {nextLeg.totalLegMetres} m total ({nextLeg.deadheadMetres} m empty + {nextLeg.loadedMetres} m haul)
                        </span>
                      </div>
                      <div className="text-xl font-semibold text-fg flex items-center gap-2 font-mono">
                        <span>{nextLeg.trailer?.plate ?? 'Trailer'}</span>
                        <span className="text-muted text-base">
                          {nextLeg.move.fromSpotId ? derived.spotMap.get(nextLeg.move.fromSpotId)?.code : 'Gate'}
                        </span>
                        <ArrowRight size={18} className="text-accent-11" />
                        <span className="text-accent-11">
                          {derived.spotMap.get(nextLeg.move.toSpotId)?.code ?? 'Spot'}
                        </span>
                      </div>
                      <p className="text-sm text-muted">{nextLeg.move.reason}</p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                      {!nextLeg.move.startedAt && (
                        <Button
                          size="lg"
                          variant="secondary"
                          icon={<Play size={16} />}
                          busy={busyId === nextLeg.move.id}
                          onClick={() => handleStart(nextLeg.move.id)}
                        >
                          Start
                        </Button>
                      )}
                      <Button
                        size="lg"
                        variant="primary"
                        icon={<CheckCircle2 size={18} />}
                        busy={busyId === nextLeg.move.id}
                        onClick={() => handleComplete(nextLeg.move.id, nextLeg.trailer?.plate ?? 'trailer')}
                      >
                        Mark done
                      </Button>
                    </div>
                  </div>
                </Card>
              </Section>
            )}

            {derived && derived.queue.legs.length > 1 && (
              <Section title="Up next in optimised order">
                <div className="divide-y divide-[var(--line)] rounded-xl border border-line bg-surface">
                  {derived.queue.legs.slice(1).map((leg, i) => {
                    const fromCode = leg.move.fromSpotId ? derived.spotMap.get(leg.move.fromSpotId)?.code : 'Gate';
                    const toCode = derived.spotMap.get(leg.move.toSpotId)?.code ?? '?';
                    return (
                      <div
                        key={leg.move.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                        data-testid="queued-move-row"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-xs text-muted w-5">#{i + 2}</span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 font-mono text-sm font-medium text-fg">
                              <span>{leg.trailer?.plate}</span>
                              <span className="text-muted">{fromCode} → {toCode}</span>
                              <Badge tone={leg.move.priority === 1 ? 'bad' : leg.move.priority === 2 ? 'info' : 'neutral'}>
                                P{leg.move.priority}
                              </Badge>
                              {leg.unblocksTrailerId && <Badge tone="warn">Blocker first</Badge>}
                            </div>
                            <div className="text-xs text-muted truncate">{leg.move.reason}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs text-muted">{leg.totalLegMetres} m</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            busy={busyId === leg.move.id}
                            onClick={() => handleComplete(leg.move.id, leg.trailer?.plate ?? 'trailer')}
                          >
                            Done
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Section>
            )}
          </div>
        )}
      </DataState>

      <Dialog open={newOpen} onClose={() => setNewOpen(false)} title="Request yard move">
        <form onSubmit={handleRequestMove} className="space-y-4">
          <Field label="Trailer" htmlFor="mv-trailer" required>
            <Select
              id="mv-trailer"
              value={trailerId}
              onChange={(e) => setTrailerId(e.target.value)}
              required
            >
              <option value="">Select trailer…</option>
              {derived?.activeTrailers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.plate} ({t.spotId ? derived.spotMap.get(t.spotId)?.code : 'Gate'}) — {t.kind}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Destination bay" htmlFor="mv-spot" required>
            <Select
              id="mv-spot"
              value={toSpotId}
              onChange={(e) => setToSpotId(e.target.value)}
              required
            >
              <option value="">Select free bay…</option>
              {derived?.freeSpots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} ({s.zone}{s.hasPlug ? ' · plug' : ''})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="mv-prio">
            <Select id="mv-prio" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="1">1 — Urgent (reefer / door pull)</option>
              <option value="2">2 — Standard</option>
              <option value="3">3 — Low</option>
            </Select>
          </Field>
          <Field label="Reason" htmlFor="mv-reason" required>
            <Input
              id="mv-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Pull outbound load to Door 09"
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Queue move
            </Button>
          </div>
        </form>
      </Dialog>

      {toast && <Toast message={toast} onDone={() => setToast(null)} tone="ok" />}
    </div>
  );
}
