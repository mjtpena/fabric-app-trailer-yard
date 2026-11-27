import { PageHeader, Section, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import { YARD_CONFIG } from '../domain/config';

export function AboutPage() {
  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="About Trailer Yard"
        subtitle="Digital yard management for gate check-in, reefer shore power, jockey routing, and dwell billing."
      />

      <Section title="Why this exists">
        <p className="text-sm text-muted leading-relaxed">
          When a hundred trailers sit in a winter distribution yard, drivers struggle to find bays,
          unplugged reefers burn diesel overnight, empties block loaded trailers scheduled to depart
          in an hour, and yard jockeys waste kilometres crossing the apron in FIFO order. Trailer
          Yard maps every bay, suggests the right spot at the gate, orders jockey moves with
          blocker-first 2-opt routing, and tracks dwell past free time.
        </p>
      </Section>

      <Section title="Operational rules & thresholds">
        <TableWrap label="Yard rules and thresholds">
          <Table density="compact">
            <thead>
              <tr>
                <Th>Rule</Th>
                <Th>Constant</Th>
                <Th numeric>Value</Th>
              </tr>
            </thead>
            <tbody>
              <Tr>
                <Td>Blocking penalty in spot scoring</Td>
                <Td className="font-mono text-xs">BLOCK_PENALTY</Td>
                <Td numeric>{YARD_CONFIG.BLOCK_PENALTY} m</Td>
              </Tr>
              <Tr>
                <Td>Free dwell time — loaded / partial</Td>
                <Td className="font-mono text-xs">FREE_HOURS.loaded</Td>
                <Td numeric>{YARD_CONFIG.FREE_HOURS.loaded} h</Td>
              </Tr>
              <Tr>
                <Td>Free dwell time — empty</Td>
                <Td className="font-mono text-xs">FREE_HOURS.empty</Td>
                <Td numeric>{YARD_CONFIG.FREE_HOURS.empty} h</Td>
              </Tr>
              <Tr>
                <Td>Dwell charge past free time</Td>
                <Td className="font-mono text-xs">DWELL_RATE</Td>
                <Td numeric>${YARD_CONFIG.DWELL_RATE} / started day</Td>
              </Tr>
              <Tr>
                <Td>Unplugged reefer diesel alert</Td>
                <Td className="font-mono text-xs">UNPLUGGED_ALERT_MIN</Td>
                <Td numeric>{YARD_CONFIG.UNPLUGGED_ALERT_MIN} min</Td>
              </Tr>
              <Tr>
                <Td>Gate hold occupancy threshold</Td>
                <Td className="font-mono text-xs">YARD_FULL</Td>
                <Td numeric>{Math.round(YARD_CONFIG.YARD_FULL * 100)}%</Td>
              </Tr>
            </tbody>
          </Table>
        </TableWrap>
      </Section>

      <Section title="Notice">
        <p className="text-sm text-muted leading-relaxed">
          Trailer Yard supports yard operations, cold-chain monitoring, and carrier dwell
          reconciliation. It is an operational decision-support tool and does not constitute legal,
          tariff, or formal billing advice.
        </p>
      </Section>
    </div>
  );
}
