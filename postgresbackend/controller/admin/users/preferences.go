package adminusers

import (
	"math"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
)

type preferenceLikeRow struct {
	ItemID     string `json:"item_id"`
	TotalLikes int64  `json:"total_likes"`
}

type preferenceBookingMetrics struct {
	Bookings    int64 `json:"bookings"`
	RepeatUsers int64 `json:"repeat_users"`
}

type preferenceItem struct {
	ID             string   `json:"id"`
	Name           string   `json:"name"`
	Category       string   `json:"category"`
	City           string   `json:"city"`
	Organizer      string   `json:"organizer"`
	OrganizerEmail string   `json:"organizerEmail"`
	TotalLikes     int64    `json:"totalLikes"`
	Rating         float64  `json:"rating"`
	Bookings       int64    `json:"bookings"`
	Searches       int64    `json:"searches"`
	RepeatUsers    int64    `json:"repeatUsers"`
	ConversionRate int      `json:"conversionRate"`
	Trend          string   `json:"trend"`
	Tags           []string `json:"tags"`
}

func organizerSummary(organizerID string) (string, string) {
	if organizerID == "" {
		return "-", "-"
	}

	var organizer models.Organizer
	if err := config.DB.Select("name", "email").Where("id = ?", organizerID).First(&organizer).Error; err != nil {
		return organizerID, "-"
	}

	return organizer.Name, organizer.Email
}

func conversionRate(bookings int64, likes int64) int {
	if likes <= 0 {
		return 0
	}
	return int(math.Round((float64(bookings) / float64(likes)) * 100))
}

func cleanTags(values ...string) []string {
	tags := make([]string, 0, len(values))
	seen := map[string]bool{}
	for _, value := range values {
		if value == "" || seen[value] {
			continue
		}
		seen[value] = true
		tags = append(tags, value)
	}
	return tags
}

func eventPreferenceItems(limit int) []preferenceItem {
	var rows []preferenceLikeRow
	_ = config.DB.Model(&models.UserLike{}).
		Select("event_id as item_id, count(*) as total_likes").
		Where("event_id <> ''").
		Group("event_id").
		Order("total_likes desc").
		Limit(limit).
		Scan(&rows).Error

	items := make([]preferenceItem, 0, len(rows))
	for _, row := range rows {
		var event models.Event
		if err := config.DB.Where("id = ?", row.ItemID).First(&event).Error; err != nil {
			continue
		}

		var metrics preferenceBookingMetrics
		_ = config.DB.Model(&models.Booking{}).
			Select("count(*) as bookings, count(distinct user_id) as repeat_users").
			Where("event_id = ? AND status <> ?", event.ID, "cancelled").
			Scan(&metrics).Error

		organizer, organizerEmail := organizerSummary(event.OrganizerID)
		items = append(items, preferenceItem{
			ID:             event.ID,
			Name:           event.Name,
			Category:       "events",
			City:           event.City,
			Organizer:      organizer,
			OrganizerEmail: organizerEmail,
			TotalLikes:     row.TotalLikes,
			Rating:         0,
			Bookings:       metrics.Bookings,
			Searches:       row.TotalLikes + metrics.Bookings,
			RepeatUsers:    metrics.RepeatUsers,
			ConversionRate: conversionRate(metrics.Bookings, row.TotalLikes),
			Trend:          "+0%",
			Tags:           cleanTags(event.Category, event.SubCategory, event.VenueName),
		})
	}

	return items
}

func playPreferenceItems(limit int) []preferenceItem {
	var rows []preferenceLikeRow
	_ = config.DB.Model(&models.UserLike{}).
		Select("play_id as item_id, count(*) as total_likes").
		Where("play_id <> ''").
		Group("play_id").
		Order("total_likes desc").
		Limit(limit).
		Scan(&rows).Error

	items := make([]preferenceItem, 0, len(rows))
	for _, row := range rows {
		var play models.Play
		if err := config.DB.Where("id = ?", row.ItemID).First(&play).Error; err != nil {
			continue
		}

		var metrics preferenceBookingMetrics
		_ = config.DB.Model(&models.PlayBooking{}).
			Select("count(*) as bookings, count(distinct user_id) as repeat_users").
			Where("play_id = ? AND status <> ?", play.ID, "cancelled").
			Scan(&metrics).Error

		organizer, organizerEmail := organizerSummary(play.OrganizerID)
		items = append(items, preferenceItem{
			ID:             play.ID,
			Name:           play.Name,
			Category:       "play",
			City:           play.City,
			Organizer:      organizer,
			OrganizerEmail: organizerEmail,
			TotalLikes:     row.TotalLikes,
			Rating:         0,
			Bookings:       metrics.Bookings,
			Searches:       row.TotalLikes + metrics.Bookings,
			RepeatUsers:    metrics.RepeatUsers,
			ConversionRate: conversionRate(metrics.Bookings, row.TotalLikes),
			Trend:          "+0%",
			Tags:           cleanTags(play.Category, play.SubCategory, play.VenueName),
		})
	}

	return items
}

func diningPreferenceItems(limit int) []preferenceItem {
	var rows []preferenceLikeRow
	_ = config.DB.Model(&models.UserLike{}).
		Select("dining_id as item_id, count(*) as total_likes").
		Where("dining_id <> ''").
		Group("dining_id").
		Order("total_likes desc").
		Limit(limit).
		Scan(&rows).Error

	items := make([]preferenceItem, 0, len(rows))
	for _, row := range rows {
		var dining models.Dining
		if err := config.DB.Where("id = ?", row.ItemID).First(&dining).Error; err != nil {
			continue
		}

		var metrics preferenceBookingMetrics
		_ = config.DB.Model(&models.DiningBooking{}).
			Select("count(*) as bookings, count(distinct user_id) as repeat_users").
			Where("dining_id = ? AND status <> ?", dining.ID, "cancelled").
			Scan(&metrics).Error

		organizer, organizerEmail := organizerSummary(dining.OrganizerID)
		items = append(items, preferenceItem{
			ID:             dining.ID,
			Name:           dining.Name,
			Category:       "dining",
			City:           dining.City,
			Organizer:      organizer,
			OrganizerEmail: organizerEmail,
			TotalLikes:     row.TotalLikes,
			Rating:         0,
			Bookings:       metrics.Bookings,
			Searches:       row.TotalLikes + metrics.Bookings,
			RepeatUsers:    metrics.RepeatUsers,
			ConversionRate: conversionRate(metrics.Bookings, row.TotalLikes),
			Trend:          "+0%",
			Tags:           cleanTags(dining.Category, dining.SubCategory, dining.VenueName),
		})
	}

	return items
}

func GetUserPreferences(c *fiber.Ctx) error {
	limit := c.QueryInt("limit", 50)
	if limit <= 0 || limit > 100 {
		limit = 50
	}

	return c.JSON(fiber.Map{
		"data": fiber.Map{
			"items": append(append(eventPreferenceItems(limit), playPreferenceItems(limit)...), diningPreferenceItems(limit)...),
		},
	})
}
