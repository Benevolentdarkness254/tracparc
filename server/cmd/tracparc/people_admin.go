package main

// People administration (D24): the roster of everyone who belongs to a SACCO,
// and the three reversible actions an administrator may take on them.
//
// The rules this file enforces, and why each one is here rather than in SQL:
//
//   - NOTHING IS DELETED (D2/D19). custody_events.actor_id points at the
//     person, so a person cannot be removed. "Remove this user" is two
//     reversible moves: retire the belonging here, and — TracPrac staff only —
//     stop the person signing in at all.
//   - A SIGN-IN BLOCK IS PLATFORM-ONLY. users.retired_at is a statement about
//     the PERSON, and login_identity (000013) refuses a retired person
//     everywhere. A SACCO's own manager must not be able to reach across
//     tenants like that, so they get membership retirement only.
//   - A SACCO NEVER LOSES ITS LAST OPERATIONS MANAGER (D21). Retiring or
//     blocking the only active parcel_ops_manager would leave the tenant with
//     nobody who can administer it, and there is no SQL admin to fix it.
//   - ONE STAFF ROLE AT ONE SACCO (D17). D17 is enforced in application logic,
//     not by a constraint, so restoring a staff belonging re-checks it.

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

// personEvent is the most recent thing an administrator did to this person's
// access in this SACCO. It answers "who removed this person, and when" — the
// question the old retirement path left blank.
type personEvent struct {
	Action    string    `json:"action"`
	ActorID   int64     `json:"actor_id"`
	ActorName string    `json:"actor_name"`
	At        time.Time `json:"at"`
	Note      string    `json:"note,omitempty"`
}

// personRow is one belonging: a person, the role they hold HERE, and whether
// they can still sign in anywhere.
type personRow struct {
	UserID            int64        `json:"user_id"`
	Name              string       `json:"name"`
	Phone             string       `json:"phone"`
	Role              string       `json:"role"`
	Status            string       `json:"status"`
	Source            string       `json:"source"`
	OnboardingChannel string       `json:"onboarding_channel"`
	JoinedAt          time.Time    `json:"joined_at"`
	RetiredAt         *time.Time   `json:"retired_at"`
	Blocked           bool         `json:"blocked"`
	LastEvent         *personEvent `json:"last_event"`
}

var errLastOpsManager = errors.New("last operations manager")

// mayAdministerRole is the D19 ladder for ACTING on an existing belonging.
//
// A tenant operations manager may act on the roles it could have granted, plus
// customers: a customer belongs to this SACCO by self-join or by sending a
// parcel (D18), and leaving the manager unable to end that belonging would
// mean the roster has a row nobody can act on. TracPrac staff may act on any
// SACCO role; tech_admin is not a SACCO role at all, so it never appears here.
func mayAdministerRole(scope, role string) bool {
	if scope == auth.ScopePlatform {
		return true
	}
	return staffRolesForScope(auth.ScopeTenant)[role] || role == "customer"
}

