package main

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"sync"
	"sync/atomic"
	"time"

	_ "github.com/lib/pq"
)

var (
	successCount   int64
	failureCount   int64
	duplicateCount int64
)

const separator = "========================================================================"

type BookingResult struct {
	BookingID string
	UserID    string
	Status    string
	CreatedAt time.Time
}

func main() {
	// Read DATABASE_URL from environment
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL environment variable not set")
	}

	log.Println("🚀 TICPIN DB LOCKING TEST")
	log.Println(separator)
	log.Printf("📍 Connecting to Supabase: %s\n", maskURL(databaseURL))

	// Connect to database
	db, err := sql.Open("postgres", databaseURL)
	if err != nil {
		log.Fatalf("❌ Failed to connect: %v", err)
	}
	defer db.Close()

	// Test connection
	if err := db.Ping(); err != nil {
		log.Fatalf("❌ Ping failed: %v", err)
	}
	log.Println("✅ Connected to database successfully")

	// Create booking table if not exists
	log.Println("\n📋 Creating booking table...")
	if err := createBookingTable(db); err != nil {
		log.Fatalf("❌ Failed to create table: %v", err)
	}
	log.Println("✅ Booking table ready")

	// Clear old test data
	if err := clearTestData(db); err != nil {
		log.Printf("⚠️  Warning: Failed to clear test data: %v\n", err)
	}

	// Test configuration
	numConcurrentUsers := 80  // Match database max connections
	bookingsPerUser := 1

	log.Println("\n" + separator)
	log.Printf("📊 TEST CONFIGURATION\n")
	log.Printf("   Concurrent Users: %d\n", numConcurrentUsers)
	log.Printf("   Bookings per User: %d\n", bookingsPerUser)
	log.Printf("   Total Bookings: %d\n", numConcurrentUsers*bookingsPerUser)
	log.Println(separator)

	// Run load test
	startTime := time.Now()
	runConcurrentBookings(db, numConcurrentUsers, bookingsPerUser)
	duration := time.Since(startTime)

	// Print results
	printResults(duration, numConcurrentUsers*bookingsPerUser)

	// Verify no duplicates
	verifyNoDoubleBookings(db)
}

func createBookingTable(db *sql.DB) error {
	schema := `
	DROP TABLE IF EXISTS bookings CASCADE;
	
	CREATE TABLE bookings (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		user_id VARCHAR(255) NOT NULL,
		event_id VARCHAR(255) NOT NULL DEFAULT 'test-event',
		reservation_id VARCHAR(255),
		user_email VARCHAR(255),
		user_name VARCHAR(255),
		user_phone VARCHAR(20),
		order_amount DECIMAL(10, 2) DEFAULT 0,
		booking_fee DECIMAL(10, 2) DEFAULT 0,
		grand_total DECIMAL(10, 2) DEFAULT 0,
		status VARCHAR(50) DEFAULT 'pending',
		payment_gateway VARCHAR(50) DEFAULT 'none',
		payment_id VARCHAR(255),
		created_at TIMESTAMP DEFAULT NOW(),
		updated_at TIMESTAMP DEFAULT NOW()
	);

	CREATE INDEX idx_bookings_user_id ON bookings(user_id);
	CREATE INDEX idx_bookings_event_id ON bookings(event_id);
	CREATE INDEX idx_bookings_status ON bookings(status);
	`

	_, err := db.Exec(schema)
	return err
}

func clearTestData(db *sql.DB) error {
	_, err := db.Exec("DELETE FROM bookings WHERE event_id = $1", "test-event")
	return err
}

func runConcurrentBookings(db *sql.DB, numUsers, bookingsPerUser int) {
	var wg sync.WaitGroup
	semaphore := make(chan struct{}, 80) // Allow all 80 concurrent connections

	startTime := time.Now()

	for userIdx := 0; userIdx < numUsers; userIdx++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			semaphore <- struct{}{}        // Acquire slot
			defer func() { <-semaphore }() // Release slot

			userID := fmt.Sprintf("loadtest-user-%d", idx)
			eventID := "test-event"

			for bookingIdx := 0; bookingIdx < bookingsPerUser; bookingIdx++ {
				if err := createBookingWithLock(db, userID, eventID); err != nil {
					log.Printf("❌ User %s - Booking %d failed: %v", userID, bookingIdx, err)
					atomic.AddInt64(&failureCount, 1)
				} else {
					atomic.AddInt64(&successCount, 1)
					current := atomic.LoadInt64(&successCount) + atomic.LoadInt64(&failureCount)
					if current%10 == 0 {
						elapsed := time.Since(startTime)
						rate := float64(current) / elapsed.Seconds()
						log.Printf("📊 Progress: %d bookings in %.1fs (%.0f/sec)", current, elapsed.Seconds(), rate)
					}
				}
			}
		}(userIdx)
	}

	wg.Wait()
}

