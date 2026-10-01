package organizer

import (
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func UpdateCategoryStatus(organizerID, category, status string) error {
	return UpdateCategoryStatusTx(config.DB, organizerID, category, status)
}

func UpdateCategoryStatusWithReason(organizerID, category, status, reason string) error {
	err := UpdateCategoryStatus(organizerID, category, status)
	if err != nil {
		return err
	}
	if reason != "" {
		_ = config.DB.Create(&models.AuditLog{
			ID:        uuid.New().String(),
			Timestamp: time.Now(),
			EventType: "organizer.kyc.status_update",
			UserID:    organizerID,
			Details: map[string]interface{}{
				"organizer_id": organizerID,
				"category":     category,
				"status":       status,
				"reason":       reason,
			},
		}).Error
	}
	return nil
}

func UpdateCategoryStatusTx(db *gorm.DB, organizerID, category, status string) error {
	var org models.Organizer
	if err := db.Where("id = ?", organizerID).First(&org).Error; err != nil {
		return err
	}

	if org.CategoryStatus == nil {
		org.CategoryStatus = make(map[string]string)
	}
	org.CategoryStatus[category] = status
	org.UpdatedAt = time.Now()

	if err := db.Save(&org).Error; err != nil {
		return err
	}

	var setup models.OrganizerSetup
	err := db.Where("organizer_id = ?", organizerID).First(&setup).Error
	if err == nil {
		roleStatus := "not_applied"
		profileCompleted := false

		if status == "pending" {
			roleStatus = "pending"
			profileCompleted = true
		} else if status == "approved" {
			roleStatus = "approved"
			profileCompleted = true
		} else if status == "rejected" {
			roleStatus = "rejected"
			profileCompleted = true
		}

		var v models.OrganizerVerification
		errV := db.Where("organizer_id = ?", organizerID).First(&v).Error
		if errV == nil {
			if v.Roles.Event.Status == "" {
				v.Roles.Event = models.RoleStatus{Status: "not_applied", ProfileCompleted: false}
			}
			if v.Roles.Play.Status == "" {
				v.Roles.Play = models.RoleStatus{Status: "not_applied", ProfileCompleted: false}
			}
			if v.Roles.Dining.Status == "" {
				v.Roles.Dining = models.RoleStatus{Status: "not_applied", ProfileCompleted: false}
			}

			switch category {
			case "events":
				v.Roles.Event = models.RoleStatus{Status: roleStatus, ProfileCompleted: profileCompleted}
			case "play":
				v.Roles.Play = models.RoleStatus{Status: roleStatus, ProfileCompleted: profileCompleted}
			case "dining":
				v.Roles.Dining = models.RoleStatus{Status: roleStatus, ProfileCompleted: profileCompleted}
			}
			v.UpdatedAt = time.Now()
			db.Save(&v)
		}
	}

	return nil
}

func GetCategoryStatus(organizerID string) (map[string]string, error) {
	org, err := GetByID(organizerID)
	if err != nil {
		return nil, err
	}
	if org.CategoryStatus == nil {
		return map[string]string{}, nil
	}
	return org.CategoryStatus, nil
}

func GetByID(id string) (*models.Organizer, error) {
	var org models.Organizer
	if err := config.DB.Where("id = ?", id).First(&org).Error; err != nil {
		return nil, err
	}
	return &org, nil
}
