package organizer

import (
	"errors"
	"regexp"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func GetExistingSetup(organizerID string) (*models.OrganizerSetup, error) {
	var setup models.OrganizerSetup
	// Try to find any setup record for this organizer that has bank account details
	err := config.DB.Where("organizer_id = ? AND bank_account_no != ?", organizerID, "").First(&setup).Error
	if err != nil {
		// Fallback: fall back to the first setup record
		err = config.DB.Where("organizer_id = ?", organizerID).First(&setup).Error
	}
	if err != nil {
		return nil, err
	}
	return &setup, nil
}

func CheckPANDuplicate(pan, organizerID string) error {
	if pan == "" {
		return nil
	}
	var existing models.OrganizerSetup
	err := config.DB.Where("pan = ? AND organizer_id != ?", pan, organizerID).First(&existing).Error
	if err == nil {
		return errors.New("pan_already_used")
	}
	return nil
}

func SaveSetup(setup *models.OrganizerSetup) error {
	setup.BankAccountNo = strings.TrimSpace(setup.BankAccountNo)
	setup.BankIfsc = strings.ToUpper(strings.TrimSpace(setup.BankIfsc))
	setup.BankName = strings.TrimSpace(setup.BankName)
	setup.AccountHolder = strings.TrimSpace(setup.AccountHolder)

	if matched, _ := regexp.MatchString(`^[A-Za-z .&()-]{3,100}$`, setup.AccountHolder); !matched {
		return errors.New("invalid account holder name: must be 3-100 characters (letters, spaces, dots, &, -, or ())")
	}

	if matched, _ := regexp.MatchString(`^[0-9]{9,18}$`, setup.BankAccountNo); !matched {
		return errors.New("invalid bank account number: must be 9-18 digits (numbers only)")
	}

	if matched, _ := regexp.MatchString(`^[A-Z]{4}0[A-Z0-9]{6}$`, setup.BankIfsc); !matched {
		return errors.New("invalid IFSC code format (e.g. HDFC0001234)")
	}

	if matched, _ := regexp.MatchString(`^[A-Za-z .&()-]{3,80}$`, setup.BankName); !matched {
		return errors.New("invalid bank name: must be 3-80 characters (letters, spaces, dots, &, -, or ())")
	}

	var existingAny models.OrganizerSetup
	err := config.DB.Where("organizer_id = ?", setup.OrganizerID).First(&existingAny).Error
	if err == nil {
		if existingAny.PAN != "" && setup.PAN != "" && existingAny.PAN != setup.PAN {
			return errors.New("pan_mismatch")
		}
	}

	if err := CheckPANDuplicate(setup.PAN, setup.OrganizerID); err != nil {
		return err
	}

	setup.UpdatedAt = time.Now()

	return config.DB.Transaction(func(tx *gorm.DB) error {
		var original models.OrganizerSetup
		err = tx.Where("organizer_id = ? AND category = ?", setup.OrganizerID, setup.Category).First(&original).Error
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				setup.ID = uuid.New().String()
				setup.CreatedAt = time.Now()
				if err := tx.Create(setup).Error; err != nil {
					return err
				}
			} else {
				return err
			}
		} else {
			setup.ID = original.ID
			setup.CreatedAt = original.CreatedAt
			if err := tx.Save(setup).Error; err != nil {
				return err
			}
		}

		return UpdateCategoryStatusTx(tx, setup.OrganizerID, setup.Category, "pending")
	})
}
