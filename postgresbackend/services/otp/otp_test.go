package otp

import "testing"

func TestNormalizeIndianPhone(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{name: "local", input: "6383667872", want: "+916383667872"},
		{name: "international", input: "+91 63836 67872", want: "+916383667872"},
		{name: "country code without plus", input: "916383667872", want: "+916383667872"},
		{name: "invalid prefix", input: "1234567890", want: ""},
		{name: "invalid characters", input: "63836abc872", want: ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := NormalizeIndianPhone(tt.input); got != tt.want {
				t.Fatalf("NormalizeIndianPhone(%q) = %q, want %q", tt.input, got, tt.want)
			}
		})
	}
}
