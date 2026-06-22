package bookingstatus

import "testing"

func TestIsSaleStatus(t *testing.T) {
	t.Parallel()

	tests := map[string]bool{
		"booked":         true,
		"confirmed":      true,
		"completed":      true,
		"checked_in":     true,
		"checked_out":    true,
		"pending":        false,
		"cancelled":      false,
		"refunded":       false,
		"pending_refund": false,
		"refund_failed":  false,
	}

	for status, want := range tests {
		if got := IsSaleStatus(status); got != want {
			t.Fatalf("IsSaleStatus(%q) = %v, want %v", status, got, want)
		}
	}
}
