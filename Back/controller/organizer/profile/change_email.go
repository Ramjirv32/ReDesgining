package profile

import (
	"context"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

// RequestEmailChange sends an OTP to the CURRENT email to authorize change
func RequestEmailChange(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	objID, err := primitive.ObjectIDFromHex(organizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizerId"})
	}

	// Fetch current organizer to get current email
	var organizer models.Organizer
	err = config.GetDB().Collection("organizers").FindOne(context.Background(), bson.M{"_id": objID}).Decode(&organizer)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "organizer not found"})
	}

	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)

	// Store OTP in verifications collection
	// Using a simple Delete/Insert flow for compatibility
	config.GetDB().Collection("email_change_verifications").DeleteMany(context.Background(), bson.M{"organizerId": objID})
	_, err = config.GetDB().Collection("email_change_verifications").InsertOne(context.Background(), bson.M{
		"organizerId": objID,
		"otp":         otp,
		"expiry":      expiry,
		"createdAt":   time.Now(),
	})

	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to store OTP"})
	}

	// Send OTP to OLD email
	err = config.SendUnifiedOTP(organizer.Email, otp, "admin")
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to send email"})
	}

	return c.JSON(fiber.Map{"message": "OTP sent to your current email"})
}

// VerifyEmailChange validates OTP and performs cascading updates
func VerifyEmailChange(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	objID, err := primitive.ObjectIDFromHex(organizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizerId"})
	}

	var req struct {
		NewEmail string `json:"newEmail"`
		OTP      string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}
	req.NewEmail = strings.TrimSpace(strings.ToLower(req.NewEmail))
	if req.NewEmail == "" {
		return c.Status(400).JSON(fiber.Map{"error": "newEmail is required"})
	}

	// Verify OTP
	var verification struct {
		OTP    string    `bson:"otp"`
		Expiry time.Time `bson:"expiry"`
	}
	err = config.GetDB().Collection("email_change_verifications").FindOne(context.Background(), bson.M{"organizerId": objID}).Decode(&verification)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "no OTP requested"})
	}

	if verification.OTP != req.OTP {
		return c.Status(400).JSON(fiber.Map{"error": "invalid OTP"})
	}

	if time.Now().After(verification.Expiry) {
		return c.Status(400).JSON(fiber.Map{"error": "OTP expired"})
	}

	// Start Cascading Updates
	ctx := context.Background()
	db := config.GetDB()

	// 1. Fetch old email first for cascading updates in other collections
	var oldOrg models.Organizer
	db.Collection("organizers").FindOne(ctx, bson.M{"_id": objID}).Decode(&oldOrg)
	oldEmail := oldOrg.Email
	if strings.TrimSpace(strings.ToLower(oldEmail)) == req.NewEmail {
		return c.Status(400).JSON(fiber.Map{"error": "new email must be different"})
	}

	// 1.1 Ensure email is unique across organizers (excluding self)
	dupErr := db.Collection("organizers").FindOne(ctx, bson.M{
		"email": req.NewEmail,
		"_id":   bson.M{"$ne": objID},
	}).Err()
	if dupErr == nil {
		return c.Status(400).JSON(fiber.Map{"error": "email already in use"})
	}

	// 2. Update Organizers collection
	_, err = db.Collection("organizers").UpdateOne(ctx, bson.M{"_id": objID}, bson.M{"$set": bson.M{"email": req.NewEmail, "updatedAt": time.Now()}})
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update primary email"})
	}

	// 3. Update Organizer Profiles
	db.Collection("organizer_profiles").UpdateOne(ctx, bson.M{"organizerId": objID}, bson.M{"$set": bson.M{"email": req.NewEmail, "updatedAt": time.Now()}})

	// 4. Update Organizer Setups (Backup Email if it was the same)
	db.Collection("organizer_setups").UpdateMany(ctx, bson.M{"organizerId": objID, "backupEmail": oldEmail}, bson.M{"$set": bson.M{"backupEmail": req.NewEmail}})

	// 5. Update Events (Sales Notifications and Points of Contact)
	db.Collection("events").UpdateMany(ctx, 
		bson.M{"organizer_id": objID, "sales_notifications.email": oldEmail}, 
		bson.M{"$set": bson.M{"sales_notifications.$.email": req.NewEmail}})
	
	db.Collection("events").UpdateMany(ctx, 
		bson.M{"organizer_id": objID, "points_of_contact.email": oldEmail}, 
		bson.M{"$set": bson.M{"points_of_contact.$.email": req.NewEmail}})

	// 6. Update Plays
	db.Collection("plays").UpdateMany(ctx, 
		bson.M{"organizer_id": objID, "sales_notifications.email": oldEmail}, 
		bson.M{"$set": bson.M{"sales_notifications.$.email": req.NewEmail}})
	
	db.Collection("plays").UpdateMany(ctx, 
		bson.M{"organizer_id": objID, "points_of_contact.email": oldEmail}, 
		bson.M{"$set": bson.M{"points_of_contact.$.email": req.NewEmail}})

	// 7. Cleanup verification
	db.Collection("email_change_verifications").DeleteOne(ctx, bson.M{"organizerId": objID})

	return c.JSON(fiber.Map{"message": "email updated successfully across all records"})
}
