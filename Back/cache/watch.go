package cache

import (
	"context"
	"fmt"
	"log"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// WatchDatabaseChanges sets up Change Stream listeners on key MongoDB collections.
// Whenever a document is inserted, updated, replaced, or deleted directly in the database,
// it invalidates the corresponding Redis cache.
func WatchDatabaseChanges(client *mongo.Client, dbName string) {
	go func() {
		db := client.Database(dbName)
		ctx := context.Background()

		watchCollection := func(collName string, entityType string) {
			for {
				coll := db.Collection(collName)
				// options.UpdateLookup retrieves the full document after update
				opts := options.ChangeStream().SetFullDocument(options.UpdateLookup)
				stream, err := coll.Watch(ctx, mongo.Pipeline{}, opts)
				if err != nil {
					log.Printf("[Cache-Watch] Failed to watch collection %s: %v. Retrying in 5 seconds...\n", collName, err)
					time.Sleep(5 * time.Second)
					continue
				}

				fmt.Printf("[Cache-Watch] Started watching MongoDB collection: %s\n", collName)

				for stream.Next(ctx) {
					var event bson.M
					if err := stream.Decode(&event); err != nil {
						log.Printf("[Cache-Watch] Error decoding change stream event on %s: %v\n", collName, err)
						continue
					}

					// Invalidate cache
					cm := NewCacheManager()
					cm.InvalidateEntityType(entityType)
					fmt.Printf("[Cache-Watch] Detected DB change on collection '%s'. Invalidated all '%s' caches.\n", collName, entityType)
				}

				if err := stream.Err(); err != nil {
					log.Printf("[Cache-Watch] Stream error on collection %s: %v. Reconnecting...\n", collName, err)
				}
				stream.Close(ctx)
				time.Sleep(1 * time.Second)
			}
		}

		// Watch collections concurrently in background goroutines
		go watchCollection("plays", "play")
		go watchCollection("events", "event")
		go watchCollection("dinings", "dining")
		go watchCollection("organizer_profiles", "organizer")
		go watchCollection("organizers", "organizer")
		go watchCollection("users", "user")
		go watchCollection("profiles", "user")
	}()
}
