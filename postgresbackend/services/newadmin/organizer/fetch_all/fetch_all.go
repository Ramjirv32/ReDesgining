package fetch_all

import (
	"ticpin-backend/config"
	"ticpin-backend/models"
	filterSvc "ticpin-backend/services/newadmin/organizer/filter"
)

type FetchResult struct {
	Data       []models.Organizer
	Total      int64
	Page       int
	Limit      int
	TotalPages int64
}

func FetchOrganizers(page, limit int, filters filterSvc.OrganizerFilters) (*FetchResult, error) {
	offset := (page - 1) * limit
	var organizers []models.Organizer
	var total int64

	db := config.DB.Model(&models.Organizer{}).
		Joins("LEFT JOIN organizer_profiles ON organizer_profiles.organizer_id = organizers.id").
		Distinct("organizers.id", "organizers.email", "organizers.phone", "organizers.name", "organizers.is_verified", "organizers.created_at", "organizers.updated_at")

	// Apply filter service
	db = filterSvc.ApplyOrganizerFilters(db, filters)

	db.Count(&total)
	if err := db.Order("organizers.created_at desc").Limit(limit).Offset(offset).Find(&organizers).Error; err != nil {
		return nil, err
	}

	return &FetchResult{
		Data:       organizers,
		Total:      total,
		Page:       page,
		Limit:      limit,
		TotalPages: (total + int64(limit) - 1) / int64(limit),
	}, nil
}
