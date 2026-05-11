package payouts

import (
	"context"
	"time"

	"ticpin-backend/config"

	"github.com/gofiber/fiber/v2"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
)

type PayoutRequest struct {
	OrganizerID    string    `json:"organizer_id"`
	OrganizerName  string    `json:"organizer_name"`
	OrganizerEmail string    `json:"organizer_email"`
	TotalAmount    float64   `json:"totalAmount"`
	NetPayout      float64   `json:"netPayout"`
	BookingCount   int       `json:"booking_count"`
	Status         string    `json:"status"`
	RequestedAt    time.Time `json:"requested_at"`
}

// GetPayoutRequests returns aggregated payout requests grouped by organizer
func GetPayoutRequests(c *fiber.Ctx) error {
	category := c.Query("category", "")
	organizerID := c.Query("organizer_id", "")
	itemID := c.Query("item_id", "")
	dateFilter := c.Query("date_filter", "all")
	startDateStr := c.Query("start_date", "")
	endDateStr := c.Query("end_date", "")

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	match := bson.M{
		"payout_status": bson.M{"$in": []string{"pending_approval", "approved", "rejected"}},
	}
	if category != "" {
		match["booking_category"] = category
	}
	if organizerID != "" {
		oid, _ := primitive.ObjectIDFromHex(organizerID)
		match["organizer_id"] = oid
	}
	if itemID != "" {
		iid, _ := primitive.ObjectIDFromHex(itemID)
		if category == "event" {
			match["event_id"] = iid
		} else if category == "play" {
			match["play_id"] = iid
		} else if category == "dining" {
			match["dining_id"] = iid
		}
	}

	if dateFilter != "all" {
		now := time.Now()
		var start time.Time
		switch dateFilter {
		case "today":
			start = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		case "week":
			start = now.AddDate(0, 0, -7)
		case "month":
			start = now.AddDate(0, -1, 0)
		case "custom":
			if startDateStr != "" && endDateStr != "" {
				s, _ := time.Parse("2006-01-02", startDateStr)
				e, _ := time.Parse("2006-01-02", endDateStr)
				match["booked_at"] = bson.M{
					"$gte": s,
					"$lte": e.Add(24 * time.Hour),
				}
			}
		}
		if dateFilter != "custom" && !start.IsZero() {
			match["booked_at"] = bson.M{"$gte": start}
		}
	}

	pipeline := mongo.Pipeline{
		{{Key: "$match", Value: match}},
		{{Key: "$group", Value: bson.M{
			"_id":           "$organizer_id",
			"totalAmount":   bson.M{"$sum": "$grand_total"},
			"netPayout":     bson.M{"$sum": "$net_payout"},
			"booking_count": bson.M{"$sum": 1},
			"status":        bson.M{"$first": "$payout_status"},
			"requestedAt":   bson.M{"$max": "$payout_requested_at"},
		}}},
		{{Key: "$lookup", Value: bson.M{
			"from":         "organizers",
			"localField":   "_id",
			"foreignField": "_id",
			"as":           "org_data",
		}}},
		{{Key: "$unwind", Value: "$org_data"}},
		{{Key: "$project", Value: bson.M{
			"organizer_id":    bson.M{"$toString": "$_id"},
			"totalAmount":     1,
			"netPayout":       1,
			"booking_count":   1,
			"status":          1,
			"requested_at":    "$requestedAt",
			"organizer_name":  "$org_data.name",
			"organizer_email": "$org_data.email",
		}}},
	}

	var allRequests []bson.M

	fetchFromCol := func(col *mongo.Collection) {
		cursor, err := col.Aggregate(ctx, pipeline)
		if err != nil {
			return
		}
		var results []bson.M
		cursor.All(ctx, &results)
		allRequests = append(allRequests, results...)
	}

	if category == "event" || category == "" {
		fetchFromCol(config.EventBookingsCol)
	}
	if category == "play" || category == "" {
		fetchFromCol(config.PlayBookingsCol)
	}
	if category == "dining" || category == "" {
		fetchFromCol(config.DiningBookingsCol)
	}

	merged := make(map[string]bson.M)
	for _, req := range allRequests {
		id := req["organizer_id"].(string)
		if existing, ok := merged[id]; ok {
			existing["totalAmount"] = existing["totalAmount"].(float64) + req["totalAmount"].(float64)
			existing["netPayout"] = existing["netPayout"].(float64) + req["netPayout"].(float64)
			existing["booking_count"] = existing["booking_count"].(int32) + req["booking_count"].(int32)
			if req["requested_at"].(time.Time).After(existing["requested_at"].(time.Time)) {
				existing["requested_at"] = req["requested_at"]
			}
		} else {
			merged[id] = req
		}
	}

	finalList := []bson.M{}
	for _, v := range merged {
		finalList = append(finalList, v)
	}

	return c.JSON(fiber.Map{
		"payouts": finalList,
		"total":   len(finalList),
	})
}

