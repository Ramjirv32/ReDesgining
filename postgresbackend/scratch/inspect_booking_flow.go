package main

import (
	"fmt"
	"time"

	"github.com/joho/godotenv"
	"ticpin-backend/config"
	"ticpin-backend/models"
)

func main() {
	_ = godotenv.Load(".env", "../.env")
	config.InitConfig()
	_ = config.ConnectDB()

	loc, _ := time.LoadLocation("Asia/Kolkata")

	var b models.Booking
	err := config.DB.Where("booking_id = ?", "QUYE4WVV").First(&b).Error
	if err != nil {
		fmt.Println("Error:", err)
		return
	}

	fmt.Printf("Booking ID: %s | ID: %s\n", b.BookingID, b.ID)
	fmt.Printf("Status: %s\n", b.Status)
	fmt.Printf("OrderID: %s\n", b.OrderID)
	fmt.Printf("PaymentID: %s\n", b.PaymentID)
	fmt.Printf("PaymentGateway: %s\n", b.PaymentGateway)
	fmt.Printf("CreatedAt: %s\n", b.BookedAt.In(loc).Format("2006-01-02 15:04:05.000"))
	if b.PaidAt != nil {
		fmt.Printf("PaidAt: %s\n", b.PaidAt.In(loc).Format("2006-01-02 15:04:05.000"))
	}
	fmt.Printf("UserPhone: %s | UserEmail: %s\n", b.UserPhone, b.UserEmail)
}
