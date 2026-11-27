import { useMemo, useState } from 'react';
import { LogIn, LogOut, Sparkles } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Callout,
  Card,
  DataState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import type { LoadState, Schema, TrailerKind } from '../model';
import { nearestOverflowSpots, suggestSpot, yardOccupancy } from '../domain/rules';
import { checkInTrailer, checkOutTrailer, loadYard } from '../domain/yard';

export function GatehousePage() {
  const { store, me } = useApp<Schema>();
  const state = useAsync(() => loadYard(store), [store]);

  const [plate, setPlate] = useState('');
  const [carrierName, setCarrierName] = useState('Northstar Freight');
  const [kind, setKind] = useState<TrailerKind>('dry');
  const [loadState, setLoadState] = useState<LoadState>('loaded');
  const [contents, setContents] = useState('');
  const [setpointC, setSetpointC] = useState('-18');
  const [departHours, setDepartHours] = useState('12');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const departByIso = useMemo(() => {
    const hrs = Number(departHours);
    if (!Number.isFinite(hrs) || hrs <= 0) return null;
    return new Date(Date.now() + hrs * 3_600_000).toISOString();
  }, [departHours]);

  const suggestion = useMemo(() => {
    if (!state.data) return null;
    return suggestSpot(
      { kind, loadState, departBy: departByIso },
      state.data.spots,
      state.data.trailers,
    );
  }, [state.data, kind, loadState, departByIso]);

  const occupancy = useMemo(() => {
    if (!state.data) return null;
    return yardOccupancy(state.data.spots, state.data.trailers);
  }, [state.data]);

  const overflowHints = useMemo(() => {
    if (!state.data) return [];
    return nearestOverflowSpots(state.data.spots, state.data.trailers, 3);
  }, [state.data]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await checkInTrailer(store, me, {
        plate,
        carrierName,
        kind,
        loadState,
        contents,
        setpointC: kind === 'reefer' ? Number(setpointC) : null,
        departBy: departByIso,
      });
      setPlate('');
      setContents('');
      await state.reload();
      if (res.heldAtGate) {
        setToast(`Yard full — ${res.trailer.plate} held at gate.`);
      } else if (res.unpluggedFlag) {
        setToast(`${res.trailer.plate} checked in (flagged unplugged — no free plugs).`);
      } else {
        setToast(`${res.trailer.plate} checked in to ${suggestion?.spot.code ?? 'assigned bay'}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async (trailerId: string, trailerPlate: string) => {
    setError(null);
    try {
      await checkOutTrailer(store, me, trailerId);
      await state.reload();
      setToast(`${trailerPlate} departed and bay cleared.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const activeTrailers = useMemo(() => {
    if (!state.data) return [];
    const spotMap = new Map(state.data.spots.map((s) => [s.id, s]));
    return state.data.trailers
      .filter((t) => t.status !== 'departed')
      .slice(0, 14)
      .map((t) => ({ trailer: t, spot: t.spotId ? spotMap.get(t.spotId) : null }));
  }, [state.data]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gatehouse"
        subtitle="Check trailers in with automatic bay assignment, or clear departures."
      />

      {occupancy && (
        <StatStrip>
          <Stat label="Occupancy" value={`${occupancy.percent}%`} hint={`${occupancy.occupied} of ${occupancy.capacity} bays`} tone={occupancy.isFull ? 'bad' : 'info'} />
          <Stat
            label="Free plugs"
            value={String(
              state.data
                ? state.data.spots.filter(
                    (s) =>
                      s.hasPlug &&
                      s.active &&
                      !state.data!.trailers.some((t) => t.status !== 'departed' && t.spotId === s.id),
                  ).length
                : 0,
            )}
            hint="Of 8 reefer bays"
          />
          <Stat
            label="Held at gate"
            value={String(state.data?.trailers.filter((t) => t.status === 'at-gate').length ?? 0)}
            hint="Threshold 95%"
          />
        </StatStrip>
      )}

      {occupancy?.isFull && (
        <Callout tone="bad" title="Yard at 95% full — holding new arrivals at gate">
          Nearest overflow bays:{' '}
          {overflowHints.length > 0 ? overflowHints.map((s) => s.code).join(', ') : 'None free'}.
        </Callout>
      )}

      <Section title="Check in trailer">
        <Card className="p-4 sm:p-5">
          <form onSubmit={handleCheckIn} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Field label="Plate" htmlFor="gh-plate" required>
                <Input
                  id="gh-plate"
                  value={plate}
                  onChange={(e) => setPlate(e.target.value)}
                  placeholder="e.g. RF-991"
                  required
                />
              </Field>
              <Field label="Carrier" htmlFor="gh-carrier" required>
                <Input
                  id="gh-carrier"
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                  required
                />
              </Field>
              <Field label="Trailer kind" htmlFor="gh-kind">
                <Select
                  id="gh-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as TrailerKind)}
                >
                  <option value="dry">Dry van</option>
                  <option value="reefer">Reefer</option>
                  <option value="container">Container</option>
                  <option value="flatbed">Flatbed</option>
                </Select>
              </Field>
              <Field label="Load state" htmlFor="gh-load">
                <Select
                  id="gh-load"
                  value={loadState}
                  onChange={(e) => setLoadState(e.target.value as LoadState)}
                >
                  <option value="loaded">Loaded</option>
                  <option value="partial">Partial</option>
                  <option value="empty">Empty</option>
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label="Contents" htmlFor="gh-contents">
                <Input
                  id="gh-contents"
                  value={contents}
                  onChange={(e) => setContents(e.target.value)}
                  placeholder="Optional freight note"
                />
              </Field>
              {kind === 'reefer' && (
                <Field label="Setpoint (°C)" htmlFor="gh-setpoint">
                  <Input
                    id="gh-setpoint"
                    type="number"
                    step="0.5"
                    value={setpointC}
                    onChange={(e) => setSetpointC(e.target.value)}
                  />
                </Field>
              )}
              <Field label="Depart in (hours)" htmlFor="gh-depart">
                <Input
                  id="gh-depart"
                  type="number"
                  min="1"
                  max="168"
                  value={departHours}
                  onChange={(e) => setDepartHours(e.target.value)}
                />
              </Field>
            </div>

            {suggestion && (
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3.5 py-2.5 text-sm"
                data-testid="spot-suggestion"
              >
                <div className="flex items-center gap-2">
                  <Sparkles size={15} className="text-accent-11 shrink-0" />
                  <span>
                    Suggested bay:{' '}
                    <strong className="font-mono text-fg">{suggestion.spot.code}</strong>{' '}
                    <span className="text-muted">({suggestion.spot.zone})</span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted">{suggestion.reason}</span>
                  {suggestion.unpluggedFlag && <Badge tone="warn">Flagged unplugged</Badge>}
                </div>
              </div>
            )}

            <InlineError error={error} />

            <div className="flex justify-end">
              <Button type="submit" variant="primary" busy={busy} icon={<LogIn size={16} />}>
                Check in trailer
              </Button>
            </div>
          </form>
        </Card>
      </Section>

      <Section title="Recent arrivals & gate departures">
        <DataState state={state} isEmpty={() => activeTrailers.length === 0}>
          {() => (
            <TableWrap label="Recent arrivals">
              <Table density="compact">
                <thead>
                  <tr>
                    <Th>Plate</Th>
                    <Th>Bay</Th>
                    <Th>Carrier</Th>
                    <Th>Kind</Th>
                    <Th>Status</Th>
                    <Th numeric>Action</Th>
                  </tr>
                </thead>
                <tbody>
                  {activeTrailers.map(({ trailer, spot }) => (
                    <Tr key={trailer.id}>
                      <Td className="font-mono font-medium">{trailer.plate}</Td>
                      <Td className="font-mono">{spot?.code ?? 'Gate'}</Td>
                      <Td>{trailer.carrierName}</Td>
                      <Td className="capitalize">{trailer.kind}</Td>
                      <Td>
                        <Badge tone={trailer.status === 'at-gate' ? 'warn' : 'info'}>
                          {trailer.status}
                        </Badge>
                      </Td>
                      <Td numeric>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<LogOut size={14} />}
                          onClick={() => handleCheckOut(trailer.id, trailer.plate)}
                        >
                          Check out
                        </Button>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </DataState>
      </Section>

      {toast && <Toast message={toast} onDone={() => setToast(null)} tone="ok" />}
    </div>
  );
}
