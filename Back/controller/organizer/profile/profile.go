package profile

import (
	"context"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/cache"
	"time"

	"github.com/gofiber/fiber/v2"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"
)

func CreateProfile(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var profile models.OrganizerProfile
	if err := c.BodyParser(&profile); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	objID, err := primitive.ObjectIDFromHex(organizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizerId"})
	}

	profile.ID = primitive.NewObjectID()
	profile.OrganizerID = objID
	profile.CreatedAt = time.Now()
	profile.UpdatedAt = time.Now()

	_, err = config.GetDB().Collection("organizer_profiles").InsertOne(context.Background(), profile)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	cacheMgr := cache.NewCacheManager()
	cacheMgr.InvalidateEntityType("organizer")
	return c.JSON(profile)
}

func GetProfile(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("organizer", organizerID); ok {
		return c.JSON(cached)
	}

	objID, err := primitive.ObjectIDFromHex(organizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizerId"})
	}

	var profile models.OrganizerProfile
	err = config.GetDB().Collection("organizer_profiles").FindOne(context.Background(), bson.M{"organizerId": objID}).Decode(&profile)
	if err != nil {

		var setup models.OrganizerSetup
		setupErr := config.GetDB().Collection("organizer_setups").FindOne(context.Background(), bson.M{"organizerId": objID}).Decode(&setup)
		if setupErr == nil && setup.PANName != "" {

			defaultProfile := models.OrganizerProfile{
				ID:          primitive.NewObjectID(),
				OrganizerID: objID,
				Name:        setup.PANName,
				Email:       "",
				CreatedAt:   time.Now(),
				UpdatedAt:   time.Now(),
			}
			cm.SetEntity("organizer", organizerID, defaultProfile, cache.TTLMedium)
			return c.JSON(defaultProfile)
		}
		return c.Status(404).JSON(fiber.Map{"error": "profile not found"})
	}
	cm.SetEntity("organizer", organizerID, profile, cache.TTLMedium)
	return c.JSON(profile)
}

func UpdateProfile(c *fiber.Ctx) error {
	// Try to get organizerId from Locals (set by middleware)
	organizerID, ok := c.Locals("organizerId").(string)

	// If not in Locals, try to get from URL parameter
	if !ok || organizerID == "" {
		organizerID = c.Params("id")
		if organizerID == "" {
			return c.Status(400).JSON(fiber.Map{"error": "organizerId required"})
		}
	}

	objID, err := primitive.ObjectIDFromHex(organizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizerId"})
	}

	var body map[string]interface{}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	// Clean up body for $set
	delete(body, "id")
	delete(body, "_id")
	delete(body, "organizerId")
	body["updatedAt"] = time.Now()

	opts := options.Update().SetUpsert(true)
	_, err = config.GetDB().Collection("organizer_profiles").UpdateOne(
		context.Background(),
		bson.M{"organizerId": objID},
		bson.M{"$set": body},
		opts,
	)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	cacheMgr := cache.NewCacheManager()
	cacheMgr.InvalidateEntityType("organizer")
	return c.JSON(fiber.Map{"message": "profile updated"})
}
