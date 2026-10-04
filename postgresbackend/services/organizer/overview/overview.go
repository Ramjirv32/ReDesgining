package overview

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	"time"

	"gorm.io/gorm"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

type StatCard struct {
	TotalTicketsSold    int64   `json:"totalTicketsSold"`
	OverallCapacity     float64 `json:"overallCapacity"`
	PageViews           int64   `json:"pageViews"`
	TotalRevenue        float64 `json:"totalRevenue"`
	TotalAmountPaid     float64 `json:"totalAmountPaid"`
	OrganizerNetRevenue float64 `json:"organizerNetRevenue"`
}

type DailySales struct {
	Date    string  `json:"date"`
	Sales   int64   `json:"sales"`
	Revenue float64 `json:"revenue"`
}

type EventDetail struct {
	Duration        string `json:"duration"`
	Location        string `json:"location"`
	ApprovalStatus  string `json:"approvalStatus"`
	VerifierStaff   int64  `json:"verifierStaff"`
	PlatformFeeRate string `json:"platformFeeRate"`
	PayoutAction    string `json:"payoutAction"`
}

type DemographicRow struct {
	Category  string `json:"category"`
	Booked    int64  `json:"booked"`
	CheckedIn int64  `json:"checkedIn"`
}

type ConversionPie struct {
	BookedTickets int64 `json:"bookedTickets"`
	OnlyViewed    int64 `json:"onlyViewed"`
}

type LocationRow struct {
	City  string `json:"city"`
	Count int64  `json:"count"`
}

type EarningRow struct {
	Category    string  `json:"category"`
	Price       float64 `json:"price"`
	BookingFee  float64 `json:"bookingFee"`
	BookingGst  float64 `json:"bookingGst"`
	TotalPaid   float64 `json:"totalPaid"`
	BasePrice   float64 `json:"basePrice"`
	TicketGst   float64 `json:"ticketGst"`
	Qty         int64   `json:"qty"`
	Gross       float64 `json:"gross"`
	PlatformFee float64 `json:"platformFee"`
	PlatformGst float64 `json:"platformGst"`
	OrgRevenue  float64 `json:"orgRevenue"`
}

type DashboardOverviewResponse struct {
	EventName    string           `json:"eventName"`
	Stats        StatCard         `json:"stats"`
	DailySales   []DailySales     `json:"dailySales"`
	Details      EventDetail      `json:"details"`
	Demographics []DemographicRow `json:"demographics"`
	Conversion   ConversionPie    `json:"conversion"`
	Locations    []LocationRow    `json:"locations"`
	Earnings     []EarningRow     `json:"earnings"`
}

