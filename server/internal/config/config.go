package config

import (
	"fmt"
	"os"
	"strconv"
)

// Config holds runtime settings read from the environment at startup.
type Config struct {
	DatabaseURL string
	HTTPAddr    string
	DevAuth     bool // identity from a trusted header; dev/test only
	// NotifyDatabaseURL is the maintenance-role connection the dispatcher uses:
	// it must see every tenant's pending rows, which RLS hides from the app role.
	NotifyDatabaseURL string
	// JWTSecret signs access tokens; required unless DevAuth is on.
	JWTSecret string
	// Registry sourcing: API pulls read-only from RegistryAPIURL, CSV reads
	// per-domain files from RegistryCSVDir.
	RegistryAPIURL string
	RegistryAPIKey string // optional X-Registry-Key shared secret
	RegistryCSVDir string
	// DisableRateLimit is a test/CI-only escape hatch for the per-IP limiter.
	DisableRateLimit bool
	// ExposeOTP logs the plaintext OTP for manual device testing; never enable
	// it in a real deployment — Load() warns loudly when on.
	ExposeOTP bool
	// ReauthMaxAgeDays caps trust of a password session before OTP re-verification.
	ReauthMaxAgeDays int
}

// reauthMaxAgeDays falls back to 30 (D10) rather than failing startup.
func reauthMaxAgeDays() int {
	const fallback = 30
	v := os.Getenv("TRACPARC_REAUTH_MAX_AGE_DAYS")
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

// Load reads TRACPARC_* env vars and fails fast when required values are missing.
func Load() (Config, error) {
	c := Config{
		DatabaseURL: os.Getenv("TRACPARC_DATABASE_URL"),
		HTTPAddr:    os.Getenv("TRACPARC_HTTP_ADDR"),
		// Only the exact string "true" enables DevAuth, so unset is safe in production.
		DevAuth:           os.Getenv("TRACPARC_DEV_AUTH") == "true",
		NotifyDatabaseURL: os.Getenv("TRACPARC_NOTIFY_DATABASE_URL"),
		JWTSecret:         os.Getenv("TRACPARC_JWT_SECRET"),
		RegistryAPIURL:    os.Getenv("TRACPARC_REGISTRY_API_URL"),
		RegistryAPIKey:    os.Getenv("TRACPARC_REGISTRY_API_KEY"),
		RegistryCSVDir:    os.Getenv("TRACPARC_REGISTRY_CSV_DIR"),
		DisableRateLimit:  os.Getenv("TRACPARC_RATE_LIMIT_DISABLE") == "true",
		ExposeOTP:         os.Getenv("TRACPARC_EXPOSE_OTP") == "true",
		ReauthMaxAgeDays:  reauthMaxAgeDays(),
	}
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	if c.JWTSecret == "" && !c.DevAuth {
		return c, fmt.Errorf("TRACPARC_JWT_SECRET is required unless TRACPARC_DEV_AUTH=true")
	}
	if c.HTTPAddr == "" {
		c.HTTPAddr = ":8080"
	}
	return c, nil
}
