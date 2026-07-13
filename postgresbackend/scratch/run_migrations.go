package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
	"gorm.io/gorm/logger"
)

func main() {
	err := godotenv.Load(".env")
	if err != nil {
		log.Printf("Warning: .env file not found: %v", err)
	}
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal("Failed to connect to database:", err)
	}
	config.DB.Logger = logger.Default.LogMode(logger.Info)
	if err := config.DB.Exec("SET search_path TO public;").Error; err != nil {
		log.Fatal("Failed to set search path:", err)
	}

	fmt.Println("Running GORM AutoMigrate for all models...")

	// Migrate scanner tables
	if err := config.DB.AutoMigrate(&models.Gate{}, &models.Verifier{}, &models.VerifiedBooking{}, &models.GateControlLog{}); err != nil {
		log.Fatalf("Scanner AutoMigrate error: %v", err)
	}
	fmt.Println("✓ Scanner tables migrated")

	// Migrate organizer setup
	if err := config.DB.AutoMigrate(&models.OrganizerSetup{}); err != nil {
		log.Fatalf("OrganizerSetup AutoMigrate error: %v", err)
	}
	fmt.Println("✓ OrganizerSetup migrated")

	// Migrate events
	if err := config.DB.AutoMigrate(
		&models.Event{},
		&models.FAQ{},
		&models.ContactPerson{},
		&models.SalesContact{},
		&models.EventGuide{},
		&models.Artist{},
		&models.TicketCategory{},
		&models.PaymentDetails{},
	); err != nil {
		log.Fatalf("Event tables migration error: %v", err)
	}
	fmt.Println("✓ Event tables migrated")

	// Migrate plays
	if err := config.DB.AutoMigrate(
		&models.Play{},
		&models.Court{},
		&models.PlayGuide{},
		&models.PlayPricingPlan{},
		&models.PlayCustomAvailability{},
		&models.PlayFAQ{},
		&models.PlayPaymentDetails{},
		&models.PlayContactPerson{},
		&models.PlaySalesContact{},
	); err != nil {
		log.Fatalf("Play tables migration error: %v", err)
	}
	fmt.Println("✓ Play tables migrated")

	// Migrate dining
	if err := config.DB.AutoMigrate(
		&models.Dining{},
		&models.DiningGuide{},
		&models.DiningFAQ{},
		&models.DiningPaymentDetails{},
		&models.DiningContactPerson{},
		&models.DiningSalesContact{},
	); err != nil {
		log.Fatalf("Dining tables migration error: %v", err)
	}
	fmt.Println("✓ Dining tables migrated")

	// Migrate coupon
	if err := config.DB.AutoMigrate(
		&models.Coupon{},
		&models.CouponUsage{},
	); err != nil {
		log.Fatalf("Coupon tables migration error: %v", err)
	}
	fmt.Println("✓ Coupon tables migrated")

	// Migrate normalizing schemas
	if err := config.DB.AutoMigrate(
		&models.User{},
		&models.Admin{},
		&models.Booking{},
		&models.BookingTicket{},
		&models.PlayBooking{},
		&models.PlayBookingTicket{},
		&models.DiningBooking{},
		&models.TicpinPass{},
		&models.PassBenefit{},
		&models.Organizer{},
		&models.OrganizerProfile{},
		&models.EventOffer{},
		&models.AuditLog{},
		&models.MediaLog{},
		&models.ChatMessage{},
		&models.ChatSession{},
		&models.ChatQuestion{},
		&models.Donation{},
		&models.EventReservation{},
		&models.ReservationTicket{},
		&models.TicketQRToken{},
		&models.OrganizerVerification{},
		&models.EmailChangeVerification{},
		&models.OrganizerMobileChangeLog{},
		&models.OrganizerEmailChangeLog{},
		&models.MobileChangeVerification{},
		&models.UserLike{},
		&models.Profile{},
		&models.Notification{},
		&models.UserNotification{},
		&models.PayoutSettlement{},
		&models.SlotLock{},
		&models.OTPRecord{},
		&models.RefreshToken{},
	); err != nil {
		log.Fatalf("Normalization tables migration error: %v", err)
	}
	fmt.Println("✓ Normalization tables migrated successfully")

	fmt.Println("Creating partial unique indexes for organizers (ignoring empty strings)...")
	if err := config.DB.Exec("DROP INDEX IF EXISTS idx_organizers_phone;").Error; err != nil {
		log.Fatalf("Failed to drop idx_organizers_phone: %v", err)
	}
	if err := config.DB.Exec("DROP INDEX IF EXISTS idx_organizers_email;").Error; err != nil {
		log.Fatalf("Failed to drop idx_organizers_email: %v", err)
	}
	if err := config.DB.Exec("CREATE UNIQUE INDEX idx_organizers_phone ON organizers(phone) WHERE phone != '';").Error; err != nil {
		log.Fatalf("Failed to create partial index on phone: %v", err)
	}
	if err := config.DB.Exec("CREATE UNIQUE INDEX idx_organizers_email ON organizers(email) WHERE email != '';").Error; err != nil {
		log.Fatalf("Failed to create partial index on email: %v", err)
	}
	fmt.Println("✓ Partial unique indexes created successfully")

	fmt.Println("🎉 Database migrations completed successfully!")
}
