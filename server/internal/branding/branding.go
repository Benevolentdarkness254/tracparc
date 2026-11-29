// Package branding owns the per-SACCO branding model (ANCHOR §17 D9): the
// tenant's logo and brand colours, resolved at runtime so a SACCO onboards with
// its OWN identity instead of ours. It mirrors internal/configsource: all domain
// logic lives here; cmd/tracparc handlers are HTTP adapters only.
//
// Rules inherited from the config mirror (D2):
//   - rows retire, never delete;
//   - one ACTIVE branding row per SACCO (retire+insert inside one transaction);
//   - every read is tenant-scoped (run inside db.WithTx so app_tenant() RLS holds).
package branding

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"regexp"

	"github.com/jackc/pgx/v5"

	"tracparc/server/internal/db"
)

// ErrNotFound reports that the SACCO has no active branding row — the normal
// case, not a failure. Callers should treat it as "use the bundled default theme".
var ErrNotFound = errors.New("branding: no active row for sacco")

// ValidationError is an operator-input fault and maps to HTTP 400.
type ValidationError struct{ Msg string }

func (e *ValidationError) Error() string { return e.Msg }

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// Branding is the wire and storage shape for a SACCO's brand. Empty fields mean
// "no override — keep the bundled default token" (offline-first default tier).
type Branding struct {
	LogoURL        string `json:"logo_url"`
	PrimaryColor   string `json:"primary_color"`
	OnPrimaryColor string `json:"on_primary_color"`
	SecondaryColor string `json:"secondary_color"`
	AccentColor    string `json:"accent_color"`
}

// IsEmpty reports whether every field is blank: nothing to overlay.
func (b Branding) IsEmpty() bool {
	return b.LogoURL == "" && b.PrimaryColor == "" && b.OnPrimaryColor == "" &&
		b.SecondaryColor == "" && b.AccentColor == ""
}

// Validate rejects malformed colours and non-http(s) logo URLs BEFORE anything
// touches the database, so bad input becomes a 400 and never a CHECK violation
// mid-transaction. The DB CHECK stays as the backstop.
func (b Branding) Validate() error {
	for _, kv := range [][2]string{
		{"primary_color", b.PrimaryColor},
		{"on_primary_color", b.OnPrimaryColor},
		{"secondary_color", b.SecondaryColor},
		{"accent_color", b.AccentColor},
	} {
		if kv[1] != "" && !hexColor.MatchString(kv[1]) {
			return &ValidationError{Msg: kv[0] + " must be #RRGGBB or empty"}
		}
	}
	if b.LogoURL != "" {
		u, err := url.Parse(b.LogoURL)
		if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
			return &ValidationError{Msg: "logo_url must be an absolute http(s) URL or empty"}
		}
	}
	return nil
}

// GetActive returns the caller's ACTIVE branding row, or ErrNotFound.
// sacco_id in WHERE is belt-and-braces; RLS is the real isolation.
func GetActive(ctx context.Context, tx db.Tx, saccoID int64) (Branding, error) {
	var b Branding
	err := tx.QueryRow(ctx,
		`SELECT COALESCE(logo_url, ''), COALESCE(primary_color, ''),
		        COALESCE(on_primary_color, ''), COALESCE(secondary_color, ''),
		        COALESCE(accent_color, '')
		 FROM sacco_branding
		 WHERE sacco_id = $1 AND retired_at IS NULL
		 ORDER BY updated_at DESC
		 LIMIT 1`,
		saccoID,
	).Scan(&b.LogoURL, &b.PrimaryColor, &b.OnPrimaryColor, &b.SecondaryColor, &b.AccentColor)
	if errors.Is(err, pgx.ErrNoRows) {
		return Branding{}, ErrNotFound
	}
	if err != nil {
		return Branding{}, fmt.Errorf("branding get active: %w", err)
	}
	return b, nil
}

// Replace sets the SACCO's branding in ONE transaction: retire any active row
// (D2 retire-never-delete) then insert the new one. The whole point is that a
// SACCO never has more than one active branding row, and a bad value leaves the
// old branding untouched — the insert only happens after a passing Validate.
func Replace(ctx context.Context, tx db.Tx, saccoID, actorID int64, in Branding) error {
	if err := in.Validate(); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx,
		`UPDATE sacco_branding SET retired_at = now()
		 WHERE sacco_id = $1 AND retired_at IS NULL`,
		saccoID); err != nil {
		return fmt.Errorf("branding retire previous: %w", err)
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO sacco_branding
		 (sacco_id, logo_url, primary_color, on_primary_color, secondary_color, accent_color, imported_by)
		 VALUES ($1, NULLIF($2,''), NULLIF($3,''), NULLIF($4,''), NULLIF($5,''), NULLIF($6,''), $7)`,
		saccoID, in.LogoURL, in.PrimaryColor, in.OnPrimaryColor, in.SecondaryColor, in.AccentColor, actorID); err != nil {
		return fmt.Errorf("branding insert: %w", err)
	}
	return nil
}

// RetireActive retires the active branding row so the client falls back to the
// bundled default theme. retiring an absent row is a no-op, not an error.
func RetireActive(ctx context.Context, tx db.Tx, saccoID int64) error {
	_, err := tx.Exec(ctx,
		`UPDATE sacco_branding SET retired_at = now()
		 WHERE sacco_id = $1 AND retired_at IS NULL`,
		saccoID)
	if err != nil {
		return fmt.Errorf("branding retire: %w", err)
	}
	return nil
}
