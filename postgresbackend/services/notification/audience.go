package notificationsvc

import (
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"

	"gorm.io/gorm"
)

type AudienceRequest struct {
	TargetType      string   `json:"target_type"`
	RecipientIDs    []string `json:"recipient_ids"`
	Category        string   `json:"category"`
	EntityID        string   `json:"entity_id"`
	EntityName      string   `json:"entity_name"`
	AudienceMode    string   `json:"audience_mode"`
	BookingStatuses []string `json:"booking_statuses"`
	DateFilter      string   `json:"date_filter"`
}

type AudienceRecipient struct {
	ID    string `json:"id"`
	Name  string `json:"name,omitempty"`
	Email string `json:"email,omitempty"`
	Phone string `json:"phone,omitempty"`
	Type  string `json:"type"`
}

type AudiencePreview struct {
	Count      int                 `json:"count"`
	Recipients []AudienceRecipient `json:"recipients"`
	Summary    map[string]any      `json:"summary"`
}

type bookingAudienceRow struct {
	UserID    string    `json:"user_id"`
	UserEmail string    `json:"user_email"`
	UserName  string    `json:"user_name"`
	UserPhone string    `json:"user_phone"`
	BookedAt  time.Time `json:"booked_at"`
}

func PreviewAudience(req AudienceRequest) (*AudiencePreview, error) {
	recipients, err := ResolveAudience(req)
	if err != nil {
		return nil, err
	}
	sample := recipients
	if len(sample) > 25 {
		sample = sample[:25]
	}
	return &AudiencePreview{
		Count:      len(recipients),
		Recipients: sample,
		Summary: audienceSummary(req, len(recipients)),
	}, nil
}

func ResolveAudience(req AudienceRequest) ([]AudienceRecipient, error) {
	targetType := strings.ToLower(strings.TrimSpace(req.TargetType))
	switch targetType {
	case "all_users":
		return loadUsers(nil, nil)
	case "all_organizers":
		return loadOrganizers(nil)
	case "both":
		users, err := loadUsers(nil, nil)
		if err != nil {
			return nil, err
		}
		orgs, err := loadOrganizers(nil)
		if err != nil {
			return nil, err
		}
		return dedupeRecipients(append(users, orgs...)), nil
	case "selected_users":
		return loadUsers(req.RecipientIDs, nil)
	case "selected_organizers":
		return loadOrganizers(req.RecipientIDs)
	case "entity_booked_users":
		return loadBookedUsers(req.Category, req.EntityID, normalizeBookingStatuses(req.BookingStatuses), req.DateFilter)
	case "entity_non_booked_users":
		booked, err := loadBookedUsers(req.Category, req.EntityID, normalizeBookingStatuses(req.BookingStatuses), req.DateFilter)
		if err != nil {
			return nil, err
		}
		excludeIDs := make([]string, 0, len(booked))
		for _, recipient := range booked {
			if recipient.ID != "" {
				excludeIDs = append(excludeIDs, recipient.ID)
			}
		}
		return loadUsers(nil, excludeIDs)
	default:
		return loadUsers(nil, nil)
	}
}

func audienceSummary(req AudienceRequest, count int) map[string]any {
	return map[string]any{
		"type":             "summary",
		"target_type":      req.TargetType,
		"category":         req.Category,
		"entity_id":        req.EntityID,
		"entity_name":      req.EntityName,
		"audience_mode":    req.AudienceMode,
		"booking_statuses": normalizeBookingStatuses(req.BookingStatuses),
		"date_filter":      req.DateFilter,
		"recipient_count":  count,
	}
}

func normalizeBookingStatuses(statuses []string) []string {
	if len(statuses) == 0 {
		return bookingstatus.PendingVerificationStatuses()
	}
	normalized := make([]string, 0, len(statuses))
	for _, status := range statuses {
		cleaned := strings.ToLower(strings.TrimSpace(status))
		if cleaned != "" {
			normalized = append(normalized, cleaned)
		}
	}
	if len(normalized) == 0 {
		return bookingstatus.PendingVerificationStatuses()
	}
	return normalized
}

func loadUsers(includeIDs []string, excludeIDs []string) ([]AudienceRecipient, error) {
	var users []models.User
	tx := config.DB.Model(&models.User{})
	if len(includeIDs) > 0 {
		tx = tx.Where("id IN ?", includeIDs)
	}
	if len(excludeIDs) > 0 {
		tx = tx.Where("id NOT IN ?", excludeIDs)
	}
	if err := tx.Find(&users).Error; err != nil {
		return nil, err
	}

	recipients := make([]AudienceRecipient, 0, len(users))
	for _, user := range users {
		recipients = append(recipients, AudienceRecipient{
			ID:    user.ID,
			Name:  user.Name,
			Phone: user.Phone,
			Type:  "user",
		})
	}

	contactMap, err := loadUserContactHints(includeIDs)
	if err != nil {
		return recipients, nil
	}
	for i := range recipients {
		if hint, ok := contactMap[recipients[i].ID]; ok {
			if recipients[i].Name == "" {
				recipients[i].Name = hint.Name
			}
			if recipients[i].Phone == "" {
				recipients[i].Phone = hint.Phone
			}
			recipients[i].Email = hint.Email
		}
	}
	return recipients, nil
}

