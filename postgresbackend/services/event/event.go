package event

import (
	"errors"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
)

func calculateMinPrice(categories []models.TicketCategory) float64 {
	if len(categories) == 0 {
		return 0
	}
	min := categories[0].Price
	for _, cat := range categories {
		if cat.Price < min {
			min = cat.Price
		}
	}
	return min
}

func Create(e *models.Event) error {
	var org models.Organizer
	if err := config.DB.Select("is_verified", "category_status").Where("id = ?", e.OrganizerID).First(&org).Error; err != nil {
		return errors.New("organizer not found")
	}
	if !org.IsVerified {
		return errors.New("organizer is not verified")
	}
	if org.CategoryStatus["events"] != "approved" {
		return errors.New("organizer is not approved for the events category")
	}

	if len(e.TicketCategories) > 0 {
		e.PriceStartsFrom = calculateMinPrice(e.TicketCategories)
	}

	e.ID = uuid.New().String()
	if e.Status == "" {
		e.Status = "draft"
	}
	e.CreatedAt = time.Now()
	e.UpdatedAt = time.Now()

	err := config.DB.Create(e).Error
	if err == nil {
		cacheManager := cache.NewCacheManager()
		cacheManager.DeleteList("event")
	}
	return err
}

func GetAll(category string, artist string, limit int, after string) ([]models.Event, string, error) {
	cacheManager := cache.NewCacheManager()
	cacheParams := []interface{}{category, artist, limit, after}
	if cached, found := cacheManager.GetList("event", cacheParams); found {
		if cachedList, ok := cached.([]models.Event); ok {
			nextCursor := ""
			if len(cachedList) > 0 && len(cachedList) >= limit {
				nextCursor = cachedList[len(cachedList)-1].ID
			}
			return cachedList, nextCursor, nil
		}
	}

	query := config.DB.Where("status = ?", "approved")
	if category != "" && category != "all" {
		query = query.Where("category = ?", category)
	}
	if artist != "" {
		query = query.Where("artists::text ILIKE ?", "%"+artist+"%")
	}
	if after != "" {
		query = query.Where("id > ?", after)
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}

	var events []models.Event
	err := query.Order("id ASC").Limit(limit).Find(&events).Error
	if err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(events) > 0 && len(events) >= limit {
		nextCursor = events[len(events)-1].ID
	}

	if len(events) > 0 {
		cacheManager.SetList("event", cacheParams, events, cache.TTLMedium)
	}

	return events, nextCursor, nil
}

func GetAllForAdmin(category string, limit int, after string) ([]models.Event, string, error) {
	query := config.DB.Model(&models.Event{})
	if category != "" && category != "all" {
		query = query.Where("category = ?", category)
	}
	if after != "" {
		query = query.Where("id > ?", after)
	}

	if limit <= 0 || limit > 100 {
		limit = 20
	}

	var events []models.Event
	err := query.Order("id ASC").Limit(limit).Find(&events).Error
	if err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(events) > 0 {
		nextCursor = events[len(events)-1].ID
	}

	return events, nextCursor, nil
}

func GetByID(id string, bypassCache bool) (*models.Event, error) {
	cacheKey := "event:" + id
	if !bypassCache {
		if val, ok := cache.GlobalCache.Get(cacheKey); ok {
			if e, ok := val.(*models.Event); ok {
				return e, nil
			}
		}
	}

	var e models.Event
	err := config.DB.Where("id = ?", id).First(&e).Error
	if err != nil {
		err = config.DB.Where("name = ?", id).First(&e).Error
		if err != nil {
			return nil, err
		}
	}

	cache.GlobalCache.Set(cacheKey, &e, 5*time.Minute)

	return &e, nil
}

func GetEventOffers(eventIdentifier string) ([]models.EventOffer, error) {
	var offers []models.EventOffer
	now := time.Now()
	err := config.DB.Where("is_active = ? AND valid_until > ?", true, now).Find(&offers).Error
	if err != nil {
		return []models.EventOffer{}, nil
	}
	return offers, nil
}

func GetByName(name string) (*models.Event, error) {
	var e models.Event
	if err := config.DB.Where("name = ?", name).First(&e).Error; err != nil {
		return nil, err
	}
	return &e, nil
}

func GetByOrganizer(organizerID string) ([]models.Event, error) {
	var events []models.Event
	if err := config.DB.Where("organizer_id = ?", organizerID).Find(&events).Error; err != nil {
		return nil, err
	}
	return events, nil
}

