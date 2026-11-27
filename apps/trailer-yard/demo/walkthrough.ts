import type { DemoScript } from '@x10/shared/demo';

export const script: DemoScript = {
  title: 'Trailer Yard: Night yard spotter, jockey routing & dwell tracker',
  persona: 'demo-manager',
  scenes: [
    {
      id: 'hook',
      say: [
        'Snow settles on every trailer roof in this winter yard, proportional to the hours since it last moved.',
        'At a glance, you see which loads have gone stale, which reefers are burning diesel, and where the jockey is driving next.',
      ],
      async run(h) {
        await h.goto('/', 'demo-manager');
        await h.pause(3500);
      },
    },
    {
      id: 'lenses',
      say: [
        'Switch to the Blocked lens to expose two-deep lanes where an empty trailer is trapping a load that leaves sooner.',
        'The yard pulse panel ranks the five things that matter right now: unplugged reefers, dwell billing, queued moves, blocked lanes, and occupancy.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: 'Blocked' }));
        await h.pause(1500);
        await h.click(h.page.getByRole('button', { name: /Blocked depth-2 trailers/ }));
        await h.pause(2500);
      },
    },
    {
      id: 'view-as',
      say: [
        'Switching View as to Yard crew dims the rest of the yard and highlights the jockey tractor next move.',
        'Every visual mark is backed by the same accessible list view, showing exact hours since last move.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('button', { name: /View as/ }));
        await h.pause(2000);
        await h.click(h.page.getByRole('radio', { name: 'List' }));
        await h.pause(2000);
        await h.click(h.page.getByRole('radio', { name: 'Yard' }));
      },
    },
    {
      id: 'gatehouse',
      say: [
        'At the Gatehouse, checking in a refrigerated load automatically suggests an open shore-power plug bay.',
        'If every plug is full, the app still assigns the best spot and flags the trailer unplugged so the crew catches it.',
      ],
      async run(h) {
        await h.goto('/gatehouse', 'demo-manager');
        await h.select(h.page.getByLabel('Trailer kind'), 'Reefer');
        await h.type(h.page.getByLabel('Plate'), 'RF-995');
        await h.pause(1200);
        await h.click(h.page.getByRole('button', { name: 'Check in trailer' }));
        await h.pause(2000);
      },
    },
    {
      id: 'jockey-run',
      say: [
        'On the Jockey run screen, moves are ordered by priority, blocker precedence, and a 2-opt route that cuts empty driving metres.',
        'Notice the front blocker is scheduled ahead of the trapped outbound trailer, and one tap marks the move done and sweeps the roof snow.',
      ],
      async run(h) {
        await h.goto('/jockey', 'demo-jockey-1');
        await h.pause(2000);
        await h.click(h.page.getByRole('button', { name: 'Mark done' }));
        await h.pause(2200);
      },
    },
    {
      id: 'dwell-and-plugs',
      say: [
        'Dwell bill starts charging only after 48 free hours for loaded trailers and 72 hours for empties.',
        'Built with Fabric Apps, Trailer Yard turns a hundred-trailer winter lot into one live operational board.',
      ],
      async run(h) {
        await h.goto('/dwell', 'demo-manager');
        await h.pause(3000);
      },
    },
  ],
};
