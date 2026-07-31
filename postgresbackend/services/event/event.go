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

func UpdateDynamicPriceStartsFrom(e *models.Event) {
	bookedMap, err := getLocalAvailability(e.ID)
	if err != nil {
		bookedMap = map[string]int{}
	}

	hasAvailable := false
	var minPrice float64

	// 1. Check ticket categories table
	for _, cat := range e.TicketCategories {
		if cat.Price <= 0 {
			continue
		}
		booked := bookedMap[cat.Name]
		if cat.Capacity <= 0 || booked < cat.Capacity {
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
						if price > 0 {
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
							booked := bookedMap[name]
							if (capVal <= 0 && availVal >= 999999) || float64(booked) < float64(availVal) {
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
	} else if len(e.TicketCategories) > 0 {
		e.PriceStartsFrom = calculateMinPrice(e.TicketCategories)
	}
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
	if ticketOpen != nil && eventStart != nil {
		if !ticketOpen.Before(eventStart.Add(-24 * time.Hour)) {
			return errors.New("Ticket Open Date must be at least 1 day before the Event Start Date")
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
	cacheManager := cache.NewCacheManager()
	cacheParams := []interface{}{category, artist, limit, after}
	if cached, found := cacheManager.GetList("event", cacheParams); found {
		if cachedList, ok := cached.([]models.Event); ok {
			for i := range cachedList {
				UpdateDynamicPriceStartsFrom(&cachedList[i])
			}
			nextCursor := ""
			if len(cachedList) > 0 && len(cachedList) >= limit {
				nextCursor = cachedList[len(cachedList)-1].ID
			}
			return cachedList, nextCursor, nil
		}
	}

	query := config.DB.Where("status = ? AND (coalesce(event_end_date, date) > ?)", "approved", time.Now().Add(-24*time.Hour))
	if category != "" && category != "all" {
		query = query.Where("category = ?", category)
	}
	if artist != "" {
		query = query.Joins("JOIN artists ON artists.event_id = events.id").Where("artists.name ILIKE ?", "%"+artist+"%")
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

	for i := range events {
		UpdateDynamicPriceStartsFrom(&events[i])
	}

	nextCursor := ""
	if len(events) > 0 && len(events) >= limit {
		nextCursor = events[len(events)-1].ID
	}

	if len(events) > 0 {
		cacheManager.SetList("event", cacheParams, events, 10*time.Second)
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
	if len(events) > 0 {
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

	cache.GlobalCache.Set(cacheKey, &e, 10*time.Second)

	UpdateDynamicPriceStartsFrom(&e)
	UpdateLayoutAvailability(&e)
	return &e, nil
}

func GetEventOffers(eventIdentifier string) ([]models.EventOffer, error) {
	var offers []models.EventOffer
	now := time.Now()
	err := config.DB.Where("is_active = ? AND valid_until > ?", true, now).Find(&offers).Error
	if err != nil {
		return []models.EventOffer{}, nil
	}
	return offers, nil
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
	for i := range events {
		UpdateDynamicPriceStartsFrom(&events[i])
	}
	return events, nil
}

func Update(id string, organizerID string, update *models.Event) error {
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
	if update.TicketOpenDate != nil {
		openToCheck = update.TicketOpenDate
	} else {
		openToCheck = original.TicketOpenDate
	}

	var closeToCheck *time.Time
	if update.TicketCloseDate != nil {
		closeToCheck = update.TicketCloseDate
	} else {
		closeToCheck = original.TicketCloseDate
	}

	var endToCheck *time.Time
	if update.EventEndDate != nil {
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

	if update.Category != "" {
		original.Category = update.Category
	}
	if update.SubCategory != "" {
		original.SubCategory = update.SubCategory
	}
	if update.City != "" {
		original.City = update.City
	}
	if !update.Date.IsZero() {
		original.Date = update.Date
	}
	if update.TicketOpenDate != nil {
		original.TicketOpenDate = update.TicketOpenDate
	}
	if update.TicketCloseDate != nil {
		original.TicketCloseDate = update.TicketCloseDate
	}
	if update.EventEndDate != nil {
		original.EventEndDate = update.EventEndDate
	} else if original.EventEndDate == nil {
		defaultEndDate := original.Date.Add(24 * time.Hour)
		original.EventEndDate = &defaultEndDate
	}
	if update.Timezone != "" {
		original.Timezone = update.Timezone
	}
	original.TotalTicketsAvailable = update.TotalTicketsAvailable
	original.IsSalesPaused = update.IsSalesPaused
	original.IsCanceled = update.IsCanceled
	if original.IsLayoutBased {
		if update.LayoutJSON != "" {
			original.LayoutJSON = update.LayoutJSON
		}
		if !update.IsLayoutBased && update.TicketCategories == nil {
			original.IsLayoutBased = true
		} else if !update.IsLayoutBased {
			original.IsLayoutBased = false
			original.LayoutJSON = ""
		}
	} else {
		original.IsLayoutBased = update.IsLayoutBased
		if update.LayoutJSON != "" {
			original.LayoutJSON = update.LayoutJSON
		}
	}

	if update.Time != "" {
		original.Time = update.Time
	}
	if update.Duration != "" {
		original.Duration = update.Duration
	}
	if update.VenueName != "" {
		original.VenueName = update.VenueName
	}
	if update.VenueAddress != "" {
		original.VenueAddress = update.VenueAddress
	}
	if update.GoogleMapLink != "" {
		original.GoogleMapLink = update.GoogleMapLink
	}
	if update.InstagramLink != "" {
		original.InstagramLink = update.InstagramLink
	}
	if update.PortraitImageURL != "" {
		original.PortraitImageURL = update.PortraitImageURL
	}
	if update.LandscapeImageURL != "" {
		original.LandscapeImageURL = update.LandscapeImageURL
	}
	if update.CardVideoURL != "" {
		original.CardVideoURL = update.CardVideoURL
	}
	if len(update.GalleryURLs) > 0 {
		original.GalleryURLs = update.GalleryURLs
	}
	if update.Guide.MinAge > 0 {
		original.Guide.MinAge = update.Guide.MinAge
	}
	if len(update.Guide.Languages) > 0 {
		original.Guide.Languages = update.Guide.Languages
	}
	if update.Guide.TicketRequiredAboveAge > 0 {
		original.Guide.TicketRequiredAboveAge = update.Guide.TicketRequiredAboveAge
	}
	if update.Guide.VenueType != "" {
		original.Guide.VenueType = update.Guide.VenueType
	}
	if update.Guide.AudienceType != "" {
		original.Guide.AudienceType = update.Guide.AudienceType
	}
	original.Guide.IsKidFriendly = update.Guide.IsKidFriendly
	original.Guide.IsPetFriendly = update.Guide.IsPetFriendly
	original.Guide.GatesOpenBefore = update.Guide.GatesOpenBefore
	if update.Guide.GatesOpenBeforeValue > 0 {
		original.Guide.GatesOpenBeforeValue = update.Guide.GatesOpenBeforeValue
	}
	if update.Guide.GatesOpenBeforeUnit != "" {
		original.Guide.GatesOpenBeforeUnit = update.Guide.GatesOpenBeforeUnit
	}
	if len(update.Guide.Facilities) > 0 {
		original.Guide.Facilities = update.Guide.Facilities
	}
	if update.EventInstructions != "" {
		original.EventInstructions = update.EventInstructions
	}
	if update.YoutubeVideoURL != "" {
		original.YoutubeVideoURL = update.YoutubeVideoURL
	}
	if len(update.ProhibitedItems) > 0 {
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
		cleanCategories := dedupeTicketCategories(update.TicketCategories)
		
		// CRITICAL FIX #3: Enforce TotalTicketsAvailable
		totalCapacity := 0
		for _, cat := range cleanCategories {
			totalCapacity += cat.Capacity
		}
		
		totalTickets := update.TotalTicketsAvailable
		if totalTickets == 0 {
			totalTickets = original.TotalTicketsAvailable
		}
		
		if totalTickets > 0 && totalCapacity > totalTickets {
			return fmt.Errorf("total ticket capacity (%d) cannot exceed total tickets available (%d)", totalCapacity, totalTickets)
		}
		
		// Explicitly hard-delete old categories since frontend strips IDs resulting in duplicates
		if err := tx.Unscoped().Where("event_id = ?", original.ID).Delete(&models.TicketCategory{}).Error; err != nil {
			return err
		}

		// Insert the new ones
		original.TicketCategories = nil
		if len(cleanCategories) > 0 {
			if err := tx.Model(&original).Association("TicketCategories").Append(cleanCategories); err != nil {
				return err
			}
			original.PriceStartsFrom = calculateMinPrice(cleanCategories)
		} else {
			original.PriceStartsFrom = 0
		}
	}
	if update.Payment.OrganizerName != "" {
		original.Payment.OrganizerName = update.Payment.OrganizerName
	}
	if update.Payment.GSTIN != "" {
		original.Payment.GSTIN = update.Payment.GSTIN
	}
	if update.Payment.AccountNumber != "" {
		original.Payment.AccountNumber = update.Payment.AccountNumber
	}
	if update.Payment.IFSC != "" {
		original.Payment.IFSC = update.Payment.IFSC
	}
	if update.Payment.AccountType != "" {
		original.Payment.AccountType = update.Payment.AccountType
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
	if update.Description != "" {
		original.Description = update.Description
	}

	// Issue 65 Fix: Only reset status to pending if critical details changed
	criticalChange := false
	if !update.Date.IsZero() && !update.Date.Equal(original.Date) {
		criticalChange = true
	}
	if update.EventEndDate != nil && (original.EventEndDate == nil || !update.EventEndDate.Equal(*original.EventEndDate)) {
		criticalChange = true
	}
	if update.Name != "" && update.Name != original.Name {
		criticalChange = true
	}
	if update.VenueName != "" && update.VenueName != original.VenueName {
		criticalChange = true
	}
	if update.VenueAddress != "" && update.VenueAddress != original.VenueAddress {
		criticalChange = true
	}
	if update.TicketCategories != nil {
		criticalChange = true
	}
	if update.TicketOpenDate != nil && (original.TicketOpenDate == nil || !update.TicketOpenDate.Equal(*original.TicketOpenDate)) {
		criticalChange = true
	}
	if update.TicketCloseDate != nil && (original.TicketCloseDate == nil || !update.TicketCloseDate.Equal(*original.TicketCloseDate)) {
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
