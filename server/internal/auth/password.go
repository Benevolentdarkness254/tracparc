package auth

import (
	"fmt"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"
)

const (
	// PasswordCost is deliberately high: everyday sign-in happens on
	// laptops/phones with real users waiting, but the credential guards
	// custody data, so 12 is the right default.
	PasswordCost = 12
	// PasswordMinBytes is the minimum length; no complexity rules (D10 —
	// NIST-style minimum length beats composition theatre).
	PasswordMinBytes = 8
)

// ValidatePassword enforces the minimum length policy. Counts bytes as
// well as runes so multibyte passwords can't sneak past with 4 wide runes.
func ValidatePassword(p string) error {
	if len(p) < PasswordMinBytes || utf8.RuneCountInString(p) < PasswordMinBytes {
		return fmt.Errorf("password must be at least %d characters", PasswordMinBytes)
	}
	return nil
}

func HashPassword(p string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(p), PasswordCost)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// VerifyPassword reports whether p matches hash. A hash mismatch is not an
// error condition; callers map it to a generic 401.
func VerifyPassword(hash, p string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(p)) == nil
}
