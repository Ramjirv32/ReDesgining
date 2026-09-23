package verification

import (
	"errors"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	organizersvc "ticpin-backend/services/organizer"
	"ticpin-backend/services/verification"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

func GetVerificationStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	var org models.Organizer
	_ = config.DB.Where("id = ?", id).First(&org)
	return c.JSON(fiber.Map{"status": org.IsVerified})
}

func GetCategoryStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	cat := c.Params("category")
	var org models.Organizer
	_ = config.DB.Where("id = ?", id).First(&org)
	status := "none"
	if org.CategoryStatus != nil {
		if s, ok := org.CategoryStatus[cat]; ok {
			status = s
		}
	}
	return c.JSON(fiber.Map{"category": cat, "status": status})
}

func GetExistingSetupHandler(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	category := c.Query("category")
	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizerId required"})
	}

	authOrgID, _ := c.Locals("organizerId").(string)
	isAdmin, _ := c.Locals("isAdmin").(bool)
	role, _ := c.Locals("role").(string)

	if !isAdmin && role != "admin" && authOrgID != organizerID {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: access to setup details denied"})
	}

	var setup models.OrganizerSetup
	var err error
	if category != "" {
		err = config.DB.Where("organizer_id = ? AND category = ?", organizerID, category).First(&setup).Error
	} else {
		err = gorm.ErrRecordNotFound
	}
	if err != nil {
		// Fallback 1: try to find any setup record for this organizer that has bank account details
		err = config.DB.Where("organizer_id = ? AND bank_account_no != ?", organizerID, "").First(&setup).Error
		if err != nil {
			// Fallback 2: fall back to the first setup record
			err = config.DB.Where("organizer_id = ?", organizerID).First(&setup).Error
		}
	}

	if err != nil {
		return c.JSON(nil)
	}

	// Dynamic inheritance: if this setup has unverified PAN or backup, but another setup for this organizer is verified,
	// inherit those details and save to prevent inconsistency.
	var otherSetups []models.OrganizerSetup
	if errOther := config.DB.Where("organizer_id = ? AND id != ?", organizerID, setup.ID).Find(&otherSetups).Error; errOther == nil {
		modified := false
		for _, other := range otherSetups {
			if other.PANVerified && other.PAN != "" && !setup.PANVerified {
				setup.PAN = other.PAN
				setup.PANName = other.PANName
				setup.PANVerified = true
				setup.VerifiedName = other.VerifiedName
				if other.PANCardURL != "" && setup.PANCardURL == "" {
					setup.PANCardURL = other.PANCardURL
				}
				modified = true
			}
			if other.GSTFetched && !setup.GSTFetched {
				setup.GSTFetched = true
				setup.FetchedGSTs = other.FetchedGSTs
				modified = true
			}
			if other.BackupVerified && !setup.BackupVerified {
				if other.BackupEmail != "" && setup.BackupEmail == "" {
					setup.BackupEmail = other.BackupEmail
				}
				if other.BackupPhone != "" && setup.BackupPhone == "" {
					setup.BackupPhone = other.BackupPhone
				}
				setup.BackupVerified = true
				modified = true
			}
		}
		if modified {
			config.DB.Save(&setup)
		}
	}

	if setup.AgreementPDFURL != "" && !strings.HasPrefix(setup.AgreementPDFURL, "http") {
		signedURL, err := config.GenerateSignedAgreementURL(setup.AgreementPDFURL, 5)
		if err == nil {
			setup.AgreementPDFURL = signedURL
		}
	}

	return c.JSON(setup)
}

