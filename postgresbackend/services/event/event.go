package event

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	"ticpin-backend/services/bookingstatus"
	"ticpin-backend/utils"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func calculateMinPrice(categories []models.TicketCategory) float64 {
	if len(categories) == 0 {
		return 0
	}
	min := categories[0].Price
	for _, cat := range categories {
		if cat.Price < min {
			min = cat.Price
		}
	}
	return min
}

func normalizeEventKey(parts ...string) string {
	normalized := make([]string, 0, len(parts))
	for _, part := range parts {
		normalized = append(normalized, strings.ToLower(strings.TrimSpace(part)))
	}
	return strings.Join(normalized, "|")
}

func dedupeContactPeople(contacts []models.ContactPerson) []models.ContactPerson {
	if len(contacts) == 0 {
		return contacts
	}

	seen := map[string]int{}
	result := make([]models.ContactPerson, 0, len(contacts))
	for _, contact := range contacts {
		contact.Name = strings.TrimSpace(contact.Name)
		contact.Email = strings.TrimSpace(contact.Email)
		contact.Mobile = strings.TrimSpace(contact.Mobile)
		if contact.Email == "" && contact.Mobile == "" {
			continue
		}
		key := normalizeEventKey(contact.Email, contact.Mobile)
		if existingIndex, ok := seen[key]; ok {
			if result[existingIndex].Name == "" && contact.Name != "" {
				result[existingIndex].Name = contact.Name
			}
			continue
		}
		seen[key] = len(result)
		result = append(result, contact)
	}
	return result
}

func dedupeSalesContacts(contacts []models.SalesContact) []models.SalesContact {
	if len(contacts) == 0 {
		return contacts
	}

	seen := map[string]bool{}
	result := make([]models.SalesContact, 0, len(contacts))
	for _, contact := range contacts {
		contact.Email = strings.TrimSpace(contact.Email)
		contact.Mobile = strings.TrimSpace(contact.Mobile)
		if contact.Email == "" && contact.Mobile == "" {
			continue
		}
		key := normalizeEventKey(contact.Email, contact.Mobile)
		if seen[key] {
			continue
		}
		seen[key] = true
		result = append(result, contact)
	}
	return result
}

func dedupeArtists(artists []models.Artist) []models.Artist {
	if len(artists) == 0 {
		return artists
	}

	seen := map[string]bool{}
	result := make([]models.Artist, 0, len(artists))
	for _, artist := range artists {
		artist.Name = strings.TrimSpace(artist.Name)
		artist.ImageURL = strings.TrimSpace(artist.ImageURL)
		artist.Description = strings.TrimSpace(artist.Description)
		if artist.Name == "" {
			continue
		}
		key := normalizeEventKey(artist.Name + "|" + artist.ImageURL + "|" + artist.Description)
		if seen[key] {
			continue
		}
		seen[key] = true
		result = append(result, artist)
	}
	return result
}

func dedupeTicketCategories(categories []models.TicketCategory) []models.TicketCategory {
	if len(categories) == 0 {
		return categories
	}

	seen := map[string]bool{}
	result := make([]models.TicketCategory, 0, len(categories))
	for _, category := range categories {
		category.Name = strings.TrimSpace(category.Name)
		category.ImageURL = strings.TrimSpace(category.ImageURL)
		if category.Name == "" {
			continue
		}
		key := normalizeEventKey(category.Name)
		if seen[key] {
			continue
		}
		seen[key] = true
		result = append(result, category)
	}
	return result
}

func getLocalAvailability(eventID string) (map[string]int, error) {
	result := map[string]int{}

	type CatSum struct {
		Category string
		Total    int
	}
	var sums []CatSum
	err := config.DB.Table("booking_tickets").
		Select("booking_tickets.category, SUM(booking_tickets.quantity) as total").
		Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
		Where("bookings.event_id = ? AND bookings.status IN ?", eventID, bookingstatus.SaleStatuses()).
		Group("booking_tickets.category").
		Scan(&sums).Error
	if err != nil {
		return nil, err
	}

	for _, sum := range sums {
		result[sum.Category] = sum.Total
	}

	var activeReservations []models.EventReservation
	err = config.DB.Preload("Tickets").Where(
		"event_id = ? AND expires_at > ? AND (booking_id IS NULL OR booking_id = '')",
		eventID, time.Now(),
	).Find(&activeReservations).Error
	if err == nil {
		for _, res := range activeReservations {
			for _, tk := range res.Tickets {
				result[tk.Category] += tk.Quantity
			}
		}
	}

	return result, nil
}

