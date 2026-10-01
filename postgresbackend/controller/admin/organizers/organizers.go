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
	"github.com/google/uuid"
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
	vertical := c.Query("vertical", "")
	if status != "" {
		if vertical != "" {
			legacyCol := "event_status"
			if vertical == "play" {
				legacyCol = "play_status"
			} else if vertical == "dining" {
				legacyCol = "dining_status"
			}
			query = query.Where(
				fmt.Sprintf("(%s = ? OR category_status ->> ? = ?)", legacyCol),
				status, vertical, status,
			)
		} else {
			query = query.Where(
				"(event_status = ? OR dining_status = ? OR play_status = ? OR category_status ->> 'events' = ? OR category_status ->> 'event' = ? OR category_status ->> 'play' = ? OR category_status ->> 'dining' = ?)",
				status, status, status, status, status, status, status,
			)
		}
	}

	// Purge unconfigured duplicate organizer records if a configured record with same email exists
	_ = config.DB.Exec("DELETE FROM organizers WHERE (name IS NULL OR name = '' OR name = 'Not Configured') AND email IN (SELECT email FROM organizers WHERE name IS NOT NULL AND name != '' AND name != 'Not Configured')").Error

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	var list []models.Organizer
	err := query.Order("id DESC").Offset((page - 1) * limit).Limit(limit).Find(&list).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Fill in PAN card names for organizers with empty names
	for i := range list {
		if list[i].Name == "" || list[i].Name == "Unnamed Organizer" {
			var setup models.OrganizerSetup
			if err := config.DB.Where("organizer_id = ?", list[i].ID).
				Order("updated_at DESC").
				First(&setup).Error; err == nil {
				if setup.VerifiedName != "" {
					list[i].Name = setup.VerifiedName
				} else if setup.PANName != "" {
					list[i].Name = setup.PANName
				}
			}
		}
	}

	return c.JSON(fiber.Map{
		"data":       list,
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
	err := config.DB.Where("id = ? AND deleted_at IS NULL", organizerID).First(&organizer).Error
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
	err := config.DB.Where("id = ? AND deleted_at IS NULL", id).First(&org).Error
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

		if setups[i].BackupEmail == "" && org.BackupType == "email" {
			setups[i].BackupEmail = org.BackupIdentifier
		}
		if setups[i].BackupPhone == "" && org.BackupType == "phone" {
			setups[i].BackupPhone = org.BackupIdentifier
		}

		if setups[i].AgreementPDFURL != "" {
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
		"organizer":       org,
		"profile":         profile,
		"setups":          setups,
		"category_status": map[string]string{
			"events": org.EventStatus,
			"play":   org.PlayStatus,
			"dining": org.DiningStatus,
		},
		// "kyc_status": org.KYCStatus,  // TODO: Add KYCStatus field to Organizer model if needed
	})
}

func UpdateCategoryStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	var body struct {
		Category string `json:"category"`
		Status   string `json:"status"`
		Reason   string `json:"reason"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
	}

	if err := organizersvc.UpdateCategoryStatusWithReason(id, body.Category, body.Status, body.Reason); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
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

	// Validate primary contact details
	if payload.Organizer.Email == "" && payload.Organizer.Phone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Either Email or Phone number is required"})
	}

	// Uniqueness checks for email and phone
	if payload.Organizer.Email != "" {
		var duplicate models.Organizer
		errDup := config.DB.Where("email = ? AND id != ?", payload.Organizer.Email, id).First(&duplicate).Error
		if errDup == nil {
			return c.Status(400).JSON(fiber.Map{"error": "Email already in use by another organizer"})
		}
	}
	if payload.Organizer.Phone != "" {
		var duplicate models.Organizer
		errDup := config.DB.Where("phone = ? AND id != ?", payload.Organizer.Phone, id).First(&duplicate).Error
		if errDup == nil {
			return c.Status(400).JSON(fiber.Map{"error": "Phone number already in use by another organizer"})
		}
	}

	// Enforce name as the PAN card/verified name
	panName := ""
	for _, s := range payload.Setups {
		if s.VerifiedName != "" {
			panName = s.VerifiedName
		} else if s.PANName != "" {
			panName = s.PANName
		}
	}
	if panName != "" {
		payload.Organizer.Name = panName
		payload.Profile.Name = panName
	}

	// Setup backup details if provided
	if payload.Organizer.Email != "" && payload.Organizer.Phone == "" {
		// primary is email
		for _, s := range payload.Setups {
			if s.BackupPhone != "" {
				payload.Organizer.BackupIdentifier = s.BackupPhone
				payload.Organizer.BackupType = "phone"
			}
		}
	} else if payload.Organizer.Phone != "" && payload.Organizer.Email == "" {
		// primary is phone
		for _, s := range payload.Setups {
			if s.BackupEmail != "" {
				payload.Organizer.BackupIdentifier = s.BackupEmail
				payload.Organizer.BackupType = "email"
			}
		}
	}

	// Update all organizer fields from payload
	payload.Organizer.ID = id
	payload.Organizer.UpdatedAt = time.Now()
	config.DB.Model(&models.Organizer{}).Where("id = ?", id).Updates(&payload.Organizer)

	var existingProfile models.OrganizerProfile
	err := config.DB.Where("organizer_id = ?", id).First(&existingProfile).Error
	if err == nil {
		payload.Profile.ID = existingProfile.ID
		payload.Profile.OrganizerID = id
		payload.Profile.UpdatedAt = time.Now()
		config.DB.Save(&payload.Profile)
	} else {
		payload.Profile.ID = uuid.New().String()
		payload.Profile.OrganizerID = id
		payload.Profile.CreatedAt = time.Now()
		payload.Profile.UpdatedAt = time.Now()
		config.DB.Create(&payload.Profile)
	}

	for _, s := range payload.Setups {
		if s.ID != "" {
			s.UpdatedAt = time.Now()
			config.DB.Model(&models.OrganizerSetup{}).Where("id = ?", s.ID).Updates(&s)
		} else {
			s.ID = uuid.New().String()
			s.OrganizerID = id
			s.CreatedAt = time.Now()
			s.UpdatedAt = time.Now()
			config.DB.Create(&s)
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

	categoryClean := strings.TrimSuffix(strings.ToLower(category), "s")

	var setup models.OrganizerSetup
	err := config.DB.Where("(organizer_id = ? OR id = ?) AND (LOWER(category) = ? OR LOWER(category) = ?)",
		organizerID, organizerID, categoryClean, categoryClean+"s").First(&setup).Error

	if err != nil {
		// Fallback 1: check if setup exists by organizer_id or id without category filter
		var fallbackSetup models.OrganizerSetup
		if errFB := config.DB.Where("organizer_id = ? OR id = ?", organizerID, organizerID).First(&fallbackSetup).Error; errFB == nil {
			setup = fallbackSetup
			setup.Category = category
		} else {
			// Fallback 2: check organizers table to build dynamic electronic acceptance PDF
			var org models.Organizer
			if dbErr := config.DB.Where("id = ?", organizerID).First(&org).Error; dbErr == nil {
				setup = models.OrganizerSetup{
					OrganizerID:    org.ID,
					Category:       category,
					SignatoryEmail: org.Email,
					SignedAt:       org.CreatedAt.Format("2006-01-02 15:04:05"),
					SignedIP:       "127.0.0.1",
					Signature:      "ELECTRONIC_ACCEPTANCE",
				}
			} else {
				return c.Status(404).JSON(fiber.Map{"error": "Agreement setup not found"})
			}
		}
	}

	sig := setup.Signature
	if sig == "" {
		sig = "ELECTRONIC_ACCEPTANCE"
	}
	email := setup.SignatoryEmail
	if email == "" {
		var org models.Organizer
		if config.DB.Where("id = ?", organizerID).First(&org).Error == nil {
			email = org.Email
		}
	}
	signedAt := setup.SignedAt
	if signedAt == "" {
		signedAt = setup.CreatedAt.Format("2006-01-02 15:04:05")
	}

	disposition := "inline"
	if c.Query("download") == "true" {
		disposition = "attachment"
	}

	// 1. Generate clean PDF on-the-fly and stream inline or as attachment
	pdfBytes, err := verifysvc.GenerateAgreementPDF(
		email,
		signedAt,
		setup.SignedIP,
		sig,
	)
	if err == nil && len(pdfBytes) > 0 {
		c.Set("Content-Type", "application/pdf")
		c.Set("Content-Disposition", fmt.Sprintf("%s; filename=agreement_%s_%s.pdf", disposition, organizerID, category))
		return c.Send(pdfBytes)
	}

	// 2. Fallback to Cloudinary URL if available
	assetRef, err := ensureAgreementAsset(&setup)
	if err == nil && assetRef != "" {
		signedURL, err := config.GenerateSignedAgreementURL(assetRef, 5)
		if err == nil {
			return c.Redirect(signedURL, 302)
		}
	}

	return c.Status(404).JSON(fiber.Map{"error": "Agreement PDF could not be loaded"})
}

func ensureAgreementAsset(setup *models.OrganizerSetup) (string, error) {
	if setup == nil {
		return "", fmt.Errorf("agreement setup is nil")
	}

	// Automatically secure legacy public Agreement URLs on-the-fly first.
	secureAgreementInDB(setup)

	if setup.Signature == "" {
		return setup.AgreementPDFURL, nil
	}

	pdfBytes, err := verifysvc.GenerateAgreementPDF(
		setup.SignatoryEmail,
		setup.SignedAt,
		setup.SignedIP,
		setup.Signature,
	)
	if err != nil {
		return "", err
	}

	publicID, err := config.UploadAgreementPDF(pdfBytes, setup.OrganizerID, setup.Category)
	if err != nil {
		return "", err
	}

	if setup.AgreementPDFURL != publicID {
		setup.AgreementPDFURL = publicID
		if dbErr := config.DB.Model(setup).Update("agreement_pdf_url", publicID).Error; dbErr != nil {
			return "", dbErr
		}
	}

	return publicID, nil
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
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Upload to secure authenticated location
	publicID, err := config.UploadAgreementPDF(pdfBytes, organizerID, category)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Update DB with the secure PublicID
	err = config.DB.Model(&setup).Update("agreement_pdf_url", publicID).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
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
	if err := config.DB.Select("pan_card_public_id").Where("id = ? AND deleted_at IS NULL", setup.OrganizerID).First(&org).Error; err == nil {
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
	if setup.AgreementPDFURL == "" || !strings.HasPrefix(setup.AgreementPDFURL, "http") || !strings.Contains(setup.AgreementPDFURL, "agreement_docs/") {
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
	if idx := strings.Index(setup.AgreementPDFURL, "agreement_docs/"); idx != -1 {
		path := setup.AgreementPDFURL[idx:]
		if qIdx := strings.Index(path, "?"); qIdx != -1 {
			path = path[:qIdx]
		}
		oldPublicID = path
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

func ListAgreements(c *fiber.Ctx) error {
	type Result struct {
		ID              string    `json:"id"`
		OrganizerID     string    `json:"organizerId"`
		Category        string    `json:"category"`
		OrgType         string    `json:"orgType"`
		Signature       string    `json:"signature"`
		AgreementPDFURL string    `json:"agreementPdfUrl"`
		SignedAt        string    `json:"signedAt"`
		OrganizerName   string    `json:"orgName"`
		PANName         string    `json:"panName"`
		VerifiedName    string    `json:"verifiedName"`
		UpdatedAt       time.Time `json:"updatedAt"`
	}

	var results []Result
	err := config.DB.Table("organizer_setups").
		Select("organizer_setups.id, organizer_setups.organizer_id, organizer_setups.category, organizer_setups.org_type, organizer_setups.signature, organizer_setups.agreement_pdf_url, organizer_setups.signed_at, organizers.name as organizer_name, organizer_setups.pan_name, organizer_setups.verified_name, organizer_setups.updated_at").
		Joins("left join organizers on organizers.id = organizer_setups.organizer_id").
		Where("organizer_setups.deleted_at IS NULL").
		Scan(&results).Error

	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	type AgreementItem struct {
		ID              string `json:"id"`
		OrganizerID     string `json:"organizerId"`
		OrgName         string `json:"orgName"`
		Version         string `json:"version"`
		Status          string `json:"status"`
		SignedAt        string `json:"signedAt"`
		DocType         string `json:"docType"`
		Category        string `json:"category"`
		Signature       string `json:"signature"`
		AgreementPDFURL string `json:"agreementPdfUrl"`
	}

	items := make([]AgreementItem, 0)
	for _, r := range results {
		status := "Draft Sent"
		signedAtStr := "Pending Signature"
		if r.Signature != "" || r.AgreementPDFURL != "" {
			status = "Signed"
			if r.SignedAt != "" {
				signedAtStr = r.SignedAt
				if idx := strings.Index(signedAtStr, ","); idx != -1 {
					signedAtStr = signedAtStr[:idx]
				}
			} else {
				signedAtStr = r.UpdatedAt.Format("2006-01-02")
			}
		}

		docType := "Vendor Partnership Contract"
		switch r.Category {
		case "play":
			docType = "Standard Turf Agreement"
		case "dining":
			docType = "Restaurant Partnership Contract"
		case "events":
			docType = "Ticketing Service Agreement"
		}

		// Priority: VerifiedName > OrganizerName > PANName > "Unnamed Organizer"
		orgName := r.OrganizerName
		if orgName == "" && r.VerifiedName != "" {
			orgName = r.VerifiedName
		}
		if orgName == "" && r.PANName != "" {
			orgName = r.PANName
		}
		if orgName == "" {
			orgName = "Unnamed Organizer"
		}

		items = append(items, AgreementItem{
			ID:              r.ID,
			OrganizerID:     r.OrganizerID,
			OrgName:         orgName,
			Version:         "v1.0",
			Status:          status,
			SignedAt:        signedAtStr,
			DocType:         docType,
			Category:        r.Category,
			Signature:       r.Signature,
			AgreementPDFURL: r.AgreementPDFURL,
		})
	}

	return c.JSON(items)
}

func CreateOrganizer(c *fiber.Ctx) error {
	var payload struct {
		Organizer models.Organizer        `json:"organizer"`
		Profile   models.OrganizerProfile `json:"profile"`
		Setups    []models.OrganizerSetup `json:"setups"`
	}

	if err := c.BodyParser(&payload); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
	}

	// Validate primary contact details
	if payload.Organizer.Email == "" && payload.Organizer.Phone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Either Email or Phone number is required"})
	}

	// Uniqueness checks for email and phone
	if payload.Organizer.Email != "" {
		var duplicate models.Organizer
		errDup := config.DB.Where("email = ?", payload.Organizer.Email).First(&duplicate).Error
		if errDup == nil {
			return c.Status(400).JSON(fiber.Map{"error": "Email already in use by another organizer"})
		}
	}
	if payload.Organizer.Phone != "" {
		var duplicate models.Organizer
		errDup := config.DB.Where("phone = ?", payload.Organizer.Phone).First(&duplicate).Error
		if errDup == nil {
			return c.Status(400).JSON(fiber.Map{"error": "Phone number already in use by another organizer"})
		}
	}

	// Enforce name as the PAN card/verified name
	panName := ""
	for _, s := range payload.Setups {
		if s.VerifiedName != "" {
			panName = s.VerifiedName
		} else if s.PANName != "" {
			panName = s.PANName
		}
	}
	if panName != "" {
		payload.Organizer.Name = panName
		payload.Profile.Name = panName
	} else if payload.Organizer.Name == "" {
		payload.Organizer.Name = "New Organizer"
		payload.Profile.Name = "New Organizer"
	}

	// Setup backup details if provided
	if payload.Organizer.Email != "" && payload.Organizer.Phone == "" {
		// primary is email
		for _, s := range payload.Setups {
			if s.BackupPhone != "" {
				payload.Organizer.BackupIdentifier = s.BackupPhone
				payload.Organizer.BackupType = "phone"
			}
		}
	} else if payload.Organizer.Phone != "" && payload.Organizer.Email == "" {
		// primary is phone
		for _, s := range payload.Setups {
			if s.BackupEmail != "" {
				payload.Organizer.BackupIdentifier = s.BackupEmail
				payload.Organizer.BackupType = "email"
			}
		}
	}

	var orgID string
	var existingOrg models.Organizer
	if payload.Organizer.Email != "" && config.DB.Where("LOWER(email) = ?", strings.ToLower(payload.Organizer.Email)).First(&existingOrg).Error == nil {
		orgID = existingOrg.ID
		payload.Organizer.ID = orgID
		payload.Organizer.Role = "organizer"
		payload.Organizer.UpdatedAt = time.Now()
		_ = config.DB.Model(&existingOrg).Updates(map[string]interface{}{
			"name":       payload.Organizer.Name,
			"phone":      payload.Organizer.Phone,
			"role":       "organizer",
			"updated_at": time.Now(),
		}).Error
	} else {
		orgID = uuid.New().String()
		payload.Organizer.ID = orgID
		payload.Organizer.Role = "organizer"
		payload.Organizer.CreatedAt = time.Now()
		payload.Organizer.UpdatedAt = time.Now()
		if err := config.DB.Create(&payload.Organizer).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
	}

	// Save Profile
	payload.Profile.ID = uuid.New().String()
	payload.Profile.OrganizerID = orgID
	payload.Profile.CreatedAt = time.Now()
	payload.Profile.UpdatedAt = time.Now()
	if err := config.DB.Create(&payload.Profile).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Save Setups
	for i := range payload.Setups {
		payload.Setups[i].ID = uuid.New().String()
		payload.Setups[i].OrganizerID = orgID
		payload.Setups[i].CreatedAt = time.Now()
		payload.Setups[i].UpdatedAt = time.Now()
		if err := config.DB.Create(&payload.Setups[i]).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
	}

	// Create Verification record
	_ = verifysvc.CreateOrganizerVerification(orgID)

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("organizer")

	return c.JSON(fiber.Map{
		"message":     "organizer created successfully",
		"organizerId": orgID,
	})
}

// GetOrganizerPANDoc securely streams or redirects to signed PAN document
func GetOrganizerPANDoc(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Organizer ID is required"})
	}

	var org models.Organizer
	if err := config.DB.Where("id = ? AND deleted_at IS NULL", organizerID).First(&org).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Organizer not found"})
	}

	panRef := org.PANCardPublicID
	if panRef == "" {
		panRef = org.PANCardURL
	}
	if panRef == "" {
		var setup models.OrganizerSetup
		if config.DB.Where("organizer_id = ? AND pan_card_url != ''", organizerID).First(&setup).Error == nil {
			panRef = setup.PANCardURL
		}
	}

	if panRef == "" {
		return c.Status(404).JSON(fiber.Map{"error": "PAN Card document not uploaded"})
	}

	// Extract public_id if full URL was stored
	if idx := strings.Index(panRef, "pan_docs/"); idx != -1 {
		panRef = panRef[idx:]
		if qIdx := strings.Index(panRef, "?"); qIdx != -1 {
			panRef = panRef[:qIdx]
		}
	}

	signedURL, err := config.GenerateSignedPANURL(panRef, 5)
	if err == nil && signedURL != "" {
		return c.Redirect(signedURL, 302)
	}

	return c.Redirect(panRef, 302)
}
