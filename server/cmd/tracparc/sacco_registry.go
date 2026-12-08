package main

// SACCO registry: tenant lifecycle management for TracPrac staff.
// Onboarding (000016) creates a SACCO; the registry governs its life on
// the platform — status (active / suspended / retired), Kenyan
// registration number, county, and an append-only audit trail of every
// registry change (D2: retire, never delete).
//
// Every write goes through a SECURITY DEFINER door so a platform admin
// can touch any tenant; reads are cross-tenant for the same reason.

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// saccoRegistryRow is the full registry record of one SACCO.
// contact_phone, registration_number, county, physical_address, website and
// email are nullable text columns — they are scanned into *string so a NULL
// registry field does not break the read.
type saccoRegistryRow struct {
	ID                 int64      `json:"id"`
	Name               string     `json:"name"`
	Slug               string     `json:"slug"`
	Tagline            string     `json:"tagline"`
	ContactPhone       *string    `json:"contact_phone"`
	RegistrationNumber *string    `json:"registration_number"`
	County             *string    `json:"county"`
	PhysicalAddress    *string    `json:"physical_address"`
	Website            *string    `json:"website"`
	Email              *string    `json:"email"`
	Status             string     `json:"status"`
	RetiredAt          *time.Time `json:"retired_at"`
	CreatedAt          time.Time  `json:"created_at"`
	ActiveStaff        int64      `json:"active_staff"`
}

// saccoRegistryUser is one person belonging to a SACCO, with their role
// and membership status (active or retired — retired rows show so an
// administrator can reinstate).
type saccoRegistryUser struct {
	UserID     int64   `json:"user_id"`
	Phone      string  `json:"phone"`
	Name       string  `json:"name"`
	Role       string  `json:"role"`
	Source     string  `json:"source"`
	Status     string  `json:"status"`
	ExternalID *string `json:"external_id"`
	CreatedAt  time.Time `json:"created_at"`
	RetiredAt  *time.Time `json:"retired_at"`
}

// saccoRegistryAudit is one entry in a SACCO's registry audit trail.
type saccoRegistryAudit struct {
	ID             int64     `json:"id"`
	ActorID        int64     `json:"actor_id"`
	ActorName      string    `json:"actor_name"`
	Action         string    `json:"action"`
	BeforeSnapshot map[string]any `json:"before_snapshot"`
	AfterSnapshot  map[string]any `json:"after_snapshot"`
	Note           string    `json:"note"`
	CreatedAt      time.Time `json:"created_at"`
}

// listSaccos returns every SACCO on the platform, optionally filtered by
// status, county, or a free-text query. Platform staff only.
func listSaccos(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}

		status := strings.TrimSpace(c.Query("status"))
		county := strings.TrimSpace(c.Query("county"))
		q := strings.TrimSpace(c.Query("q"))

		limit := 100
		if v := strings.TrimSpace(c.Query("limit")); v != "" {
			if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 500 {
				limit = n
			}
		}
		offset := 0
		if v := strings.TrimSpace(c.Query("offset")); v != "" {
			if n, err := strconv.Atoi(v); err == nil && n >= 0 {
				offset = n
			}
		}

		var out []saccoRegistryRow
		err := db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			rows, err := tx.Query(c.Request.Context(), `
				SELECT id, name, slug, tagline, contact_phone,
				       registration_number, county, physical_address,
				       website, email, status, retired_at, created_at,
				       active_staff
				FROM platform_sacco_registry_list($1::text, $2::text, $3::text)
				LIMIT $4 OFFSET $5`,
				nullText(status), nullText(county), nullText(q), limit, offset)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var r saccoRegistryRow
				if err := rows.Scan(&r.ID, &r.Name, &r.Slug, &r.Tagline,
					&r.ContactPhone, &r.RegistrationNumber, &r.County,
					&r.PhysicalAddress, &r.Website, &r.Email,
					&r.Status, &r.RetiredAt, &r.CreatedAt, &r.ActiveStaff); err != nil {
					return err
				}
				out = append(out, r)
			}
			return rows.Err()
		})
		if err != nil {
			respondError(c, err, "sacco registry list")
			return
		}
		c.JSON(http.StatusOK, gin.H{"saccos": out, "limit": limit, "offset": offset})
	}
}

