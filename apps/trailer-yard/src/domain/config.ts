import type { LoadState } from '../model';

/**
 * Operational thresholds and tariff constants for Trailer Yard.
 * Shown on the About page and referenced by all pure rules.
 */
export const YARD_CONFIG = {
  /** Penalty (metres equivalent) added when a spot would block a trailer departing sooner. */
  BLOCK_PENALTY: 60,

  /** Free dwell hours before daily storage charges start, by load state. */
  FREE_HOURS: {
    loaded: 48,
    partial: 48,
    empty: 72,
  } satisfies Record<LoadState, number>,

  /** Dwell charge per started 24-hour day past free time (USD). */
  DWELL_RATE: 45,

  /** Minutes an unplugged reefer with a setpoint can sit before raising an alert. */
  UNPLUGGED_ALERT_MIN: 30,

  /** Yard occupancy fraction above which new arrivals are held and overflow spots shown. */
  YARD_FULL: 0.95,

  /** Gatehouse entry anchor (x, y metres on the yard grid). */
  GATE_POS: { x: 10, y: 120 },

  /** Default jockey tractor start position (x, y metres). */
  JOCKEY_HOME: { x: 24, y: 84 },

  /** Hours of inactivity for full snow cover on a trailer roof (48 h = 100% white). */
  SNOW_FULL_HOURS: 48,
} as const;
