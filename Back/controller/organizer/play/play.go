package play

import (
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	organizersvc "ticpin-backend/services/organizer"
	verifysvc "ticpin-backend/services/verification"

	"github.com/gofiber/fiber/v2"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

func PlayLogin(c *fiber.Ctx) error {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	if req.Email == "" || req.Password == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email and password required"})
	}

	org, err := organizersvc.Login(req.Email, req.Password)
	if err != nil {
		if err.Error() == "user_not_found" {
			return c.Status(404).JSON(fiber.Map{"error": "user_not_found"})
		}
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	if err := organizersvc.SendOTP(req.Email, "play"); err != nil {
		fmt.Printf("OTP Login Error for %s: %v\n", req.Email, err)
		return c.Status(500).JSON(fiber.Map{"error": fmt.Sprintf("failed to send otp: %v", err)})
	}
	return c.JSON(fiber.Map{"message": "otp sent", "organizerId": org.ID})
}

func PlaySignin(c *fiber.Ctx) error {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	if req.Email == "" || req.Password == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email and password required"})
	}

	org, err := organizersvc.Create(req.Email, req.Password)
	if err != nil {
		if err.Error() == "email_exists" {
			return c.Status(400).JSON(fiber.Map{"error": "email_exists"})
		}
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	if err := organizersvc.SendOTP(req.Email, "play"); err != nil {
		fmt.Printf("OTP Signin Error for %s: %v\n", req.Email, err)
		return c.Status(500).JSON(fiber.Map{"error": fmt.Sprintf("failed to send otp: %v", err)})
	}
	return c.Status(201).JSON(fiber.Map{"message": "account created, otp sent", "organizerId": org.ID})
}

func VerifyOTP(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
		OTP   string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	org, err := organizersvc.VerifyOTP(req.Email, req.OTP)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	isAdmin := organizersvc.IsAdmin(*org)
	role := "organizer"
	if isAdmin {
		role = "admin"
	}
	if err := config.SetAuthCookies(c, org.ID.Hex(), org.Email, role, "play", isAdmin, org.CategoryStatus); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}
	return c.JSON(fiber.Map{
		"id":             org.ID,
		"email":          org.Email,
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
	orgID, err := primitive.ObjectIDFromHex(authOrgID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizerId"})
	}

	var payload struct {
		OrgType       string `json:"orgType"`
		Phone         string `json:"phone"`
		BankAccountNo string `json:"bankAccountNo"`
		BankIfsc      string `json:"bankIfsc"`
		BankName      string `json:"bankName"`
		AccountHolder string `json:"accountHolder"`
		GSTNumber     string   `json:"gstNumber"`
		GSTList       []string `json:"gstList"`
		PAN           string   `json:"pan"`
		PANName       string   `json:"panName"`
		PANCardURL    string   `json:"panCardUrl"`
		BackupEmail   string   `json:"backupEmail"`
		BackupPhone   string   `json:"backupPhone"`
	}
	if err := c.BodyParser(&payload); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	setup := &models.OrganizerSetup{
		OrganizerID:   orgID,
		Category:      "play",
		OrgType:       payload.OrgType,
		Phone:         payload.Phone,
		BankAccountNo: payload.BankAccountNo,
		BankIfsc:      payload.BankIfsc,
		BankName:      payload.BankName,
		AccountHolder: payload.AccountHolder,
		GSTNumber:     payload.GSTNumber,
		PAN:           payload.PAN,
		PANName:       payload.PANName,
		PANCardURL:    payload.PANCardURL,
		BackupEmail:   payload.BackupEmail,
		BackupPhone:   payload.BackupPhone,
		GSTList:       payload.GSTList,
	}
	if err := organizersvc.CheckPANDuplicate(payload.PAN, authOrgID); err != nil {
		if err.Error() == "pan_already_used" {
			return c.Status(400).JSON(fiber.Map{"error": "pan_already_used"})
		}
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	if err := organizersvc.SaveSetup(setup); err != nil {
		if err.Error() == "pan_mismatch" || strings.Contains(err.Error(), "invalid") || err.Error() == "pan_already_used" {
			return c.Status(400).JSON(fiber.Map{"error": err.Error()})
		}
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "setup saved", "status": "pending"})
}

func ResendOTP(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil || req.Email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email required"})
	}
	if err := organizersvc.SendOTP(req.Email, "play"); err != nil {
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
	orgObjID, err := primitive.ObjectIDFromHex(authOrgID)
	if err != nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "invalid organizer token"})
	}
	var v models.PlayVerification
	if err := c.BodyParser(&v); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	v.OrganizerID = orgObjID
	if err := verifysvc.SubmitPlayVerification(&v); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.Status(201).JSON(fiber.Map{"message": "verification submitted"})
}
func GoogleAuth(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	if req.Email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email required"})
	}

	org, err := organizersvc.GoogleAuth(req.Email)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	isAdmin := organizersvc.IsAdmin(*org)
	role := "organizer"
	if isAdmin {
		role = "admin"
	}
	if err := config.SetAuthCookies(c, org.ID.Hex(), org.Email, role, "play", isAdmin, org.CategoryStatus); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	return c.JSON(fiber.Map{
		"id":             org.ID,
		"email":          org.Email,
		"categoryStatus": org.CategoryStatus,
		"isAdmin":        isAdmin,
	})
}
