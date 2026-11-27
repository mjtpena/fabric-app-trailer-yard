import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Callout,
  DataState,
  Dialog,
  Field,
  FilterSelect,
  InlineError,
  Input,
  PageHeader,
  Select,
  Switch,
  Table,
  TableWrap,
  Td,
  Th,
  Toast,
  Toolbar,
  Tr,
} from '@x10/shared/ui';

import type { Schema, SpotZone } from '../model';
import { createSpot, loadYard, updateSpot } from '../domain/yard';

export function YardPlanPage() {
  const { store, me } = useApp<Schema>();
  const state = useAsync(() => loadYard(store), [store]);
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const [code, setCode] = useState('');
  const [zone, setZone] = useState<SpotZone>('overflow');
  const [x, setX] = useState('165');
  const [y, setY] = useState('112');
  const [hasPlug, setHasPlug] = useState(false);

  const rows = useMemo(() => {
    if (!state.data) return [];
    const bySpot = new Map(
      state.data.trailers
        .filter((t) => t.status !== 'departed' && t.spotId)
        .map((t) => [t.spotId!, t]),
    );
    return state.data.spots
      .filter((s) => zoneFilter === 'all' || s.zone === zoneFilter)
      .map((spot) => ({ spot, trailer: bySpot.get(spot.id) ?? null }));
  }, [state.data, zoneFilter]);

  const handleToggle = async (spotId: string, patch: { active?: boolean; hasPlug?: boolean }) => {
    setError(null);
    try {
      await updateSpot(store, me, spotId, patch);
      await state.reload();
      setToast('Spot updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await createSpot(store, me, {
        code,
        zone,
        x: Number(x),
        y: Number(y),
        lane: 500 + (state.data?.spots.length ?? 0),
        depth: 1,
        hasPlug,
      });
      setAddOpen(false);
      setCode('');
      await state.reload();
      setToast(`Spot ${code.toUpperCase()} added.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Yard plan"
        subtitle="Manage yard bays, plug power status, and maintenance closures."
        actions={
          me.isAdmin ? (
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setAddOpen(true)}>
              Add spot
            </Button>
          ) : null
        }
      />

      {!me.isAdmin && (
        <Callout tone="info" title="Read-only yard plan">
          Switch to a Yard manager persona to enable or disable bays or edit shore-power plugs.
        </Callout>
      )}

      <InlineError error={error} />

      <Toolbar>
        <FilterSelect
          label="Zone"
          value={zoneFilter}
          onChange={setZoneFilter}
          options={[
            { value: 'all', label: 'All zones' },
            { value: 'door-row', label: 'Door row' },
            { value: 'staging', label: 'Staging' },
            { value: 'overflow', label: 'Overflow' },
            { value: 'long-term', label: 'Long-term' },
          ]}
        />
        <span className="text-xs font-mono text-muted ml-auto">{rows.length} bays shown</span>
      </Toolbar>

      <DataState state={state} isEmpty={() => rows.length === 0}>
        {() => (
          <TableWrap label="Yard spots">
            <Table density="compact" stickyHeader>
              <thead>
                <tr>
                  <Th>Code</Th>
                  <Th>Zone</Th>
                  <Th numeric>Grid (x, y)</Th>
                  <Th numeric>Lane / Depth</Th>
                  <Th>Occupant</Th>
                  <Th>Power plug</Th>
                  <Th>Active</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ spot, trailer }) => (
                  <Tr key={spot.id}>
                    <Td className="font-mono font-medium">{spot.code}</Td>
                    <Td className="capitalize">{spot.zone}</Td>
                    <Td numeric>{spot.x}, {spot.y} m</Td>
                    <Td numeric>L{spot.lane} · D{spot.depth}</Td>
                    <Td>
                      {trailer ? (
                        <Badge tone="info">{trailer.plate}</Badge>
                      ) : (
                        <span className="text-faint text-xs">Open</span>
                      )}
                    </Td>
                    <Td>
                      <Switch
                        label={`Power plug for ${spot.code}`}
                        checked={spot.hasPlug}
                        disabled={!me.isAdmin}
                        onChange={(checked) => handleToggle(spot.id, { hasPlug: checked })}
                      />
                    </Td>
                    <Td>
                      <Switch
                        label={`Active state for ${spot.code}`}
                        checked={spot.active}
                        disabled={!me.isAdmin}
                        onChange={(checked) => handleToggle(spot.id, { active: checked })}
                      />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </DataState>

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="Add yard spot">
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Spot code" htmlFor="sp-code" required>
            <Input id="sp-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. O19" required />
          </Field>
          <Field label="Zone" htmlFor="sp-zone">
            <Select id="sp-zone" value={zone} onChange={(e) => setZone(e.target.value as SpotZone)}>
              <option value="door-row">Door row</option>
              <option value="staging">Staging</option>
              <option value="overflow">Overflow</option>
              <option value="long-term">Long-term</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="X (metres)" htmlFor="sp-x">
              <Input id="sp-x" type="number" value={x} onChange={(e) => setX(e.target.value)} />
            </Field>
            <Field label="Y (metres)" htmlFor="sp-y">
              <Input id="sp-y" type="number" value={y} onChange={(e) => setY(e.target.value)} />
            </Field>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-fg">Shore-power plug</span>
            <Switch label="Has shore-power plug" checked={hasPlug} onChange={setHasPlug} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Create spot</Button>
          </div>
        </form>
      </Dialog>

      {toast && <Toast message={toast} onDone={() => setToast(null)} tone="ok" />}
    </div>
  );
}
