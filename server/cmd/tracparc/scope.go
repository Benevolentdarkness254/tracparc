package main

// Session scopes (D17): the scope says which world a session acts in, the role
// says what it may do there. The customer case runs the existing tenant-scoped
// queries once per SACCO the customer belongs to, so RLS still isolates reads.

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

// callerSaccos returns the SACCO tenants a request may read: the token's SACCO
// for staff, every membership for a network customer.
func callerSaccos(ctx context.Context, pool *db.Pool, id identity) ([]int64, error) {
	if id.Scope != auth.ScopeNetwork {
		if id.SACCOID == 0 {
			return nil, nil
		}
		return []int64{id.SACCOID}, nil
	}
	var out []int64
	err := db.InTx(ctx, pool, func(tx db.Tx) error {
		rows, err := tx.Query(ctx,
			`SELECT sacco_id FROM user_memberships($1) WHERE status = 'active'`,
			id.UserID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var saccoID int64
			if err := rows.Scan(&saccoID); err != nil {
				return err
			}
			out = append(out, saccoID)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// errStopWalk ends a forEachCallerSacco walk early without failing it.
var errStopWalk = errors.New("stop walk")

// forEachCallerSacco runs fn in one tenant transaction per readable SACCO; a
// failure in any one stops the walk rather than returning a partial answer.
func forEachCallerSacco(ctx context.Context, pool *db.Pool, id identity,
	fn func(tx db.Tx, saccoID int64) error) error {
	saccos, err := callerSaccos(ctx, pool, id)
	if err != nil {
		return err
	}
	for _, saccoID := range saccos {
		err := db.WithTx(ctx, pool, saccoID, func(tx db.Tx) error {
			return fn(tx, saccoID)
		})
		if errors.Is(err, errStopWalk) {
			return nil
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// primarySacco returns the tenant a write acts in by default: the token's
// SACCO for staff, the caller's first membership for a customer.
func primarySacco(ctx context.Context, pool *db.Pool, id identity) (int64, error) {
	saccos, err := callerSaccos(ctx, pool, id)
	if err != nil {
		return 0, err
	}
	if len(saccos) == 0 {
		return 0, nil
	}
	return saccos[0], nil
}

// writeSacco settles the tenant a write acts in. A staff write never names a
// different tenant; a customer names one, and an unknown public-signup SACCO is
// joined automatically with source 'transaction' (D18). Omitting the SACCO is
// allowed only when the caller's membership is unambiguous.
func writeSacco(ctx context.Context, pool *db.Pool, id identity, requested int64) (int64, error) {
	if id.Scope != auth.ScopeNetwork {
		if requested != 0 && requested != id.SACCOID {
			return 0, &apiError{http.StatusForbidden, "a staff session writes only inside its own SACCO"}
		}
		return id.SACCOID, nil
	}
	memberships, err := callerSaccos(ctx, pool, id)
	if err != nil {
		return 0, err
	}
	if requested != 0 {
		for _, saccoID := range memberships {
			if saccoID == requested {
				return requested, nil
			}
		}
		if _, err := joinSaccoTx(ctx, pool, id.UserID, requested, "transaction"); err != nil {
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) {
				switch pgErr.Code {
				case "P0002":
					return 0, &apiError{http.StatusNotFound, "SACCO not found"}
				case "23514":
					return 0, &apiError{http.StatusForbidden, "that SACCO is not accepting new customers"}
				}
			}
			return 0, err
		}
		return requested, nil
	}
	switch len(memberships) {
	case 0:
		return 0, &apiError{http.StatusConflict, "join a SACCO before registering a parcel"}
	case 1:
		return memberships[0], nil
	default:
		return 0, &apiError{http.StatusBadRequest, "sacco_id is required when you belong to more than one SACCO"}
	}
}

// membershipRole reads the role a person holds at one SACCO (D17).
func membershipRole(ctx context.Context, tx db.Tx, userID, saccoID int64) (string, error) {
	var role string
	err := tx.QueryRow(ctx, `
		SELECT r.name
		FROM sacco_memberships m
		JOIN roles r ON r.id = m.role_id
		WHERE m.user_id = $1 AND m.sacco_id = $2 AND m.retired_at IS NULL`,
		userID, saccoID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return role, err
}

// platformSaccos lists every SACCO on the platform, for TracPrac staff only.
func platformSaccos(ctx context.Context, pool *db.Pool) ([]platformSacco, error) {
	var out []platformSacco
	err := db.InTx(ctx, pool, func(tx db.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id, name, created_at FROM platform_saccos()`)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var s platformSacco
			if err := rows.Scan(&s.ID, &s.Name, &s.CreatedAt); err != nil {
				return err
			}
			out = append(out, s)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

type platformSacco struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

// sessionWorkspace settles the SACCO a freshly minted token names.
func sessionWorkspace(ctx context.Context, pool *db.Pool, saccoID int64, scope string) (int64, error) {
	switch scope {
	case auth.ScopeNetwork:
		return 0, nil
	case auth.ScopePlatform:
		if saccoID != 0 {
			return saccoID, nil
		}
		saccos, err := platformSaccos(ctx, pool)
		if err != nil {
			return 0, err
		}
		if len(saccos) == 0 {
			return 0, nil
		}
		return saccos[0].ID, nil
	default:
		return saccoID, nil
	}
}

// effectiveWorkspace settles the scope, SACCO and role a session acts in. The
// person's last chosen workspace wins while it still holds (D22); with no
// stored choice — or one that no longer holds — the sign-in default stands.
func effectiveWorkspace(ctx context.Context, pool *db.Pool, userID, saccoID int64, scope, role string) (string, int64, string, error) {
	var storedScope, storedRole string
	var storedSacco sql.NullInt64
	err := db.InTx(ctx, pool, func(tx db.Tx) error {
		return tx.QueryRow(ctx,
			`SELECT scope, sacco_id, role FROM auth_workspace_of($1)`, userID).
			Scan(&storedScope, &storedSacco, &storedRole)
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		// No stored choice, or one that no longer holds: the default stands.
	case err != nil:
		return scope, saccoID, role, err
	case storedScope == scope && storedSacco.Valid:
		return storedScope, storedSacco.Int64, storedRole, nil
	}
	switch scope {
	case auth.ScopeNetwork:
		return auth.ScopeNetwork, 0, role, nil
	case auth.ScopePlatform:
		if saccoID != 0 {
			return auth.ScopePlatform, saccoID, role, nil
		}
		saccos, err := platformSaccos(ctx, pool)
		if err != nil {
			return scope, saccoID, role, err
		}
		if len(saccos) == 0 {
			return auth.ScopePlatform, 0, role, nil
		}
		return auth.ScopePlatform, saccos[0].ID, role, nil
	default:
		return auth.ScopeTenant, saccoID, role, nil
	}
}

// resolveWorkspace turns a requested workspace into the scope, SACCO and role
// the next token carries — the authorisation gate for the switcher.
func resolveWorkspace(ctx context.Context, pool *db.Pool, id identity,
	target string) (scope string, saccoID int64, role string, err error) {
	if target == "platform" {
		if id.Scope != auth.ScopePlatform {
			return "", 0, "", &apiError{http.StatusForbidden, "only TracPrac staff use the platform workspace"}
		}
		return auth.ScopePlatform, id.SACCOID, "tech_admin", nil
	}
	saccoID, err = parseSaccoID(target)
	if err != nil {
		return "", 0, "", &apiError{http.StatusBadRequest, "workspace must be a SACCO id or \"platform\""}
	}
	if id.Scope == auth.ScopePlatform {
		// No membership required: TracPrac staff serve every SACCO, but the
		// SACCO must still exist so a typo cannot mint a token.
		var exists bool
		if err := db.InTx(ctx, pool, func(tx db.Tx) error {
			return tx.QueryRow(ctx,
				`SELECT EXISTS (SELECT 1 FROM platform_saccos() WHERE id = $1)`, saccoID).
				Scan(&exists)
		}); err != nil {
			return "", 0, "", err
		}
		if !exists {
			return "", 0, "", &apiError{http.StatusNotFound, "SACCO not found"}
		}
		return auth.ScopePlatform, saccoID, "tech_admin", nil
	}
	var found bool
	err = db.InTx(ctx, pool, func(tx db.Tx) error {
		rows, err := tx.Query(ctx,
			`SELECT role FROM user_memberships($1) WHERE sacco_id = $2 AND status = 'active'`,
			id.UserID, saccoID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			if err := rows.Scan(&role); err != nil {
				return err
			}
			found = true
		}
		return rows.Err()
	})
	if err != nil {
		return "", 0, "", err
	}
	if !found {
		return "", 0, "", &apiError{http.StatusForbidden, "you do not belong to that SACCO"}
	}
	if role == "customer" {
		return auth.ScopeNetwork, 0, role, nil
	}
	return auth.ScopeTenant, saccoID, role, nil
}

func parseSaccoID(s string) (int64, error) {
	id, err := strconv.ParseInt(s, 10, 64)
	if err != nil || id <= 0 {
		return 0, strconv.ErrSyntax
	}
	return id, nil
}
