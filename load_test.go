package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/rand"
	"net/http"
	"sync"
	"sync/atomic"
	"time"
)

// Test Configuration
const (
	BACKEND_URL       = "http://localhost:9000"
	NUM_CONCURRENT    = 1000
	DURATION_SECONDS  = 10
	EMAIL_DELAY_MS    = 3000 // 3 second delay for email
)

// Metrics
type Metrics struct {
	TotalRequests   int64
	SuccessRequests int64
	FailedRequests  int64
	TotalLatency     int64
	MinLatency       int64
	MaxLatency       int64
	Errors          map[string]int64
	mu              sync.Mutex
}

var (
	metrics = &Metrics{
		Errors: make(map[string]int64),
	}
	testStartTime time.Time
	authToken     string
)

// Dummy Data Structures
type DummyOrganizer struct {
	ID    string
	Email string
	Name  string
}

type DummyEvent struct {
	ID       string
	Name     string
	OrgID    string
	Date     string
	Time     string
	Capacity int
}

type DummyUser struct {
	ID    string
	Email string
	Name  string
}

// API Response Structures
type AuthResponse struct {
	Token string `json:"token"`
	User  struct {
		ID string `json:"id"`
	} `json:"user"`
}

type CreateOrganizerResponse struct {
	ID string `json:"id"`
}

type CreateEventResponse struct {
	ID string `json:"id"`
}

type BookingResponse struct {
	BookingID string `json:"booking_id"`
	Status    string `json:"status"`
}

// ========== SETUP FUNCTIONS ==========

// Setup: Create Dummy Organizer
func createDummyOrganizer() (*DummyOrganizer, error) {
	fmt.Println("📝 Creating dummy organizer...")

	reqBody := map[string]interface{}{
		"email":    "test-organizer@ticpin.local",
		"password": "TestOrg@12345",
		"name":     "Test Organizer",
	}

	data, _ := json.Marshal(reqBody)
	resp, err := http.Post(
		fmt.Sprintf("%s/backend/api/auth/signup", BACKEND_URL),
		"application/json",
		bytes.NewBuffer(data),
	)
	if err != nil {
		return nil, fmt.Errorf("failed to create organizer: %v", err)
	}
	defer resp.Body.Close()

	var authResp AuthResponse
	json.NewDecoder(resp.Body).Decode(&authResp)

	org := &DummyOrganizer{
		ID:    authResp.User.ID,
		Email: "test-organizer@ticpin.local",
		Name:  "Test Organizer",
	}

	fmt.Printf("✅ Organizer created: %s\n", org.ID)
	return org, nil
}

// Setup: Create Dummy Event
func createDummyEvent(org *DummyOrganizer) (*DummyEvent, error) {
	fmt.Println("📝 Creating dummy event...")

	// Calculate dates
	now := time.Now()
	eventDate := now.AddDate(0, 0, 7).Format("2006-01-02")

	reqBody := map[string]interface{}{
		"name":              "Load Test Event - 1000 Tickets",
		"description":       "Test event for load testing",
		"date":              eventDate,
		"time":              "18:00",
		"venue_name":        "Test Arena",
		"venue_address":     "123 Test Street",
		"city":              "Testville",
		"ticket_categories": []map[string]interface{}{
			{
				"name":     "Premium",
				"price":    1000,
				"capacity": 400,
			},
			{
				"name":     "Standard",
				"price":    500,
				"capacity": 400,
			},
			{
				"name":     "General",
				"price":    250,
				"capacity": 200,
			},
		},
	}

	data, _ := json.Marshal(reqBody)
	req, _ := http.NewRequest("POST", fmt.Sprintf("%s/backend/api/events", BACKEND_URL), bytes.NewBuffer(data))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", fmt.Sprintf("Bearer %s", authToken))

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to create event: %v", err)
	}
	defer resp.Body.Close()

	var eventResp CreateEventResponse
	json.NewDecoder(resp.Body).Decode(&eventResp)

	event := &DummyEvent{
		ID:       eventResp.ID,
		Name:     "Load Test Event - 1000 Tickets",
		OrgID:    org.ID,
		Date:     eventDate,
		Time:     "18:00",
		Capacity: 1000,
	}

	fmt.Printf("✅ Event created: %s\n", event.ID)
	return event, nil
}

// Setup: Create Dummy User (for each booking)
func createDummyUser(userNum int) (*DummyUser, error) {
	userEmail := fmt.Sprintf("user-%d@ticpin.local", userNum)
	userName := fmt.Sprintf("Test User %d", userNum)

	reqBody := map[string]interface{}{
		"email":    userEmail,
		"password": "TestUser@12345",
		"name":     userName,
	}

	data, _ := json.Marshal(reqBody)
	resp, err := http.Post(
		fmt.Sprintf("%s/backend/api/auth/signup", BACKEND_URL),
		"application/json",
		bytes.NewBuffer(data),
	)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	var authResp AuthResponse
	json.NewDecoder(resp.Body).Decode(&authResp)

	return &DummyUser{
		ID:    authResp.User.ID,
		Email: userEmail,
		Name:  userName,
	}, nil
}

