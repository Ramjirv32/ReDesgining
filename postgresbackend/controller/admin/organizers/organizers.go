package organizers

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	admin "ticpin-backend/services/admin"
	organizersvc "ticpin-backend/services/organizer"
	verifysvc "ticpin-backend/services/verification"

	cldapi "github.com/cloudinary/cloudinary-go/v2/api"
	cldadmin "github.com/cloudinary/cloudinary-go/v2/api/admin"
	"github.com/gofiber/fiber/v2"
)

func ListOrganizers(c *fiber.Ctx) error {
	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "10"))
	search := c.Query("search", "")

	query := config.DB.Model(&models.Organizer{})
	if search != "" {
		query = query.Where("email ILIKE ?", "%"+search+"%")
	}

	status := c.Query("status", "")
	if status != "" {
		query = query.Where(
			"category_status ->> 'events' = ? OR category_status ->> 'dining' = ? OR category_status ->> 'play' = ?",
			status, status, status,
		)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	var list []models.Organizer
	err := query.Order("id DESC").Offset((page - 1) * limit).Limit(limit).Find(&list).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"organizers": list,
		"total":      total,
		"page":       page,
		"limit":      limit,
		"totalPages": (total + int64(limit) - 1) / int64(limit),
	})
}

func GetOrganizerByID(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Organizer ID is required"})
	}

	var organizer models.Organizer
	err := config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Organizer not found"})
	}

	// Infer PAN card status if missing
	if organizer.PANCardStatus == "" && (organizer.PANCardPublicID != "" || organizer.PANCardURL != "") {
		organizer.PANCardStatus = "uploaded"
	}

	// Automatically secure legacy PAN card on-the-fly
	securePANCardInDB(&organizer)

	// Sign PAN Card URL if it is a raw Cloudinary public ID
	if organizer.PANCardURL != "" && !strings.HasPrefix(organizer.PANCardURL, "http") {
		signedURL, err := config.GenerateSignedPANURL(organizer.PANCardURL, 5)
		if err == nil {
			organizer.PANCardURL = signedURL
		}
	}

	return c.JSON(organizer)
}

func GetOrganizerDetail(c *fiber.Ctx) error {
	id := c.Params("id")

	var org models.Organizer
	err := config.DB.Where("id = ?", id).First(&org).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "not found"})
	}

	// Fetch profile
	var profile models.OrganizerProfile
	config.DB.Where("organizer_id = ?", id).First(&profile)

	// Infer PAN card status if missing
	if org.PANCardStatus == "" && (org.PANCardPublicID != "" || org.PANCardURL != "") {
		org.PANCardStatus = "uploaded"
	}

	// Automatically secure legacy PAN card on-the-fly
	securePANCardInDB(&org)

	// Sign PAN Card URL if it is a raw Cloudinary public ID
	if org.PANCardURL != "" && !strings.HasPrefix(org.PANCardURL, "http") {
		signedURL, err := config.GenerateSignedPANURL(org.PANCardURL, 5)
		if err == nil {
			org.PANCardURL = signedURL
		}
	}

	var setups []models.OrganizerSetup
	config.DB.Where("organizer_id = ?", id).Find(&setups)

	for i := range setups {
		// Automatically secure legacy URLs on-the-fly
		secureSetupPANCardInDB(&setups[i])
		secureAgreementInDB(&setups[i])

		if setups[i].AgreementPDFURL != "" && !strings.HasPrefix(setups[i].AgreementPDFURL, "http") {
			signedURL, err := config.GenerateSignedAgreementURL(setups[i].AgreementPDFURL, 5)
			if err == nil {
				setups[i].AgreementPDFURL = signedURL
			}
		}
		if setups[i].PANCardURL != "" && !strings.HasPrefix(setups[i].PANCardURL, "http") {
			signedURL, err := config.GenerateSignedPANURL(setups[i].PANCardURL, 5)
			if err == nil {
				setups[i].PANCardURL = signedURL
			}
		}
	}

	return c.JSON(fiber.Map{
		"organizer": org,
		"profile":   profile,
		"setups":    setups,
	})
}

func UpdateCategoryStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	var body struct {
		Category string `json:"category"`
		Status   string `json:"status"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
	}

	if err := organizersvc.UpdateCategoryStatus(id, body.Category, body.Status); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("organizer")
	fmt.Printf("[Cache] Invalidated all organizer caches after status update\n")

	return c.JSON(fiber.Map{"message": "status updated for " + body.Category})
}

func DeleteOrganizer(c *fiber.Ctx) error {
	id := c.Params("id")

	// SECURITY: Use cascade delete to prevent orphaned records
	cascadeErr := admin.CascadeDeleteOrganizer(id)
	if cascadeErr != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to delete organizer", "details": cascadeErr.Error()})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("organizer")
	fmt.Printf("[Cache] Invalidated all organizer caches after delete\n")

	return c.JSON(fiber.Map{"message": "organizer and all related data deleted securely"})
}

func UpdateOrganizer(c *fiber.Ctx) error {
	id := c.Params("id")

	var payload struct {
		Organizer models.Organizer        `json:"organizer"`
		Profile   models.OrganizerProfile `json:"profile"`
		Setups    []models.OrganizerSetup `json:"setups"`
	}

	if err := c.BodyParser(&payload); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
	}

	config.DB.Model(&models.Organizer{}).Where("id = ?", id).Updates(map[string]interface{}{
		"email": payload.Organizer.Email,
		"name":  payload.Organizer.Name,
	})

	var existingProfile models.OrganizerProfile
	err := config.DB.Where("organizer_id = ?", id).First(&existingProfile).Error
	if err == nil {
		payload.Profile.ID = existingProfile.ID
		payload.Profile.OrganizerID = id
		config.DB.Save(&payload.Profile)
	} else {
		payload.Profile.OrganizerID = id
		config.DB.Create(&payload.Profile)
	}

	for _, s := range payload.Setups {
		if s.ID != "" {
			config.DB.Model(&models.OrganizerSetup{}).Where("id = ?", s.ID).Updates(&s)
		}
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("organizer")
	fmt.Printf("[Cache] Invalidated all organizer caches after update\n")

	return c.JSON(fiber.Map{"message": "organizer updated successfully"})
}

func GetOrganizerAgreementPDF(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	category := c.Params("category")

	var setup models.OrganizerSetup
	err := config.DB.Where("organizer_id = ? AND category = ?", organizerID, category).First(&setup).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Agreement setup not found"})
	}

	if setup.Signature == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Agreement has not been signed by the organizer yet"})
	}

	// Automatically secure legacy Agreement PDF on-the-fly
	secureAgreementInDB(&setup)

	// If a Cloudinary URL or Public ID is already stored
	if setup.AgreementPDFURL != "" {
		// Check if it is a full legacy URL (in case securing failed)
		if strings.HasPrefix(setup.AgreementPDFURL, "http") && strings.Contains(setup.AgreementPDFURL, "/upload/") {
			return c.Redirect(setup.AgreementPDFURL, 302)
		}
		// Otherwise, it is a secure authenticated Public ID. Generate a signed URL.
		signedURL, err := config.GenerateSignedAgreementURL(setup.AgreementPDFURL, 5)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Failed to generate signed URL: " + err.Error()})
		}
		return c.Redirect(signedURL, 302)
	}

	// Fallback: generate PDF on-the-fly from stored signature data
	pdfBytes, err := verifysvc.GenerateAgreementPDF(
		setup.SignatoryEmail,
		setup.SignedAt,
		setup.SignedIP,
		setup.Signature,
	)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to generate agreement PDF: " + err.Error()})
	}

	// Asynchronously upload so it's cached next time
	go func() {
		pdfURL, uploadErr := config.UploadAgreementPDF(pdfBytes, organizerID, category)
		if uploadErr != nil {
			fmt.Printf("[Agreement PDF] Cloudinary upload failed for organizer %s: %v\n", organizerID, uploadErr)
			return
		}
		if dbErr := config.DB.Model(&models.OrganizerSetup{}).
			Where("organizer_id = ? AND category = ?", organizerID, category).
			Update("agreement_pdf_url", pdfURL).Error; dbErr != nil {
			fmt.Printf("[Agreement PDF] DB update failed for organizer %s: %v\n", organizerID, dbErr)
		}
	}()

	c.Set("Content-Type", "application/pdf")
	c.Set("Content-Disposition", fmt.Sprintf("inline; filename=agreement_%s_%s.pdf", organizerID, category))
	return c.Send(pdfBytes)
}

// SecureLegacyAgreementPDF migrates a legacy public agreement PDF to authenticated storage
func SecureLegacyAgreementPDF(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	category := c.Params("category")

	role := c.Locals("role").(string)
	if role != "admin" {
		return c.Status(403).JSON(fiber.Map{"error": "Access denied. Admin only."})
	}

	var setup models.OrganizerSetup
	err := config.DB.Where("organizer_id = ? AND category = ?", organizerID, category).First(&setup).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Agreement setup not found"})
	}

	if setup.AgreementPDFURL == "" {
		return c.Status(400).JSON(fiber.Map{"error": "No agreement PDF to secure"})
	}

	// If it's already secured (not a full public URL), do nothing
	if !strings.HasPrefix(setup.AgreementPDFURL, "http") {
		return c.JSON(fiber.Map{
			"message":   "Agreement is already secured",
			"public_id": setup.AgreementPDFURL,
		})
	}

	// Otherwise, it is a legacy public URL. We can secure it.
	if setup.Signature == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Agreement signature data missing, cannot secure"})
	}

	pdfBytes, err := verifysvc.GenerateAgreementPDF(
		setup.SignatoryEmail,
		setup.SignedAt,
		setup.SignedIP,
		setup.Signature,
	)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to generate agreement PDF: " + err.Error()})
	}

	// Upload to secure authenticated location
	publicID, err := config.UploadAgreementPDF(pdfBytes, organizerID, category)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to upload secure agreement: " + err.Error()})
	}

	// Update DB with the secure PublicID
	err = config.DB.Model(&setup).Update("agreement_pdf_url", publicID).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to update database record: " + err.Error()})
	}
	return c.JSON(fiber.Map{
		"message":   "Agreement PDF secured successfully",
		"public_id": publicID,
	})
}

// Automatically secure legacy public PAN card URLs on the fly
func securePANCardInDB(org *models.Organizer) {
	if org.PANCardURL == "" || !strings.HasPrefix(org.PANCardURL, "http") || !strings.Contains(org.PANCardURL, "/upload/") {
		return
	}

	result, err := config.UploadPANCard(org.PANCardURL, org.ID)
	if err != nil {
		fmt.Printf("[Auto-Secure PAN] upload failed for organizer %s: %v\n", org.ID, err)
		return
	}

	oldPublicID := ""
	urlParts := strings.Split(org.PANCardURL, "/upload/")
	if len(urlParts) > 1 {
		path := urlParts[1]
		if strings.HasPrefix(path, "v") {
			if firstSlash := strings.Index(path, "/"); firstSlash != -1 {
				path = path[firstSlash+1:]
			}
		}
		if lastDot := strings.LastIndex(path, "."); lastDot != -1 {
			oldPublicID = path[:lastDot]
		} else {
			oldPublicID = path
		}
	}

	if oldPublicID != "" {
		_ = config.DeletePANCard(oldPublicID)
	}

	updateTime := time.Now()
	org.PANCardPublicID = result.PublicID
	org.PANCardStatus = "uploaded"
	org.PANCardURL = result.PublicID

	config.DB.Model(org).Updates(map[string]interface{}{
		"pan_card_public_id":   result.PublicID,
		"pan_card_uploaded_at": &updateTime,
		"pan_card_status":      "uploaded",
		"pan_card_url":         result.PublicID,
		"updated_at":           updateTime,
	})

	config.DB.Model(&models.OrganizerSetup{}).Where("organizer_id = ?", org.ID).Update("pan_card_url", result.PublicID)
}

// Automatically secure legacy setup PAN card URLs on the fly
func secureSetupPANCardInDB(setup *models.OrganizerSetup) {
	if setup.PANCardURL == "" || !strings.HasPrefix(setup.PANCardURL, "http") || !strings.Contains(setup.PANCardURL, "/upload/") {
		return
	}

	// Try checking if parent organizer already has a secured public ID
	var org models.Organizer
	if err := config.DB.Select("pan_card_public_id").Where("id = ?", setup.OrganizerID).First(&org).Error; err == nil {
		if org.PANCardPublicID != "" {
			setup.PANCardURL = org.PANCardPublicID
			config.DB.Model(setup).Update("pan_card_url", org.PANCardPublicID)
			return
		}
	}

	result, err := config.UploadPANCard(setup.PANCardURL, setup.OrganizerID)
	if err != nil {
		fmt.Printf("[Auto-Secure Setup PAN] upload failed: %v\n", err)
		return
	}

	oldPublicID := ""
	urlParts := strings.Split(setup.PANCardURL, "/upload/")
	if len(urlParts) > 1 {
		path := urlParts[1]
		if strings.HasPrefix(path, "v") {
			if firstSlash := strings.Index(path, "/"); firstSlash != -1 {
				path = path[firstSlash+1:]
			}
		}
		if lastDot := strings.LastIndex(path, "."); lastDot != -1 {
			oldPublicID = path[:lastDot]
		} else {
			oldPublicID = path
		}
	}

	if oldPublicID != "" {
		_ = config.DeletePANCard(oldPublicID)
	}

	updateTime := time.Now()
	setup.PANCardURL = result.PublicID
	config.DB.Model(setup).Update("pan_card_url", result.PublicID)

	config.DB.Model(&models.Organizer{}).Where("id = ?", setup.OrganizerID).Updates(map[string]interface{}{
		"pan_card_public_id":   result.PublicID,
		"pan_card_uploaded_at": &updateTime,
		"pan_card_status":      "uploaded",
		"pan_card_url":         result.PublicID,
		"updated_at":           updateTime,
	})
}

// Automatically secure legacy public agreement PDF URLs on the fly
func secureAgreementInDB(setup *models.OrganizerSetup) {
	if setup.AgreementPDFURL == "" || !strings.HasPrefix(setup.AgreementPDFURL, "http") || !strings.Contains(setup.AgreementPDFURL, "/upload/") {
		return
	}

	var pdfBytes []byte
	var err error
	if setup.Signature != "" {
		pdfBytes, err = verifysvc.GenerateAgreementPDF(
			setup.SignatoryEmail,
			setup.SignedAt,
			setup.SignedIP,
			setup.Signature,
		)
	}

	if err != nil || len(pdfBytes) == 0 {
		resp, getErr := http.Get(setup.AgreementPDFURL)
		if getErr == nil && resp.StatusCode == 200 {
			defer resp.Body.Close()
			buf := new(bytes.Buffer)
			_, _ = buf.ReadFrom(resp.Body)
			pdfBytes = buf.Bytes()
		}
	}

	if len(pdfBytes) == 0 {
		fmt.Printf("[Auto-Secure Agreement] failed to get PDF content for organizer %s\n", setup.OrganizerID)
		return
	}

	publicID, err := config.UploadAgreementPDF(pdfBytes, setup.OrganizerID, setup.Category)
	if err != nil {
		fmt.Printf("[Auto-Secure Agreement] upload failed: %v\n", err)
		return
	}

	oldPublicID := ""
	urlParts := strings.Split(setup.AgreementPDFURL, "/upload/")
	if len(urlParts) > 1 {
		path := urlParts[1]
		if strings.HasPrefix(path, "v") {
			if firstSlash := strings.Index(path, "/"); firstSlash != -1 {
				path = path[firstSlash+1:]
			}
		}
		if lastDot := strings.LastIndex(path, "."); lastDot != -1 {
			oldPublicID = path[:lastDot]
		} else {
			oldPublicID = path
		}
	}

	if oldPublicID != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		invalidate := true
		_, _ = config.GetCloudinary().Admin.DeleteAssets(ctx, cldadmin.DeleteAssetsParams{
			PublicIDs:  []string{oldPublicID},
			AssetType:  cldapi.AssetType("raw"),
			Invalidate: &invalidate,
		})
		cancel()
	}

	setup.AgreementPDFURL = publicID
	config.DB.Model(setup).Update("agreement_pdf_url", publicID)
}


