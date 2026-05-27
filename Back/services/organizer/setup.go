package organizer

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo/options"
)

func GetExistingSetup(organizerID string) (*models.OrganizerSetup, error) {
	objID, err := primitive.ObjectIDFromHex(organizerID)
	if err != nil {
		return nil, err
	}
	collection := config.GetDB().Collection("organizer_setups")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var setup models.OrganizerSetup
	if err := collection.FindOne(ctx, bson.M{"organizerId": objID}).Decode(&setup); err != nil {
		return nil, err
	}
	return &setup, nil
}

func CheckPANDuplicate(pan, organizerID string) error {
	if pan == "" {
		return nil
	}
	objID, _ := primitive.ObjectIDFromHex(organizerID)
	collection := config.GetDB().Collection("organizer_setups")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var existing models.OrganizerSetup
	err := collection.FindOne(ctx, bson.M{
		"pan":         pan,
		"organizerId": bson.M{"$ne": objID},
	}).Decode(&existing)
	if err == nil {
		return errors.New("pan_already_used")
	}
	return nil
}

func SaveSetup(setup *models.OrganizerSetup) error {
	// Trim spaces and normalize
	setup.BankAccountNo = strings.TrimSpace(setup.BankAccountNo)
	setup.BankIfsc = strings.ToUpper(strings.TrimSpace(setup.BankIfsc))
	setup.BankName = strings.TrimSpace(setup.BankName)
	setup.AccountHolder = strings.TrimSpace(setup.AccountHolder)

	// Validate Account Holder Name
	if matched, _ := regexp.MatchString(`^[A-Za-z .&()-]{3,100}$`, setup.AccountHolder); !matched {
		return errors.New("invalid account holder name: must be 3-100 characters (letters, spaces, dots, &, -, or ())")
	}

	// Validate Bank Account Number
	if matched, _ := regexp.MatchString(`^[0-9]{9,18}$`, setup.BankAccountNo); !matched {
		return errors.New("invalid bank account number: must be 9-18 digits (numbers only)")
	}

	// Validate IFSC Code
	if matched, _ := regexp.MatchString(`^[A-Z]{4}0[A-Z0-9]{6}$`, setup.BankIfsc); !matched {
		return errors.New("invalid IFSC code format (e.g. HDFC0001234)")
	}

	// Validate Bank Name
	if matched, _ := regexp.MatchString(`^[A-Za-z .&()-]{3,80}$`, setup.BankName); !matched {
		return errors.New("invalid bank name: must be 3-80 characters (letters, spaces, dots, &, -, or ())")
	}

	collection := config.GetDB().Collection("organizer_setups")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var existingAny models.OrganizerSetup
	err := collection.FindOne(ctx, bson.M{"organizerId": setup.OrganizerID}).Decode(&existingAny)
	if err == nil {
		if existingAny.PAN != "" && setup.PAN != "" && existingAny.PAN != setup.PAN {
			return errors.New("pan_mismatch")
		}
	}

	if err := CheckPANDuplicate(setup.PAN, setup.OrganizerID.Hex()); err != nil {
		return err
	}

	setup.UpdatedAt = time.Now()

	filter := bson.M{"organizerId": setup.OrganizerID, "category": setup.Category}
	setFields := bson.M{
		"organizerId":   setup.OrganizerID,
		"category":      setup.Category,
		"orgType":       setup.OrgType,
		"phone":         setup.Phone,
		"bankAccountNo": setup.BankAccountNo,
		"bankIfsc":      setup.BankIfsc,
		"bankName":      setup.BankName,
		"accountHolder": setup.AccountHolder,
		"gstNumber":     setup.GSTNumber,
		"pan":           setup.PAN,
		"panName":       setup.PANName,
		"panCardUrl":    setup.PANCardURL,
		"backupEmail":   setup.BackupEmail,
		"backupPhone":   setup.BackupPhone,
		"panVerified":   setup.PANVerified,
		"verifiedName":  setup.VerifiedName,
		"gstList":       setup.GSTList,
		"updatedAt":     setup.UpdatedAt,
	}
	update := bson.M{
		"$set":         setFields,
		"$setOnInsert": bson.M{"_id": primitive.NewObjectID(), "createdAt": time.Now()},
	}
	opts := &options.UpdateOptions{}
	upsert := true
	opts.Upsert = &upsert
	if _, err := collection.UpdateOne(ctx, filter, update, opts); err != nil {
		return err
	}
	return UpdateCategoryStatus(setup.OrganizerID.Hex(), setup.Category, "pending")
}