func Update(id string, organizerID string, update *models.Event) error {
	var original models.Event
	if err := config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).First(&original).Error; err != nil {
		return errors.New("event not found or not owned by this organizer")
	}

	if update.Name != "" {
		original.Name = update.Name
	}
	if update.Category != "" {
		original.Category = update.Category
	}
	if update.SubCategory != "" {
		original.SubCategory = update.SubCategory
	}
	if update.City != "" {
		original.City = update.City
	}
	if !update.Date.IsZero() {
		original.Date = update.Date
	}
	if update.Time != "" {
		original.Time = update.Time
	}
	if update.Duration != "" {
		original.Duration = update.Duration
	}
	if update.VenueName != "" {
		original.VenueName = update.VenueName
	}
	if update.VenueAddress != "" {
		original.VenueAddress = update.VenueAddress
	}
	if update.GoogleMapLink != "" {
		original.GoogleMapLink = update.GoogleMapLink
	}
	if update.InstagramLink != "" {
		original.InstagramLink = update.InstagramLink
	}
	if update.PortraitImageURL != "" {
		original.PortraitImageURL = update.PortraitImageURL
	}
	if update.LandscapeImageURL != "" {
		original.LandscapeImageURL = update.LandscapeImageURL
	}
	if update.CardVideoURL != "" {
		original.CardVideoURL = update.CardVideoURL
	}
	if len(update.GalleryURLs) > 0 {
		original.GalleryURLs = update.GalleryURLs
	}
	if update.Guide.MinAge > 0 {
		original.Guide.MinAge = update.Guide.MinAge
	}
	if len(update.Guide.Languages) > 0 {
		original.Guide.Languages = update.Guide.Languages
	}
	if update.Guide.TicketRequiredAboveAge > 0 {
		original.Guide.TicketRequiredAboveAge = update.Guide.TicketRequiredAboveAge
	}
	if update.Guide.VenueType != "" {
		original.Guide.VenueType = update.Guide.VenueType
	}
	if update.Guide.AudienceType != "" {
		original.Guide.AudienceType = update.Guide.AudienceType
	}
	original.Guide.IsKidFriendly = update.Guide.IsKidFriendly
	original.Guide.IsPetFriendly = update.Guide.IsPetFriendly
	original.Guide.GatesOpenBefore = update.Guide.GatesOpenBefore
	if update.Guide.GatesOpenBeforeValue > 0 {
		original.Guide.GatesOpenBeforeValue = update.Guide.GatesOpenBeforeValue
	}
	if update.Guide.GatesOpenBeforeUnit != "" {
		original.Guide.GatesOpenBeforeUnit = update.Guide.GatesOpenBeforeUnit
	}
	if len(update.Guide.Facilities) > 0 {
		original.Guide.Facilities = update.Guide.Facilities
	}
	if update.EventInstructions != "" {
		original.EventInstructions = update.EventInstructions
	}
	if update.YoutubeVideoURL != "" {
		original.YoutubeVideoURL = update.YoutubeVideoURL
	}
	if len(update.ProhibitedItems) > 0 {
		original.ProhibitedItems = update.ProhibitedItems
	}
	if len(update.FAQs) > 0 {
		original.FAQs = update.FAQs
	}
	if len(update.Artists) > 0 {
		original.Artists = update.Artists
	}
	if len(update.TicketCategories) > 0 {
		original.TicketCategories = update.TicketCategories
		original.PriceStartsFrom = calculateMinPrice(update.TicketCategories)
	}
	if update.Payment.OrganizerName != "" {
		original.Payment.OrganizerName = update.Payment.OrganizerName
	}
	if update.Payment.GSTIN != "" {
		original.Payment.GSTIN = update.Payment.GSTIN
	}
	if update.Payment.AccountNumber != "" {
		original.Payment.AccountNumber = update.Payment.AccountNumber
	}
	if update.Payment.IFSC != "" {
		original.Payment.IFSC = update.Payment.IFSC
	}
	if update.Payment.AccountType != "" {
		original.Payment.AccountType = update.Payment.AccountType
	}
	if len(update.PointsOfContact) > 0 {
		original.PointsOfContact = update.PointsOfContact
	}
	if len(update.SalesNotifications) > 0 {
		original.SalesNotifications = update.SalesNotifications
	}
	if update.Description != "" {
		original.Description = update.Description
	}

	original.UpdatedAt = time.Now()
	original.Status = "pending"

	err := config.DB.Save(&original).Error
	if err == nil {
		cacheManager := cache.NewCacheManager()
		cacheManager.DeleteEntity("event", id)
		cacheManager.DeleteList("event")
	}
	return err
}

func Delete(id string, organizerID string) error {
	res := config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).Delete(&models.Event{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return errors.New("event not found or not owned by this organizer")
	}

	cacheManager := cache.NewCacheManager()
	cacheManager.DeleteEntity("event", id)
	cacheManager.DeleteList("event")

	return nil
}
