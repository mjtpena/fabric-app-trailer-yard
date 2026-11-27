import { useMemo } from 'react';

import { SimpleBarChart } from '@x10/shared/charts';
import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  DataState,
  PageHeader,
  Section,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Tr,
} from '@x10/shared/ui';

import type { Schema } from '../model';
import { YARD_CONFIG } from '../domain/config';
import { computeDwell } from '../domain/rules';
import { loadYard } from '../domain/yard';

export function DwellBillPage() {
  const { store } = useApp<Schema>();
  const state = useAsync(() => loadYard(store), [store]);
  const now = useMemo(() => new Date(), [state.data]);

  const derived = useMemo(() => {
    if (!state.data) return null;
    const spotMap = new Map(state.data.spots.map((s) => [s.id, s]));
    const rows = state.data.trailers
      .filter((t) => t.status !== 'departed')
      .map((trailer) => ({
        trailer,
        spot: trailer.spotId ? spotMap.get(trailer.spotId) : null,
        dwell: computeDwell(trailer, now),
      }))
      .sort((a, b) => b.dwell.charge - a.dwell.charge || b.dwell.dwellHours - a.dwell.dwellHours);

    const billable = rows.filter((r) => r.dwell.overFreeTime);
    const totalCharge = billable.reduce((acc, r) => acc + r.dwell.charge, 0);
    const avgDwell =
      rows.length > 0
        ? Math.round((rows.reduce((acc, r) => acc + r.dwell.dwellHours, 0) / rows.length) * 10) / 10
        : 0;

    const byCarrierMap = new Map<string, number>();
    for (const r of billable) {
      byCarrierMap.set(r.trailer.carrierName, (byCarrierMap.get(r.trailer.carrierName) ?? 0) + r.dwell.charge);
    }
    const carrierSeries = Array.from(byCarrierMap.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    return { rows, billable, totalCharge, avgDwell, carrierSeries };
  }, [state.data, now]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dwell bill"
        subtitle={`Free time: ${YARD_CONFIG.FREE_HOURS.loaded} h loaded, ${YARD_CONFIG.FREE_HOURS.empty} h empty · $${YARD_CONFIG.DWELL_RATE}/started day thereafter.`}
      />

      {derived && (
        <StatStrip>
          <Stat label="Total accrued" value={`$${derived.totalCharge}`} tone={derived.totalCharge > 0 ? 'warn' : 'ok'} />
          <Stat label="Trailers billing" value={String(derived.billable.length)} hint={`Of ${derived.rows.length} in yard`} />
          <Stat label="Mean dwell" value={`${derived.avgDwell} h`} />
        </StatStrip>
      )}

      {derived && derived.carrierSeries.length > 0 && (
        <Section title="Accrued dwell by carrier">
          <SimpleBarChart
            data={derived.carrierSeries}
            xKey="name"
            series={[{ key: 'value', label: 'Dwell ($)' }]}
            title="Accrued dwell charges by carrier"
            summary={`Total accrued dwell: $${derived.totalCharge} across ${derived.carrierSeries.length} carriers.`}
            yFormat={(v) => `$${v}`}
            height={220}
          />
        </Section>
      )}

      <Section title="Trailer dwell ledger">
        <DataState state={state} isEmpty={() => !derived || derived.rows.length === 0}>
          {() =>
            derived ? (
              <TableWrap label="Dwell charges">
                <Table density="compact" stickyHeader>
                  <thead>
                    <tr>
                      <Th>Plate</Th>
                      <Th>Carrier</Th>
                      <Th>Bay</Th>
                      <Th>Load</Th>
                      <Th numeric>Dwell hrs</Th>
                      <Th numeric>Free hrs</Th>
                      <Th numeric>Billable days</Th>
                      <Th numeric>Accrued</Th>
                      <Th>Status</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {derived.rows.map(({ trailer, spot, dwell }) => (
                      <Tr key={trailer.id}>
                        <Td className="font-mono font-medium">{trailer.plate}</Td>
                        <Td>{trailer.carrierName}</Td>
                        <Td className="font-mono">{spot?.code ?? 'Gate'}</Td>
                        <Td className="capitalize">{trailer.loadState}</Td>
                        <Td numeric>{dwell.dwellHours.toFixed(1)}</Td>
                        <Td numeric>{dwell.freeHours}</Td>
                        <Td numeric>{dwell.billableDays}</Td>
                        <Td numeric>{dwell.charge > 0 ? `$${dwell.charge}` : '$0'}</Td>
                        <Td>
                          <Badge tone={dwell.overFreeTime ? 'warn' : 'ok'}>
                            {dwell.overFreeTime ? 'Billing' : 'Within free'}
                          </Badge>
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
    </div>
  );
}
