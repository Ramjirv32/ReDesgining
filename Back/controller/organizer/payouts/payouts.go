package payouts

import (
	"context"
	"fmt"
	"time"

	"ticpin-backend/config"

	"github.com/gofiber/fiber/v2"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type TriggerPayoutRequest struct {
	BookingIDs []string `json:"booking_ids"`
}

func getOrgItems(ctx context.Context, orgObjID primitive.ObjectID) ([]primitive.ObjectID, []primitive.ObjectID, []primitive.ObjectID) {
	var eventIDs, playIDs, diningIDs []primitive.ObjectID

	var orgEvents []bson.M
	eventCur, _ := config.EventsCol.Find(ctx, bson.M{"organizer_id": orgObjID})
	eventCur.All(ctx, &orgEvents)
	for _, e := range orgEvents {
		eventIDs = append(eventIDs, e["_id"].(primitive.ObjectID))
	}

	var orgPlays []bson.M
	playCur, _ := config.PlaysCol.Find(ctx, bson.M{"organizer_id": orgObjID})
	playCur.All(ctx, &orgPlays)
	for _, p := range orgPlays {
		playIDs = append(playIDs, p["_id"].(primitive.ObjectID))
	}

	var orgDinings []bson.M
	diningCur, _ := config.DiningsCol.Find(ctx, bson.M{"organizer_id": orgObjID})
	diningCur.All(ctx, &orgDinings)
	for _, d := range orgDinings {
		diningIDs = append(diningIDs, d["_id"].(primitive.ObjectID))
	}

	return eventIDs, playIDs, diningIDs
}

func GetPayoutsList(c *fiber.Ctx) error {
	// Check if database is connected
	if config.MongoClient == nil || config.EventBookingsCol == nil || config.PlayBookingsCol == nil || config.DiningBookingsCol == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}
	orgObjID, err := primitive.ObjectIDFromHex(authOrgID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizer token"})
	}

	filterType := c.Query("filter", "all")
	categoryFilter := c.Query("category", "all")
	itemID := c.Query("item_id", "")

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	eventIDs, playIDs, diningIDs := getOrgItems(ctx, orgObjID)

	var dateFilter bson.M = nil
	now := time.Now()
	// Start of today
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())

	switch filterType {
	case "today":
		dateFilter = bson.M{"$gte": todayStart}
	case "yesterday":
		yesterdayStart := todayStart.AddDate(0, 0, -1)
		dateFilter = bson.M{"$gte": yesterdayStart, "$lt": todayStart}
	case "3days":
		dateFilter = bson.M{"$gte": todayStart.AddDate(0, 0, -3)}
	case "week":
		dateFilter = bson.M{"$gte": now.AddDate(0, 0, -7)}
	case "month":
		dateFilter = bson.M{"$gte": now.AddDate(0, -1, 0)}
	case "2month":
		dateFilter = bson.M{"$gte": now.AddDate(0, -2, 0)}
	case "3month":
		dateFilter = bson.M{"$gte": now.AddDate(0, -3, 0)}
	case "year":
		dateFilter = bson.M{"$gte": now.AddDate(-1, 0, 0)}
	case "custom":
		startDateStr := c.Query("start_date", "")
		endDateStr := c.Query("end_date", "")
		if startDateStr != "" && endDateStr != "" {
			startDate, _ := time.Parse("2006-01-02", startDateStr)
			endDate, _ := time.Parse("2006-01-02", endDateStr)
			endDate = endDate.Add(24 * time.Hour).Add(-time.Second)
			dateFilter = bson.M{"$gte": startDate, "$lte": endDate}
		}
	}

	buildMatch := func(idField string, ids []primitive.ObjectID) bson.M {
		matchIds := ids
		if itemID != "" {
			if oid, err := primitive.ObjectIDFromHex(itemID); err == nil {
				belongs := false
				for _, id := range ids {
					if id == oid {
						belongs = true
						break
					}
				}
				if belongs {
					matchIds = []primitive.ObjectID{oid}
				} else {
					matchIds = []primitive.ObjectID{}
				}
			}
		}

		m := bson.M{
			idField:  bson.M{"$in": matchIds},
			"status": bson.M{"$in": []string{"booked", "confirmed", "cancelled"}},
		}
		if dateFilter != nil {
			m["booked_at"] = dateFilter
		}
		return m
	}

	var allBookings []bson.M

	if (categoryFilter == "all" || categoryFilter == "event") && len(eventIDs) > 0 {
		cursor, _ := config.EventBookingsCol.Find(ctx, buildMatch("event_id", eventIDs))
		var eb []bson.M
		cursor.All(ctx, &eb)
		for i := range eb {
			eb[i]["booking_category"] = "event"
		}
		allBookings = append(allBookings, eb...)
	}

	if (categoryFilter == "all" || categoryFilter == "play") && len(playIDs) > 0 {
		cursor, _ := config.PlayBookingsCol.Find(ctx, buildMatch("play_id", playIDs))
		var pb []bson.M
		cursor.All(ctx, &pb)
		for i := range pb {
			pb[i]["booking_category"] = "play"
		}
		allBookings = append(allBookings, pb...)
	}

	if (categoryFilter == "all" || categoryFilter == "dining") && len(diningIDs) > 0 {
		cursor, _ := config.DiningBookingsCol.Find(ctx, buildMatch("dining_id", diningIDs))
		var db []bson.M
		cursor.All(ctx, &db)
		for i := range db {
			db[i]["booking_category"] = "dining"
		}
		allBookings = append(allBookings, db...)
	}

	return c.JSON(fiber.Map{
		"bookings": allBookings,
	})
}