// getAvailabilityForEvents loads booked + locked quantities for many events in
// two queries. The list endpoints previously ran getLocalAvailability per event
// (two queries each), which dominated latency against a remote database.
func getAvailabilityForEvents(eventIDs []string) map[string]map[string]int {
	result := make(map[string]map[string]int, len(eventIDs))
	if len(eventIDs) == 0 {
		return result
	}

	type availabilityRow struct {
		EventID  string
		Category string
		Total    int
	}

	var booked []availabilityRow
	if err := config.DB.Table("booking_tickets").
		Select("bookings.event_id as event_id, booking_tickets.category as category, SUM(booking_tickets.quantity) as total").
		Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
		Where("bookings.event_id IN ? AND bookings.status IN ?", eventIDs, bookingstatus.SaleStatuses()).
		Group("bookings.event_id, booking_tickets.category").
		Scan(&booked).Error; err == nil {
		for _, row := range booked {
			if result[row.EventID] == nil {
				result[row.EventID] = map[string]int{}
			}
			result[row.EventID][row.Category] += row.Total
		}
	}

	var locked []availabilityRow
	if err := config.DB.Table("reservation_tickets").
		Select("event_reservations.event_id as event_id, reservation_tickets.category as category, SUM(reservation_tickets.quantity) as total").
		Joins("JOIN event_reservations ON event_reservations.id = reservation_tickets.reservation_id").
		Where(
			"event_reservations.event_id IN ? AND event_reservations.expires_at > ? AND (event_reservations.booking_id IS NULL OR event_reservations.booking_id = '')",
			eventIDs, time.Now(),
		).
		Group("event_reservations.event_id, reservation_tickets.category").
		Scan(&locked).Error; err == nil {
		for _, row := range locked {
			if result[row.EventID] == nil {
				result[row.EventID] = map[string]int{}
			}
			result[row.EventID][row.Category] += row.Total
		}
	}

	return result
}

// refreshPricingForEvents recalculates price_starts_from / sold-out for a page of
// events using a single batched availability lookup.
func refreshPricingForEvents(events []models.Event) {
	if len(events) == 0 {
		return
	}
	ids := make([]string, len(events))
	for i := range events {
		ids[i] = events[i].ID
	}
	availability := getAvailabilityForEvents(ids)
	for i := range events {
		applyDynamicPriceStartsFrom(&events[i], availability[events[i].ID])
	}
}

func UpdateDynamicPriceStartsFrom(e *models.Event) {
	bookedMap, err := getLocalAvailability(e.ID)
	if err != nil {
		bookedMap = map[string]int{}
	}
	applyDynamicPriceStartsFrom(e, bookedMap)
}

// applyDynamicPriceStartsFrom is the pure part of UpdateDynamicPriceStartsFrom:
// it needs the booked/locked quantities but never queries.
func applyDynamicPriceStartsFrom(e *models.Event, bookedMap map[string]int) {
	if bookedMap == nil {
		bookedMap = map[string]int{}
	}

	hasAvailable := false
	hasAnyAvailability := false
	hasInventory := false
	var minPrice float64

	// 1. Check ticket categories table
	for _, cat := range e.TicketCategories {
		hasInventory = true
		booked := bookedMap[cat.Name]
		available := cat.Capacity <= 0 || booked < cat.Capacity
		if available {
			hasAnyAvailability = true
		}
		if cat.Price <= 0 {
			continue
		}
		if available {
			if !hasAvailable || cat.Price < minPrice {
				minPrice = cat.Price
				hasAvailable = true
			}
		}
	}

	// 2. Check layout json elements if layout based
	if e.IsLayoutBased && e.LayoutJSON != "" {
		var layout struct {
			Elements []map[string]interface{} `json:"elements"`
		}
		if err := json.Unmarshal([]byte(e.LayoutJSON), &layout); err == nil {
			for _, el := range layout.Elements {
				if el["type"] == "section" {
					priceVal, hasPrice := el["price"]
					name, _ := el["name"].(string)
					capacityVal, hasCap := el["capacity"]
					if hasPrice {
						var price float64
						switch v := priceVal.(type) {
						case float64:
							price = v
						case int:
							price = float64(v)
						case int64:
							price = float64(v)
						case string:
							price, _ = strconv.ParseFloat(v, 64)
						}
						if hasPrice {
							hasInventory = true
							var capVal int
							if hasCap {
								switch v := capacityVal.(type) {
								case float64:
									capVal = int(v)
								case int:
									capVal = v
								case int64:
									capVal = int(v)
								}
							}
							var availVal int = capVal
							if aVal, hasA := el["available"]; hasA && aVal != nil {
								switch v := aVal.(type) {
								case float64:
									availVal = int(v)
								case int:
									availVal = v
								case int64:
									availVal = int(v)
								}
							}
							sectionAvailable := (capVal <= 0 && availVal >= 999999) || float64(bookedMap[name]) < float64(availVal)
							if sectionAvailable {
								hasAnyAvailability = true
							}
							if price > 0 && sectionAvailable {
								if !hasAvailable || price < minPrice {
									minPrice = price
									hasAvailable = true
								}
							}
						}
					}
				}
			}
		}
	}

	if hasAvailable {
		e.PriceStartsFrom = minPrice
	} else if len(e.TicketCategories) > 0 || (e.IsLayoutBased && e.LayoutJSON != "") {
		e.PriceStartsFrom = 0
	}

	// Only claim "sold out" when the event actually publishes inventory and none
	// of it is left. Events without categories or a layout keep SoldOut = false.
	e.SoldOut = hasInventory && !hasAnyAvailability
}