// recordMembershipEvent appends the audit row. Append-only by grant: the app
// role can INSERT and SELECT membership_events and nothing else, so this
// history cannot be edited after the fact.
func recordMembershipEvent(ctx context.Context, tx db.Tx, saccoID, userID, actorID int64,
	action string, role *string, note string) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO membership_events (sacco_id, user_id, actor_id, action, role, note)
		VALUES ($1, $2, $3, $4, $5, NULLIF($6, ''))`,
		saccoID, userID, actorID, action, role, note)
	return err
}

// soleOpsManager reports whether this person is the ONLY active operations
// manager left in the SACCO — the state D21 forbids creating.
func soleOpsManager(ctx context.Context, tx db.Tx, saccoID, userID int64) (bool, error) {
	var total int
	var isOps bool
	err := tx.QueryRow(ctx, `
		SELECT count(*),
		       EXISTS (SELECT 1 FROM sacco_memberships m
		                 JOIN roles r ON r.id = m.role_id
		                WHERE m.sacco_id = $1 AND m.user_id = $2
		                  AND m.retired_at IS NULL AND r.name = 'parcel_ops_manager')
		FROM sacco_memberships m
		JOIN roles r ON r.id = m.role_id
		WHERE m.sacco_id = $1 AND m.retired_at IS NULL AND r.name = 'parcel_ops_manager'`,
		saccoID, userID).Scan(&total, &isOps)
	if err != nil {
		return false, err
	}
	return isOps && total <= 1, nil
}

// activeRoleHere reads the role the person currently holds in this SACCO, or
// nil when they hold none (retired, or only ever a blocked person).
func activeRoleHere(ctx context.Context, tx db.Tx, saccoID, userID int64) (*string, error) {
	var role string
	err := tx.QueryRow(ctx, `
		SELECT r.name
		FROM sacco_memberships m
		JOIN roles r ON r.id = m.role_id
		WHERE m.user_id = $1 AND m.sacco_id = $2 AND m.retired_at IS NULL`,
		userID, saccoID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &role, nil
}

// listPeople is the roster: every belonging in the SACCO, staff and customers,
// active and retired, with the last administrative action on it.
//
// This is the read that was missing. Before it, the only list an administrator
// saw was invitations, so anyone who arrived by seed, import, self-join or a
// first parcel was invisible — and could not be retired either, because the
// retire button only ever rendered on an accepted invitation.
func listPeople(pool *db.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := identityOf(c)
		saccoID, ok := staffAdminTarget(c, id, parseQueryInt(c, "sacco_id"))
		if !ok {
			return
		}
		role := strings.TrimSpace(c.Query("role"))
		status := strings.TrimSpace(c.Query("status"))
		q := strings.TrimSpace(c.Query("q"))

		var (
			people    []personRow
			opsCount  int
			activeCnt int
		)
		err := db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			rows, err := tx.Query(c.Request.Context(), `
				SELECT m.user_id, u.name, u.phone, r.name, m.status, m.source,
				       COALESCE(u.onboarding_channel, ''), m.created_at, m.retired_at,
				       (u.retired_at IS NOT NULL) AS blocked,
				       ev.action, ev.actor_id, COALESCE(ev.actor_name, ''), ev.created_at,
				       COALESCE(ev.note, '')
				FROM sacco_memberships m
				JOIN users u ON u.id = m.user_id
				JOIN roles r ON r.id = m.role_id
				LEFT JOIN LATERAL (
					SELECT e.action, e.actor_id, a.name AS actor_name, e.created_at, e.note
					FROM membership_events e
					LEFT JOIN users a ON a.id = e.actor_id
					WHERE e.user_id = m.user_id AND e.sacco_id = m.sacco_id
					ORDER BY e.created_at DESC, e.id DESC
					LIMIT 1
				) ev ON true
				WHERE m.sacco_id = $1
				  AND ($2 = '' OR r.name = $2)
				  AND ($3 = '' OR m.status = $3)
				  AND ($4 = '' OR u.name ILIKE '%' || $4 || '%' OR u.phone LIKE '%' || $4 || '%')
				ORDER BY (m.retired_at IS NULL) DESC, u.name`,
				saccoID, role, status, q)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var p personRow
				var action, actorName, note *string
				var actorID *int64
				var at *time.Time
				if err := rows.Scan(&p.UserID, &p.Name, &p.Phone, &p.Role, &p.Status,
					&p.Source, &p.OnboardingChannel, &p.JoinedAt, &p.RetiredAt, &p.Blocked,
					&action, &actorID, &actorName, &at, &note); err != nil {
					return err
				}
				if action != nil && at != nil {
					ev := personEvent{Action: *action, At: *at}
					if actorID != nil {
						ev.ActorID = *actorID
					}
					if actorName != nil {
						ev.ActorName = *actorName
					}
					if note != nil {
						ev.Note = *note
					}
					p.LastEvent = &ev
				}
				people = append(people, p)
				if p.RetiredAt == nil {
					activeCnt++
					if p.Role == "parcel_ops_manager" {
						opsCount++
					}
				}
			}
			if err := rows.Err(); err != nil {
				return err
			}
			return nil
		})
		if err != nil {
			respondError(c, err, "list people")
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"sacco_id":          saccoID,
			"people":            people,
			"active_count":      activeCnt,
			"ops_manager_count": opsCount,
			"can_block_sign_in": id.Scope == auth.ScopePlatform,
		})
	}
}

// reinstatePerson restores a retired belonging — the undo for a retirement.
//
// For TracPrac staff it also lifts a sign-in block, because "remove this user"
// is one act to the administrator who did it and should be one act to undo.
// A tenant manager cannot lift a block (it is global, and not theirs to lift),
// so the response says the person is still blocked and the client says so.
func reinstatePerson(pool *db.Pool) gin.HandlerFunc {
	type request struct {
		SACCOID int64  `json:"sacco_id"`
		Note    string `json:"note"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		userID, err := parsePathID(c, "userId")
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid user id"})
			return
		}
		var req request
		_ = c.ShouldBindJSON(&req)
		saccoID, ok := staffAdminTarget(c, id, req.SACCOID)
		if !ok {
			return
		}
		if id.Scope != auth.ScopePlatform && userID == id.UserID {
			c.JSON(http.StatusBadRequest, gin.H{"error": "you cannot reinstate your own membership"})
			return
		}

		var (
			role    string
			blocked bool
		)
		err = db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			ctx := c.Request.Context()
			// The belonging must exist here AND be retired; restoring an
			// active one is not this endpoint's job.
			if err := tx.QueryRow(ctx, `
				SELECT r.name
				FROM sacco_memberships m
				JOIN roles r ON r.id = m.role_id
				WHERE m.user_id = $1 AND m.sacco_id = $2 AND m.retired_at IS NOT NULL`,
				userID, saccoID).Scan(&role); err != nil {
				return err
			}
			if !mayAdministerRole(id.Scope, role) {
				return errRoleAbove
			}
			// D17: a staff role at only one SACCO. Enforced here because it is
			// application logic, not a constraint.
			if role != "customer" {
				var elsewhere int
				if err := tx.QueryRow(ctx, `
					SELECT count(*)
					FROM sacco_memberships m
					JOIN roles r ON r.id = m.role_id
					WHERE m.user_id = $1 AND m.retired_at IS NULL
					  AND m.sacco_id <> $2 AND r.name <> 'customer'`,
					userID, saccoID).Scan(&elsewhere); err != nil {
					return err
				}
				if elsewhere > 0 {
					return &apiError{http.StatusConflict,
						"this person already holds a staff role at another SACCO"}
				}
			}
			if _, err := tx.Exec(ctx, `
				UPDATE sacco_memberships
				   SET retired_at = NULL, status = 'active'
				 WHERE user_id = $1 AND sacco_id = $2 AND retired_at IS NOT NULL`,
				userID, saccoID); err != nil {
				return err
			}
			// The crew row was retired with the belonging; bring it back so the
			// person reappears in vehicle pickers.
			if _, err := tx.Exec(ctx, `
				UPDATE crew_members SET retired_at = NULL
				 WHERE sacco_id = $1 AND user_id = $2 AND retired_at IS NOT NULL`,
				saccoID, userID); err != nil {
				return err
			}
			if id.Scope == auth.ScopePlatform {
				var retiredAt *time.Time
				if err := tx.QueryRow(ctx,
					`SELECT retired_at FROM auth_set_person_retired($1, false)`,
					userID).Scan(&retiredAt); err != nil {
					return err
				}
				blocked = retiredAt != nil
			} else {
				var retiredAt *time.Time
				if err := tx.QueryRow(ctx,
					`SELECT retired_at FROM users WHERE id = $1`, userID).Scan(&retiredAt); err != nil {
					return err
				}
				blocked = retiredAt != nil
			}
			return recordMembershipEvent(ctx, tx, saccoID, userID, id.UserID,
				"reinstated", &role, req.Note)
		})

		switch {
		case errors.Is(err, errRoleAbove):
			c.JSON(http.StatusForbidden, gin.H{"error": "you may not reinstate that role"})
		case errors.Is(err, pgx.ErrNoRows):
			c.JSON(http.StatusNotFound, gin.H{"error": "retired membership not found"})
		case err != nil:
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" {
				// sacco_memberships_active_uq / crew_active_user_uq: something
				// active already exists, so this is a conflict, not a crash.
				c.JSON(http.StatusConflict, gin.H{"error": "an active record already exists for this person"})
				return
			}
			respondError(c, err, "reinstate person")
		default:
			c.JSON(http.StatusOK, gin.H{
				"user_id": userID, "role": role, "retired": false, "blocked": blocked,
			})
		}
	}
}