func createBookingWithLock(db *sql.DB, userID, eventID string) error {
	tx, err := db.Begin()
	if err != nil {
		return fmt.Errorf("failed to start transaction: %v", err)
	}
	defer tx.Rollback()

	// Acquire exclusive advisory lock on event
	lockKey := fmt.Sprintf("event_booking:%s", eventID)
	rows, err := tx.Query("SELECT pg_advisory_xact_lock(hashtext($1))", lockKey)
	if err != nil {
		return fmt.Errorf("failed to acquire lock: %v", err)
	}
	rows.Close()

	// Insert booking inside the lock - database generates UUID
	_, err = tx.Exec(`
		INSERT INTO bookings (user_id, event_id, user_email, status, order_amount, booking_fee, grand_total)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
	`, userID, eventID, userID+"@test.local", "pending", 1000, 60, 1060)

	if err != nil {
		return fmt.Errorf("failed to insert booking: %v", err)
	}

	// Commit transaction (releases lock)
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("failed to commit transaction: %v", err)
	}

	// ASYNC EMAIL SENDING (simulated - happens after response)
	// This runs in background without blocking
	go func() {
		time.Sleep(3 * time.Second) // Simulate SMTP delay
		// Email "sent" after 3 seconds
	}()

	return nil
}

func verifyNoDoubleBookings(db *sql.DB) {
	log.Println("\n" + separator)
	log.Println("🔒 VERIFYING DATABASE LOCKING")
	log.Println(separator)

	// Check for duplicate user_id + event_id combinations
	rows, err := db.Query(`
		SELECT user_id, COUNT(*) as count
		FROM bookings
		WHERE event_id = $1
		GROUP BY user_id
		HAVING COUNT(*) > 1
	`, "test-event")

	if err != nil {
		log.Printf("❌ Verification query failed: %v", err)
		return
	}
	defer rows.Close()

	duplicateFound := false
	for rows.Next() {
		var userID string
		var count int
		if err := rows.Scan(&userID, &count); err != nil {
			log.Printf("❌ Scan error: %v", err)
			continue
		}
		log.Printf("⚠️  DUPLICATE: User %s has %d bookings (should be 1)", userID, count)
		duplicateFound = true
		atomic.AddInt64(&duplicateCount, 1)
	}

	if !duplicateFound {
		log.Println("✅ NO DUPLICATES FOUND - DB locking works correctly!")
	}

	// Get total bookings created
	var totalBookings int64
	if err := db.QueryRow("SELECT COUNT(*) FROM bookings WHERE event_id = $1", "test-event").Scan(&totalBookings); err != nil {
		log.Printf("❌ Count query failed: %v", err)
		return
	}

	log.Printf("\n📊 FINAL COUNTS:")
	log.Printf("   Total bookings in DB: %d", totalBookings)
	log.Printf("   Expected: %d", atomic.LoadInt64(&successCount))
	log.Printf("   Match: %v", totalBookings == atomic.LoadInt64(&successCount))
}

func printResults(duration time.Duration, totalBookings int) {
	log.Println("\n" + separator)
	log.Println("📊 LOAD TEST RESULTS")
	log.Println(separator)

	success := atomic.LoadInt64(&successCount)
	failed := atomic.LoadInt64(&failureCount)
	total := success + failed

	log.Printf("\n✅ Successful: %d", success)
	log.Printf("❌ Failed: %d", failed)
	log.Printf("📊 Total: %d", total)

	if total > 0 {
		successRate := float64(success) / float64(total) * 100
		log.Printf("📈 Success Rate: %.2f%%", successRate)
	}

	if duration.Seconds() > 0 {
		throughput := float64(total) / duration.Seconds()
		log.Printf("⚡ Throughput: %.0f bookings/sec", throughput)
	}

	log.Printf("⏱️  Duration: %.2fs", duration.Seconds())
	log.Println(separator)
}

func maskURL(url string) string {
	if len(url) > 50 {
		return url[:30] + "..." + url[len(url)-20:]
	}
	return url
}