func UpdateLayoutAvailability(e *models.Event) {
	if !e.IsLayoutBased || e.LayoutJSON == "" {
		return
	}

	var layout struct {
		Elements []map[string]interface{} `json:"elements"`
	}
	if err := json.Unmarshal([]byte(e.LayoutJSON), &layout); err != nil {
		return
	}

	// Fetch live availability
	bookedMap, err := bookingsvc.GetAvailability(e.ID)
	if err != nil {
		return
	}

	updated := false
	for _, el := range layout.Elements {
		if el["type"] == "section" && el["sectionType"] == "class" {
			name, _ := el["name"].(string)
			if name == "" {
				continue
			}

			var capacity float64
			if capacityVal, hasCap := el["capacity"]; hasCap {
				switch v := capacityVal.(type) {
				case float64:
					capacity = v
				case int:
					capacity = float64(v)
				case int64:
					capacity = float64(v)
				}
			}

			var initialAvail float64 = capacity
			hasInitialAvail := false
			if availVal, hasAvail := el["available"]; hasAvail && availVal != nil {
				hasInitialAvail = true
				switch v := availVal.(type) {
				case float64:
					initialAvail = v
				case int:
					initialAvail = float64(v)
				case int64:
					initialAvail = float64(v)
				}
			}

			if capacity > 0 || hasInitialAvail {
				if initialAvail >= 999999 {
					el["available"] = 999999
				} else {
					booked := bookedMap[name]
					avail := initialAvail - float64(booked)
					if avail < 0 {
						avail = 0
					}
					el["available"] = int(avail)
				}
				updated = true
			} else {
				// Unlimited standing
				el["available"] = 999999
				updated = true
			}
		}
	}

	if updated {
		if data, err := json.Marshal(layout); err == nil {
			e.LayoutJSON = string(data)
		}
	}
}

func ValidateEventDates(ticketOpen, ticketClose *time.Time, eventStart *time.Time, eventEnd *time.Time) error {
	if ticketOpen != nil && ticketClose != nil {
		if !ticketOpen.Before(*ticketClose) {
			return errors.New("Ticket Open Date must be before Ticket Close Date")
		}
	}
	if ticketClose != nil && eventEnd != nil {
		if ticketClose.After(*eventEnd) {
			return errors.New("Ticket Close Date cannot be after Event End Date")
		}
	}
	if eventStart != nil && eventEnd != nil {
		if !eventStart.Before(*eventEnd) {
			return errors.New("Event Start Date must be before Event End Date")
		}
	}
	return nil
}

func NotifyEventScheduleChange(eventID string, eventName string, newStart time.Time, newEnd *time.Time) {
	var bookings []models.Booking
	err := config.DB.Select("DISTINCT user_email, user_name").Where("event_id = ? AND status IN ?", eventID, bookingstatus.SaleStatuses()).Find(&bookings).Error
	if err != nil {
		return
	}

	// Use a rate-limited concurrency worker pool to prevent SMTP/DNS provider throttling
	go func() {
		throttle := make(chan struct{}, 10) // Max 10 concurrent emails at once
		for _, b := range bookings {
			if b.UserEmail == "" {
				continue
			}
			throttle <- struct{}{} // Acquire token
			go func(email, name string) {
				defer func() { <-throttle }() // Release token
				title := "Event Schedule Update: " + eventName
				endStr := "N/A"
				if newEnd != nil {
					endStr = newEnd.In(time.Local).Format("02 Jan 2006 at 03:04 PM")
				}
				description := fmt.Sprintf("Dear %s,\n\nThe event '%s' has updated its schedule.\n\nNew Event Start: %s\nNew Event End: %s\n\nThank you for choosing Ticpin!",
					name, eventName, newStart.In(time.Local).Format("02 Jan 2006 at 03:04 PM"), endStr)

				// CRITICAL FIX #4: Log email errors instead of ignoring
				if err := config.SendNotificationEmail(email, title, description, ""); err != nil {
					fmt.Printf("[ERROR] Failed to notify %s (%s) about event '%s' schedule change: %v\n", name, email, eventName, err)
				}
			}(b.UserEmail, b.UserName)
		}
	}()
}

