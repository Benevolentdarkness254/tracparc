-- D9 (ANCHOR §17): per-SACCO branding — iconography + colours, tenant-scoped
-- and offline-first. The app is SACCO-agnostic in data (D1-D3); this makes it
-- agnostic in identity too, so a SACCO onboards with its OWN logo and colours.
--
-- One active branding row per SACCO; rows retire, never delete (D2), so a
-- re-onboard reconciles instead of duplicating and history stays stable. Colours
-- are hex strings (validated by CHECK); NULL means "use the bundled default
-- tier" (the Refined Minimal sapphire theme), which is what keeps a fresh or
-- offline install rendering. No operational table changes.

CREATE TABLE sacco_branding (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sacco_id         bigint NOT NULL REFERENCES saccos(id),
    logo_url         text,
    primary_color    text CHECK (primary_color    IS NULL OR primary_color    ~* '^#[0-9a-f]{6}$'),
    on_primary_color text CHECK (on_primary_color IS NULL OR on_primary_color ~* '^#[0-9a-f]{6}$'),
    secondary_color  text CHECK (secondary_color  IS NULL OR secondary_color  ~* '^#[0-9a-f]{6}$'),
    accent_color     text CHECK (accent_color     IS NULL OR accent_color     ~* '^#[0-9a-f]{6}$'),
    source           text NOT NULL DEFAULT 'manual' CHECK (source IN ('api','file','manual')),
    external_id      text,
    imported_at      timestamptz NOT NULL DEFAULT now(),
    imported_by      bigint REFERENCES users(id),
    retired_at       timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

-- One ACTIVE branding row per SACCO (partial index: retired rows free the slot).
CREATE UNIQUE INDEX sacco_branding_active_uq
    ON sacco_branding (sacco_id) WHERE retired_at IS NULL;
-- Re-import reconciles on the SACCO's own key (may be NULL = manual).
CREATE UNIQUE INDEX sacco_branding_external_uq
    ON sacco_branding (sacco_id, source, external_id) WHERE external_id IS NOT NULL;

ALTER TABLE sacco_branding ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON sacco_branding FOR ALL
    USING (sacco_id = app_tenant()) WITH CHECK (sacco_id = app_tenant());
GRANT SELECT, INSERT, UPDATE ON sacco_branding TO tracparc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tracparc_app;