// Twilio SMS sender, opt-in via TRACPARC_TWILIO_{ACCOUNT_SID,AUTH_TOKEN,FROM};
// dependency-free (the API is one form-encoded POST) and unset env keeps LogSender.
// Trial caveat: trial accounts deliver only to verified numbers and prepend a prefix.
package notify

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// Twilio is the enabled Sender when the env triple is present.
type Twilio struct {
	AccountSID string
	AuthToken  string
	From       string
	BaseURL    string // optional; defaults to https://api.twilio.com
	HTTP       *http.Client
}

var twilioClient = &http.Client{Timeout: 10 * time.Second}

// TwilioFromEnv returns nil unless the full env triple is set.
func TwilioFromEnv() *Twilio {
	sid := os.Getenv("TRACPARC_TWILIO_ACCOUNT_SID")
	tok := os.Getenv("TRACPARC_TWILIO_AUTH_TOKEN")
	from := os.Getenv("TRACPARC_TWILIO_FROM")
	if sid == "" || tok == "" || from == "" {
		return nil
	}
	return &Twilio{AccountSID: sid, AuthToken: tok, From: from, HTTP: twilioClient}
}

// Send transmits one SMS; non-SMS channels delegate to LogSender, not Twilio.
func (t *Twilio) Send(ctx context.Context, channel, recipient, body string) error {
	if strings.ToLower(strings.TrimSpace(channel)) != "sms" {
		return LogSender{}.Send(ctx, channel, recipient, body)
	}
	if t.HTTP == nil {
		t.HTTP = twilioClient
	}
	form := url.Values{
		"From": {t.From},
		"To":   {recipient},
		"Body": {body},
	}
	base := strings.TrimRight(t.BaseURL, "/")
	if base == "" {
		base = "https://api.twilio.com"
	}
	endpoint := fmt.Sprintf("%s/2010-04-01/Accounts/%s/Messages.json", base, url.PathEscape(t.AccountSID))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return fmt.Errorf("twilio request: %w", err)
	}
	req.SetBasicAuth(t.AccountSID, t.AuthToken)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := t.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("twilio send: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		buf, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("twilio returned %s: %s", resp.Status, strings.TrimSpace(string(buf)))
	}
	io.Copy(io.Discard, resp.Body)
	return nil
}