// setPersonBlocked stops (or restores) a person's ability to sign in ANYWHERE.
//
// This is the sharpest tool in the file, which is why it is TracPrac staff
// only and why it refuses three things: the caller's own account, any TracPrac
// staff account (locking the platform's own administrators out of the platform
// is not a self-service action), and the last operations manager of a SACCO.
func setPersonBlocked(pool *db.Pool, block bool) gin.HandlerFunc {
	type request struct {
		SACCOID int64  `json:"sacco_id"`
		Note    string `json:"note"`
	}
	return func(c *gin.Context) {
		id := identityOf(c)
		if id.Scope != auth.ScopePlatform {
			c.JSON(http.StatusForbidden, gin.H{"error": "TracPrac staff only"})
			return
		}
		userID, err := parsePathID(c, "userId")
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid user id"})
			return
		}
		if userID == id.UserID {
			c.JSON(http.StatusBadRequest, gin.H{"error": "you cannot change your own sign-in access"})
			return
		}
		var req request
		_ = c.ShouldBindJSON(&req)
		saccoID, ok := staffAdminTarget(c, id, req.SACCOID)
		if !ok {
			return
		}

		var role *string
		err = db.WithTx(c.Request.Context(), pool, saccoID, func(tx db.Tx) error {
			ctx := c.Request.Context()
			// The person must be somebody this SACCO knows, so a platform
			// session cannot be used to reach an arbitrary person id.
			var known bool
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (SELECT 1 FROM sacco_memberships
				                WHERE user_id = $1 AND sacco_id = $2)`,
				userID, saccoID).Scan(&known); err != nil {
				return err
			}
			if !known {
				return &apiError{http.StatusNotFound, "person not found in this SACCO"}
			}
			var staff bool
			if err := tx.QueryRow(ctx,
				`SELECT is_platform_staff($1)`, userID).Scan(&staff); err != nil {
				return err
			}
			if staff {
				return &apiError{http.StatusForbidden,
					"TracPrac staff accounts are managed outside the app"}
			}
			if block {
				sole, err := soleOpsManager(ctx, tx, saccoID, userID)
				if err != nil {
					return err
				}
				if sole {
					return errLastOpsManager
				}
			}
			var retiredAt *time.Time
			if err := tx.QueryRow(ctx,
				`SELECT retired_at FROM auth_set_person_retired($1, $2)`,
				userID, block).Scan(&retiredAt); err != nil {
				return err
			}
			role, err = activeRoleHere(ctx, tx, saccoID, userID)
			if err != nil {
				return err
			}
			action := "unblocked"
			if block {
				action = "blocked"
			}
			return recordMembershipEvent(ctx, tx, saccoID, userID, id.UserID,
				action, role, req.Note)
		})

		switch {
		case errors.Is(err, errLastOpsManager):
			c.JSON(http.StatusConflict, gin.H{
				"error": "a SACCO must keep at least one operations manager",
			})
		case errors.Is(err, pgx.ErrNoRows):
			c.JSON(http.StatusNotFound, gin.H{"error": "person not found"})
		case err != nil:
			respondError(c, err, "set person blocked")
		default:
			c.JSON(http.StatusOK, gin.H{"user_id": userID, "blocked": block})
		}
	}
}