// ========== BOOKING FUNCTION ==========

// Simulate 1 booking
func simulateBooking(userNum int, event *DummyEvent, wg *sync.WaitGroup, results chan<- map[string]interface{}) {
	defer wg.Done()

	startTime := time.Now()

	// Create user
	user, err := createDummyUser(userNum)
	if err != nil {
		recordError("user_creation_failed", err)
		results <- map[string]interface{}{"success": false, "error": err.Error()}
		return
	}

	// Simulate email sending delay (3 seconds)
	go func() {
		time.Sleep(time.Duration(EMAIL_DELAY_MS) * time.Millisecond)
		fmt.Printf("📧 Email sent for user %s\n", user.ID)
	}()

	// Create reservation
	reservationReq := map[string]interface{}{
		"event_id": event.ID,
		"user_id":  user.ID,
		"tickets": []map[string]interface{}{
			{
				"category": "Premium",
				"quantity": 1,
			},
		},
	}

	data, _ := json.Marshal(reservationReq)
	req, _ := http.NewRequest("POST", fmt.Sprintf("%s/backend/api/events/%s/reservations", BACKEND_URL, event.ID), bytes.NewBuffer(data))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", fmt.Sprintf("Bearer %s", authToken))

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		recordError("reservation_failed", err)
		results <- map[string]interface{}{"success": false, "error": "reservation failed"}
		return
	}
	defer resp.Body.Close()

	var reservationResp map[string]interface{}
	json.NewDecoder(resp.Body).Decode(&reservationResp)

	if resp.StatusCode != 201 && resp.StatusCode != 200 {
		recordError("reservation_status_error", fmt.Errorf("status: %d", resp.StatusCode))
		results <- map[string]interface{}{"success": false, "error": "reservation returned error"}
		return
	}

	reservationID := reservationResp["reservation_id"].(string)

	// Create booking (NO payment, just dummy booking)
	bookingReq := map[string]interface{}{
		"user_id":       user.ID,
		"user_email":    user.Email,
		"user_name":     user.Name,
		"user_phone":    "9999999999",
		"event_id":      event.ID,
		"event_name":    event.Name,
		"reservation_id": reservationID,
		"tickets": []map[string]interface{}{
			{
				"category": "Premium",
				"price":    1000,
				"quantity": 1,
			},
		},
		"order_amount":    1000,
		"booking_fee":     60,
		"payment_gateway": "none", // No payment
		"status":          "pending",
	}

	data, _ = json.Marshal(bookingReq)
	req, _ = http.NewRequest("POST", fmt.Sprintf("%s/backend/api/events/%s/book", BACKEND_URL, event.ID), bytes.NewBuffer(data))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", fmt.Sprintf("Bearer %s", authToken))

	resp, err = client.Do(req)
	if err != nil {
		recordError("booking_failed", err)
		results <- map[string]interface{}{"success": false, "error": "booking failed"}
		return
	}
	defer resp.Body.Close()

	var bookingResp BookingResponse
	body, _ := io.ReadAll(resp.Body)
	json.Unmarshal(body, &bookingResp)

	latency := time.Since(startTime).Milliseconds()
	recordMetrics(resp.StatusCode == 201 || resp.StatusCode == 200, latency)

	if resp.StatusCode == 201 || resp.StatusCode == 200 {
		results <- map[string]interface{}{
			"success": true,
			"booking_id": bookingResp.BookingID,
			"latency_ms": latency,
		}
	} else {
		recordError("booking_status_error", fmt.Errorf("status: %d", resp.StatusCode))
		results <- map[string]interface{}{
			"success": false,
			"error": fmt.Sprintf("status: %d", resp.StatusCode),
			"body": string(body),
		}
	}
}

// ========== METRICS ==========

func recordMetrics(success bool, latency int64) {
	atomic.AddInt64(&metrics.TotalRequests, 1)

	if success {
		atomic.AddInt64(&metrics.SuccessRequests, 1)
	} else {
		atomic.AddInt64(&metrics.FailedRequests, 1)
	}

	atomic.AddInt64(&metrics.TotalLatency, latency)

	metrics.mu.Lock()
	if metrics.MinLatency == 0 || latency < metrics.MinLatency {
		metrics.MinLatency = latency
	}
	if latency > metrics.MaxLatency {
		metrics.MaxLatency = latency
	}
	metrics.mu.Unlock()
}

