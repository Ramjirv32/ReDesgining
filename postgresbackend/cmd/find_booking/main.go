package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	if err := config.ValidateEnvironment(); err != nil {
		log.Fatalf("Environment Configuration Error: %v", err)
	}
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Failed to connect DB: %v", err)
	}

	searchEmail := "saitherasa@gmail.com"
	paymentID := "pay_TJo4rwjkoQ65vL"

	fmt.Println("=== SEARCHING ALL TABLES FOR USER 'sai tharani' / saitherasa@gmail.com / pay_TJo4rwjkoQ65vL ===")

	// 1. Check Event Bookings
	var bookings []models.Booking
	if err := config.DB.Preload("Tickets").Where("user_email ILIKE ? OR payment_id = ? OR grand_total BETWEEN 8470 AND 8474", "%"+searchEmail+"%", paymentID).Find(&bookings).Error; err != nil {
		fmt.Printf("Error searching bookings: %v\n", err)
	} else {
		fmt.Printf("\n[1] Found %d event booking(s) in 'bookings':\n", len(bookings))
		for _, b := range bookings {
			fmt.Printf("  - ID: %s | BookingID: %s | Status: %s | PaymentID: %s | Total: ₹%.2f | Email: %s | Name: %s | Event: %s\n",
				b.ID, b.BookingID, b.Status, b.PaymentID, b.GrandTotal, b.UserEmail, b.UserName, b.EventName)
		}
	}

	// 2. Check Recent Pending Event Reservations
	var reservations []models.EventReservation
	if err := config.DB.Order("created_at desc").Limit(10).Find(&reservations).Error; err == nil {
		fmt.Printf("\n[2] Found %d event reservation(s):\n", len(reservations))
		for _, r := range reservations {
			fmt.Printf("  - ID: %s | Status: %s | UserID: %s | EventID: %s | BookingID: %s | CreatedAt: %s\n",
				r.ID, r.Status, r.UserID, r.EventID, r.BookingID, r.CreatedAt.Format("2006-01-02 15:04:05"))
		}
	}

	// 3. Check Play Bookings
	var playBookings []models.PlayBooking
	if err := config.DB.Where("user_email ILIKE ? OR payment_id = ?", "%"+searchEmail+"%", paymentID).Find(&playBookings).Error; err == nil {
		fmt.Printf("\n[3] Found %d play booking(s):\n", len(playBookings))
		for _, pb := range playBookings {
			fmt.Printf("  - ID: %s | BookingID: %s | Status: %s | PaymentID: %s | Email: %s\n",
				pb.ID, pb.BookingID, pb.Status, pb.PaymentID, pb.UserEmail)
		}
	}

	// 4. Check Dining Bookings
	var diningBookings []models.DiningBooking
	if err := config.DB.Where("user_email ILIKE ? OR payment_id = ?", "%"+searchEmail+"%", paymentID).Find(&diningBookings).Error; err == nil {
		fmt.Printf("\n[4] Found %d dining booking(s):\n", len(diningBookings))
		for _, db := range diningBookings {
			fmt.Printf("  - ID: %s | BookingID: %s | Status: %s | PaymentID: %s | Email: %s\n",
				db.ID, db.BookingID, db.Status, db.PaymentID, db.UserEmail)
		}
	}

	// 5. Check Recent 10 Bookings in DB (regardless of email)
	var recentBookings []models.Booking
	if err := config.DB.Order("created_at desc").Limit(10).Find(&recentBookings).Error; err == nil {
		fmt.Printf("\n[5] Recent 10 bookings overall:\n")
		for _, rb := range recentBookings {
			fmt.Printf("  - ID: %s | BookingID: %s | Status: %s | PaymentID: %s | Email: %s | Name: %s | Total: ₹%.2f | Time: %s\n",
				rb.ID, rb.BookingID, rb.Status, rb.PaymentID, rb.UserEmail, rb.UserName, rb.GrandTotal, rb.BookedAt.Format("2006-01-02 15:04:05"))
		}
	}
}
