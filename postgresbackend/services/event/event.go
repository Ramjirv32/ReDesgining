package event

import (
	"errors"
	"fmt"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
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

func getLocalAvailability(eventID string) (map[string]int, error) {
	var bookings []models.Booking
	err := config.DB.Where("event_id = ? AND status IN ?", eventID, []string{"booked", "confirmed"}).Find(&bookings).Error
	if err != nil {
		return nil, err
	}

	result := map[string]int{}
	for _, bk := range bookings {
		for _, tk := range bk.Tickets {
			result[tk.Category] += tk.Quantity
		}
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
	if len(e.TicketCategories) == 0 {
		return
	}
	bookedMap, err := getLocalAvailability(e.ID)
	if err != nil {
		e.PriceStartsFrom = calculateMinPrice(e.TicketCategories)
		return
	}

	hasAvailable := false
	var minPrice float64
	for _, cat := range e.TicketCategories {
		booked := bookedMap[cat.Name]
		if cat.Capacity <= 0 || booked < cat.Capacity {
			if !hasAvailable || cat.Price < minPrice {
				minPrice = cat.Price
				hasAvailable = true
			}
		}
	}

	if hasAvailable {
		e.PriceStartsFrom = minPrice
	} else {
		e.PriceStartsFrom = calculateMinPrice(e.TicketCategories)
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
	err := config.DB.Select("DISTINCT user_email, user_name").Where("event_id = ? AND status IN ?", eventID, []string{"booked", "confirmed"}).Find(&bookings).Error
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

				_ = config.SendNotificationEmail(email, title, description, "")
			}(b.UserEmail, b.UserName)
		}
	}()
}

func Create(e *models.Event) error {
	var org models.Organizer
	if err := config.DB.Select("is_verified", "category_status").Where("id = ?", e.OrganizerID).First(&org).Error; err != nil {
		return errors.New("organizer not found")
	}
	if !org.IsVerified {
		return errors.New("organizer is not verified")
	}
	if org.CategoryStatus["events"] != "approved" {
		return errors.New("organizer is not approved for the events category")
	}

	// Date Validations
	if err := ValidateEventDates(e.TicketOpenDate, e.TicketCloseDate, &e.Date, e.EventEndDate); err != nil {
		return err
	}

	if len(e.TicketCategories) > 0 {
		e.PriceStartsFrom = calculateMinPrice(e.TicketCategories)
	}

	e.ID = uuid.New().String()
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

	query := config.DB.Where("status = ? AND (event_end_date IS NULL OR event_end_date > ?)", "approved", time.Now())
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
	err := query.Preload("Artists").Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Order("events.id ASC").Limit(limit).Find(&events).Error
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
		cacheManager.SetList("event", cacheParams, events, 10 * time.Second)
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
	err := query.Preload("Artists").Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Order("events.id ASC").Limit(limit).Find(&events).Error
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
				return e, nil
			}
		}
	}

	var e models.Event
	err := config.DB.Preload("Artists").Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("id = ?", id).First(&e).Error
	if err != nil {
		err = config.DB.Preload("Artists").Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("name = ?", id).First(&e).Error
		if err != nil {
			return nil, err
		}
	}

	cache.GlobalCache.Set(cacheKey, &e, 10 * time.Second)

	UpdateDynamicPriceStartsFrom(&e)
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
	if err := config.DB.Preload("Artists").Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("name = ?", name).First(&e).Error; err != nil {
		return nil, err
	}
	UpdateDynamicPriceStartsFrom(&e)
	return &e, nil
}

func GetByOrganizer(organizerID string) ([]models.Event, error) {
	var events []models.Event
	if err := config.DB.Preload("Artists").Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("organizer_id = ?", organizerID).Find(&events).Error; err != nil {
		return nil, err
	}
	for i := range events {
		UpdateDynamicPriceStartsFrom(&events[i])
	}
	return events, nil
}

func Update(id string, organizerID string, update *models.Event) error {
	var original models.Event
	if err := config.DB.Preload("Artists").Preload("TicketCategories").Preload("PointsOfContact").Preload("SalesNotifications").Preload("FAQs").Preload("Payment").Preload("Guide").Where("id = ? AND organizer_id = ?", id, organizerID).First(&original).Error; err != nil {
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

	if update.Name != "" {
		original.Name = update.Name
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
	}
	if update.Timezone != "" {
		original.Timezone = update.Timezone
	}
	original.TotalTicketsAvailable = update.TotalTicketsAvailable
	original.IsSalesPaused = update.IsSalesPaused
	original.IsCanceled = update.IsCanceled
	original.IsLayoutBased = update.IsLayoutBased
	if update.LayoutJSON != "" {
		original.LayoutJSON = update.LayoutJSON
	} else if !update.IsLayoutBased {
		original.LayoutJSON = ""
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
	if len(update.FAQs) > 0 {
		config.DB.Model(&original).Association("FAQs").Replace(update.FAQs)
	}
	if len(update.Artists) > 0 {
		config.DB.Model(&original).Association("Artists").Replace(update.Artists)
	}
	if len(update.TicketCategories) > 0 {
		config.DB.Model(&original).Association("TicketCategories").Replace(update.TicketCategories)
		original.PriceStartsFrom = calculateMinPrice(update.TicketCategories)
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
	if len(update.PointsOfContact) > 0 {
		config.DB.Model(&original).Association("PointsOfContact").Replace(update.PointsOfContact)
	}
	if len(update.SalesNotifications) > 0 {
		config.DB.Model(&original).Association("SalesNotifications").Replace(update.SalesNotifications)
	}
	// Guide fields updates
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
	if update.Description != "" {
		original.Description = update.Description
	}

	original.UpdatedAt = time.Now()
	original.Status = "pending"

	err := config.DB.Save(&original).Error
	if err == nil {
		config.DB.Save(&original.Payment)
		config.DB.Save(&original.Guide)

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
