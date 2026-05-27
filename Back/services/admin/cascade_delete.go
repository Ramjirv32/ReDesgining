package admin

import (
	"context"
	"fmt"
	"ticpin-backend/config"
	"time"

	"github.com/rs/zerolog/log"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

// CascadeDeleteOrganizer safely deletes an organizer and all related records
func CascadeDeleteOrganizer(orgID primitive.ObjectID) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	// Start a session for transactional consistency
	session, err := config.MongoClient.StartSession()
	if err != nil {
		return fmt.Errorf("failed to start session: %v", err)
	}
	defer session.EndSession(ctx)

	// Execute within transaction
	_, err = session.WithTransaction(ctx, func(sessCtx mongo.SessionContext) (interface{}, error) {
		db := config.GetDB()

		// Get organizer details before deletion (for audit trail)
		orgColl := db.Collection("organizers")
		var organizer bson.M
		if err := orgColl.FindOne(sessCtx, bson.M{"_id": orgID}).Decode(&organizer); err != nil {
			if err != mongo.ErrNoDocuments {
				return nil, err
			}
		}

		deletionLog := map[string]interface{}{
			"organizer_id":      orgID.Hex(),
			"organizer_name":    organizer["name"],
			"deletion_timestamp": time.Now(),
		}

		// 1. Get all events created by this organizer
		eventColl := db.Collection("events")
		eventCursor, err := eventColl.Find(sessCtx, bson.M{"organizerId": orgID})
		if err != nil {
			return nil, fmt.Errorf("failed to find events: %v", err)
		}
		defer eventCursor.Close(sessCtx)

		var eventIDs []primitive.ObjectID
		if err = eventCursor.All(sessCtx, &eventIDs); err != nil {
			return nil, err
		}

		// For each event, delete associated bookings
		if len(eventIDs) > 0 {
			eventBookingColl := db.Collection("event_bookings")
			result, err := eventBookingColl.DeleteMany(sessCtx, bson.M{"eventId": bson.M{"$in": eventIDs}})
			if err != nil {
				log.Warn().Err(err).Msg("Failed to delete event bookings")
			} else {
				deletionLog["event_bookings_deleted"] = result.DeletedCount
			}
		}

		// 2. Get all plays created by this organizer
		playColl := db.Collection("plays")
		playCursor, err := playColl.Find(sessCtx, bson.M{"organizerId": orgID})
		if err != nil {
			return nil, fmt.Errorf("failed to find plays: %v", err)
		}
		defer playCursor.Close(sessCtx)

		var playIDs []primitive.ObjectID
		if err = playCursor.All(sessCtx, &playIDs); err != nil {
			return nil, err
		}

		// For each play, delete associated bookings
		if len(playIDs) > 0 {
			playBookingColl := db.Collection("play_bookings")
			result, err := playBookingColl.DeleteMany(sessCtx, bson.M{"playId": bson.M{"$in": playIDs}})
			if err != nil {
				log.Warn().Err(err).Msg("Failed to delete play bookings")
			} else {
				deletionLog["play_bookings_deleted"] = result.DeletedCount
			}
		}

		// 3. Get all dining venues created by this organizer
		diningColl := db.Collection("dining")
		diningCursor, err := diningColl.Find(sessCtx, bson.M{"organizerId": orgID})
		if err != nil {
			return nil, fmt.Errorf("failed to find dining venues: %v", err)
		}
		defer diningCursor.Close(sessCtx)

		var diningIDs []primitive.ObjectID
		if err = diningCursor.All(sessCtx, &diningIDs); err != nil {
			return nil, err
		}

		// For each dining venue, delete associated bookings
		if len(diningIDs) > 0 {
			diningBookingColl := db.Collection("dining_bookings")
			result, err := diningBookingColl.DeleteMany(sessCtx, bson.M{"diningId": bson.M{"$in": diningIDs}})
			if err != nil {
				log.Warn().Err(err).Msg("Failed to delete dining bookings")
			} else {
				deletionLog["dining_bookings_deleted"] = result.DeletedCount
			}
		}

		// 4. Delete all events
		if len(eventIDs) > 0 {
			result, err := eventColl.DeleteMany(sessCtx, bson.M{"_id": bson.M{"$in": eventIDs}})
			if err != nil {
				log.Warn().Err(err).Msg("Failed to delete events")
			} else {
				deletionLog["events_deleted"] = result.DeletedCount
			}
		}

		// 5. Delete all plays
		if len(playIDs) > 0 {
			result, err := playColl.DeleteMany(sessCtx, bson.M{"_id": bson.M{"$in": playIDs}})
			if err != nil {
				log.Warn().Err(err).Msg("Failed to delete plays")
			} else {
				deletionLog["plays_deleted"] = result.DeletedCount
			}
		}

		// 6. Delete all dining venues
		if len(diningIDs) > 0 {
			result, err := diningColl.DeleteMany(sessCtx, bson.M{"_id": bson.M{"$in": diningIDs}})
			if err != nil {
				log.Warn().Err(err).Msg("Failed to delete dining venues")
			} else {
				deletionLog["dining_deleted"] = result.DeletedCount
			}
		}

		// 7. Delete slot locks
		lockColl := db.Collection("slot_locks")
		result, err := lockColl.DeleteMany(sessCtx, bson.M{"organizerId": orgID})
		if err != nil {
			log.Warn().Err(err).Msg("Failed to delete slot locks")
		} else {
			deletionLog["slot_locks_deleted"] = result.DeletedCount
		}

		// 8. Delete organizer profile
		profileColl := db.Collection("profiles")
		result, err = profileColl.DeleteOne(sessCtx, bson.M{"organizerId": orgID})
		if err != nil {
			log.Warn().Err(err).Msg("Failed to delete organizer profile")
		} else {
			deletionLog["profiles_deleted"] = result.DeletedCount
		}

		// 9. Delete organizer setups
		setupColl := db.Collection("organizer_setups")
		result, err = setupColl.DeleteMany(sessCtx, bson.M{"organizerId": orgID})
		if err != nil {
			log.Warn().Err(err).Msg("Failed to delete organizer setups")
		} else {
			deletionLog["organizer_setups_deleted"] = result.DeletedCount
		}

		// 10. Delete organizer (must be last)
		result, err = orgColl.DeleteOne(sessCtx, bson.M{"_id": orgID})
		if err != nil {
			return nil, fmt.Errorf("failed to delete organizer: %v", err)
		}
		deletionLog["organizer_deleted"] = result.DeletedCount

		// 11. Log deletion to audit trail
		auditColl := db.Collection("deletion_audit_log")
		_, _ = auditColl.InsertOne(sessCtx, deletionLog)

		log.Info().
			Str("organizer_id", orgID.Hex()).
			Interface("deletion_summary", deletionLog).
			Msg("Organizer cascade deletion completed")

		return nil, nil
	})

	return err
}

// CascadeDeleteUser safely deletes a user and orphans their bookings (soft delete recommended)
func CascadeDeleteUser(userID primitive.ObjectID) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	db := config.GetDB()

	// Don't delete bookings - instead mark user as deleted
	// This preserves booking history and audit trail
	profileColl := db.Collection("profiles")
	result, err := profileColl.UpdateOne(ctx,
		bson.M{"_id": userID},
		bson.M{"$set": bson.M{
			"deleted":        true,
			"deleted_at":     time.Now(),
			"active_pass":    nil,
			"profile_photo":  "",
		}})

	if err != nil {
		return fmt.Errorf("failed to soft-delete user: %v", err)
	}

	if result.ModifiedCount == 0 {
		return fmt.Errorf("user not found")
	}

	// Log to deletion audit trail
	auditColl := db.Collection("deletion_audit_log")
	_, _ = auditColl.InsertOne(ctx, bson.M{
		"type":            "user_deletion",
		"user_id":         userID.Hex(),
		"deletion_time":   time.Now(),
		"bookings_preserved": true,
	})

	log.Info().
		Str("user_id", userID.Hex()).
		Msg("User soft-deleted - bookings preserved")

	return nil
}
