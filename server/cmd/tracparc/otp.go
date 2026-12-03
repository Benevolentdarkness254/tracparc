package main

// One-time-code issuance and consumption, shared by every exchange that
// proves a phone: sign-in, signup and staff-invitation acceptance.
//
// The issue policy lives in one INSERT: one live code per phone, a 60-second
// cooldown and five codes per rolling hour. Keeping it here means a new
// purpose cannot accidentally bypass the SMS-cost guard.

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/auth"
	"tracparc/server/internal/db"
)

// otpPurposes is the closed set of exchanges a code may be issued for.
var otpPurposes = map[string]bool{
	"signin":     true,
	"signup":     true,
	"invitation": true,
}

// issueOtp writes a fresh code and returns its plaintext so the caller can
// deliver it. pgx.ErrNoRows means the cooldown/hourly cap refused the issue.
func issueOtp(ctx context.Context, pool *db.Pool, phone, purpose string) (string, error) {
	plain, hash := auth.NewCode()
	var issued int
	err := pool.QueryRow(ctx, `
                        INSERT INTO otp_codes AS o
                          (phone, code_hash, expires_at, purpose,
                           issued_at, issued_count, window_start)
                        VALUES ($1, $2, now() + make_interval(secs => $3), $4,
                                now(), 1, now())
                        ON CONFLICT (phone) DO UPDATE
                          SET code_hash    = EXCLUDED.code_hash,
                              attempts     = 0,
                              expires_at   = EXCLUDED.expires_at,
                              purpose      = EXCLUDED.purpose,
                              issued_at    = now(),
                              issued_count = CASE WHEN o.window_start <= now() - interval '1 hour'
                                                  THEN 1 ELSE o.issued_count + 1 END,
                              window_start = CASE WHEN o.window_start <= now() - interval '1 hour'
                                                  THEN now() ELSE o.window_start END
                        WHERE o.issued_at <= now() - interval '60 seconds'
                          AND (o.window_start <= now() - interval '1 hour'
                               OR o.issued_count < 5)
                        RETURNING issued_count`,
		phone, hash, auth.CodeTTL.Seconds(), purpose).Scan(&issued)
	if err != nil {
		return "", err
	}
	return plain, nil
}

// consumeOtp checks a code against the stored hash and spends it. A wrong
// attempt increments the counter and returns ok=false with a NIL error: the
// transaction must COMMIT the counter, or the five-attempt cap is illusory.
//
// The purpose must match exactly, so a sign-in code can never be spent
// creating an account or accepting an invitation.
func consumeOtp(ctx context.Context, tx db.Tx, phone, code, purpose string) (bool, error) {
	var codeHash, storedPurpose string
	var attempts int
	var expiresAt time.Time
	err := tx.QueryRow(ctx, `
                SELECT code_hash, attempts, expires_at, purpose
                FROM otp_codes WHERE phone = $1`, phone).
		Scan(&codeHash, &attempts, &expiresAt, &storedPurpose)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if attempts >= 5 || time.Now().After(expiresAt) ||
		storedPurpose != purpose || auth.Hash(code) != codeHash {
		_, _ = tx.Exec(ctx,
			`UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1`, phone)
		return false, nil
	}
	tag, err := tx.Exec(ctx,
		`DELETE FROM otp_codes
		  WHERE phone = $1 AND code_hash = $2 AND purpose = $3`,
		phone, codeHash, purpose)
	if err != nil {
		return false, err
	}
	// RowsAffected == 0: a concurrent verify spent it first.
	return tag.RowsAffected() > 0, nil
}
