package play

import (
	"errors"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/utils"
	"time"

	"github.com/google/uuid"
)

func Create(p *models.Play) error {
	var org models.Organizer
	if err := config.DB.Select("is_verified", "play_status").Where("id = ?", p.OrganizerID).First(&org).Error; err != nil {
		return errors.New("organizer not found")
	}
	if !org.IsVerified {
		return errors.New("organizer is not verified")
	}
	if org.CategoryStatus["play"] != "approved" {
		return errors.New("organizer is not approved for the play category")
	}
	p.ID = uuid.New().String()
	if p.Status == "" {
		p.Status = "draft"
	}
	p.CreatedAt = time.Now()
	p.UpdatedAt = time.Now()
	return config.DB.Create(p).Error
}

// GetAllForMobile lists approved venues for the mobile list view. The card only
// needs identity/display fields, so the heavy associations (courts, pricing
// plans, custom availabilities, FAQs, payment, contacts) are not preloaded —
// that alone was 8 extra round trips per request.
func GetAllForMobile(category string, limit int, after string) ([]models.Play, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}

	query := config.DB.Model(&models.Play{}).Where("status = ?", "approved")
	if category != "" {
		query = query.Where("LOWER(category) = LOWER(?)", category)
	}
	if after != "" {
		query = query.Where("id > ?", after)
	}

	var plays []models.Play
	if err := query.Order("id ASC").Limit(limit).Find(&plays).Error; err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(plays) > 0 {
		nextCursor = plays[len(plays)-1].ID
	}

	return plays, nextCursor, nil
}

func GetAll(category string, status string, limit int, after string) ([]models.Play, string, error) {
	cacheManager := cache.NewCacheManager()
	cacheParams := []interface{}{category, status, limit, after}
	if cached, found := cacheManager.GetList("play", cacheParams); found {
		if cachedList, ok := cached.([]models.Play); ok {
			nextCursor := ""
			if len(cachedList) > 0 && len(cachedList) >= limit {
				nextCursor = cachedList[len(cachedList)-1].ID
			}
			return cachedList, nextCursor, nil
		}
	}

	query := config.DB.Model(&models.Play{})
	if category != "" {
		query = query.Where("LOWER(category) = LOWER(?)", category)
	}
	if status != "" {
		query = query.Where("status = ?", status)
	}
	if after != "" {
		query = query.Where("id > ?", after)
	}

	if limit <= 0 || limit > 100 {
		limit = 20
	}

	var plays []models.Play
	err := query.Preload("Courts").
		Preload("Guide").
		Preload("PricingPlans").
		Preload("CustomAvailabilities").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Order("id ASC").Limit(limit).Find(&plays).Error
	if err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(plays) > 0 {
		nextCursor = plays[len(plays)-1].ID
	}

	if len(plays) > 0 {
		cacheManager.SetList("play", cacheParams, plays, 10*time.Second)
	}

	return plays, nextCursor, nil
}

func GetByID(id string, bypassCache bool) (*models.Play, error) {
	cacheKey := "play:" + id
	if !bypassCache {
		if val, ok := cache.GlobalCache.Get(cacheKey); ok {
			if p, ok := val.(*models.Play); ok {
				return p, nil
			}
		}
	}

	var p models.Play
	err := config.DB.Preload("Courts").
		Preload("Guide").
		Preload("PricingPlans").
		Preload("CustomAvailabilities").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&p).Error
	if err != nil {
		err = config.DB.Preload("Courts").
			Preload("Guide").
			Preload("PricingPlans").
			Preload("CustomAvailabilities").
			Preload("FAQs").
			Preload("Payment").
			Preload("PointsOfContact").
			Preload("SalesNotifications").
			Where("name = ?", id).First(&p).Error
		if err != nil {
			var list []struct {
				ID   string
				Name string
			}
			if listErr := config.DB.Model(&models.Play{}).Select("id", "name").Find(&list).Error; listErr == nil {
				targetSlug := utils.Slugify(id)
				for _, item := range list {
					if utils.Slugify(item.Name) == targetSlug {
						err = config.DB.Preload("Courts").
							Preload("Guide").
							Preload("PricingPlans").
							Preload("CustomAvailabilities").
							Preload("FAQs").
							Preload("Payment").
							Preload("PointsOfContact").
							Preload("SalesNotifications").
							Where("id = ?", item.ID).First(&p).Error
						break
					}
				}
			}
			if err != nil {
				return nil, err
			}
		}
	}

	cache.GlobalCache.Set(cacheKey, &p, 10*time.Second)

	return &p, nil
}

func GetByName(name string) (*models.Play, error) {
	var p models.Play
	if err := config.DB.Preload("Courts").
		Preload("Guide").
		Preload("PricingPlans").
		Preload("CustomAvailabilities").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("name = ?", name).First(&p).Error; err != nil {
		return nil, err
	}
	return &p, nil
}

