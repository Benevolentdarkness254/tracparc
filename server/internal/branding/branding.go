// Package branding owns per-SACCO branding (logo, colours); rows retire, never delete.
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

// ErrNotFound means the SACCO has no active row; callers use the default theme.
var ErrNotFound = errors.New("branding: no active row for sacco")

// ValidationError is an operator-input fault and maps to HTTP 400.
type ValidationError struct{ Msg string }

func (e *ValidationError) Error() string { return e.Msg }

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// Branding is the wire/storage shape; empty fields mean "keep the bundled default".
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

// Validate rejects bad input as a 400 before the DB CHECK backstop fires.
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

// GetActive: sacco_id in WHERE is belt-and-braces; RLS is the real isolation.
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

// Replace retires the active row and inserts the new one in one transaction.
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

// RetireActive: retiring an absent row is a no-op, not an error.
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
