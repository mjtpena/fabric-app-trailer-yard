/**
 * App configuration. JSX-free so tools/seed-fabric.mjs can load it in Node.
 */
import type { Persona } from '@x10/shared/identity';
import type { AppConfig } from '@x10/shared/runtime';

import { defs, type Schema } from './model';
import { seed } from './seed';

export const personas: Persona[] = [
  { sub: 'demo-manager', name: 'Hannah Lindqvist', email: 'hannah@example.com', isAdmin: true, role: 'Yard manager' },
  { sub: 'demo-jockey-1', name: 'Marcus Vega', email: 'marcus@example.com', isAdmin: false, role: 'Yard crew' },
  { sub: 'demo-jockey-2', name: 'Priya Nair', email: 'priya@example.com', isAdmin: false, role: 'Yard crew' },
];

export const config: AppConfig<Schema> = {
  appId: 'trailer-yard',
  title: 'Trailer Yard',
  tagline: 'Night yard spotter, jockey routing & dwell tracker',
  accent: 'indigo',
  logoPaths: [
    'M3 7h12v9H3z',
    'M15 10h4l2 3v3h-6z',
    'M7 18a1.5 1.5 0 1 0 0 .01',
    'M18 18a1.5 1.5 0 1 0 0 .01',
    'M6 10.5h6',
  ],
  defs,
  personas,
  seed,
  nav: [
    { to: '/', label: 'Yard', end: true },
    { to: '/gatehouse', label: 'Gatehouse' },
    { to: '/jockey', label: 'Jockey run' },
    { to: '/plan', label: 'Yard plan' },
    { to: '/dwell', label: 'Dwell bill' },
    { to: '/plugs', label: 'Plug board' },
    { to: '/about', label: 'About' },
  ],
};
