-- Down: drop the per-SACCO branding table (D9). Operational tables are
-- untouched; the client falls back to the bundled default theme when the
-- endpoint returns no branding.
DROP TABLE IF EXISTS sacco_branding;