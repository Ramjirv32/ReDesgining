package bookingstatus

import "strings"

var saleStatuses = []string{
	"booked",
	"confirmed",
	"completed",
	"checked_in",
	"checked_out",
}

var pendingVerificationStatuses = []string{
	"booked",
	"confirmed",
	"completed",
}

var inactiveStatuses = []string{
	"cancelled",
	"refunded",
	"pending_refund",
	"refund_failed",
}

var payoutEligibleStatuses = []string{
	"booked",
	"confirmed",
	"completed",
	"checked_in",
	"checked_out",
}

func SaleStatuses() []string {
	return append([]string(nil), saleStatuses...)
}

func PendingVerificationStatuses() []string {
	return append([]string(nil), pendingVerificationStatuses...)
}

func InactiveStatuses() []string {
	return append([]string(nil), inactiveStatuses...)
}

func PayoutEligibleStatuses() []string {
	return append([]string(nil), payoutEligibleStatuses...)
}

func IsSaleStatus(status string) bool {
	normalized := strings.ToLower(strings.TrimSpace(status))
	for _, allowed := range saleStatuses {
		if normalized == allowed {
			return true
		}
	}
	return false
}
