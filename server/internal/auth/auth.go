package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	CodeTTL    = 5 * time.Minute
	AccessTTL  = 15 * time.Minute
	RefreshTTL = 30 * 24 * time.Hour
)

// Hash derives the storage form of a code or refresh token. Only hashes are
// persisted, so a database leak never exposes usable credentials.
func Hash(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// NewCode generates a 6-digit numeric verification code plus its storage
// hash. Only the hash is persisted — a dump of otp_codes hands out no live
// credentials. Numeric (not hex) because the code is read aloud over SMS
// and typed on a phone keypad.
func NewCode() (plain, hash string) {
	var b [3]byte
	_, _ = rand.Read(b[:])
	n := int(b[0])<<16 | int(b[1])<<8 | int(b[2])
	plain = fmt.Sprintf("%06d", n%1_000_000)
	return plain, Hash(plain)
}

// NewRefreshToken generates a bearer refresh token plus its storage hash.
func NewRefreshToken() (plain, hash string) {
	var b [32]byte
	_, _ = rand.Read(b[:])
	plain = hex.EncodeToString(b[:])
	return plain, Hash(plain)
}

// IssueAccess signs a short-lived JWT carrying the user, SACCO tenant and role.
func IssueAccess(userID, saccoID int64, role string) (string, error) {
	secret := os.Getenv("TRACPARC_JWT_SECRET")
	if secret == "" {
		return "", fmt.Errorf("TRACPARC_JWT_SECRET is required")
	}
	now := time.Now()
	claims := jwt.MapClaims{
		"sub":   strconv.FormatInt(userID, 10),
		"sacco": strconv.FormatInt(saccoID, 10),
		"role":  role,
		"iat":   now.Unix(),
		"exp":   now.Add(AccessTTL).Unix(),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(secret))
}

// ParseAccess validates an access token and returns its identity claims.
func ParseAccess(token string) (userID, saccoID int64, role string, err error) {
	secret := os.Getenv("TRACPARC_JWT_SECRET")
	if secret == "" {
		return 0, 0, "", fmt.Errorf("TRACPARC_JWT_SECRET is required")
	}
	parsed, err := jwt.Parse(token, func(t *jwt.Token) (any, error) {
		return []byte(secret), nil
	}, jwt.WithValidMethods([]string{"HS256"}))
	if err != nil {
		return 0, 0, "", err
	}
	claims, ok := parsed.Claims.(jwt.MapClaims)
	if !ok || !parsed.Valid {
		return 0, 0, "", fmt.Errorf("invalid token")
	}
	sub, err := strconv.ParseInt(claims["sub"].(string), 10, 64)
	if err != nil {
		return 0, 0, "", fmt.Errorf("invalid sub claim")
	}
	sacco, err := strconv.ParseInt(claims["sacco"].(string), 10, 64)
	if err != nil {
		return 0, 0, "", fmt.Errorf("invalid sacco claim")
	}
	r, _ := claims["role"].(string)
	return sub, sacco, r, nil
}