// GetEventDashboardOverview retrieves overview statistics for an event owned by the organizer (or any event if admin)
func GetEventDashboardOverview(organizerID string, eventID string, isAdmin bool, bypassCache bool, dateRange ...*time.Time) (*DashboardOverviewResponse, error) {
	cacheKey := fmt.Sprintf("organizer_overview:dashboard:%s:%s", organizerID, eventID)
	if isAdmin {
		cacheKey = fmt.Sprintf("organizer_overview:dashboard:admin:%s", eventID)
	}

	if !bypassCache {
		if val, ok := cache.GlobalCache.Get(cacheKey); ok {
			if jsonBytes, err := json.Marshal(val); err == nil {
				var cachedResponse DashboardOverviewResponse
				if err := json.Unmarshal(jsonBytes, &cachedResponse); err == nil {
					return &cachedResponse, nil
				}
			}
		}
	}

	var event models.Event
	eventQuery := config.DB.Preload("TicketCategories").Where("id = ?", eventID)
	if !isAdmin && organizerID != "admin" && organizerID != "super_admin" {
		eventQuery = eventQuery.Where("organizer_id = ?", organizerID)
	}
	err := eventQuery.First(&event).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return &DashboardOverviewResponse{
				EventName: "No Active Event",
				Stats: StatCard{
					TotalTicketsSold:    0,
					OverallCapacity:     0.0,
					PageViews:           0,
					TotalRevenue:        0.0,
					TotalAmountPaid:     0.0,
					OrganizerNetRevenue: 0.0,
				},
				DailySales: []DailySales{},
				Details: EventDetail{
					Duration:        "0 Days",
					Location:        "No Location",
					ApprovalStatus:  "none",
					VerifierStaff:   0,
					PlatformFeeRate: "6%",
					PayoutAction:    "none",
				},
				Demographics: []DemographicRow{},
				Conversion:   ConversionPie{BookedTickets: 0, OnlyViewed: 0},
				Locations:    []LocationRow{},
				Earnings:     []EarningRow{},
			}, nil
		}
		return nil, err
	}

	// Only count real sold bookings; cancelled and refund-related rows should not inflate metrics.
	var bookings []models.Booking
	if err := config.DB.Session(&gorm.Session{SkipHooks: true}).Preload("Tickets").
		Where("event_id = ? AND status IN ?", event.ID, bookingstatus.SaleStatuses()).
		Find(&bookings).Error; err != nil {
		return nil, err
	}

	// Fetch checked-in records
	var verifiedBookings []models.VerifiedBooking
	if err := config.DB.Where("event_id = ?", event.ID).Find(&verifiedBookings).Error; err != nil {
		return nil, err
	}

	// 1. Calculate Stats
	var totalTicketsSold int64
	var totalAmountPaid float64
	var organizerNetRevenue float64
	for _, b := range bookings {
		totalAmountPaid += b.GrandTotal
		organizerNetRevenue += b.OrderAmount // Base Ticket Sales (Organizer revenue)
		for _, t := range b.Tickets {
			totalTicketsSold += int64(t.Quantity)
		}
	}
	totalAmountPaid = math.Round(totalAmountPaid*100) / 100
	organizerNetRevenue = math.Round(organizerNetRevenue*100) / 100
	totalRevenue := organizerNetRevenue

	var totalCapacity int64
	for _, cat := range event.TicketCategories {
		totalCapacity += int64(cat.Capacity)
	}

	overallCapacity := 0.0
	if totalCapacity > 0 {
		overallCapacity = (float64(totalTicketsSold) / float64(totalCapacity)) * 100
		overallCapacity = math.Round(overallCapacity*10) / 10
	}

	pageViews := totalTicketsSold * 3

	// 2. Daily Sales
	dailyMap := make(map[string]*DailySales)
	now := time.Now().In(istLoc)
	startDate := now.AddDate(0, 0, -29)
	endDate := now
	if len(dateRange) >= 2 && dateRange[0] != nil && dateRange[1] != nil {
		startDate = (*dateRange[0]).In(istLoc)
		endDate = (*dateRange[1]).In(istLoc)
	}
	numDays := int(endDate.Sub(startDate).Hours()/24) + 1
	if numDays < 1 {
		numDays = 1
	}
	if numDays > 366 {
		numDays = 366
		startDate = endDate.AddDate(0, 0, -365)
	}
	for i := numDays - 1; i >= 0; i-- {
		d := endDate.AddDate(0, 0, -i).Format("02 Jan")
		dailyMap[d] = &DailySales{Date: d, Sales: 0, Revenue: 0.0}
	}
	for _, b := range bookings {
		dateStr := b.BookedAt.In(istLoc).Format("02 Jan")
		if ds, ok := dailyMap[dateStr]; ok {
			var qty int64
			for _, t := range b.Tickets {
				qty += int64(t.Quantity)
			}
			ds.Sales += qty
			ds.Revenue += b.OrderAmount
		}
	}
	dailySalesList := []DailySales{}
	for i := numDays - 1; i >= 0; i-- {
		d := endDate.AddDate(0, 0, -i).Format("02 Jan")
		dailySalesList = append(dailySalesList, *dailyMap[d])
	}

	// 3. Details
	duration := event.Duration
	if duration == "" {
		duration = "N/A"
	}
	location := event.VenueName
	if location == "" {
		location = "N/A"
	}
	approvalStatus := event.Status
	if approvalStatus == "" {
		approvalStatus = "pending"
	}

	var verifierStaffCount int64
	var assignmentCount int64
	config.DB.Model(&models.VerifierEventAssignment{}).Where("organizer_id = ? AND event_id = ? AND is_active = ?", event.OrganizerID, event.ID, true).Count(&assignmentCount)
	if assignmentCount > 0 {
		verifierStaffCount = assignmentCount
	} else {
		config.DB.Model(&models.Verifier{}).Where("organizer_id = ? AND event_id = ?", event.OrganizerID, event.ID).Count(&verifierStaffCount)
	}

	details := EventDetail{
		Duration:        duration,
		Location:        location,
		ApprovalStatus:  approvalStatus,
		VerifierStaff:   verifierStaffCount,
		PlatformFeeRate: "6% Base Fee",
		PayoutAction:    "Direct Payout",
	}

	// 4. Demographics
	demographicsMap := make(map[string]*DemographicRow)
	for _, cat := range event.TicketCategories {
		demographicsMap[cat.Name] = &DemographicRow{Category: cat.Name, Booked: 0, CheckedIn: 0}
	}
	for _, b := range bookings {
		for _, t := range b.Tickets {
			if row, ok := demographicsMap[t.Category]; ok {
				row.Booked += int64(t.Quantity)
			} else {
				demographicsMap[t.Category] = &DemographicRow{Category: t.Category, Booked: int64(t.Quantity), CheckedIn: 0}
			}
		}
	}
	// Pre-build lookup map of booking_id -> Tickets from the bookings slice (O(1) lookup)
	bookingTicketsMap := make(map[string][]models.BookingTicket)
	for _, b := range bookings {
		bookingTicketsMap[b.BookingID] = b.Tickets
	}

	// Calculate CheckedIn values using our O(1) in-memory lookup map (N+1 query fixed!)
	for _, vb := range verifiedBookings {
		if vb.Status == "checked_in" {
			if tickets, ok := bookingTicketsMap[vb.BookingID]; ok {
				for _, t := range tickets {
					if row, ok := demographicsMap[t.Category]; ok {
						row.CheckedIn += int64(t.Quantity)
					}
				}
			}
		}
	}
	demographicsList := []DemographicRow{}
	for _, cat := range event.TicketCategories {
		if row, ok := demographicsMap[cat.Name]; ok {
			demographicsList = append(demographicsList, *row)
		}
	}

	// 5. Conversion Pie
	onlyViewed := pageViews - totalTicketsSold
	if onlyViewed < 0 {
		onlyViewed = 0
	}
	conversion := ConversionPie{
		BookedTickets: totalTicketsSold,
		OnlyViewed:    onlyViewed,
	}

	// 6. Locations
	cityMap := make(map[string]int64)
	for _, b := range bookings {
		city := b.City
		if city == "" {
			city = "Other"
		}
		cityMap[city]++
	}
	locationList := []LocationRow{}
	for city, count := range cityMap {
		locationList = append(locationList, LocationRow{City: city, Count: count})
	}
	if len(locationList) == 0 {
		locationList = []LocationRow{}
	}

	// 7. Earnings
	earningsList := []EarningRow{}
	for _, cat := range event.TicketCategories {
		var qty int64
		var catGross float64
		for _, b := range bookings {
			for _, t := range b.Tickets {
				if t.Category == cat.Name {
					qty += int64(t.Quantity)
					itemPrice := t.Price
					if itemPrice <= 0 {
						itemPrice = cat.Price
					}
					catGross += float64(t.Quantity) * itemPrice
				}
			}
		}
		gross := math.Round(catGross*100) / 100
		price := cat.Price
		bookingFeeInclusive := math.Round((gross*0.06)*100) / 100
		baseFee := math.Round((bookingFeeInclusive/1.18)*100) / 100
		gst := math.Round((bookingFeeInclusive-baseFee)*100) / 100
		totalPaid := gross + bookingFeeInclusive
		orgRevenue := gross

		earningsList = append(earningsList, EarningRow{
			Category:    cat.Name,
			Price:       price,
			BookingFee:  bookingFeeInclusive,
			BookingGst:  gst,
			TotalPaid:   totalPaid,
			BasePrice:   baseFee,
			TicketGst:   gst,
			Qty:         qty,
			Gross:       gross,
			PlatformFee: baseFee,
			PlatformGst: gst,
			OrgRevenue:  orgRevenue,
		})
	}

	res := &DashboardOverviewResponse{
		EventName: event.Name,
		Stats: StatCard{
			TotalTicketsSold:    totalTicketsSold,
			OverallCapacity:     overallCapacity,
			PageViews:           pageViews,
			TotalRevenue:        totalRevenue,
			TotalAmountPaid:     totalAmountPaid,
			OrganizerNetRevenue: organizerNetRevenue,
		},
		DailySales:   dailySalesList,
		Details:      details,
		Demographics: demographicsList,
		Conversion:   conversion,
		Locations:    locationList,
		Earnings:     earningsList,
	}

	// Cache the result for 10 seconds
	cache.GlobalCache.Set(cacheKey, res, 10*time.Second)

	return res, nil
}
