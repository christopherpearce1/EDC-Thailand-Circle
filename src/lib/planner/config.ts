export const PLANNER = {
  LIKE_WEIGHT: 1,
  MUST_SEE_WEIGHT: 3,
  MIN_SEGMENT_MIN: 10,
  BREAK_MIN: 20,
  BREAK_MAX: 30,
  BREAK_DEFAULT: 25,
  /** Breaks are not placed in the first/last hour of the night. */
  BREAK_EDGE_BUFFER_MIN: 60,
  /** Allowed extra average interest/minute over the cheapest break window. */
  BREAK_SLACK: 0.5,
  /** Recompute only from now + this many minutes. */
  FREEZE_LOOKAHEAD_MIN: 30,
  /** Keep the previous plan unless the new score is this much better. */
  STABILITY_GAIN: 0.1,
  RECOMPUTE_QUIET_MS: 60_000,
  RECOMPUTE_MIN_INTERVAL_MS: 120_000,
  BUDDY_ALONE_MIN: 15,
} as const;
