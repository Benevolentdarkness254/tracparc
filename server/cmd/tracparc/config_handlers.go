package main

// Reference-data sourcing endpoints (ANCHOR §13 module ii, D1–D2). These make
// the SACCO registry fixtures consumable: an ops/tech-admin triggers a pull or
// file import, and staff/client read the active mirror through pickers. All
// domain logic lives in internal/configsource — this file only adapts HTTP.

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/config"
	"tracparc/server/internal/configsource"
	"tracparc/server/internal/db"
)

// configRole reports whether the caller may administer reference data. Tech
// admins own integration; ops managers own rates/config (ANCHOR §8). Both may
// trigger imports; nobody outside these roles may.
func configRole(c *gin.Context) bool {
	id := identityOf(c)
	return id.Role == "tech_admin" || id.Role == "parcel_ops_manager"
}

// manualKey mirrors configsource's natural-key dedupe rules for the write
// path. The NUL separator cannot occur in reference data, so composite keys
// stay unambiguous; trimming/canonicalising makes "kda123a" the same vehicle
// as "KDA 123A" and "nairobi" the same depot as "Nairobi".
func manualKey(d configsource.Domain, row configsource.Row) string {
	switch d {
	case configsource.Rates:
		return strings.TrimSpace(row["destination"]) + "\x00" + row["size_class"]
	case configsource.Routes:
		return strings.TrimSpace(row["origin"]) + "\x00" + strings.TrimSpace(row["destination"])
	case configsource.Depots:
		return strings.ToLower(strings.TrimSpace(row["name"]))
	case configsource.Vehicles:
		return configsource.NormalizePlate(row["plate"])
	case configsource.Crew, configsource.Staff:
		return row["phone"]
	}
	return ""
}

// adapterFor builds the source adapter named by the ?source= query. Returns
// (adapter, fileName, ok) — ok is false for an unknown or unconfigured source.
func adapterFor(cfg config.Config, source string, d configsource.Domain) (configsource.SourceAdapter, string, bool) {
	switch source {
	case "api":
		if cfg.RegistryAPIURL == "" {
			return nil, "", false
		}
		return &configsource.APIAdapter{
			BaseURL: cfg.RegistryAPIURL,
			Key:     cfg.RegistryAPIKey,
			Client:  &http.Client{},
		}, cfg.RegistryAPIURL + "/api/v1/" + string(d), true
	case "file":
		if cfg.RegistryCSVDir == "" {
			return nil, "", false
		}
		return &configsource.FileImporter{Dir: cfg.RegistryCSVDir}, string(d) + ".csv", true
	}
	return nil, "", false
}

// postImport handles POST /v1/admin/import/:domain?source=api|file&dry_run=1.
// A dry run and any conflict write a report but change no config rows; a clean
// apply inserts/updates rows in ONE tenant-scoped transaction (configsource.Run).
func postImport(pool *db.Pool, cfg config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !configRole(c) {
			c.JSON(http.StatusForbidden, gin.H{"error": "reference-data import requires tech_admin or parcel_ops_manager"})
			return
		}
		d := configsource.Domain(c.Param("domain"))
		if !d.Valid() {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown domain"})
			return
		}
		source := c.Query("source")
		if source == "" {
			source = "api"
		}
		adapter, fileName, ok := adapterFor(cfg, source, d)
		if !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": "source not configured or unsupported (set TRACPARC_REGISTRY_API_URL / TRACPARC_REGISTRY_CSV_DIR)"})
			return
		}
		dryRun := c.Query("dry_run") == "1"
		id := identityOf(c)

		out, err := configsource.Run(c.Request.Context(), pool, id.SACCOID, id.UserID, d, adapter, dryRun, fileName)
		if err != nil {
			// A rejected import is the operator's input fault, not a server
			// fault — surface the validation reason (bad row, duplicate key,
			// incomplete rate grid) as 400 so they can fix the source file.
			var ve *configsource.ValidationError
			if errors.As(err, &ve) {
				c.JSON(http.StatusBadRequest, gin.H{"error": ve.Msg})
				return
			}
			respondErr(c, err, "import failed")
			return
		}
		c.JSON(http.StatusOK, out)
	}
}

// getConfigState handles GET /v1/config/state — per-domain source mode and
// staleness for the client's source badges and warning banners.
func getConfigState(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		var states []configsource.ConfigState
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			var e error
			states, e = configsource.ConfigStates(c.Request.Context(), tx, id.SACCOID)
			return e
		})
		if err != nil {
			respondErr(c, err, "config state failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"domains": states})
	}
}

// getConfigDomain handles GET /v1/config/:domain — the active mirror for a
// domain, used by pickers and registry admin screens.
func getConfigDomain(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		d := configsource.Domain(c.Param("domain"))
		if !d.Valid() {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown domain"})
			return
		}
		id := identityOf(c)
		var rows []configsource.Row
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			var e error
			rows, e = configsource.ListActive(c.Request.Context(), tx, d)
			return e
		})
		if err != nil {
			respondErr(c, err, "config read failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"domain": d, "rows": rows})
	}
}