func GetByOrganizer(organizerID string) ([]models.Play, error) {
	var plays []models.Play
	if err := config.DB.Preload("Courts").
		Preload("Guide").
		Preload("PricingPlans").
		Preload("CustomAvailabilities").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("organizer_id = ?", organizerID).Find(&plays).Error; err != nil {
		return nil, err
	}
	return plays, nil
}

func Update(id string, organizerID string, update *models.Play) error {
	var original models.Play
	if err := config.DB.Preload("Courts").
		Preload("Guide").
		Preload("PricingPlans").
		Preload("CustomAvailabilities").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ? AND organizer_id = ?", id, organizerID).First(&original).Error; err != nil {
		return errors.New("play not found or not owned by this organizer")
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
	if update.VenueName != "" {
		original.VenueName = update.VenueName
	}
	if update.Time != "" {
		original.Time = update.Time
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
	if update.SecondaryBannerURL != "" {
		original.SecondaryBannerURL = update.SecondaryBannerURL
	}
	if update.CardVideoURL != "" {
		original.CardVideoURL = update.CardVideoURL
	}
	if update.GalleryURLs != nil {
		original.GalleryURLs = update.GalleryURLs
	}

	if update.Courts != nil {
		config.DB.Model(&original).Association("Courts").Replace(update.Courts)
	}

	hasGuideUpdate := update.Guide.Facilities != nil ||
		update.Guide.IsPetFriendly ||
		update.Guide.OutsideFoodAllowed ||
		update.Guide.VenueLocationType != "" ||
		update.Guide.SurfaceType != "" ||
		update.Guide.CancellationsAllowed ||
		update.Guide.ChangingRoomsAvailable ||
		update.Guide.EquipmentRentalsAvailable ||
		update.Guide.MaxDuration != ""

	if hasGuideUpdate {
		if update.Guide.Facilities != nil {
			original.Guide.Facilities = update.Guide.Facilities
		}
		original.Guide.IsPetFriendly = update.Guide.IsPetFriendly
		original.Guide.OutsideFoodAllowed = update.Guide.OutsideFoodAllowed
		original.Guide.VenueLocationType = update.Guide.VenueLocationType
		original.Guide.SurfaceType = update.Guide.SurfaceType
		original.Guide.CancellationsAllowed = update.Guide.CancellationsAllowed
		original.Guide.ChangingRoomsAvailable = update.Guide.ChangingRoomsAvailable
		original.Guide.EquipmentRentalsAvailable = update.Guide.EquipmentRentalsAvailable
		original.Guide.MaxDuration = update.Guide.MaxDuration
	}

	if update.PricingFormat != "" {
		original.PricingFormat = update.PricingFormat
	}
	if update.MinDuration != "" {
		original.MinDuration = update.MinDuration
	}
	hasPricingPayload := update.PricingFormat != "" || update.PricingPlans != nil || update.CustomAvailabilities != nil
	if hasPricingPayload {
		original.PricePerSlot = update.PricePerSlot
		original.UseWeekendPricing = update.UseWeekendPricing
	}
	if update.WeekendPrice > 0 {
		original.WeekendPrice = update.WeekendPrice
	}
	if update.PricingPlans != nil {
		config.DB.Model(&original).Association("PricingPlans").Replace(update.PricingPlans)
	}
	if update.CustomAvailabilities != nil {
		config.DB.Model(&original).Association("CustomAvailabilities").Replace(update.CustomAvailabilities)
	}

	if update.EventInstructions != "" {
		original.EventInstructions = update.EventInstructions
	}
	if update.YoutubeVideoURL != "" {
		original.YoutubeVideoURL = update.YoutubeVideoURL
	}
	if update.ProhibitedItems != nil {
		original.ProhibitedItems = update.ProhibitedItems
	}
	if update.FAQs != nil {
		config.DB.Model(&original).Association("FAQs").Replace(update.FAQs)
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
	if update.PointsOfContact != nil {
		config.DB.Model(&original).Association("PointsOfContact").Replace(update.PointsOfContact)
	}
	if update.SalesNotifications != nil {
		config.DB.Model(&original).Association("SalesNotifications").Replace(update.SalesNotifications)
	}
	if update.PriceStartsFrom > 0 {
		original.PriceStartsFrom = update.PriceStartsFrom
	}
	if update.Description != "" {
		original.Description = update.Description
	}

	original.UpdatedAt = time.Now()
	original.Status = "pending"

	err := config.DB.Save(&original).Error
	if err == nil {
		config.DB.Save(&original.Payment)
		config.DB.Save(&original.Guide)

		cacheManager := cache.NewCacheManager()
		cacheManager.InvalidateEntityType("play")
	}
	return err
}

func Delete(id string, organizerID string) error {
	res := config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).Delete(&models.Play{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return errors.New("play not found or not owned by this organizer")
	}

	cacheManager := cache.NewCacheManager()
	cacheManager.InvalidateEntityType("play")
	return nil
}
