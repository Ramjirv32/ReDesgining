package config

import (
	"context"
	"fmt"
	"os"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

var (
	MongoClient *mongo.Client

	UsersCol          *mongo.Collection
	ProfilesCol       *mongo.Collection
	OrgsCol           *mongo.Collection
	EventsCol         *mongo.Collection
	PlaysCol          *mongo.Collection
	DiningsCol        *mongo.Collection
	BookingsCol       *mongo.Collection
	EventBookingsCol  *mongo.Collection
	PlayBookingsCol   *mongo.Collection
	SlotLocksCol      *mongo.Collection
	DiningBookingsCol *mongo.Collection
	CouponsCol        *mongo.Collection
	OffersCol         *mongo.Collection
	NotificationsCol  *mongo.Collection
	PassesCol         *mongo.Collection
	VerificationsCol  *mongo.Collection
	ChatSessionsCol   *mongo.Collection
	ChatMessagesCol   *mongo.Collection
	ChatQuestionsCol  *mongo.Collection
	DonationsCol      *mongo.Collection
)

func ConnectDB() error {
	uri := os.Getenv("MONGODB_URI")
	if uri == "" {
		uri = "mongodb://localhost:27017"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	opts := options.Client().
		ApplyURI(uri).
		SetMaxPoolSize(100).
		SetMinPoolSize(10).
		SetMaxConnIdleTime(30 * time.Second).
		SetRetryWrites(false).
		SetRetryReads(false)

	client, err := mongo.Connect(ctx, opts)
	if err != nil {
		return err
	}

	if err = client.Ping(ctx, nil); err != nil {
		return err
	}

	MongoClient = client
	db := GetDB()

	UsersCol = db.Collection("users")
	ProfilesCol = db.Collection("profiles")
	OrgsCol = db.Collection("organizers")
	EventsCol = db.Collection("events")
	PlaysCol = db.Collection("plays")
	DiningsCol = db.Collection("dinings")
	BookingsCol = db.Collection("bookings")
	EventBookingsCol = db.Collection("event_bookings")
	PlayBookingsCol = db.Collection("play_bookings")
	SlotLocksCol = db.Collection("slot_locks")
	DiningBookingsCol = db.Collection("dining_bookings")
	CouponsCol = db.Collection("coupons")
	OffersCol = db.Collection("offers")
	NotificationsCol = db.Collection("notifications")
	PassesCol = db.Collection("ticpin_passes")
	ChatSessionsCol = db.Collection("chat_sessions")
	ChatMessagesCol = db.Collection("chat_messages")
	ChatQuestionsCol = db.Collection("chat_questions")
	DonationsCol = db.Collection("donations")

	fmt.Println("Database collections initialized")
	if err := CreateIndexes(); err != nil {
		return fmt.Errorf("index creation failed: %v", err)
	}
	return nil
}

func GetDB() *mongo.Database {
	return MongoClient.Database("tt")
}

func CreateIndexes() error {
	fmt.Println("Creating indexes...")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Users indexes
	_, err := UsersCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "phone", Value: 1}}, Options: options.Index().SetUnique(true)},
		{Keys: bson.D{{Key: "createdAt", Value: -1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create users indexes: %v", err)
	}

	// Profiles indexes
	_, err = ProfilesCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "userId", Value: 1}}, Options: options.Index().SetUnique(true)},
		{Keys: bson.D{{Key: "email", Value: 1}}, Options: options.Index().SetUnique(true)},
		{Keys: bson.D{{Key: "phone", Value: 1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create profiles indexes: %v", err)
	}

	// Organizations indexes
	_, err = OrgsCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.D{{Key: "email", Value: 1}},
		Options: options.Index().SetUnique(true),
	})
	if err != nil {
		return fmt.Errorf("failed to create organizers indexes: %v", err)
	}

	// Events, Plays, Dinings indexes
	for _, col := range []*mongo.Collection{EventsCol, PlaysCol, DiningsCol} {
		_, err := col.Indexes().CreateMany(ctx, []mongo.IndexModel{
			{Keys: bson.D{{Key: "organizer_id", Value: 1}}},
			{Keys: bson.D{{Key: "status", Value: 1}}},
			{Keys: bson.D{{Key: "category", Value: 1}}},
			{Keys: bson.D{{Key: "city", Value: 1}}},
			{Keys: bson.D{{Key: "createdAt", Value: -1}}},
		})
		if err != nil {
			return fmt.Errorf("failed to create indexes for %s: %v", col.Name(), err)
		}
		fmt.Printf("✓ Indexes created for %s\n", col.Name())
	}

	// Extra Plays indexes
	_, err = PlaysCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "opening_time", Value: 1}}},
		{Keys: bson.D{{Key: "closing_time", Value: 1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create extra indexes for plays: %v", err)
	}

	// Passes indexes
	_, err = PassesCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "user_id", Value: 1}}},
		{Keys: bson.D{{Key: "status", Value: 1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create passes indexes: %v", err)
	}

	// Play Bookings indexes
	_, err = PlayBookingsCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{
			{Key: "play_id", Value: 1},
			{Key: "user_email", Value: 1},
			{Key: "date", Value: 1},
			{Key: "slot", Value: 1},
		}},
		{Keys: bson.D{{Key: "user_email", Value: 1}}},
		{Keys: bson.D{{Key: "booked_at", Value: -1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create play_bookings indexes: %v", err)
	}

	// Slot Locks indexes
	_, err = SlotLocksCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{
			{Key: "type", Value: 1},
			{Key: "reference_id", Value: 1},
			{Key: "date", Value: 1},
			{Key: "slot", Value: 1},
			{Key: "court_name", Value: 1},
		},
		Options: options.Index().SetUnique(true),
	})
	if err != nil {
		return fmt.Errorf("failed to create slot_locks unique index: %v", err)
	}

	// Slot Locks lock_key index
	_, err = SlotLocksCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{
			{Key: "lock_key", Value: 1},
			{Key: "type", Value: 1},
		},
	})
	if err != nil {
		return fmt.Errorf("failed to create slot_locks lock_key index: %v", err)
	}

	// Slot Locks reference_id index
	_, err = SlotLocksCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{
			{Key: "reference_id", Value: 1},
			{Key: "type", Value: 1},
		},
	})
	if err != nil {
		return fmt.Errorf("failed to create slot_locks reference_id index: %v", err)
	}

	// Slot Locks TTL index
	_, err = SlotLocksCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.D{{Key: "expires_at", Value: 1}},
		Options: options.Index().SetExpireAfterSeconds(0),
	})
	if err != nil {
		return fmt.Errorf("failed to create slot_locks TTL index: %v", err)
	}

	// Slot Locks booking_id index
	_, err = SlotLocksCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{{Key: "booking_id", Value: 1}},
	})
	if err != nil {
		return fmt.Errorf("failed to create slot_locks booking_id index: %v", err)
	}

	// Event Bookings indexes
	_, err = EventBookingsCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{
			{Key: "event_id", Value: 1},
			{Key: "user_email", Value: 1},
		}},
		{Keys: bson.D{{Key: "user_email", Value: 1}}},
		{Keys: bson.D{{Key: "booked_at", Value: -1}}},
		{Keys: bson.D{
			{Key: "event_id", Value: 1},
			{Key: "status", Value: 1},
		}},
		{Keys: bson.D{
			{Key: "event_id", Value: 1},
			{Key: "status", Value: 1},
			{Key: "tickets.category", Value: 1},
		}},
	})
	if err != nil {
		return fmt.Errorf("failed to create event_bookings indexes: %v", err)
	}

	// Dining Bookings indexes
	_, err = DiningBookingsCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{
			{Key: "dining_id", Value: 1},
			{Key: "user_email", Value: 1},
			{Key: "date", Value: 1},
			{Key: "time_slot", Value: 1},
		}},
		{Keys: bson.D{{Key: "user_email", Value: 1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create dining_bookings indexes: %v", err)
	}

	// Notifications indexes
	_, err = NotificationsCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "recipient_ids", Value: 1}}},
		{Keys: bson.D{{Key: "target_type", Value: 1}}},
		{Keys: bson.D{{Key: "createdAt", Value: -1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create notifications indexes: %v", err)
	}

	// Passes QR token index
	_, err = PassesCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.D{{Key: "qr_token", Value: 1}},
		Options: options.Index().SetUnique(true).SetSparse(true),
	})
	if err != nil {
		return fmt.Errorf("failed to create passes qr_token index: %v", err)
	}

	// Coupons indexes
	_, err = CouponsCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.D{{Key: "code", Value: 1}},
		Options: options.Index().SetUnique(true),
	})
	if err != nil {
		return fmt.Errorf("failed to create coupons indexes: %v", err)
	}

	// Offers indexes
	_, err = OffersCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{{Key: "entity_ids", Value: 1}, {Key: "applies_to", Value: 1}},
	})
	if err != nil {
		return fmt.Errorf("failed to create offers indexes: %v", err)
	}

	// Chat Sessions indexes
	_, err = ChatSessionsCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.D{{Key: "session_id", Value: 1}},
		Options: options.Index().SetUnique(true),
	})
	if err != nil {
		return fmt.Errorf("failed to create chat_sessions session_id index: %v", err)
	}

	_, err = ChatSessionsCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{{Key: "user_id", Value: 1}, {Key: "updated_at", Value: -1}},
	})
	if err != nil {
		return fmt.Errorf("failed to create chat_sessions user_id index: %v", err)
	}

	// Chat Messages indexes
	_, err = ChatMessagesCol.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys: bson.D{{Key: "session_id", Value: 1}, {Key: "created_at", Value: 1}},
	})
	if err != nil {
		return fmt.Errorf("failed to create chat_messages indexes: %v", err)
	}

	// Donations indexes
	_, err = DonationsCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "userId", Value: 1}}},
		{Keys: bson.D{{Key: "bookingId", Value: 1}}},
		{Keys: bson.D{{Key: "createdAt", Value: -1}}},
	})
	if err != nil {
		return fmt.Errorf("failed to create donations indexes: %v", err)
	}

	fmt.Println("✓ All database indexes created successfully")
	return nil
}

func IsDuplicateKeyError(err error) bool {
	if err == nil {
		return false
	}
	return mongo.IsDuplicateKeyError(err)
}
