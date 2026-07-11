package filter

import (
	"time"
	"gorm.io/gorm"
)

type OrganizerFilters struct {
	Search   string
	Phone    string
	City     string
	DateFrom string
	DateTo   string
	Vertical string
	Status   string
}

func ApplyOrganizerFilters(db *gorm.DB, filters OrganizerFilters) *gorm.DB {
	if filters.Search != "" {
		q := "%" + filters.Search + "%"
		db = db.Where("organizers.name ILIKE ? OR organizers.email ILIKE ? OR organizers.id = ?", q, q, filters.Search)
	}

	if filters.Phone != "" {
		db = db.Where("organizers.phone ILIKE ?", "%"+filters.Phone+"%")
	}

	if filters.City != "" {
		q := "%" + filters.City + "%"
		db = db.Where("organizer_profiles.city ILIKE ? OR organizer_profiles.district ILIKE ?", q, q)
	}

	if filters.DateFrom != "" {
		if t, err := time.Parse("2006-01-02", filters.DateFrom); err == nil {
			db = db.Where("organizers.created_at >= ?", t)
		}
	}
	if filters.DateTo != "" {
		if t, err := time.Parse("2006-01-02", filters.DateTo); err == nil {
			db = db.Where("organizers.created_at <= ?", t.AddDate(0, 0, 1))
		}
	}

	if filters.Vertical != "" && filters.Vertical != "all" {
		var statusCol string
		switch filters.Vertical {
		case "events":
			statusCol = "organizers.event_status"
		case "play":
			statusCol = "organizers.play_status"
		case "dining":
			statusCol = "organizers.dining_status"
		}
		if statusCol != "" {
			if filters.Status != "" && filters.Status != "all" {
				if filters.Status == "not_configured" {
					db = db.Where(statusCol + " IS NULL OR " + statusCol + " = '' OR " + statusCol + " = 'not_applied'")
				} else {
					db = db.Where(statusCol + " = ?", filters.Status)
				}
			} else {
				db = db.Where(statusCol + " IS NOT NULL AND " + statusCol + " != '' AND " + statusCol + " != 'not_applied'")
			}
		}
	} else if filters.Status != "" && filters.Status != "all" {
		if filters.Status == "not_configured" {
			db = db.Where("(organizers.event_status IS NULL OR organizers.event_status = '' OR organizers.event_status = 'not_applied') AND (organizers.play_status IS NULL OR organizers.play_status = '' OR organizers.play_status = 'not_applied') AND (organizers.dining_status IS NULL OR organizers.dining_status = '' OR organizers.dining_status = 'not_applied')")
		} else {
			db = db.Where("organizers.event_status = ? OR organizers.play_status = ? OR organizers.dining_status = ?", filters.Status, filters.Status, filters.Status)
		}
	}

	return db
}
