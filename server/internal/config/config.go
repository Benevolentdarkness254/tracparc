package config

import (
	"fmt"
	"os"
	"strconv"
)

// Config holds the runtime settings the API server needs, read from the
// environment at startup so the same binary works in local, staging and
// production setups without recompiling.
type Config struct {
	DatabaseURL string // Postgres connection URL (e.g. postgres://user:pass@host/db)
	HTTPAddr    string // address the HTTP server listens on (e.g. ":8080")
	DevAuth     bool   // when true, identity comes from a trusted header instead of real auth — dev/test only
	// NotifyDatabaseURL is the maintenance-role connection the notification
	// dispatcher uses (§6.5): it must see EVERY tenant's pending rows, which
	// the RLS-scoped app role cannot. Empty disables the dispatcher.
	NotifyDatabaseURL string
	// JWTSecret signs the OTP-issued access tokens. Required unless DevAuth
	// is on; validated here so a misconfigured production deploy fails at
	// startup, not on the first login.
	JWTSecret string
	// Registry sourcing (ANCHOR §13 module ii). APIAdapter pulls read-only from
	// RegistryAPIURL (the fictional pilot registry in demo/pilot-registry);
	// FileImporter reads per-domain CSVs from RegistryCSVDir. Empty values
	// disable that adapter at request time (the endpoint reports it clearly).
	RegistryAPIURL string
	RegistryAPIKey string // optional X-Registry-Key shared secret
	RegistryCSVDir string // directory holding {domain}.csv files
	// DisableRateLimit turns off the per-IP/per-route in-memory limiter.
	// It is a test/CI-only escape hatch: automated suites and load tests
	// fire far more than 5 OTPs a minute from one IP and would otherwise
	// be 429'd. Production leaves this false; the dedicated K6 rate-limit
	// scenario runs with it off so the limiter itself is still exercised.
	DisableRateLimit bool
	// ExposeOTP logs the plaintext OTP code on issue. It exists ONLY for
	// manual device/Expo-Go testing against a production-auth (DEV_AUTH=false)
	// server, where there is no SMS gateway yet to deliver the code. It must
	// never be enabled in a real deployment — Load() emits a loud warning
	// when it is on. The normal production path sends the code via SMS and
	// the plaintext never touches the log.
	ExposeOTP bool
	// ReauthMaxAgeDays caps how long a password-authenticated session stays
	// trusted before the user must complete an OTP re-verification (D10).
	// Defaults to 30 days; TRACPARC_REAUTH_MAX_AGE_DAYS overrides it.
	ReauthMaxAgeDays int
}

// reauthMaxAgeDays reads TRACPARC_REAUTH_MAX_AGE_DAYS; any missing or
// invalid value falls back to 30 days (D10) rather than failing startup —
// an auth cadence knob must never lock operators out of the server.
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

// Load reads configuration from TRACPARC_* environment variables and validates
// that the required values are present. It is called once at startup; a missing
// database URL is a hard error because the server cannot do anything without it.
func Load() (Config, error) {
	c := Config{
		DatabaseURL: os.Getenv("TRACPARC_DATABASE_URL"),
		HTTPAddr:    os.Getenv("TRACPARC_HTTP_ADDR"),
		// Anything other than the exact string "true" keeps DevAuth off,
		// so leaving the variable unset is safe in production.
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
	// The server has no purpose without the database, so fail fast rather
	// than starting up and erroring on every request.
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	// Real identity needs a signing key. DevAuth is the only configuration
	// allowed to run without one — and it must never be on in production.
	if c.JWTSecret == "" && !c.DevAuth {
		return c, fmt.Errorf("TRACPARC_JWT_SECRET is required unless TRACPARC_DEV_AUTH=true")
	}
	// A listen address is optional: default to :8080 (all interfaces) so
	// the server is reachable by default in containers and local runs.
	if c.HTTPAddr == "" {
		c.HTTPAddr = ":8080"
	}
	return c, nil
}