func GetMyExistingSetup(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}
	category := c.Query("category")

	var setup models.OrganizerSetup
	var err error
	if category != "" {
		err = config.DB.Where("organizer_id = ? AND category = ?", organizerID, category).First(&setup).Error
	} else {
		err = gorm.ErrRecordNotFound
	}
	if err != nil {
		// Fallback 1: try to find any setup record for this organizer that has bank account details
		err = config.DB.Where("organizer_id = ? AND bank_account_no != ?", organizerID, "").First(&setup).Error
		if err != nil {
			// Fallback 2: fall back to the first setup record
			err = config.DB.Where("organizer_id = ?", organizerID).First(&setup).Error
		}
	}

	if err != nil {
		return c.JSON(nil)
	}

	// Dynamic inheritance
	var otherSetups []models.OrganizerSetup
	if errOther := config.DB.Where("organizer_id = ? AND id != ?", organizerID, setup.ID).Find(&otherSetups).Error; errOther == nil {
		modified := false
		for _, other := range otherSetups {
			if other.PANVerified && other.PAN != "" && !setup.PANVerified {
				setup.PAN = other.PAN
				setup.PANName = other.PANName
				setup.PANVerified = true
				setup.VerifiedName = other.VerifiedName
				if other.PANCardURL != "" && setup.PANCardURL == "" {
					setup.PANCardURL = other.PANCardURL
				}
				modified = true
			}
			if other.GSTFetched && !setup.GSTFetched {
				setup.GSTFetched = true
				setup.FetchedGSTs = other.FetchedGSTs
				modified = true
			}
			if other.BackupVerified && !setup.BackupVerified {
				if other.BackupEmail != "" && setup.BackupEmail == "" {
					setup.BackupEmail = other.BackupEmail
				}
				if other.BackupPhone != "" && setup.BackupPhone == "" {
					setup.BackupPhone = other.BackupPhone
				}
				setup.BackupVerified = true
				modified = true
			}
		}
		if modified {
			config.DB.Save(&setup)
		}
	}

	if setup.AgreementPDFURL != "" && !strings.HasPrefix(setup.AgreementPDFURL, "http") {
		signedURL, err := config.GenerateSignedAgreementURL(setup.AgreementPDFURL, 5)
		if err == nil {
			setup.AgreementPDFURL = signedURL
		}
	}

	return c.JSON(setup)
}

func GetMyStatus(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var org models.Organizer
	_ = config.DB.Where("id = ?", organizerID).First(&org)
	catStatus := org.CategoryStatus
	if catStatus == nil {
		catStatus = map[string]string{}
	}
	return c.JSON(fiber.Map{"categoryStatus": catStatus})
}

