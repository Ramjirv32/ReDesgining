package whatsapp

import (
	"testing"
)

func TestFormat12HourTime(t *testing.T) {
	tests := []struct {
		input    string
		expected string
	}{
		{"23:00", "11:00 PM"},
		{"23:00:00", "11:00 PM"},
		{"00:00", "12:00 AM"},
		{"12:00", "12:00 PM"},
		{"09:35", "09:35 AM"},
		{"9:35", "09:35 AM"},
		{"09:35 PM", "09:35 PM"},
		{"9:35 PM", "09:35 PM"},
		{"9:35pm", "09:35 PM"},
		{"11:00 PM", "11:00 PM"},
		{"23:00 onwards", "11:00 PM onwards"},
		{"18:00 - 21:00", "06:00 PM - 09:00 PM"},
		{"18:00 to 21:00", "06:00 PM to 09:00 PM"},
		{"TBD", "TBD"},
		{"All Day", "All Day"},
		{"", ""},
	}

	for _, tt := range tests {
		result := Format12HourTime(tt.input)
		if result != tt.expected {
			t.Errorf("Format12HourTime(%q) = %q; want %q", tt.input, result, tt.expected)
		}
	}
}
