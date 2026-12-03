package main

// Session scopes (D17) — the reading helpers.
//
// A session's SCOPE says which world the caller acts in; the ROLE says what
// they may do there:
//
//   - tenant   — SACCO staff, locked to exactly one SACCO. Everything they
//     read or write is inside that tenant transaction, so RLS bounds it.
//   - network  — a customer. They are NOT locked to one SACCO: their own
//     records span every SACCO they belong to (they send through one and
//     receive through another), and a write names the SACCO it acts in.
//   - platform — TracPrac's own staff (the tech admin), who serve every
//     SACCO. Their token still carries one active SACCO so the tenant-scoped
//     endpoints work unchanged; the cross-SACCO view is the platform list.
//
// The customer case is implemented by RUNNING the existing, tenant-scoped
// queries once per SACCO the customer belongs to, rather than by adding a
// parallel set of cross-tenant doors. Each read stays inside a transaction
// whose app.sacco_id is a SACCO the caller demonstrably belongs to, so RLS
// still does the isolating and the query text stays exactly one query.

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

// callerSaccos returns the SACCO tenants a request may read.
//
//   - tenant scope:   exactly the token's SACCO.
//   - platform scope: the SACCO the token names (the platform admin works
//     inside one tenant at a time; the platform list gives the wide view).
//   - network scope:  EVERY SACCO the customer belongs to.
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

// errStopWalk ends a forEachCallerSacco walk early WITHOUT failing it. It is
// used when the answer is already known — a profile row, say — and the
// remaining SACCOs would only repeat it.
var errStopWalk = errors.New("stop walk")

// forEachCallerSacco runs fn inside one tenant transaction per SACCO the
// caller may read, in the order the memberships were listed. A failure in
// any one of them stops the walk and is returned — a partial answer is
// never returned as if it were complete. errStopWalk is not a failure: it
// ends the walk and leaves the answer already gathered intact.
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

// primarySacco returns the SACCO a session acts in by default: the token's
// SACCO for staff, and the caller's first membership for a customer whose
// records span every SACCO they belong to. It is used where a write must
// name exactly one tenant — filing an issue report, for instance.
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

// writeSacco settles the tenant a WRITE acts in.
//
//   - tenant / platform — the token's SACCO. A staff write never names a
//     different tenant: the switch happens by minting a new token, not by
//     putting a SACCO id in a request body, so a typo cannot cross tenants.
//   - network — the customer names the SACCO in the body. If they already
//     belong there, that is the tenant. If they do not, a public-signup
//     SACCO is joined automatically with source 'transaction' (D18): sending
//     a first parcel IS doing business with that SACCO, and making the
//     customer leave the form to press "join" first would be a dead end.
//     Omitting the SACCO is allowed only when the answer is unambiguous
//     (exactly one membership); a customer who deals with several SACCOs must
//     say which one, because guessing would file the parcel under the wrong
//     SACCO's log.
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

// membershipRole reads the role a person holds at one SACCO. It answers the
// "who is this person HERE" question that the old users.role_id column used
// to answer globally — a role is a property of the belonging, not of the
// person.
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

// platformSaccos lists every SACCO on the platform. Only TracPrac staff see
// it: it is the one cross-tenant read a platform admin gets, and it exists
// so the admin can pick which tenant to work in.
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

// platformSacco is one row of the platform's SACCO list.
type platformSacco struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

// sessionWorkspace settles the SACCO a freshly minted token names.
//
//   - tenant   — the SACCO the membership is in.
//   - network  — none: a customer session names no SACCO, because their
//     records span every SACCO they belong to.
//   - platform — TracPrac staff serve every SACCO, but the token still names
//     ONE so the tenant-scoped endpoints keep working. At sign-in it is the
//     first SACCO on the platform; the workspace switcher moves it later.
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

// resolveWorkspace turns a requested workspace into the scope, SACCO and
// role the next token must carry.
//
//   - "platform" — TracPrac staff only. The SACCO is the one the token
//     already names (the admin's working tenant).
//   - a SACCO id — a customer or SACCO staff member must hold an ACTIVE
//     membership there; the role is the role they hold THERE. TracPrac staff
//     are free to work in ANY SACCO (D17: they serve all of them), so their
//     workspace keeps the platform scope and simply moves the working tenant.
//
// This is the authorisation gate for the switcher: a token cannot be used
// to mint a session in a SACCO the caller does not belong to.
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
		// No membership is required: TracPrac staff serve every SACCO. The
		// SACCO must still exist, so a typo cannot mint a token naming a
		// tenant that is not there.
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

// parseSaccoID reads a SACCO id from a request field.
func parseSaccoID(s string) (int64, error) {
	id, err := strconv.ParseInt(s, 10, 64)
	if err != nil || id <= 0 {
		return 0, strconv.ErrSyntax
	}
	return id, nil
}
