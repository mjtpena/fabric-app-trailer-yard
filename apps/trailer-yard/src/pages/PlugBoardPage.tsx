import { useMemo, useState } from 'react';
import { PlugZap, Route } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  InlineError,
  PageHeader,
  Section,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import type { Schema } from '../model';
import { isUnpluggedReeferAlert } from '../domain/rules';
import { loadYard, requestMove, toggleReeferPlug } from '../domain/yard';

export function PlugBoardPage() {
  const { store, me } = useApp<Schema>();
  const state = useAsync(() => loadYard(store), [store]);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const now = useMemo(() => new Date(), [state.data]);

  const derived = useMemo(() => {
    if (!state.data) return null;
    const { spots, trailers } = state.data;
    const spotMap = new Map(spots.map((s) => [s.id, s]));
    const active = trailers.filter((t) => t.status !== 'departed');
    const occupied = new Set(active.filter((t) => t.spotId).map((t) => t.spotId!));
    const plugSpots = spots.filter((s) => s.hasPlug && s.active);
    const freePlugs = plugSpots.filter((s) => !occupied.has(s.id));

    const reefers = active
      .filter((t) => t.kind === 'reefer')
      .map((trailer) => ({
        trailer,
        spot: trailer.spotId ? spotMap.get(trailer.spotId) : null,
        alert: isUnpluggedReeferAlert(trailer, now),
      }))
      .sort((a, b) => Number(b.alert) - Number(a.alert) || Number(a.trailer.plugged) - Number(b.trailer.plugged));

    return { plugSpots, freePlugs, reefers };
  }, [state.data, now]);

  const handleTogglePlug = async (trailerId: string, next: boolean) => {
    setError(null);
    try {
      await toggleReeferPlug(store, me, trailerId, next);
      await state.reload();
      setToast(next ? 'Reefer connected to shore power.' : 'Reefer disconnected.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleQueueToPlug = async (trailerId: string, plate: string, freeSpotId: string, freeCode: string) => {
    setError(null);
    try {
      await requestMove(store, me, {
        trailerId,
        toSpotId: freeSpotId,
        priority: 1,
        reason: `Move unplugged reefer to shore-power bay ${freeCode}`,
      });
      await state.reload();
      setToast(`Queued urgent move for ${plate} to ${freeCode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plug board"
        subtitle="Track refrigerated trailers, shore-power bays, and diesel burn alerts."
      />

      {derived && (
        <StatStrip>
          <Stat label="Reefers in yard" value={String(derived.reefers.length)} />
          <Stat
            label="Unplugged alerts"
            value={String(derived.reefers.filter((r) => r.alert).length)}
            tone={derived.reefers.some((r) => r.alert) ? 'bad' : 'ok'}
          />
          <Stat
            label="Free plug bays"
            value={String(derived.freePlugs.length)}
            hint={`Of ${derived.plugSpots.length} powered bays`}
            tone={derived.freePlugs.length === 0 ? 'warn' : 'info'}
          />
        </StatStrip>
      )}

      <InlineError error={error} />

      <Section title="Refrigerated trailers">
        <DataState state={state} isEmpty={() => !derived || derived.reefers.length === 0}>
          {() =>
            derived ? (
              <TableWrap label="Reefer trailers">
                <Table density="compact">
                  <thead>
                    <tr>
                      <Th>Plate</Th>
                      <Th>Carrier</Th>
                      <Th>Bay</Th>
                      <Th numeric>Setpoint</Th>
                      <Th>Power status</Th>
                      <Th numeric>Action</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {derived.reefers.map(({ trailer, spot, alert }) => (
                      <Tr key={trailer.id}>
                        <Td className="font-mono font-medium">{trailer.plate}</Td>
                        <Td>{trailer.carrierName}</Td>
                        <Td className="font-mono">{spot?.code ?? 'Gate'}</Td>
                        <Td numeric>{trailer.setpointC !== null ? `${trailer.setpointC}°C` : '—'}</Td>
                        <Td>
                          {trailer.plugged ? (
                            <Badge tone="ok">Plugged in</Badge>
                          ) : alert ? (
                            <Badge tone="bad">Unplugged alert</Badge>
                          ) : (
                            <Badge tone="warn">Unplugged</Badge>
                          )}
                        </Td>
                        <Td numeric>
                          {spot?.hasPlug ? (
                            <Button
                              size="sm"
                              variant={trailer.plugged ? 'ghost' : 'primary'}
                              icon={<PlugZap size={14} />}
                              onClick={() => handleTogglePlug(trailer.id, !trailer.plugged)}
                            >
                              {trailer.plugged ? 'Unplug' : 'Plug in'}
                            </Button>
                          ) : derived.freePlugs[0] ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<Route size={14} />}
                              onClick={() =>
                                handleQueueToPlug(
                                  trailer.id,
                                  trailer.plate,
                                  derived.freePlugs[0].id,
                                  derived.freePlugs[0].code,
                                )
                              }
                            >
                              Move to {derived.freePlugs[0].code}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted">No free plugs</span>
                          )}
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            ) : null
          }
        </DataState>
      </Section>

      {toast && <Toast message={toast} onDone={() => setToast(null)} tone="ok" />}
    </div>
  );
}