// putConfigDomain handles PUT /v1/config/:domain — manual reference-data entry
// by an ops manager (ANCHOR D1: each domain's source mode includes manual
// entry; the SACCO integration is read-only, so correcting a rate or a route
// must never write back to the SACCO system). Manual rows pass through the
// SAME validation gates as an API pull or CSV import, and the whole batch is
// written in ONE tenant-scoped transaction: a partially applied rate grid or
// half-edited route would leave dispatch reading inconsistent reference data.
func putConfigDomain(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !configRole(c) {
			c.JSON(http.StatusForbidden, gin.H{"error": "manual config entry requires tech_admin or parcel_ops_manager"})
			return
		}
		d := configsource.Domain(c.Param("domain"))
		if !d.Valid() {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown domain"})
			return
		}
		var req struct {
			Rows []configsource.Row `json:"rows"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if len(req.Rows) == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "rows must not be empty"})
			return
		}

		// Validate the WHOLE batch before opening the write transaction. An
		// invalid fee, a missing size class, or an incomplete destination x
		// size rate grid must change nothing at all (D1).
		if err := configsource.ValidateAll(d, req.Rows); err != nil {
			var ve *configsource.ValidationError
			if errors.As(err, &ve) {
				c.JSON(http.StatusBadRequest, gin.H{"error": ve.Msg})
				return
			}
			respondErr(c, err, "config save failed")
			return
		}

		id := identityOf(c)
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			// Learn which natural keys are already active so an edit updates
			// the existing row and a genuinely new key is inserted. Nothing
			// is ever retired or deleted by manual entry (D2).
			active, err := configsource.ListActive(c.Request.Context(), tx, d)
			if err != nil {
				return err
			}
			known := make(map[string]bool, len(active))
			for _, row := range active {
				known[manualKey(d, row)] = true
			}
			for _, row := range req.Rows {
				update := known[manualKey(d, row)]
				if err := configsource.UpsertRow(c.Request.Context(), tx,
					id.SACCOID, id.UserID, d, configsource.SourceManual, row, update); err != nil {
					return err
				}
			}
			// The Registry screen's data source is getConfigState (domain_config),
			// not the per-domain row tables: without this row the screen reads an
			// empty domain list and shows "No domains" right after a manual entry.
			// mode=manual is accurate — only the manual PUT path writes rows this way.
			_, err = tx.Exec(c.Request.Context(),
				`INSERT INTO domain_config (sacco_id, domain, mode, last_import_at, updated_at)
				 VALUES ($1, $2, 'manual', now(), now())
				 ON CONFLICT (sacco_id, domain) DO UPDATE SET
				   mode='manual', last_import_at=now(), updated_at=now()`,
				id.SACCOID, string(d))
			return err
		})
		if err != nil {
			respondErr(c, err, "config save failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"domain": d, "updated": len(req.Rows)})
	}
}

// retireConfigDomain handles POST /v1/config/:domain/retire — the "D" of
// manual reference-data CRUD. D2 forbids DELETE (custody events and crew
// membership point at these ids), so removal is retired_at = now(): every read
// path already filters retired rows, so the row leaves pickers while the
// history it anchors stays intact. D8 makes this safe to retry — retiring an
// already-retired key is a no-op, not a second, deeper removal.
func retireConfigDomain(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !configRole(c) {
			c.JSON(http.StatusForbidden, gin.H{"error": "manual config retire requires tech_admin or parcel_ops_manager"})
			return
		}
		d := configsource.Domain(c.Param("domain"))
		if !d.Valid() {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown domain"})
			return
		}
		var req struct {
			Rows []configsource.Row `json:"rows"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if len(req.Rows) == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "rows must not be empty"})
			return
		}

		id := identityOf(c)
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			// D1: a rate is a complete destination x size grid. Retiring one
			// cell would leave dispatch unable to quote that destination, so
			// re-run the same completeness gate against the grid that would
			// REMAIN after the retire. This sits inside the write transaction
			// so the decision sees exactly the active rows being removed, and
			// an empty remainder (retire every rate) is fine. A ValidationError
			// rolls the tx back and becomes a 400 below — no partial apply.
			if d == configsource.Rates {
				active, err := configsource.ListActive(c.Request.Context(), tx, d)
				if err != nil {
					return err
				}
				retiring := make(map[string]bool, len(req.Rows))
				for _, row := range req.Rows {
					retiring[manualKey(d, row)] = true
				}
				remaining := make([]configsource.Row, 0, len(active))
				for _, row := range active {
					if !retiring[manualKey(d, row)] {
						remaining = append(remaining, row)
					}
				}
				if err := configsource.ValidateAll(d, remaining); err != nil {
					return err
				}
			}
			return configsource.RetireRows(c.Request.Context(), tx,
				id.SACCOID, id.UserID, d, req.Rows)
		})
		if err != nil {
			var ve *configsource.ValidationError
			if errors.As(err, &ve) {
				c.JSON(http.StatusBadRequest, gin.H{"error": ve.Msg})
				return
			}
			respondErr(c, err, "config retire failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"domain": d, "retired": len(req.Rows)})
	}
}

