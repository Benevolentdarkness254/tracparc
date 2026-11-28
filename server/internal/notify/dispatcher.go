// Package notify delivers the notification outbox. It runs OUTSIDE the
// request path and outside the custody transaction — a failure here delays
// messages and nothing else (the proposal's reverse dependency: a down SMS
// gateway must never affect the custody record).
package notify

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"tracparc/server/internal/db"
)

// Sender delivers one message. The pilot binds this to an SMS gateway
// (Africa's Talking / Twilio — open item); the dev build logs.
type Sender interface {
	Send(ctx context.Context, channel, recipient, body string) error
}

// LogSender is the dev sender.
type LogSender struct{}

func (LogSender) Send(_ context.Context, channel, recipient, body string) error {
	slog.Info("notify", "channel", channel, "to", recipient, "body", body)
	return nil
}

const batch = 50

// Run drains the outbox every tick until ctx is cancelled. Call it with the
// process's signal context (main already has one) and it stops cleanly.
func Run(ctx context.Context, p *db.Pool, s Sender, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if err := drainOnce(ctx, p, s); err != nil {
				slog.Error("notify drain", "err", err)
			}
		}
	}
}

// drainOnce claims a batch and sends it. Backoff is in the WHERE clause:
// a row is retried after attempts*30 seconds, so the queue breathes instead
// of hammering a dead gateway. FOR UPDATE ... SKIP LOCKED lets several
// workers share the queue without claiming the same row twice.
//
// The pool here is the MAINTENANCE role's (tracparc_owner): the worker must
// see every tenant's pending rows, and an app_tenant() policy has no answer
// for "all tenants". Cross-tenant work belongs to the maintenance role,
// never the request path — the same tradeoff as SACCO creation (§1.6).
func drainOnce(ctx context.Context, p *db.Pool, s Sender) error {
	return db.InTx(ctx, p, func(tx db.Tx) error {
		rows, err := tx.Query(ctx, `
                        SELECT n.id, n.channel, n.recipient, n.attempts,
                               ps.code, ps.status
                        FROM notifications n
                        JOIN parcels p       ON p.id = n.parcel_id
                        JOIN parcel_status ps ON ps.parcel_id = p.id
                        WHERE n.status = 'pending'
                          AND (n.last_attempt_at IS NULL
                               OR n.last_attempt_at < now()
                                  - make_interval(secs => n.attempts * 30))
                        ORDER BY n.id
                        LIMIT $1
                        FOR UPDATE OF n SKIP LOCKED`, batch)
		if err != nil {
			return err
		}
		defer rows.Close()

		type job struct {
			id                 int64
			channel, recipient string
			attempts           int
			body               string
		}
		var jobs []job
		for rows.Next() {
			var j job
			var code, status string
			if err := rows.Scan(&j.id, &j.channel, &j.recipient,
				&j.attempts, &code, &status); err != nil {
				return err
			}
			j.body = fmt.Sprintf("TracPrac: parcel %s is now %s", code, status)
			jobs = append(jobs, j)
		}
		if err := rows.Err(); err != nil {
			return err
		}

		for _, j := range jobs {
			status := "sent"
			if err := s.Send(ctx, j.channel, j.recipient, j.body); err != nil {
				status = "failed"
				slog.Error("notify send", "id", j.id, "err", err)
			}
			if _, err := tx.Exec(ctx, `
                                UPDATE notifications
                                SET status = $1, attempts = attempts + 1,
                                    last_attempt_at = now()
                                WHERE id = $2`, status, j.id); err != nil {
				return err
			}
		}
		return nil
	})
}