// getSacco returns one SACCO's full registry record. Platform staff only.
func getSacco(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccoID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid SACCO id"})
			return
		}

		var r saccoRegistryRow
		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(),
				`SELECT id, name, slug, tagline, contact_phone,
				       registration_number, county, physical_address,
				       website, email, status, retired_at, created_at
				FROM platform_sacco_registry_get($1)`,
				saccoID).
				Scan(&r.ID, &r.Name, &r.Slug, &r.Tagline, &r.ContactPhone,
					&r.RegistrationNumber, &r.County, &r.PhysicalAddress,
					&r.Website, &r.Email, &r.Status, &r.RetiredAt, &r.CreatedAt)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
			return
		}
		if err != nil {
			respondError(c, err, "sacco registry get")
			return
		}
		c.JSON(http.StatusOK, r)
	}
}

// updateSacco changes a SACCO's registry record in one transaction and
// appends an audit row. Platform staff only.
func updateSacco(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Name               string `json:"name"`
		Slug               string `json:"slug"`
		Tagline            string `json:"tagline"`
		ContactPhone       string `json:"contact_phone"`
		RegistrationNumber string `json:"registration_number"`
		County             string `json:"county"`
		PhysicalAddress    string `json:"physical_address"`
		Website            string `json:"website"`
		Email              string `json:"email"`
		// Pointer so an absent field means "leave unchanged"; an explicit
		// empty string means "clear".
		Status *string `json:"status"`
		Note   string `json:"note"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccoID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid SACCO id"})
			return
		}

		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if strings.TrimSpace(req.Name) == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "the SACCO name is required"})
			return
		}

		var status *string
		if req.Status != nil {
			s := strings.TrimSpace(*req.Status)
			switch s {
			case "active", "suspended":
				status = &s
			case "":
				// explicit clear is not meaningful for status; ignore
			default:
				c.JSON(http.StatusBadRequest,
					gin.H{"error": "status must be 'active' or 'suspended'"})
				return
			}
		}

		var out saccoRegistryRow
		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(), `
				SELECT sacco_id, name, slug, status, registration_number, county
				FROM sacco_registry_update($1::bigint, $2::bigint, $3::text, $4::text,
					$5::text, $6::text, $7::text, $8::text, $9::text, $10::text,
					$11::text, $12::text, $13::text)`,
				saccoID, id.UserID, req.Name, req.Slug, req.Tagline,
				req.ContactPhone, req.RegistrationNumber, req.County,
				req.PhysicalAddress, req.Website, req.Email,
				nullTextPtr(status), req.Note).
				Scan(&out.ID, &out.Name, &out.Slug, &out.Status,
					&out.RegistrationNumber, &out.County)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "42501":
					c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
					return
				case "P0002":
					c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
					return
				case "23505":
					c.JSON(http.StatusConflict,
						gin.H{"error": "a SACCO with that registration number already exists"})
					return
				case "23514":
					if strings.Contains(pgErr.Message, "retired") {
						c.JSON(http.StatusForbidden, gin.H{"error": "cannot update a retired SACCO"})
					} else {
						c.JSON(http.StatusForbidden, gin.H{"error": pgErr.Message})
					}
					return
				}
			}
			respondError(c, err, "sacco registry update")
			return
		}
		c.JSON(http.StatusOK, out)
	}
}

// retireSacco retires a SACCO: status = 'retired', every active membership
// ends, and an audit row is appended. Platform staff only.
func retireSacco(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Note string `json:"note"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccoID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid SACCO id"})
			return
		}
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		var out struct {
			SACCOID    int64     `json:"sacco_id"`
			Name       string    `json:"name"`
			Status     string    `json:"status"`
			RetiredAt  time.Time `json:"retired_at"`
		}
		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(),
				`SELECT sacco_id, name, status, retired_at
				FROM sacco_registry_retire($1::bigint, $2::bigint, $3::text)`,
				saccoID, id.UserID, req.Note).
				Scan(&out.SACCOID, &out.Name, &out.Status, &out.RetiredAt)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "42501":
					c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
					return
				case "P0002":
					c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
					return
				case "23514":
					if strings.Contains(pgErr.Message, "already retired") {
						c.JSON(http.StatusConflict, gin.H{"error": "SACCO is already retired"})
					} else {
						c.JSON(http.StatusForbidden, gin.H{"error": pgErr.Message})
					}
					return
				}
			}
			respondError(c, err, "sacco registry retire")
			return
		}
		c.JSON(http.StatusOK, out)
	}
}