func Create(e *models.Event) error {
	var org models.Organizer
	if err := config.DB.Select("id", "is_verified", "event_status", "play_status", "dining_status").Where("id = ?", e.OrganizerID).First(&org).Error; err != nil {
		return errors.New("organizer not found")
	}
	if !org.IsVerified {
		return errors.New("organizer is not verified")
	}
	if org.CategoryStatus["events"] != "approved" {
		return errors.New("organizer is not approved for the events category")
	}

	e.ID = uuid.New().String()

	if e.EventEndDate == nil {
		defaultEndDate := e.Date.Add(24 * time.Hour)
		e.EventEndDate = &defaultEndDate
	}

	// Date Validations
	if err := ValidateEventDates(e.TicketOpenDate, e.TicketCloseDate, &e.Date, e.EventEndDate); err != nil {
		return err
	}

	// Generate unique slug
	slug := utils.Slugify(e.Name)
	if slug == "" {
		slug = "event-" + strings.Split(e.ID, "-")[0]
	}
	uniqueSlug := slug
	count := 0
	for {
		var exists int64
		config.DB.Model(&models.Event{}).Where("slug = ?", uniqueSlug).Count(&exists)
		if exists == 0 {
			break
		}
		count++
		uniqueSlug = fmt.Sprintf("%s-%d", slug, count)
	}
	e.Slug = uniqueSlug

	e.Artists = dedupeArtists(e.Artists)
	e.TicketCategories = dedupeTicketCategories(e.TicketCategories)
	e.PointsOfContact = dedupeContactPeople(e.PointsOfContact)
	e.SalesNotifications = dedupeSalesContacts(e.SalesNotifications)

	if len(e.TicketCategories) > 0 {
		e.PriceStartsFrom = calculateMinPrice(e.TicketCategories)
	}

	if e.Status == "" {
		e.Status = "draft"
	}
	e.CreatedAt = time.Now()
	e.UpdatedAt = time.Now()

	err := config.DB.Create(e).Error
	if err == nil {
		cacheManager := cache.NewCacheManager()
		cacheManager.InvalidateEntityType("event")
	}
	return err
}

func GetAll(category string, artist string, limit int, after string) ([]models.Event, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	cacheManager := cache.NewCacheManager()
	cacheParams := []interface{}{category, artist, limit, after}
	if cached, found := cacheManager.GetList("event", cacheParams); found {
		if cachedList, ok := cached.([]models.Event); ok {
			refreshPricingForEvents(cachedList)
			nextCursor := ""
			if len(cachedList) > 0 && len(cachedList) >= limit {
				nextCursor = cachedList[len(cachedList)-1].ID
			}
			return cachedList, nextCursor, nil
		}
	}

	now := time.Now()
	// Only show events that are not expired (event end date has not passed)
	query := config.DB.Where("status = ? AND is_canceled = ? AND (coalesce(event_end_date, date) > ?)", "approved", false, now)
	if category != "" && strings.ToLower(category) != "all" {
		query = query.Where("LOWER(category) = LOWER(?)", category)
	}
	if artist != "" {
		query = query.Joins("JOIN artists ON artists.event_id = events.id").Where("artists.name ILIKE ?", "%"+artist+"%")
	}
	if after != "" {
		query = query.Where("events.id > ?", after)
	}
	var events []models.Event
	// Public cards only need booking and display data. Private payout and
	// contact associations are intentionally not loaded on this endpoint.
	err := query.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Order("events.id ASC").Limit(limit).Find(&events).Error
	if err != nil {
		return nil, "", err
	}

	refreshPricingForEvents(events)

	nextCursor := ""
	if len(events) > 0 && len(events) >= limit {
		nextCursor = events[len(events)-1].ID
	}

	if len(events) > 0 {
		cacheManager.SetList("event", cacheParams, events, 10*time.Second)
	}

	return events, nextCursor, nil
}

// GetAllForMobile lists publicly viewable events with optional city, artist and
// date filters. It stays separate from GetAll because mobile also filters by a
// real city column, while GetAll's artist argument filters by artist name.
func GetAllForMobile(category, city, date, artist string, limit int, after string) ([]models.Event, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}

	now := time.Now()
	query := config.DB.Where("status = ? AND is_canceled = ? AND (coalesce(event_end_date, date) > ?)", "approved", false, now)
	if category != "" && strings.ToLower(category) != "all" {
		query = query.Where("LOWER(category) = LOWER(?)", category)
	}
	if city != "" {
		query = query.Where("LOWER(TRIM(city)) = LOWER(TRIM(?))", city)
	}
	if artist != "" {
		query = query.Joins("JOIN artists ON artists.event_id = events.id").Where("artists.name ILIKE ?", "%"+artist+"%")
	}
	if date != "" {
		// Event dates are stored as timestamptz; compare in the app's timezone.
		query = query.Where("(date AT TIME ZONE 'Asia/Kolkata')::date = ?::date", date)
	}
	if after != "" {
		query = query.Where("events.id > ?", after)
	}

	var events []models.Event
	err := query.
		Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).
		Preload("TicketCategories").
		Order("events.id ASC").
		Limit(limit).
		Find(&events).Error
	if err != nil {
		return nil, "", err
	}

	refreshPricingForEvents(events)

	nextCursor := ""
	if len(events) > 0 && len(events) >= limit {
		nextCursor = events[len(events)-1].ID
	}

	return events, nextCursor, nil
}

