/**
 * Default settings (docs/08-aplicacao.md section 7), written to the single `settings` row by the seed.
 * Admin edits are never overwritten by a new seed.
 */
export const DEFAULT_SETTINGS = {
  loginSessionDays: 30,
} as const satisfies Record<string, unknown>;