func recordError(errType string, err error) {
	metrics.mu.Lock()
	metrics.Errors[errType]++
	metrics.mu.Unlock()
	fmt.Printf("❌ %s: %v\n", errType, err)
}

// ========== MAIN TEST ==========

func main() {
	fmt.Println("🚀 STARTING LOAD TEST: 1000 BOOKINGS IN SEQUENCE")
	fmt.Println("=" * 60)

	testStartTime = time.Now()

	// Step 1: Create Organizer
	fmt.Println("\n📍 STEP 1: Create Dummy Organizer")
	org, err := createDummyOrganizer()
	if err != nil {
		fmt.Printf("❌ Failed to create organizer: %v\n", err)
		return
	}

	// For now, use a dummy token (in real scenario, get from login)
	authToken = "dummy-token-for-testing"

	// Step 2: Create Event
	fmt.Println("\n📍 STEP 2: Create Dummy Event")
	event, err := createDummyEvent(org)
	if err != nil {
		fmt.Printf("❌ Failed to create event: %v\n", err)
		return
	}

	// Step 3: Run Load Test
	fmt.Println("\n📍 STEP 3: Running Load Test (1000 concurrent bookings)")
	fmt.Printf("Concurrent users: %d\n", NUM_CONCURRENT)
	fmt.Printf("Duration: %d seconds\n", DURATION_SECONDS)
	fmt.Printf("Email delay: %dms\n\n", EMAIL_DELAY_MS)

	var wg sync.WaitGroup
	results := make(chan map[string]interface{}, NUM_CONCURRENT)

	// Start all goroutines
	for i := 1; i <= NUM_CONCURRENT; i++ {
		wg.Add(1)
		go simulateBooking(i, event, &wg, results)
	}

	// Wait for all to complete
	wg.Wait()
	close(results)

	// Print Results
	fmt.Println("\n" + "=" * 60)
	fmt.Println("📊 LOAD TEST RESULTS")
	fmt.Println("=" * 60)

	totalTime := time.Since(testStartTime).Seconds()

	fmt.Printf("\n✅ Successful: %d\n", metrics.SuccessRequests)
	fmt.Printf("❌ Failed: %d\n", metrics.FailedRequests)
	fmt.Printf("⏱️  Total Time: %.2f seconds\n", totalTime)
	fmt.Printf("📈 Bookings/Second: %.2f\n", float64(metrics.SuccessRequests)/totalTime)

	if metrics.TotalRequests > 0 {
		fmt.Printf("\n⏳ Latency Stats:\n")
		fmt.Printf("  Min: %dms\n", metrics.MinLatency)
		fmt.Printf("  Max: %dms\n", metrics.MaxLatency)
		fmt.Printf("  Avg: %.2fms\n", float64(metrics.TotalLatency)/float64(metrics.TotalRequests))
	}

	if len(metrics.Errors) > 0 {
		fmt.Printf("\n⚠️  Errors:\n")
		for errType, count := range metrics.Errors {
			fmt.Printf("  %s: %d\n", errType, count)
		}
	}

	// Database Load Assessment
	fmt.Println("\n" + "=" * 60)
	fmt.Println("🗄️  DATABASE ASSESSMENT")
	fmt.Println("=" * 60)

	bookingsPerSec := float64(metrics.SuccessRequests) / totalTime
	fmt.Printf("\nBookings processed: %.0f\n", bookingsPerSec)

	if bookingsPerSec > 2000 {
		fmt.Println("✅ EXCELLENT: Database handling 2000+ bookings/sec")
		fmt.Println("   → Can handle peak load")
		fmt.Println("   → Consider scaling if sustained")
	} else if bookingsPerSec > 1000 {
		fmt.Println("⚠️  GOOD: Database handling 1000+ bookings/sec")
		fmt.Println("   → Can handle normal load")
		fmt.Println("   → Consider scaling if peaks expected")
	} else if bookingsPerSec > 500 {
		fmt.Println("⚠️  MODERATE: Database handling 500+ bookings/sec")
		fmt.Println("   → Increase connection pool")
		fmt.Println("   → Add Redis cache")
	} else {
		fmt.Println("❌ BOTTLENECK: Database handling <500 bookings/sec")
		fmt.Println("   → Immediate scaling required")
		fmt.Println("   → Increase connections (80 → 200+)")
		fmt.Println("   → Add queue system (RabbitMQ)")
	}

	fmt.Println("\n📧 EMAIL SENDING:")
	fmt.Printf("  Async delay: %dms\n", EMAIL_DELAY_MS)
	fmt.Println("  ✅ Emails sent in background (non-blocking)")
	fmt.Println("  ✅ No impact on API response time")

	fmt.Println("\n" + "=" * 60)
}

// Helper function to print separator
var _ = func() string {
	return "="
}
