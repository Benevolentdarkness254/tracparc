package main

// Reference-data sourcing endpoints (ANCHOR §13 ii, D1–D2): the HTTP adapter
// over internal/configsource.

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

// configRole reports whether the caller may administer reference data (ANCHOR §8).
func configRole(c *gin.Context) bool {
	id := identityOf(c)
	return id.Role == "tech_admin" || id.Role == "parcel_ops_manager"
}

// manualKey mirrors configsource's natural-key dedupe for the write path; the
// NUL separator keeps composite keys unambiguous.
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

// adapterFor builds the adapter named by ?source=; ok is false when the source
// is unknown or unconfigured.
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

// postImport runs an import through one pipeline; a dry run or any conflict
// writes a report but changes no config rows.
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
			// A rejected import is the operator's input fault: surface the reason as 400.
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

// getConfigState reports per-domain source mode and staleness.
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

// getConfigDomain reads a domain's active mirror for pickers and admin screens.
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

// putConfigDomain is manual entry (D1), read-only towards the SACCO system. The
// whole batch is validated and written in one tenant transaction.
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

		// Validate the whole batch first: an invalid fee or an incomplete rate grid
		// must change nothing (D1).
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
			// Update an existing natural key, insert a new one; nothing is retired or
			// deleted by manual entry (D2).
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
			// The Registry screen reads domain_config, not the row tables; without this
			// row it shows "No domains" right after a manual entry.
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

// retireConfigDomain sets retired_at (D2 forbids DELETE) and is safe to retry
// (D8).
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
			// A rate grid must stay complete (D1): re-validate the rows that would
			// remain after this retire.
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

// getRoutes serves the route picker. Staff read their own tenant; a customer
// names the SACCO and may read it when they belong or it accepts signup (D18).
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
			// writeSacco creates the belonging for a first parcel (D18).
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

// getConflicts returns unresolved conflicts from the latest report per domain.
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

// getImportReports returns the append-only import audit log.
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