func GetAllForAdmin(category string, limit int, after string) ([]models.Event, string, error) {
	query := config.DB.Model(&models.Event{})
	if category != "" && category != "all" {
		query = query.Where("category = ?", category)
	}
	if after != "" {
		query = query.Where("events.id > ?", after)
	}

	if limit <= 0 || limit > 100 {
		limit = 20
	}

	var events []models.Event
	err := query.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Order("events.id ASC").Limit(limit).Find(&events).Error
	if err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(events) >= limit {
		nextCursor = events[len(events)-1].ID
	}

	return events, nextCursor, nil
}

func GetByID(id string, bypassCache bool) (*models.Event, error) {
	cacheKey := "event:" + id
	if !bypassCache {
		if val, ok := cache.GlobalCache.Get(cacheKey); ok {
			if e, ok := val.(*models.Event); ok {
				UpdateDynamicPriceStartsFrom(e)
				UpdateLayoutAvailability(e)
				return e, nil
			}
		}
	}

	var e models.Event
	err := config.DB.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("id = ? OR slug = ?", id, id).First(&e).Error
	if err != nil {
		err = config.DB.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("name = ?", id).First(&e).Error
		if err != nil {
			targetSlug := utils.Slugify(id)
			chunks := strings.Split(targetSlug, "-")
			var filteredChunks []string
			for _, c := range chunks {
				if len(c) > 0 {
					filteredChunks = append(filteredChunks, c)
				}
			}

			var list []struct {
				ID   string
				Name string
			}
			var listErr error
			if len(filteredChunks) > 0 {
				queryPattern := "%" + strings.Join(filteredChunks, "%") + "%"
				listErr = config.DB.Model(&models.Event{}).Select("id", "name").Where("LOWER(name) LIKE ?", queryPattern).Limit(50).Find(&list).Error
			} else {
				listErr = config.DB.Model(&models.Event{}).Select("id", "name").Limit(50).Find(&list).Error
			}

			if listErr == nil {
				var candidateIDs []string
				for _, item := range list {
					if utils.Slugify(item.Name) == targetSlug {
						candidateIDs = append(candidateIDs, item.ID)
					}
				}
				if len(candidateIDs) > 0 {
					var candidates []models.Event
					err = config.DB.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").
						Where("id IN ?", candidateIDs).
						Order("CASE WHEN status = 'approved' THEN 0 ELSE 1 END, CASE WHEN is_canceled = false THEN 0 ELSE 1 END, date DESC").
						Find(&candidates).Error
					if err == nil && len(candidates) > 0 {
						e = candidates[0]
					} else if err == nil {
						err = gorm.ErrRecordNotFound
					}
				} else {
					err = gorm.ErrRecordNotFound
				}
			} else {
				err = listErr
			}

			if err != nil {
				return nil, err
			}
		}
	}

	if e.ID != "" {
		cache.GlobalCache.Set("event:"+e.ID, &e, cache.TTLMedium)
	}
	if e.Slug != "" {
		cache.GlobalCache.Set("event:"+e.Slug, &e, cache.TTLMedium)
	}
	cache.GlobalCache.Set(cacheKey, &e, cache.TTLMedium)

	UpdateDynamicPriceStartsFrom(&e)
	UpdateLayoutAvailability(&e)
	return &e, nil
}

func GetByName(name string) (*models.Event, error) {
	var e models.Event
	if err := config.DB.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("name = ?", name).First(&e).Error; err != nil {
		return nil, err
	}
	UpdateDynamicPriceStartsFrom(&e)
	return &e, nil
}

func GetByOrganizer(organizerID string) ([]models.Event, error) {
	var events []models.Event
	if err := config.DB.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("organizer_id = ?", organizerID).Find(&events).Error; err != nil {
		return nil, err
	}
	refreshPricingForEvents(events)
	return events, nil
}

func ticketCategoriesChanged(original, updated []models.TicketCategory) bool {
	if len(original) != len(updated) {
		return true
	}
	for i := range original {
		if original[i].Name != updated[i].Name || original[i].Price != updated[i].Price ||
			original[i].Capacity != updated[i].Capacity || original[i].ImageURL != updated[i].ImageURL ||
			original[i].HasImage != updated[i].HasImage {
			return true
		}
	}
	return false
}

