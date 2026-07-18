package dining

import (
	"errors"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/utils"

	"github.com/google/uuid"
)

func Create(d *models.Dining) error {
	var org models.Organizer
	if err := config.DB.Select("is_verified", "dining_status").Where("id = ?", d.OrganizerID).First(&org).Error; err != nil {
		return errors.New("organizer not found")
	}
	if !org.IsVerified {
		return errors.New("organizer is not verified")
	}
	if org.CategoryStatus["dining"] != "approved" {
		return errors.New("organizer is not approved for the dining category")
	}
	d.ID = uuid.New().String()
	if d.Status == "" {
		d.Status = "draft"
	}
	d.CreatedAt = time.Now()
	d.UpdatedAt = time.Now()
	return config.DB.Create(d).Error
}

func GetAll(category string, limit int, after string) ([]models.Dining, string, error) {
	cacheManager := cache.NewCacheManager()
	params := []interface{}{category, limit, after}
	if cached, found := cacheManager.GetList("dining", params); found {
		if cachedList, ok := cached.([]models.Dining); ok {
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
	if after != "" {
		query = query.Where("id > ?", after)
	}

	var dinings []models.Dining
	err := query.Order("id ASC").Limit(limit).Find(&dinings).Error
	if err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(dinings) > 0 && len(dinings) >= limit {
		nextCursor = dinings[len(dinings)-1].ID
	}

	cacheManager.SetList("dining", params, dinings, 10 * time.Second)

	return dinings, nextCursor, nil
}

func GetAllForAdmin(category string, limit int, after string) ([]models.Dining, string, error) {
	query := config.DB.Model(&models.Dining{})
	if category != "" {
		query = query.Where("category = ?", category)
	}
	if after != "" {
		query = query.Where("id > ?", after)
	}

	if limit <= 0 || limit > 100 {
		limit = 20
	}

	var dinings []models.Dining
	err := query.Order("id ASC").Limit(limit).Find(&dinings).Error
	if err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(dinings) > 0 {
		nextCursor = dinings[len(dinings)-1].ID
	}

	return dinings, nextCursor, nil
}

func GetByID(id string, bypassCache bool) (*models.Dining, error) {
	cacheKey := "dining:" + id
	if !bypassCache {
		if val, ok := cache.GlobalCache.Get(cacheKey); ok {
			if d, ok := val.(*models.Dining); ok {
				return d, nil
			}
		}
	}

	var d models.Dining
	err := config.DB.Where("id = ?", id).First(&d).Error
	if err != nil {
		err = config.DB.Where("name = ?", id).First(&d).Error
		if err != nil {
			var list []struct {
				ID   string
				Name string
			}
			if listErr := config.DB.Model(&models.Dining{}).Select("id", "name").Find(&list).Error; listErr == nil {
				targetSlug := utils.Slugify(id)
				for _, item := range list {
					if utils.Slugify(item.Name) == targetSlug {
						err = config.DB.Where("id = ?", item.ID).First(&d).Error
						break
					}
				}
			}
			if err != nil {
				return nil, err
			}
		}
	}

	cache.GlobalCache.Set(cacheKey, &d, 10 * time.Second)

	return &d, nil
}

func GetByName(name string) (*models.Dining, error) {
	var d models.Dining
	if err := config.DB.Where("name = ?", name).First(&d).Error; err != nil {
		return nil, err
	}
	return &d, nil
}

func GetByOrganizer(organizerID string) ([]models.Dining, error) {
	var dinings []models.Dining
	if err := config.DB.Where("organizer_id = ?", organizerID).Find(&dinings).Error; err != nil {
		return nil, err
	}
	return dinings, nil
}

func Update(id string, organizerID string, update *models.Dining) error {
	var original models.Dining
	if err := config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).First(&original).Error; err != nil {
		return errors.New("dining not found or not owned by this organizer")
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
	if update.Time != "" {
		original.Time = update.Time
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
	if update.GoogleBusinessLink != "" {
		original.GoogleBusinessLink = update.GoogleBusinessLink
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
	if len(update.MenuURLs) > 0 {
		original.MenuURLs = update.MenuURLs
	}
	if update.Guide.MinAge > 0 {
		original.Guide.MinAge = update.Guide.MinAge
	}
	if len(update.Guide.Facilities) > 0 {
		original.Guide.Facilities = update.Guide.Facilities
	}
	original.Guide.IsPetFriendly = update.Guide.IsPetFriendly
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
		cacheManager := cache.NewCacheManager()
		cacheManager.InvalidateEntityType("dining")
	}
	return err
}

func Delete(id string, organizerID string) error {
	res := config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).Delete(&models.Dining{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return errors.New("dining not found or not owned by this organizer")
	}

	cacheManager := cache.NewCacheManager()
	cacheManager.InvalidateEntityType("dining")

	return nil
}
