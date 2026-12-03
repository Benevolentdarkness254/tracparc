package auth

import (
	"fmt"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"
)

const (
	// PasswordCost is high because the credential guards custody data.
	PasswordCost = 12
	// PasswordMinBytes is length-only policy, no complexity rules (D10).
	PasswordMinBytes = 8
)

// ValidatePassword counts bytes and runes so multibyte passwords can't sneak past.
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

// VerifyPassword: a mismatch is not an error; callers map it to a generic 401.
func VerifyPassword(hash, p string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(p)) == nil
}
