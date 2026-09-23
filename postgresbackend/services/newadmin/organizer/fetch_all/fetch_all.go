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

type organizerResult struct {
	models.Organizer
	VerifiedName string `gorm:"column:verified_name"`
	PanName      string `gorm:"column:pan_name"`
}

func FetchOrganizers(page, limit int, filters filterSvc.OrganizerFilters) (*FetchResult, error) {
	offset := (page - 1) * limit
	var rows []organizerResult
	var total int64

	db := config.DB.Model(&models.Organizer{}).
		Select("organizers.*",
			"(SELECT verified_name FROM organizer_setups WHERE organizer_setups.organizer_id = organizers.id ORDER BY organizer_setups.created_at DESC LIMIT 1) AS verified_name",
			"(SELECT pan_name FROM organizer_setups WHERE organizer_setups.organizer_id = organizers.id ORDER BY organizer_setups.created_at DESC LIMIT 1) AS pan_name",
		).
		Joins("LEFT JOIN organizer_profiles ON organizer_profiles.organizer_id = organizers.id")

	// Apply filter service
	db = filterSvc.ApplyOrganizerFilters(db, filters)

	db.Count(&total)
	if err := db.Order("organizers.created_at desc").Limit(limit).Offset(offset).Find(&rows).Error; err != nil {
		return nil, err
	}

	organizers := make([]models.Organizer, len(rows))
	for i, r := range rows {
		org := r.Organizer
		if org.Name == "" {
			if r.VerifiedName != "" {
				org.Name = r.VerifiedName
			} else if r.PanName != "" {
				org.Name = r.PanName
			}
		}
		organizers[i] = org
	}

	return &FetchResult{
		Data:       organizers,
		Total:      total,
		Page:       page,
		Limit:      limit,
		TotalPages: (total + int64(limit) - 1) / int64(limit),
	}, nil
}