// getRegistryDomain is a friendly read alias (GET /v1/routes, /v1/vehicles,
// /v1/depots, /v1/staff) bound to one domain. It serves the same active-only
// mirror as /config/:domain so client pickers never see retired rows. Unlike
// the generic path it is not admin-gated: every authenticated role may read
// reference data (needed by depot handlers and crew on their devices).
// getRoutes serves the route picker. Staff read their own tenant's mirror.
// A network customer (D17) has no tenant claim, so they name the SACCO and
// may read it when they belong to it OR when that SACCO accepts public
// customer signup — the same condition that lets a first parcel create the
// belonging automatically (D18). Other registry domains stay tenant-only:
// customers must not read vehicle, crew or staff mirrors.
func getRoutes(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopeNetwork {
			getRegistryDomain(pool, configsource.Routes)(c)
			return
		}

		saccoID, err := strconv.ParseInt(c.Query("sacco_id"), 10, 64)
		if err != nil || saccoID <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "sacco_id is required"})
			return
		}

		allowed := false
		memberships, err := callerSaccos(c.Request.Context(), pool, id)
		if err != nil {
			respondErr(c, err, "route saccos")
			return
		}
		for _, memberSacco := range memberships {
			if memberSacco == saccoID {
				allowed = true
				break
			}
		}
		if !allowed {
			// A customer may register their first parcel with a public SACCO
			// before the belonging exists; writeSacco creates it.
			err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
				return tx.QueryRow(c.Request.Context(), `
					SELECT EXISTS (
						SELECT 1 FROM public_saccos()
						WHERE id = $1 AND public_signup
					)`, saccoID).Scan(&allowed)
			})
			if err != nil {
				respondErr(c, err, "route public sacco")
				return
			}
		}
		if !allowed {
			c.JSON(http.StatusForbidden, gin.H{"error": "routes are not available for that SACCO"})
			return
		}

		var rows []configsource.Row
		err = db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			var e error
			rows, e = configsource.ListActive(c.Request.Context(), tx, configsource.Routes)
			return e
		})
		if err != nil {
			respondErr(c, err, "route list")
			return
		}
		c.JSON(http.StatusOK, gin.H{"domain": configsource.Routes, "rows": rows})
	}
}

func getRegistryDomain(pool *db.Pool, d configsource.Domain) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		var rows []configsource.Row
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			var e error
			rows, e = configsource.ListActive(c.Request.Context(), tx, d)
			return e
		})
		if err != nil {
			respondErr(c, err, "registry read failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"domain": d, "rows": rows})
	}
}

// getConflicts handles GET /v1/config/conflicts — the review queue. Returns
// the unresolved conflicts from the most recent conflict report per domain.
func getConflicts(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		type entry struct {
			Domain    configsource.Domain     `json:"domain"`
			Conflicts []configsource.Conflict `json:"conflicts"`
		}
		domains := []configsource.Domain{
			configsource.Depots, configsource.Routes, configsource.Vehicles,
			configsource.Crew, configsource.Staff, configsource.Rates,
		}
		out := make([]entry, 0)
		err := db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			for _, d := range domains {
				conflicts, e := configsource.LatestConflicts(c.Request.Context(), tx, id.SACCOID, d)
				if e != nil {
					return e
				}
				if len(conflicts) > 0 {
					out = append(out, entry{Domain: d, Conflicts: conflicts})
				}
			}
			return nil
		})
		if err != nil {
			respondErr(c, err, "conflict queue failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"conflicts": out})
	}
}

// getImportReports handles GET /v1/admin/import/reports — the append-only
// audit log (SHA-256 digests, counts, outcomes) for the import history UI.
func getImportReports(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !configRole(c) {
			c.JSON(http.StatusForbidden, gin.H{"error": "import history requires tech_admin or parcel_ops_manager"})
			return
		}
		limit, err := strconv.Atoi(c.DefaultQuery("limit", "50"))
		if err != nil || limit < 1 || limit > 100 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "limit must be 1..100"})
			return
		}
		id := identityOf(c)
		var reports []configsource.ImportReport
		err = db.WithTx(c.Request.Context(), pool, id.SACCOID, func(tx db.Tx) error {
			var e error
			reports, e = configsource.RecentReports(c.Request.Context(), tx, id.SACCOID, limit)
			return e
		})
		if err != nil {
			respondErr(c, err, "import history failed")
			return
		}
		c.JSON(http.StatusOK, gin.H{"reports": reports})
	}
}
