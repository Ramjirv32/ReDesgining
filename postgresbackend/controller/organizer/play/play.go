package play

import (
	"fmt"
	"strings"
	"ticpin-backend/config"
	orgauth "ticpin-backend/controller/organizer/auth"
	"ticpin-backend/models"
	organizersvc "ticpin-backend/services/organizer"
	verifysvc "ticpin-backend/services/verification"

	"github.com/gofiber/fiber/v2"
)

func PlayLogin(c *fiber.Ctx) error {
	return orgauth.Login(c)
}

func PlaySignin(c *fiber.Ctx) error {
	return orgauth.Login(c)
}

func VerifyOTP(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
		OTP   string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	org, err := organizersvc.VerifyOTP(req.Email, req.OTP, "play")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	isAdmin := organizersvc.IsAdmin(*org)
	role := "organizer"
	if isAdmin {
		role = "admin"
	}

	identifier := org.Email
	if identifier == "" {
		identifier = org.Phone
	}

	if err := config.SetAuthCookies(c, org.ID, identifier, role, "play", isAdmin, org.CategoryStatus); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	return c.JSON(fiber.Map{
		"id":             org.ID,
		"email":          identifier,
		"categoryStatus": org.CategoryStatus,
		"isAdmin":        isAdmin,
	})
}

func GetOrganizer(c *fiber.Ctx) error {
	org, err := organizersvc.GetByID(c.Params("id"))
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "organizer not found"})
	}
	return c.JSON(org)
}

func PlaySetup(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var payload struct {
		OrgType        string   `json:"orgType"`
		Phone          string   `json:"phone"`
		BankAccountNo  string   `json:"bankAccountNo"`
		BankIfsc       string   `json:"bankIfsc"`
		BankName       string   `json:"bankName"`
		AccountHolder  string   `json:"accountHolder"`
		GSTNumber      string   `json:"gstNumber"`
		GSTList        []string `json:"gstList"`
		PAN            string   `json:"pan"`
		PANName        string   `json:"panName"`
		PANCardURL     string   `json:"panCardUrl"`
		BackupEmail    string   `json:"backupEmail"`
		BackupPhone    string   `json:"backupPhone"`
		NoGST          bool     `json:"noGst"`
		BackupVerified bool     `json:"backupVerified"`
		Signature      string   `json:"signature"`
		SignatoryEmail string   `json:"signatoryEmail"`
		SignedAt       string   `json:"signedAt"`
		SignedIP       string   `json:"signedIP"`
	}
	if err := c.BodyParser(&payload); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	setup := &models.OrganizerSetup{
		OrganizerID:    authOrgID,
		Category:       "play",
		OrgType:        payload.OrgType,
		Phone:          payload.Phone,
		BankAccountNo:  payload.BankAccountNo,
		BankIfsc:       payload.BankIfsc,
		BankName:       payload.BankName,
		AccountHolder:  payload.AccountHolder,
		GSTNumber:      payload.GSTNumber,
		PAN:            payload.PAN,
		PANName:        payload.PANName,
		PANCardURL:     payload.PANCardURL,
		BackupEmail:    payload.BackupEmail,
		BackupPhone:    payload.BackupPhone,
		GSTList:        payload.GSTList,
		NoGST:          payload.NoGST,
		BackupVerified: payload.BackupVerified,
		Signature:      payload.Signature,
		SignatoryEmail: payload.SignatoryEmail,
		SignedAt:       payload.SignedAt,
		SignedIP:       payload.SignedIP,
	}
	if err := organizersvc.CheckPANDuplicate(payload.PAN, authOrgID); err != nil {
		if err.Error() == "pan_already_used" {
			return c.Status(400).JSON(fiber.Map{"error": "pan_already_used"})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	if err := organizersvc.SaveSetup(setup); err != nil {
		if err.Error() == "pan_mismatch" || strings.Contains(err.Error(), "invalid") || err.Error() == "pan_already_used" {
			return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Generate signed agreement PDF and upload to Cloudinary (non-blocking, only if signature is provided)
	if payload.Signature != "" {
		go func() {
			pdfBytes, err := verifysvc.GenerateAgreementPDF(
				payload.SignatoryEmail,
				payload.SignedAt,
				payload.SignedIP,
				payload.Signature,
			)
			if err != nil {
				fmt.Printf("[Agreement PDF] generation failed for organizer %s: %v\n", authOrgID, err)
				return
			}
			pdfURL, err := config.UploadAgreementPDF(pdfBytes, authOrgID, "play")
			if err != nil {
				fmt.Printf("[Agreement PDF] Cloudinary upload failed for organizer %s: %v\n", authOrgID, err)
				return
			}
			if dbErr := config.DB.Model(&models.OrganizerSetup{}).
				Where("organizer_id = ? AND category = ?", authOrgID, "play").
				Update("agreement_pdf_url", pdfURL).Error; dbErr != nil {
				fmt.Printf("[Agreement PDF] DB update failed for organizer %s: %v\n", authOrgID, dbErr)
				return
			}
			fmt.Printf("[Agreement PDF] Stored for organizer %s (play): %s\n", authOrgID, pdfURL)
		}()
	}

	status := "draft"
	if payload.Signature != "" {
		status = "pending"
	}

	return c.JSON(fiber.Map{"message": "setup saved", "status": status})
}

func ResendOTP(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil || req.Email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email required"})
	}
	if err := organizersvc.SendOTP(req.Email, "play"); err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			seconds := strings.TrimPrefix(err.Error(), "cooldown:")
			return c.Status(429).JSON(fiber.Map{"error": fmt.Sprintf("Please wait %s seconds before resending OTP", seconds)})
		}
		fmt.Printf("OTP Resend Error for %s: %v\n", req.Email, err)
		return c.Status(500).JSON(fiber.Map{"error": "failed to send otp"})
	}
	return c.JSON(fiber.Map{"message": "otp sent"})
}

func SubmitVerification(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	var v models.PlayVerification
	if err := c.BodyParser(&v); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	v.OrganizerID = authOrgID
	if err := verifysvc.SubmitPlayVerification(&v); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.Status(201).JSON(fiber.Map{"message": "verification submitted"})
}

func GoogleAuth(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if req.Email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email required"})
	}

	org, err := organizersvc.GoogleAuth(req.Email)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	isAdmin := organizersvc.IsAdmin(*org)
	role := "organizer"
	if isAdmin {
		role = "admin"
	}
	if err := config.SetAuthCookies(c, org.ID, org.Email, role, "play", isAdmin, org.CategoryStatus); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	return c.JSON(fiber.Map{
		"id":             org.ID,
		"email":          org.Email,
		"categoryStatus": org.CategoryStatus,
		"isAdmin":        isAdmin,
	})
}