func loadOrganizers(includeIDs []string) ([]AudienceRecipient, error) {
	var organizers []models.Organizer
	tx := config.DB.Model(&models.Organizer{})
	if len(includeIDs) > 0 {
		tx = tx.Where("id IN ?", includeIDs)
	}
	if err := tx.Find(&organizers).Error; err != nil {
		return nil, err
	}
	recipients := make([]AudienceRecipient, 0, len(organizers))
	for _, organizer := range organizers {
		phone := organizer.Phone
		var setup models.OrganizerSetup
		if config.DB.Where("organizer_id = ?", organizer.ID).First(&setup).Error == nil {
			if setup.BackupPhone != "" {
				phone = setup.BackupPhone
			} else if setup.Phone != "" {
				phone = setup.Phone
			}
		}
		recipients = append(recipients, AudienceRecipient{
			ID:    organizer.ID,
			Name:  organizer.Name,
			Email: organizer.Email,
			Phone: phone,
			Type:  "organizer",
		})
	}
	return recipients, nil
}

func loadUserContactHints(includeIDs []string) (map[string]AudienceRecipient, error) {
	contactMap := map[string]AudienceRecipient{}
	for _, table := range []struct {
		name     string
		timeCol   string
	}{
		{name: "bookings", timeCol: "created_at"},
		{name: "play_bookings", timeCol: "booked_at"},
		{name: "dining_bookings", timeCol: "booked_at"},
	} {
		var rows []bookingAudienceRow
		tx := config.DB.Table(table.name).
			Select("user_id, user_email, user_name, user_phone, " + table.timeCol + " as booked_at").
			Order(table.timeCol + " DESC")
		if len(includeIDs) > 0 {
			tx = tx.Where("user_id IN ?", includeIDs)
		}
		if err := tx.Find(&rows).Error; err != nil {
			return contactMap, err
		}
		for _, row := range rows {
			if row.UserID == "" {
				continue
			}
			existing := contactMap[row.UserID]
			if existing.Email == "" && row.UserEmail != "" {
				existing.Email = row.UserEmail
			}
			if existing.Name == "" && row.UserName != "" {
				existing.Name = row.UserName
			}
			if existing.Phone == "" && row.UserPhone != "" {
				existing.Phone = row.UserPhone
			}
			contactMap[row.UserID] = existing
		}
	}
	return contactMap, nil
}

func loadBookedUsers(category string, entityID string, statuses []string, dateFilter string) ([]AudienceRecipient, error) {
	if entityID == "" {
		return []AudienceRecipient{}, nil
	}
	var rows []bookingAudienceRow
	var tx *gorm.DB
	var orderCol string
	switch strings.ToLower(strings.TrimSpace(category)) {
	case "event", "events":
		tx = config.DB.Table("bookings").Select("user_id, user_email, user_name, user_phone, created_at as booked_at").Where("event_id = ?", entityID)
		orderCol = "created_at"
	case "play":
		tx = config.DB.Table("play_bookings").Select("user_id, user_email, user_name, user_phone, booked_at").Where("play_id = ?", entityID)
		orderCol = "booked_at"
	case "dining":
		tx = config.DB.Table("dining_bookings").Select("user_id, user_email, user_name, user_phone, booked_at").Where("dining_id = ?", entityID)
		orderCol = "booked_at"
	default:
		return []AudienceRecipient{}, nil
	}
	if len(statuses) > 0 {
		tx = tx.Where("status IN ?", statuses)
	}

	dateFilterClean := strings.ToLower(strings.TrimSpace(dateFilter))
	if dateFilterClean == "today" || dateFilterClean == "today_only" {
		loc, err := time.LoadLocation("Asia/Kolkata")
		if err != nil {
			loc = time.Local
		}
		now := time.Now().In(loc)
		startOfToday := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
		tx = tx.Where(orderCol+" >= ?", startOfToday)
	}

	if err := tx.Order(orderCol + " DESC").Find(&rows).Error; err != nil {
		return nil, err
	}
	recipients := make([]AudienceRecipient, 0, len(rows))
	for _, row := range rows {
		recipients = append(recipients, AudienceRecipient{
			ID:    row.UserID,
			Name:  row.UserName,
			Email: row.UserEmail,
			Phone: row.UserPhone,
			Type:  "user",
		})
	}
	return dedupeRecipients(recipients), nil
}

func dedupeRecipients(recipients []AudienceRecipient) []AudienceRecipient {
	seen := map[string]bool{}
	deduped := make([]AudienceRecipient, 0, len(recipients))
	for _, recipient := range recipients {
		key := ""
		if recipient.Email != "" {
			key = "email:" + strings.ToLower(strings.TrimSpace(recipient.Email))
		} else if recipient.ID != "" {
			key = recipient.Type + ":id:" + recipient.ID
		} else if recipient.Phone != "" {
			key = "phone:" + recipient.Phone
		}

		if key != "" && seen[key] {
			continue
		}
		if key != "" {
			seen[key] = true
		}
		deduped = append(deduped, recipient)
	}
	return deduped
}
