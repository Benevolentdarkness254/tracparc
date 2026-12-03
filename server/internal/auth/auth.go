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

// Session scopes (D17). The scope says WHICH WORLD a session may act in —
// it is not the same question as the role, which says what the caller may
// DO in that world.
//
//	ScopeTenant   — SACCO staff, locked to exactly one SACCO. The token
//	                 carries the SACCO id and every query is RLS-scoped to it.
//	ScopeNetwork  — a customer. The token carries no SACCO: their own
//	                 records span every SACCO they belong to, and a write
//	                 names the SACCO it acts in.
//	ScopePlatform — TracPrac's own staff (the tech admin), who serve every
//	                 SACCO. The token still carries an ACTIVE SACCO id so the
//	                 tenant-scoped endpoints keep working unchanged; the
//	                 cross-SACCO view is the platform list.
const (
	ScopeTenant   = "tenant"
	ScopeNetwork  = "network"
	ScopePlatform = "platform"
)

// ScopeForRole derives the scope a role implies. It is the DevAuth path and
// the fallback for a token minted without a scope claim: a customer is
// network-scoped, a tech admin is platform-scoped, every other role is
// tenant-scoped.
func ScopeForRole(role string) string {
	switch role {
	case "customer":
		return ScopeNetwork
	case "tech_admin":
		return ScopePlatform
	default:
		return ScopeTenant
	}
}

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

// IssueAccess signs a short-lived JWT carrying the user, SACCO tenant, role
// and session scope. Password logins use this (no step-up claim); OTP
// sign-ins and step-up verifies use IssueAccessSU.
func IssueAccess(userID, saccoID int64, role, scope string) (string, error) {
	return issue(userID, saccoID, role, scope, time.Time{})
}

// IssueAccessSU signs an access token carrying the time the caller last
// completed an OTP verification (`suv`). Sensitive actions (loss report)
// require a fresh suv; password logins deliberately carry none.
func IssueAccessSU(userID, saccoID int64, role, scope string, suv time.Time) (string, error) {
	return issue(userID, saccoID, role, scope, suv)
}

func issue(userID, saccoID int64, role, scope string, suv time.Time) (string, error) {
	secret := os.Getenv("TRACPARC_JWT_SECRET")
	if secret == "" {
		return "", fmt.Errorf("TRACPARC_JWT_SECRET is required")
	}
	if scope == "" {
		scope = ScopeForRole(role)
	}
	now := time.Now()
	claims := jwt.MapClaims{
		"sub":   strconv.FormatInt(userID, 10),
		"sacco": strconv.FormatInt(saccoID, 10),
		"role":  role,
		"scope": scope,
		"iat":   now.Unix(),
		"exp":   now.Add(AccessTTL).Unix(),
	}
	if !suv.IsZero() {
		claims["suv"] = suv.Unix()
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(secret))
}

// ParseAccess validates an access token and returns its identity claims.
// suv is the zero time when the token was issued without one (password login).
// A token minted before the scope claim existed (or without one) falls back
// to the scope its role implies.
func ParseAccess(token string) (userID, saccoID int64, role, scope string, suv time.Time, err error) {
	secret := os.Getenv("TRACPARC_JWT_SECRET")
	if secret == "" {
		return 0, 0, "", "", time.Time{}, fmt.Errorf("TRACPARC_JWT_SECRET is required")
	}
	parsed, err := jwt.Parse(token, func(t *jwt.Token) (any, error) {
		return []byte(secret), nil
	}, jwt.WithValidMethods([]string{"HS256"}))
	if err != nil {
		return 0, 0, "", "", time.Time{}, err
	}
	claims, ok := parsed.Claims.(jwt.MapClaims)
	if !ok || !parsed.Valid {
		return 0, 0, "", "", time.Time{}, fmt.Errorf("invalid token")
	}
	sub, err := strconv.ParseInt(claims["sub"].(string), 10, 64)
	if err != nil {
		return 0, 0, "", "", time.Time{}, fmt.Errorf("invalid sub claim")
	}
	sacco, err := strconv.ParseInt(claims["sacco"].(string), 10, 64)
	if err != nil {
		return 0, 0, "", "", time.Time{}, fmt.Errorf("invalid sacco claim")
	}
	r, _ := claims["role"].(string)
	sc, _ := claims["scope"].(string)
	if sc == "" {
		sc = ScopeForRole(r)
	}
	switch v := claims["suv"].(type) {
	case float64:
		suv = time.Unix(int64(v), 0)
	case string:
		if u, err := strconv.ParseInt(v, 10, 64); err == nil {
			suv = time.Unix(u, 0)
		}
	}
	return sub, sacco, r, sc, suv, nil
}