func TriggerPayout(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	orgObjID, err := primitive.ObjectIDFromHex(authOrgID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizer ID"})
	}

	var req TriggerPayoutRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if len(req.BookingIDs) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "no bookings selected"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// 1) Convert string IDs to primitive.ObjectIDs
	var objIDs []primitive.ObjectID
	for _, idStr := range req.BookingIDs {
		oid, err := primitive.ObjectIDFromHex(idStr)
		if err == nil {
			objIDs = append(objIDs, oid)
		}
	}

	if len(objIDs) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "invalid booking ids"})
	}

	// 2) Ensure selected bookings belong to this organizer and are eligible
	eventIDs, playIDs, diningIDs := getOrgItems(ctx, orgObjID)

	commissionRate := 0.05
	now := time.Now()

	type updResult struct {
		modified int64
		total    float64
		net      float64
	}

	requestForCollection := func(col *mongo.Collection, match bson.M) (updResult, error) {
		res := updResult{}
		cur, err := col.Find(ctx, match)
		if err != nil {
			return res, err
		}
		defer cur.Close(ctx)

		var bs []bson.M
		if err := cur.All(ctx, &bs); err != nil {
			return res, err
		}

		if len(bs) == 0 {
			return res, nil
		}

		var models []mongo.WriteModel
		for _, b := range bs {
			oid, ok := b["_id"].(primitive.ObjectID)
			if !ok {
				continue
			}

			var gt float64
			if v, ok := b["grand_total"].(float64); ok {
				gt = v
			} else if v, ok := b["grand_total"].(int32); ok {
				gt = float64(v)
			} else if v, ok := b["grand_total"].(int64); ok {
				gt = float64(v)
			}
			if gt <= 0 {
				continue
			}

			net := gt * (1 - commissionRate)
			res.total += gt
			res.net += net

			updateDoc := bson.M{
				"$set": bson.M{
					"payout_status":       "pending_approval",
					"payout_requested_at": now,
					"commission_rate":     commissionRate,
					"net_payout":          net,
				},
			}
			models = append(models, mongo.NewUpdateOneModel().SetFilter(bson.M{"_id": oid}).SetUpdate(updateDoc))
		}

		if len(models) == 0 {
			return res, nil
		}

		resBulk, err := col.BulkWrite(ctx, models, options.BulkWrite())
		if err != nil {
			return res, err
		}
		res.modified = resBulk.ModifiedCount
		return res, nil
	}

	baseEligibility := bson.M{
		"_id": bson.M{"$in": objIDs},
		"status": bson.M{"$in": []string{"booked", "confirmed", "cancelled"}},
		"$or": []bson.M{
			{"payout_processed": bson.M{"$exists": false}},
			{"payout_processed": false},
		},
		"$or_payout": []bson.M{}, // placeholder to keep structure consistent
	}
	delete(baseEligibility, "$or_payout")

	// If payout_status exists and is already pending/approved, don't request again
	baseEligibility["$nor"] = []bson.M{
		{"payout_status": bson.M{"$in": []string{"pending_approval", "approved"}}},
	}

	var totalUpdated int64
	var totalAmount float64
	var netPayout float64

	if len(eventIDs) > 0 {
		match := bson.M{}
		for k, v := range baseEligibility {
			match[k] = v
		}
		match["event_id"] = bson.M{"$in": eventIDs}
		r, err := requestForCollection(config.EventBookingsCol, match)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "failed to request event payout"})
		}
		totalUpdated += r.modified
		totalAmount += r.total
		netPayout += r.net
	}

	if len(playIDs) > 0 {
		match := bson.M{}
		for k, v := range baseEligibility {
			match[k] = v
		}
		match["play_id"] = bson.M{"$in": playIDs}
		r, err := requestForCollection(config.PlayBookingsCol, match)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "failed to request play payout"})
		}
		totalUpdated += r.modified
		totalAmount += r.total
		netPayout += r.net
	}

	if len(diningIDs) > 0 {
		match := bson.M{}
		for k, v := range baseEligibility {
			match[k] = v
		}
		match["dining_id"] = bson.M{"$in": diningIDs}
		r, err := requestForCollection(config.DiningBookingsCol, match)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "failed to request dining payout"})
		}
		totalUpdated += r.modified
		totalAmount += r.total
		netPayout += r.net
	}

	if totalUpdated == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "no eligible bookings found for payout request"})
	}

	fmt.Printf("DEBUG: Payout requested by organizer %s. Gross: %.2f Net: %.2f Bookings flagged: %d\n", authOrgID, totalAmount, netPayout, totalUpdated)

	return c.JSON(fiber.Map{
		"message":        "payout request sent for admin approval",
		"updated_count":  totalUpdated,
		"gross_amount":   totalAmount,
		"net_payout_sum": netPayout,
	})
}
