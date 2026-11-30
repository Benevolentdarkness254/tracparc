package auth

import "testing"

func TestValidatePassword(t *testing.T) {
	cases := []struct {
		name string
		pw   string
		ok   bool
	}{
		{"empty", "", false},
		{"seven", "1234567", false},
		{"eight", "12345678", true},
		{"multibyte under byte count", "密码密码", false}, // 12 bytes but 4 runes
		{"long passphrase", "correct horse battery staple", true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidatePassword(tc.pw)
			if (err == nil) != tc.ok {
				t.Fatalf("ValidatePassword(%q) err=%v, want ok=%v", tc.pw, err, tc.ok)
			}
		})
	}
}

func TestHashAndVerifyPassword(t *testing.T) {
	h, err := HashPassword("a-reasonable-password")
	if err != nil {
		t.Fatal(err)
	}
	if !VerifyPassword(h, "a-reasonable-password") {
		t.Fatal("correct password did not verify")
	}
	if VerifyPassword(h, "not-the-password") {
		t.Fatal("wrong password verified")
	}
	if VerifyPassword(h, "") {
		t.Fatal("empty password verified")
	}
}