func SendBackupOTPHandler(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var req struct {
		Identifier string `json:"identifier"`
		Email      string `json:"email"`
		Category   string `json:"category"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	identifier := req.Identifier
	if identifier == "" {
		identifier = req.Email
	}
	if identifier == "" {
		return c.Status(400).JSON(fiber.Map{"error": "identifier or email is required"})
	}

	err := organizersvc.SendBackupOTP(organizerID, identifier, req.Category)
	if err != nil {
		if strings.Contains(err.Error(), "_already_in_use") {
			return c.Status(400).JSON(fiber.Map{"error": "This number/email is already linked to another account."})
		}
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "backup otp sent"})
}

func VerifyBackupOTPHandler(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var req struct {
		OTP string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if req.OTP == "" {
		return c.Status(400).JSON(fiber.Map{"error": "otp is required"})
	}

	err := organizersvc.VerifyBackupOTP(organizerID, req.OTP)
	if err != nil {
		if err.Error() == "invalid otp" {
			return c.Status(400).JSON(fiber.Map{"error": "Incorrect OTP code. Please check and try again."})
		}
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "backup otp verified"})
}

func VerifyPANHandler(c *fiber.Ctx) error {
	organizerID, _ := c.Locals("organizerId").(string)
	var req struct {
		PAN      string `json:"pan"`
		Name     string `json:"name"`
		Category string `json:"category"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid input format. Please check the form data."})
	}

	if strings.TrimSpace(req.PAN) == "" || strings.TrimSpace(req.Name) == "" {
		return c.Status(400).JSON(fiber.Map{"error": "PAN number and Name as on PAN are required."})
	}

	category := req.Category
	if category == "" {
		category = c.Query("category")
	}

	if err := organizersvc.CheckPANDuplicate(req.PAN, organizerID); err != nil {
		if err.Error() == "pan_already_used" {
			return c.Status(400).JSON(fiber.Map{"error": "This PAN card is already registered with another account."})
		}
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	if existing, err := organizersvc.GetExistingSetup(organizerID); err == nil && existing != nil {
		if existing.PAN == req.PAN && existing.PANVerified {
			if category != "" && existing.Category == "" {
				existing.Category = category
				config.DB.Save(existing)
			}
			return c.JSON(fiber.Map{
				"status":  "SUCCESS",
				"message": "PAN already verified",
				"data": fiber.Map{
					"status":          "VALID",
					"registered_name": existing.VerifiedName,
				},
			})
		}
	}

	result, err := verification.VerifyPAN(req.PAN, req.Name, organizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error(), "details": result})
	}

	var original models.OrganizerSetup
	err = config.DB.Where("organizer_id = ? AND category = ?", organizerID, category).First(&original).Error
	if err != nil {
		err = config.DB.Where("organizer_id = ?", organizerID).First(&original).Error
		if err == nil && category != "" && original.Category == "" {
			original.Category = category
		}
	}

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			original = models.OrganizerSetup{
				ID:           organizerID, // or a new uuid
				OrganizerID:  organizerID,
				Category:     category,
				PAN:          req.PAN,
				PANName:      req.Name,
				PANVerified:  true,
				VerifiedName: result.Name,
				CreatedAt:    time.Now(),
				UpdatedAt:    time.Now(),
			}
			config.DB.Create(&original)
		} else {
			return c.Status(500).JSON(fiber.Map{"error": "Failed to save verification state. Please try again."})
		}
	} else {
		original.PAN = req.PAN
		original.PANName = req.Name
		original.PANVerified = true
		original.VerifiedName = result.Name
		if category != "" && original.Category == "" {
			original.Category = category
		}
		original.UpdatedAt = time.Now()
		config.DB.Save(&original)
	}

	return c.JSON(fiber.Map{"status": "SUCCESS", "message": "PAN verified successfully", "data": result})
}

func FetchGSTHandler(c *fiber.Ctx) error {
	organizerID, _ := c.Locals("organizerId").(string)
	pan := c.Query("pan")
	category := c.Query("category")
	if pan == "" {
		return c.Status(400).JSON(fiber.Map{"error": "PAN number is required to fetch GST details."})
	}

	if existing, err := organizersvc.GetExistingSetup(organizerID); err == nil && existing != nil {
		if strings.ToUpper(existing.PAN) == strings.ToUpper(pan) && existing.GSTFetched {
			if category != "" && existing.Category == "" {
				existing.Category = category
				config.DB.Save(existing)
			}
			cachedResult := &verification.GSTListResponse{
				Status:    "SUCCESS",
				Message:   "GSTs retrieved from cache",
				PAN:       existing.PAN,
				GSTINList: existing.FetchedGSTs,
			}
			return c.JSON(fiber.Map{"status": "SUCCESS", "data": cachedResult})
		}
	}

	result, err := verification.FetchGST(pan, organizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	var original models.OrganizerSetup
	err = config.DB.Where("organizer_id = ? AND category = ?", organizerID, category).First(&original).Error
	if err != nil {
		err = config.DB.Where("organizer_id = ?", organizerID).First(&original).Error
		if err == nil && category != "" && original.Category == "" {
			original.Category = category
		}
	}

	if err == nil {
		original.GSTFetched = true
		original.FetchedGSTs = result.GSTINList
		original.UpdatedAt = time.Now()
		config.DB.Save(&original)
	}

	return c.JSON(fiber.Map{"status": "SUCCESS", "data": result})
}
