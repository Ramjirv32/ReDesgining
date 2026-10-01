package stats

import (
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

// GetPlatformStats returns live aggregate counts for the Overview panel.
func GetPlatformStats(c *fiber.Ctx) error {
	var totalOrganizers int64
	var pendingKYC int64
	var totalEvents int64
	var totalUsers int64
	var checkedInToday int64
	var activeVerifiers int64

	config.DB.Model(&models.Organizer{}).Count(&totalOrganizers)

	// Pending KYC = organizers with category_status or status == "pending" / "applied"
	config.DB.Model(&models.Organizer{}).
		Where("event_status IN ('applied', 'pending') OR category_status ->> 'events' IN ('applied', 'pending') OR category_status ->> 'event' IN ('applied', 'pending')").
		Count(&pendingKYC)

	config.DB.Model(&models.Event{}).Count(&totalEvents)
	config.DB.Model(&models.User{}).Count(&totalUsers)

	// Checked-in today = verified bookings with check_in_time on today's date in Asia/Kolkata timezone
	config.DB.Model(&models.VerifiedBooking{}).
		Where("DATE(check_in_time AT TIME ZONE 'Asia/Kolkata') = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date").
		Count(&checkedInToday)

	config.DB.Model(&models.Verifier{}).Count(&activeVerifiers)

	return c.JSON(fiber.Map{
		"totalOrganizers": totalOrganizers,
		"pendingKYC":      pendingKYC,
		"totalEvents":     totalEvents,
		"totalUsers":      totalUsers,
		"checkedInToday":  checkedInToday,
		"activeVerifiers": activeVerifiers,
	})
}

// GetSecurityLogs returns paginated audit log entries for the SecurityLogs panel.
func GetSecurityLogs(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 50)
	if page < 1 {
		page = 1
	}
	offset := (page - 1) * limit

	var logs []models.AuditLog
	var total int64

	db := config.DB.Model(&models.AuditLog{})

	search := c.Query("event_type")
	if search == "" {
		search = c.Query("search")
	}
	if search != "" {
		pattern := "%" + search + "%"
		db = db.Where("event_type ILIKE ? OR email ILIKE ? OR ip ILIKE ? OR path ILIKE ?", pattern, pattern, pattern, pattern)
	}

	db.Session(&gorm.Session{}).Count(&total)

	if err := db.Order("timestamp desc").Limit(limit).Offset(offset).Find(&logs).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"data":  logs,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

// GetDonations returns paginated donation records for the DonationsRefunds panel.
func GetDonations(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 50)
	if page < 1 {
		page = 1
	}
	offset := (page - 1) * limit

	var donations []models.Donation
	var total int64
	var totalDonated float64
	var totalRefunded float64

	config.DB.Model(&models.Donation{}).Count(&total)
	config.DB.Model(&models.Donation{}).Select("COALESCE(SUM(donation_amount),0)").Scan(&totalDonated)
	config.DB.Model(&models.Donation{}).Select("COALESCE(SUM(refund_amount),0)").Scan(&totalRefunded)

	if err := config.DB.Order("created_at desc").Limit(limit).Offset(offset).Find(&donations).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"data":          donations,
		"total":         total,
		"page":          page,
		"limit":         limit,
		"totalDonated":  totalDonated,
		"totalRefunded": totalRefunded,
	})
}
