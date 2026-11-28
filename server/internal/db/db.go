package db

import (
	"context"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Pool wraps pgxpool.Pool so the rest of the code depends on this thin
// abstraction instead of pgx directly — this keeps the door open for
// swapping or instrumenting the driver without touching call-sites.
type Pool struct {
	inner *pgxpool.Pool
}

// Connect creates a connection pool for the given URL and verifies it with a
// Ping so a bad URL or unreachable database fails at startup rather than on
// the first request. On failure the half-built pool is closed to avoid
// leaking connections.
func Connect(ctx context.Context, url string) (*Pool, error) {
	p, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, fmt.Errorf("connect %w", err)
	}
	if err := p.Ping(ctx); err != nil {
		p.Close()
		return nil, fmt.Errorf("ping %w", err)
	}
	return &Pool{inner: p}, nil
}

// Close releases all pooled connections; call once on server shutdown.
func (p *Pool) Close() { p.inner.Close() }

// Tx re-exports pgx.Tx so handlers can pass transactions around without
// importing pgx themselves.
type Tx = pgx.Tx

// WithTx runs fn inside a single database transaction that is scoped to one
// SACCO (tenant). It sets the app.sacco_id session variable, which PostgreSQL
// row-level security policies compare against — this is how the one-database-
// for-all-SACCOs design enforces tenant isolation at the database level rather
// than trusting every query to remember its WHERE clause.
//
// The transaction rolls back automatically unless fn returns nil and Commit
// succeeds: defer Rollback is a no-op after Commit, so an error anywhere in fn
// leaves the database untouched.

func WithTx(ctx context.Context, p *Pool, saccoID int64, fn func(Tx) error) error {
	tx, err := p.inner.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin %w", err)
	}
	// Releasing the tx either way; harmless if Commit already succeeded.
	defer tx.Rollback(ctx)
	// true = TRANSACTION-local: the setting lives until this transaction
	// ends and never leaks onto the pooled connection. A bare SET would
	// leak the tenant to the next request on this connection.
	// The value goes over as a string because set_config's value argument is
	// text; handing pgx an int64 against a text parameter has no encode plan
	// and fails every request with "internal error".
	if _, err := tx.Exec(ctx,
		"SELECT set_config('app.sacco_id', $1, true)",
		strconv.FormatInt(saccoID, 10)); err != nil {
		return fmt.Errorf("set tenant: %w", err)
	}
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit %w", err)
	}
	return nil
}

// InTx is WithTx without tenant scoping: it runs fn inside a single
// transaction for work that spans tenants (migrations, lookups of global
// reference data) or that has no RLS-visible tables to read.
func InTx(ctx context.Context, p *Pool, fn func(Tx) error) error {
	tx, err := p.inner.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin %w", err)
	}
	defer tx.Rollback(ctx)
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit %w", err)
	}
	return nil
}

// Exec runs a single statement outside any transaction. Tenant-scoped writes
// should go through WithTx so RLS sees app.sacco_id; use this only for
// statements that do not depend on tenant context (requestOtp writes
// otp_codes — a table with no tenant, §6.2).
func (p *Pool) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	return p.inner.Exec(ctx, sql, args...)
}

// QueryRow runs a single read outside any transaction. The only callers on
// the request path are the public doors (getPublicParcel, getPublicTracking):
// they call SECURITY DEFINER functions that carry their own narrow,
// owner-run projection — no tenant tables are touched directly (§6.4).
func (p *Pool) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	return p.inner.QueryRow(ctx, sql, args...)
}
