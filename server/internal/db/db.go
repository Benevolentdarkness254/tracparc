package db

import (
	"context"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Pool wraps pgxpool.Pool so the rest of the code does not depend on pgx directly.
type Pool struct {
	inner *pgxpool.Pool
}

// Connect pings at startup so a bad URL fails here, not on the first request.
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

// Tx re-exports pgx.Tx so handlers need not import pgx.
type Tx = pgx.Tx

// WithTx runs fn in one transaction scoped to a SACCO by setting app.sacco_id,
// which RLS policies compare against — isolation is enforced at the database.
func WithTx(ctx context.Context, p *Pool, saccoID int64, fn func(Tx) error) error {
	tx, err := p.inner.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin %w", err)
	}
	defer tx.Rollback(ctx)
	// true = transaction-local, so the tenant never leaks onto the pooled
	// connection; the value must be text — set_config has no int64 encode plan.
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

// InTx is WithTx without tenant scoping, for cross-tenant or RLS-free work.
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

// Exec runs outside any transaction; tenant-scoped writes go through WithTx
// so RLS sees app.sacco_id.
func (p *Pool) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	return p.inner.Exec(ctx, sql, args...)
}

// QueryRow runs a read outside a transaction; the public doors use SECURITY
// DEFINER functions instead of touching tenant tables directly (§6.4).
func (p *Pool) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	return p.inner.QueryRow(ctx, sql, args...)
}