// ProcessPayoutRequest approves or rejects a payout for an organizer
func ProcessPayoutRequest(c *fiber.Ctx) error {
	var req struct {
		OrganizerID string `json:"organizer_id"`
		Action      string `json:"action"` // approve, reject
		Reason      string `json:"reason"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if req.OrganizerID == "" || req.Action == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id and action are required"})
	}

	orgObjID, err := primitive.ObjectIDFromHex(req.OrganizerID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizer_id"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	filter := bson.M{
		"organizer_id":  orgObjID,
		"payout_status": "pending_approval",
	}

	if req.Action == "reject" {
		update := bson.M{
			"$set": bson.M{
				"payout_status": "rejected",
				"payout_reason": req.Reason,
			},
		}
		config.EventBookingsCol.UpdateMany(ctx, filter, update)
		config.PlayBookingsCol.UpdateMany(ctx, filter, update)
		config.DiningBookingsCol.UpdateMany(ctx, filter, update)
		return c.JSON(fiber.Map{"message": "payout rejected"})
	}

	if req.Action == "approve" {
		var totalAmount float64
		var netPayoutSum float64

		calculateTotal := func(col *mongo.Collection) error {
			cursor, err := col.Find(ctx, filter)
			if err != nil {
				return err
			}
			var bookings []bson.M
			cursor.All(ctx, &bookings)
			for _, b := range bookings {
				if v, ok := b["grand_total"].(float64); ok {
					totalAmount += v
				} else if v, ok := b["grand_total"].(int32); ok {
					totalAmount += float64(v)
				} else if v, ok := b["grand_total"].(int64); ok {
					totalAmount += float64(v)
				}
				if v, ok := b["net_payout"].(float64); ok {
					netPayoutSum += v
				} else if v, ok := b["net_payout"].(int32); ok {
					netPayoutSum += float64(v)
				} else if v, ok := b["net_payout"].(int64); ok {
					netPayoutSum += float64(v)
				}
			}
			return nil
		}

		calculateTotal(config.EventBookingsCol)
		calculateTotal(config.PlayBookingsCol)
		calculateTotal(config.DiningBookingsCol)

		updateDoc := bson.M{
			"$set": bson.M{
				"payout_status":      "approved",
				"payout_processed":   true,
				"payout_date":        time.Now(),
				"payout_approved_at": time.Now(),
				"manual_payout":      true,
			},
		}

		config.EventBookingsCol.UpdateMany(ctx, filter, updateDoc)
		config.PlayBookingsCol.UpdateMany(ctx, filter, updateDoc)
		config.DiningBookingsCol.UpdateMany(ctx, filter, updateDoc)

		return c.JSON(fiber.Map{
			"message": "payout approved (mark for manual settlement)",
			"amount":  netPayoutSum,
		})
	}

	return c.Status(400).JSON(fiber.Map{"error": "invalid action"})
}

// GetPayoutBreakdown returns all bookings for an organizer that are part of a payout request
func GetPayoutBreakdown(c *fiber.Ctx) error {
	orgID := c.Query("organizer_id", "")
	itemID := c.Query("item_id", "")
	dateFilter := c.Query("date_filter", "all")
	startDateStr := c.Query("start_date", "")
	endDateStr := c.Query("end_date", "")

	if orgID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id required"})
	}
	oid, err := primitive.ObjectIDFromHex(orgID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizer_id"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	filter := bson.M{
		"organizer_id":  oid,
		"payout_status": bson.M{"$in": []string{"pending_approval", "approved"}},
	}

	if itemID != "" {
		iid, _ := primitive.ObjectIDFromHex(itemID)
		filter["$or"] = []bson.M{
			{"event_id": iid},
			{"play_id": iid},
			{"dining_id": iid},
		}
	}

	if dateFilter != "all" {
		now := time.Now()
		var start time.Time
		switch dateFilter {
		case "today":
			start = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		case "week":
			start = now.AddDate(0, 0, -7)
		case "month":
			start = now.AddDate(0, -1, 0)
		case "custom":
			if startDateStr != "" && endDateStr != "" {
				s, _ := time.Parse("2006-01-02", startDateStr)
				e, _ := time.Parse("2006-01-02", endDateStr)
				filter["booked_at"] = bson.M{
					"$gte": s,
					"$lte": e.Add(24 * time.Hour),
				}
			}
		}
		if dateFilter != "custom" && !start.IsZero() {
			filter["booked_at"] = bson.M{"$gte": start}
		}
	}

	var allBookings []bson.M

	fetch := func(col *mongo.Collection, cat string) {
		cur, _ := col.Find(ctx, filter)
		var bks []bson.M
		cur.All(ctx, &bks)
		for i := range bks {
			bks[i]["booking_category"] = cat
			if id, ok := bks[i]["_id"].(primitive.ObjectID); ok {
				bks[i]["_id"] = id.Hex()
			}
		}
		allBookings = append(allBookings, bks...)
	}

	fetch(config.EventBookingsCol, "event")
	fetch(config.PlayBookingsCol, "play")
	fetch(config.DiningBookingsCol, "dining")

	return c.JSON(fiber.Map{
		"bookings": allBookings,
	})
}

// GetOrganizersList returns list of organizers for filter dropdown
func GetOrganizersList(c *fiber.Ctx) error {
	vertical := c.Query("vertical", "")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	filter := bson.M{}
	if vertical != "" {
		// Flexible filter: check organizerCategory array OR categoryStatus map
		filter["$or"] = []bson.M{
			{"organizerCategory": vertical},
			{"categoryStatus." + vertical: "approved"},
		}
	}

	cursor, err := config.OrgsCol.Find(ctx, filter)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch organizers"})
	}

	organizers := []bson.M{}
	cursor.All(ctx, &organizers)

	result := []bson.M{}
	for _, org := range organizers {
		id, ok := org["_id"].(primitive.ObjectID)
		if !ok {
			continue
		}
		result = append(result, bson.M{
			"id":    id.Hex(),
			"name":  org["name"],
			"email": org["email"],
		})
	}

	return c.JSON(fiber.Map{
		"organizers": result,
	})
}

// GetOrganizerItems returns items (events, plays, or dining) for a specific organizer
func GetOrganizerItems(c *fiber.Ctx) error {
	orgID := c.Query("organizer_id", "")
	category := c.Query("category", "")
	if orgID == "" || category == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id and category are required"})
	}
	oid, err := primitive.ObjectIDFromHex(orgID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid organizer_id"})
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var results []bson.M
	var col *mongo.Collection
	if category == "play" {
		col = config.PlaysCol
	} else if category == "dining" {
		col = config.DiningsCol
	} else {
		col = config.EventsCol
	}

	cursor, err := col.Find(ctx, bson.M{"organizer_id": oid})
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch items"})
	}
	cursor.All(ctx, &results)

	finalItems := []bson.M{}
	for _, item := range results {
		name := item["name"]
		if name == nil {
			name = item["title"]
		}
		id, ok := item["_id"].(primitive.ObjectID)
		if !ok {
			continue
		}
		finalItems = append(finalItems, bson.M{
			"id":   id.Hex(),
			"name": name,
		})
	}

	return c.JSON(fiber.Map{"items": finalItems})
}