func Update(id string, organizerID string, update *models.Event, suppliedFields map[string]json.RawMessage) error {
	tx := config.DB.Begin()
	if tx.Error != nil {
		return tx.Error
	}
	committed := false
	defer func() {
		if !committed {
			tx.Rollback()
		}
	}()

	var original models.Event
	if err := tx.Preload("Artists", func(db *gorm.DB) *gorm.DB { return db.Order("artists.order_number ASC, artists.id ASC") }).Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("id = ? AND organizer_id = ?", id, organizerID).First(&original).Error; err != nil {
		return errors.New("event not found or not owned by this organizer")
	}
	previous := original
	cleanCategories := update.TicketCategories
	ticketCategoriesAreChanged := false
	if update.TicketCategories != nil {
		cleanCategories = dedupeTicketCategories(update.TicketCategories)
		ticketCategoriesAreChanged = ticketCategoriesChanged(previous.TicketCategories, cleanCategories)
	}

	// Date updates and validations
	// Lock validation: Start Date has already passed
	if original.Date.Before(time.Now()) {
		if !update.Date.IsZero() && !update.Date.Equal(original.Date) {
			// They are trying to change it. We only allow rescheduling to a FUTURE date.
			if update.Date.Before(time.Now()) {
				return errors.New("Event Start Date has already passed and can only be updated to a future date (Reschedule)")
			}
		}
	}

	// Lock validation: End Date has already passed
	if original.EventEndDate != nil && original.EventEndDate.Before(time.Now()) {
		if update.EventEndDate != nil && !update.EventEndDate.Equal(*original.EventEndDate) {
			// They are trying to change it. We only allow extension to a FUTURE date.
			if update.EventEndDate.Before(time.Now()) {
				return errors.New("Event End Date has already passed and can only be updated to a future date (Extend)")
			}
		}
	}

	// Check prospective dates validity
	var startToCheck time.Time
	if !update.Date.IsZero() {
		startToCheck = update.Date
	} else {
		startToCheck = original.Date
	}

	var openToCheck *time.Time
	if _, supplied := suppliedFields["ticket_open_date"]; supplied && string(suppliedFields["ticket_open_date"]) == "null" {
		openToCheck = nil
	} else if update.TicketOpenDate != nil {
		openToCheck = update.TicketOpenDate
	} else {
		openToCheck = original.TicketOpenDate
	}

	var closeToCheck *time.Time
	if _, supplied := suppliedFields["ticket_close_date"]; supplied && string(suppliedFields["ticket_close_date"]) == "null" {
		closeToCheck = nil
	} else if update.TicketCloseDate != nil {
		closeToCheck = update.TicketCloseDate
	} else {
		closeToCheck = original.TicketCloseDate
	}

	var endToCheck *time.Time
	if _, supplied := suppliedFields["event_end_date"]; supplied && string(suppliedFields["event_end_date"]) == "null" {
		endToCheck = nil
	} else if update.EventEndDate != nil {
		endToCheck = update.EventEndDate
	} else {
		endToCheck = original.EventEndDate
	}

	if err := ValidateEventDates(openToCheck, closeToCheck, &startToCheck, endToCheck); err != nil {
		return err
	}

	// Check if dates have shifted to trigger notifications
	dateChanged := false
	if !update.Date.IsZero() && !update.Date.Equal(original.Date) {
		dateChanged = true
	}
	if update.EventEndDate != nil && (original.EventEndDate == nil || !update.EventEndDate.Equal(*original.EventEndDate)) {
		dateChanged = true
	}

	if update.Name != "" && update.Name != original.Name {
		original.Name = update.Name
		slug := utils.Slugify(update.Name)
		if slug == "" {
			slug = "event-" + strings.Split(original.ID, "-")[0]
		}
		uniqueSlug := slug
		count := 0
		for {
			var exists int64
			tx.Model(&models.Event{}).Where("slug = ? AND id != ?", uniqueSlug, original.ID).Count(&exists)
			if exists == 0 {
				break
			}
			count++
			uniqueSlug = fmt.Sprintf("%s-%d", slug, count)
		}
		original.Slug = uniqueSlug
	}

	if original.Slug == "" {
		slug := utils.Slugify(original.Name)
		if slug == "" {
			slug = "event-" + strings.Split(original.ID, "-")[0]
		}
		uniqueSlug := slug
		count := 0
		for {
			var exists int64
			tx.Model(&models.Event{}).Where("slug = ? AND id != ?", uniqueSlug, original.ID).Count(&exists)
			if exists == 0 {
				break
			}
			count++
			uniqueSlug = fmt.Sprintf("%s-%d", slug, count)
		}
		original.Slug = uniqueSlug
	}

	if _, ok := suppliedFields["category"]; ok {
		original.Category = update.Category
	}
	if _, ok := suppliedFields["sub_category"]; ok {
		original.SubCategory = update.SubCategory
	}
	if _, ok := suppliedFields["city"]; ok {
		original.City = update.City
	}
	if !update.Date.IsZero() {
		original.Date = update.Date
	}
	if raw, supplied := suppliedFields["ticket_open_date"]; supplied && string(raw) == "null" {
		original.TicketOpenDate = nil
	} else if update.TicketOpenDate != nil {
		original.TicketOpenDate = update.TicketOpenDate
	}
	if raw, supplied := suppliedFields["ticket_close_date"]; supplied && string(raw) == "null" {
		original.TicketCloseDate = nil
	} else if update.TicketCloseDate != nil {
		original.TicketCloseDate = update.TicketCloseDate
	}
	if raw, supplied := suppliedFields["event_end_date"]; supplied && string(raw) == "null" {
		original.EventEndDate = nil
	} else if update.EventEndDate != nil {
		original.EventEndDate = update.EventEndDate
	} else if original.EventEndDate == nil {
		defaultEndDate := original.Date.Add(24 * time.Hour)
		original.EventEndDate = &defaultEndDate
	}
	if _, ok := suppliedFields["timezone"]; ok {
		original.Timezone = update.Timezone
	}
	if _, ok := suppliedFields["total_tickets_available"]; ok {
		original.TotalTicketsAvailable = update.TotalTicketsAvailable
	}
	if _, ok := suppliedFields["is_sales_paused"]; ok {
		original.IsSalesPaused = update.IsSalesPaused
	}
	if _, ok := suppliedFields["is_canceled"]; ok {
		original.IsCanceled = update.IsCanceled
	}
	if _, ok := suppliedFields["is_layout_based"]; ok {
		original.IsLayoutBased = update.IsLayoutBased
		if !update.IsLayoutBased {
			original.LayoutJSON = ""
		}
	}
	if _, ok := suppliedFields["layout_json"]; ok && original.IsLayoutBased {
		original.LayoutJSON = update.LayoutJSON
	}

	if _, ok := suppliedFields["time"]; ok {
		original.Time = update.Time
	}
	if _, ok := suppliedFields["duration"]; ok {
		original.Duration = update.Duration
	}
	if _, ok := suppliedFields["venue_name"]; ok {
		original.VenueName = update.VenueName
	}
	if _, ok := suppliedFields["venue_address"]; ok {
		original.VenueAddress = update.VenueAddress
	}
	if _, ok := suppliedFields["google_map_link"]; ok {
		original.GoogleMapLink = update.GoogleMapLink
	}
	if _, ok := suppliedFields["instagram_link"]; ok {
		original.InstagramLink = update.InstagramLink
	}
	if _, ok := suppliedFields["portrait_image_url"]; ok {
		original.PortraitImageURL = update.PortraitImageURL
	}
	if _, ok := suppliedFields["landscape_image_url"]; ok {
		original.LandscapeImageURL = update.LandscapeImageURL
	}
	if _, ok := suppliedFields["card_video_url"]; ok {
		original.CardVideoURL = update.CardVideoURL
	}
	if _, ok := suppliedFields["gallery_urls"]; ok {
		original.GalleryURLs = update.GalleryURLs
	}
	if _, ok := suppliedFields["guide"]; ok {
		update.Guide.ID = original.Guide.ID
		update.Guide.EventID = original.ID
		original.Guide = update.Guide
	}
	if _, ok := suppliedFields["event_instructions"]; ok {
		original.EventInstructions = update.EventInstructions
	}
	if _, ok := suppliedFields["youtube_video_url"]; ok {
		original.YoutubeVideoURL = update.YoutubeVideoURL
	}
	if _, ok := suppliedFields["prohibited_items"]; ok {
		original.ProhibitedItems = update.ProhibitedItems
	}
	if update.FAQs != nil {
		if err := tx.Unscoped().Where("event_id = ?", original.ID).Delete(&models.FAQ{}).Error; err != nil {
			return err
		}
		original.FAQs = nil
		if len(update.FAQs) > 0 {
			if err := tx.Model(&original).Association("FAQs").Append(update.FAQs); err != nil {
				return err
			}
		}
	}
	if update.Artists != nil {
		cleanArtists := dedupeArtists(update.Artists)
		if err := tx.Unscoped().Where("event_id = ?", original.ID).Delete(&models.Artist{}).Error; err != nil {
			return err
		}
		original.Artists = nil
		if len(cleanArtists) > 0 {
			if err := tx.Model(&original).Association("Artists").Append(cleanArtists); err != nil {
				return err
			}
		}
	}
	if update.TicketCategories != nil {
		// CRITICAL FIX #3: Enforce TotalTicketsAvailable
		totalCapacity := 0
		for _, cat := range cleanCategories {
			totalCapacity += cat.Capacity
		}

		totalTickets := update.TotalTicketsAvailable
		if totalTickets == 0 {
			totalTickets = original.TotalTicketsAvailable
		}

		// Removed validation: it is perfectly valid for sum of categories (totalCapacity) to exceed totalTickets (shared venue capacity)

		// Retain removed categories as soft-deleted history so existing booking
		// ticket rows continue to reference their original category metadata.
		if err := tx.Where("event_id = ?", original.ID).Delete(&models.TicketCategory{}).Error; err != nil {
			return err
		}

		// Insert the new ones
		original.TicketCategories = nil
		if len(cleanCategories) > 0 {
			for i := range cleanCategories {
				cleanCategories[i].ID = 0
				cleanCategories[i].EventID = original.ID
			}
			if err := tx.Model(&original).Association("TicketCategories").Append(cleanCategories); err != nil {
				return err
			}
			original.PriceStartsFrom = calculateMinPrice(cleanCategories)
		} else {
			original.PriceStartsFrom = 0
		}
	}
	if _, ok := suppliedFields["payment"]; ok {
		update.Payment.ID = original.Payment.ID
		update.Payment.EventID = original.ID
		original.Payment = update.Payment
	}
	if update.PointsOfContact != nil {
		cleanContacts := dedupeContactPeople(update.PointsOfContact)
		if err := tx.Unscoped().Where("event_id = ?", original.ID).Delete(&models.ContactPerson{}).Error; err != nil {
			return err
		}
		original.PointsOfContact = nil
		if len(cleanContacts) > 0 {
			if err := tx.Model(&original).Association("PointsOfContact").Append(cleanContacts); err != nil {
				return err
			}
		}
	}
	if update.SalesNotifications != nil {
		cleanSalesContacts := dedupeSalesContacts(update.SalesNotifications)
		if err := tx.Unscoped().Where("event_id = ?", original.ID).Delete(&models.SalesContact{}).Error; err != nil {
			return err
		}
		original.SalesNotifications = nil
		if len(cleanSalesContacts) > 0 {
			if err := tx.Model(&original).Association("SalesNotifications").Append(cleanSalesContacts); err != nil {
				return err
			}
		}
	}
	if _, ok := suppliedFields["description"]; ok {
		original.Description = update.Description
	}

	// Issue 65 Fix: Only reset status to pending if critical details changed
	criticalChange := false
	if !update.Date.IsZero() && !update.Date.Equal(previous.Date) {
		criticalChange = true
	}
	if _, supplied := suppliedFields["event_end_date"]; supplied && ((previous.EventEndDate == nil) != (original.EventEndDate == nil) || (original.EventEndDate != nil && !original.EventEndDate.Equal(*previous.EventEndDate))) {
		criticalChange = true
	}
	if update.Name != "" && update.Name != previous.Name {
		criticalChange = true
	}
	if _, ok := suppliedFields["venue_name"]; ok && update.VenueName != previous.VenueName {
		criticalChange = true
	}
	if _, ok := suppliedFields["venue_address"]; ok && update.VenueAddress != previous.VenueAddress {
		criticalChange = true
	}
	if ticketCategoriesAreChanged {
		criticalChange = true
	}
	if _, supplied := suppliedFields["ticket_open_date"]; supplied && ((previous.TicketOpenDate == nil) != (original.TicketOpenDate == nil) || (original.TicketOpenDate != nil && !original.TicketOpenDate.Equal(*previous.TicketOpenDate))) {
		criticalChange = true
	}
	if _, supplied := suppliedFields["ticket_close_date"]; supplied && ((previous.TicketCloseDate == nil) != (original.TicketCloseDate == nil) || (original.TicketCloseDate != nil && !original.TicketCloseDate.Equal(*previous.TicketCloseDate))) {
		criticalChange = true
	}

	original.UpdatedAt = time.Now()
	if criticalChange {
		original.Status = "pending"
	}

	// Use GORM's Select("*") with Updates to explicitly persist all fields (including zero-value pointers).
	// This ensures JSONB serializers run correctly for slices like GalleryURLs.
	err := tx.Model(&original).Select("*").Omit(
		"id", "organizer_id", "created_at", "deleted_at",
		"Guide", "Payment", "FAQs", "Artists", "TicketCategories", "PointsOfContact", "SalesNotifications",
	).Updates(original).Error
	if err == nil {
		// Save related entities separately
		if err := tx.Save(&original.Payment).Error; err != nil {
			return err
		}
		if err := tx.Save(&original.Guide).Error; err != nil {
			return err
		}
		if err := tx.Commit().Error; err != nil {
			return err
		}
		committed = true

		cacheManager := cache.NewCacheManager()
		cacheManager.InvalidateEntityType("event")

		// Trigger Attendee Notification asynchronously if schedule changed
		if dateChanged {
			go NotifyEventScheduleChange(original.ID, original.Name, original.Date, original.EventEndDate)
		}
	}
	return err
}

func Delete(id string, organizerID string) error {
	// CRITICAL FIX #2: Check for active bookings before deletion
	var bookingCount int64
	if err := config.DB.Model(&models.Booking{}).
		Where("event_id = ? AND status NOT IN ?", id, []string{"failed", "refunded", "cancelled"}).
		Count(&bookingCount).Error; err != nil {
		return err
	}

	if bookingCount > 0 {
		return errors.New(fmt.Sprintf("cannot delete event with %d active bookings - please cancel all tickets first", bookingCount))
	}

	res := config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).Delete(&models.Event{})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return errors.New("event not found or not owned by this organizer")
	}

	cacheManager := cache.NewCacheManager()
	cacheManager.InvalidateEntityType("event")

	return nil
}