// reactivateSacco brings a retired SACCO back to active life. Memberships
// are not automatically reinstated. Platform staff only.
func reactivateSacco(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		Note string `json:"note"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccoID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid SACCO id"})
			return
		}
		var req request
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		var out struct {
			SACCOID   int64     `json:"sacco_id"`
			Name      string    `json:"name"`
			Status    string    `json:"status"`
			RetiredAt *time.Time `json:"retired_at"`
		}
		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			return tx.QueryRow(c.Request.Context(),
				`SELECT sacco_id, name, status, retired_at
				FROM sacco_registry_reactivate($1::bigint, $2::bigint, $3::text)`,
				saccoID, id.UserID, req.Note).
				Scan(&out.SACCOID, &out.Name, &out.Status, &out.RetiredAt)
		})
		if err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "42501":
					c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
					return
				case "P0002":
					c.JSON(http.StatusNotFound, gin.H{"error": "SACCO not found"})
					return
				case "23514":
					c.JSON(http.StatusForbidden, gin.H{"error": pgErr.Message})
					return
				}
			}
			respondError(c, err, "sacco registry reactivate")
			return
		}
		c.JSON(http.StatusOK, out)
	}
}

// listSaccoUsers returns the people who belong to a SACCO, active and
// retired, with role and membership status. Platform staff only.
func listSaccoUsers(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccoID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid SACCO id"})
			return
		}

		role := strings.TrimSpace(c.Query("role"))
		status := strings.TrimSpace(c.Query("status"))

		var out []saccoRegistryUser
		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			rows, err := tx.Query(c.Request.Context(),
				`SELECT user_id, phone, name, role, source, status,
				       external_id, created_at, retired_at
				FROM platform_sacco_registry_users($1)`, saccoID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var u saccoRegistryUser
				if err := rows.Scan(&u.UserID, &u.Phone, &u.Name, &u.Role,
					&u.Source, &u.Status, &u.ExternalID, &u.CreatedAt, &u.RetiredAt); err != nil {
					return err
				}
				if role != "" && u.Role != role {
					continue
				}
				if status != "" && u.Status != status {
					continue
				}
				out = append(out, u)
			}
			return rows.Err()
		})
		if err != nil {
			respondError(c, err, "sacco registry users")
			return
		}
		c.JSON(http.StatusOK, gin.H{"sacco_id": saccoID, "users": out})
	}
}

// listSaccoAudit returns a SACCO's registry audit trail. Platform staff only.
func listSaccoAudit(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		saccoID, err := parseSaccoID(c.Param("id"))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid SACCO id"})
			return
		}

		var out []saccoRegistryAudit
		err = db.InTx(c.Request.Context(), pool, func(tx db.Tx) error {
			rows, err := tx.Query(c.Request.Context(),
				`SELECT id, actor_id, actor_name, action, before_snapshot,
				       after_snapshot, note, created_at
				FROM platform_sacco_registry_audit($1)`, saccoID)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var a saccoRegistryAudit
				if err := rows.Scan(&a.ID, &a.ActorID, &a.ActorName, &a.Action,
					&a.BeforeSnapshot, &a.AfterSnapshot, &a.Note, &a.CreatedAt); err != nil {
					return err
				}
				out = append(out, a)
			}
			return rows.Err()
		})
		if err != nil {
			respondError(c, err, "sacco registry audit")
			return
		}
		c.JSON(http.StatusOK, gin.H{"sacco_id": saccoID, "audit": out})
	}
}

// nullText returns NULL for an empty string, the string otherwise — so an
// absent query param means "no filter".
func nullText(s string) interface{} {
	if s == "" {
		return nil
	}
	return s
}

// nullTextPtr returns NULL for a nil pointer, the pointed string otherwise.
func nullTextPtr(s *string) interface{} {
	if s == nil {
		return nil
	}
	return *s
}
