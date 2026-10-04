package shortlink

import (
	"crypto/rand"
	"errors"
	"strings"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const codeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"

func ShortLinkURL(code string) string {
	base := config.GetShortLinkBaseURL()
	if base == "" {
		base = "https://link.ticpin.in"
	}
	code = strings.TrimSpace(code)
	code = strings.TrimPrefix(code, "/")
	if strings.HasPrefix(strings.ToUpper(code), "TCPN/") {
		code = code[5:]
	}
	return strings.TrimRight(base, "/") + "/TCPN/" + code
}

func ListEligibleEvents() ([]models.Event, error) {
	var events []models.Event
	err := config.DB.Select("id", "name", "slug", "date", "status").
		Where("status = ?", "approved").
		Order("date asc").
		Find(&events).Error
	return events, err
}

func List() ([]models.EventShortLink, error) {
	var links []models.EventShortLink
	err := config.DB.Order("created_at desc").Find(&links).Error
	for i := range links {
		links[i].DestinationURL = fixDestinationURL(links[i].DestinationURL)
		links[i].ShortURL = ShortLinkURL(links[i].ShortCode)
	}
	return links, err
}

func GetOrCreateForEvent(slugOrID string) (*models.EventShortLink, error) {
	slugOrID = strings.TrimSpace(slugOrID)
	if slugOrID == "" {
		return nil, errors.New("event id or slug is required")
	}

	var existing models.EventShortLink
	if err := config.DB.Where("(event_id = ? OR event_slug = ?) AND status = ?", slugOrID, slugOrID, "active").
		Order("created_at asc").
		First(&existing).Error; err == nil {
		existing.DestinationURL = fixDestinationURL(existing.DestinationURL)
		existing.ShortURL = ShortLinkURL(existing.ShortCode)
		return &existing, nil
	}

	var event models.Event
	if err := config.DB.Select("id", "name", "slug", "status", "is_canceled").
		Where("id = ? OR slug = ?", slugOrID, slugOrID).
		First(&event).Error; err != nil {
		return nil, err
	}
	if !strings.EqualFold(event.Status, "approved") || event.IsCanceled {
		return nil, errors.New("event is not approved or is canceled")
	}
	if strings.TrimSpace(event.Slug) == "" {
		return nil, errors.New("event has no public slug")
	}

	// Double check by found event.ID or event.Slug
	if err := config.DB.Where("(event_id = ? OR event_slug = ?) AND status = ?", event.ID, event.Slug, "active").
		Order("created_at asc").
		First(&existing).Error; err == nil {
		existing.DestinationURL = fixDestinationURL(existing.DestinationURL)
		existing.ShortURL = ShortLinkURL(existing.ShortCode)
		return &existing, nil
	}

	for range 10 {
		code, err := newCode(7)
		if err != nil {
			return nil, err
		}
		link := &models.EventShortLink{
			ID:             uuid.NewString(),
			EventID:        event.ID,
			EventSlug:      event.Slug,
			EventName:      event.Name,
			DestinationURL: config.EventShortLinkDestination(event.Slug),
			ShortCode:      code,
			ShortURL:       ShortLinkURL(code),
			Status:         "active",
			CreatedBy:      "system",
		}
		if err := config.DB.Create(link).Error; err == nil {
			link.DestinationURL = fixDestinationURL(link.DestinationURL)
			return link, nil
		} else if !config.IsDuplicateKeyError(err) {
			return nil, err
		}
	}

	return nil, errors.New("could not generate a unique short link")
}

func Create(eventID, createdBy string) (*models.EventShortLink, error) {
	eventID = strings.TrimSpace(eventID)
	if eventID == "" {
		return nil, errors.New("event id is required")
	}

	var event models.Event
	if err := config.DB.Select("id", "name", "slug", "status").Where("id = ? AND status = ?", eventID, "approved").First(&event).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("approved event not found")
		}
		return nil, err
	}
	if strings.TrimSpace(event.Slug) == "" {
		return nil, errors.New("event has no public slug")
	}

	for range 10 {
		code, err := newCode(7)
		if err != nil {
			return nil, err
		}
		link := &models.EventShortLink{
			ID:             uuid.NewString(),
			EventID:        event.ID,
			EventSlug:      event.Slug,
			EventName:      event.Name,
			DestinationURL: config.EventShortLinkDestination(event.Slug),
			ShortCode:      code,
			ShortURL:       ShortLinkURL(code),
			Status:         "active",
			CreatedBy:      createdBy,
		}
		if err := config.DB.Create(link).Error; err == nil {
			link.DestinationURL = fixDestinationURL(link.DestinationURL)
			return link, nil
		} else if !config.IsDuplicateKeyError(err) {
			return nil, err
		}
	}

	return nil, errors.New("could not generate a unique short link")
}

func Resolve(code string) (*models.EventShortLink, error) {
	code = strings.TrimSpace(code)
	code = strings.TrimPrefix(code, "/")
	if strings.HasPrefix(strings.ToUpper(code), "TCPN/") {
		code = code[5:]
	}
	code = strings.TrimSpace(code)
	if code == "" || len(code) > 16 {
		return nil, gorm.ErrRecordNotFound
	}
	var link models.EventShortLink
	if err := config.DB.Where("short_code = ? AND status = ?", code, "active").First(&link).Error; err != nil {
		return nil, err
	}
	if err := config.DB.Model(&models.EventShortLink{}).Where("id = ?", link.ID).
		UpdateColumn("click_count", gorm.Expr("click_count + 1")).Error; err == nil {
		link.ClickCount++
	}
	link.DestinationURL = fixDestinationURL(link.DestinationURL)
	link.ShortURL = ShortLinkURL(link.ShortCode)
	return &link, nil
}

func fixDestinationURL(dest string) string {
	dest = strings.TrimSpace(dest)
	if strings.HasPrefix(dest, "http://localhost:3000") {
		return strings.Replace(dest, "http://localhost:3000", "https://ticpin.in", 1)
	}
	if strings.HasPrefix(dest, "http://127.0.0.1:3000") {
		return strings.Replace(dest, "http://127.0.0.1:3000", "https://ticpin.in", 1)
	}
	return dest
}

func newCode(length int) (string, error) {
	bytes := make([]byte, length)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	for i := range bytes {
		bytes[i] = codeAlphabet[int(bytes[i])%len(codeAlphabet)]
	}
	return string(bytes), nil
}
