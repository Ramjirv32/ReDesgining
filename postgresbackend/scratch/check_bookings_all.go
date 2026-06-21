package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"github.com/joho/godotenv"
)

func main() {
	godotenv.Load("../.env")
	godotenv.Load(".env")
	config.InitConfig()
	err := config.ConnectDB()
	if err != nil {
		fmt.Println("Connect err:", err)
		return
	}
	
	var bookings []models.Booking
	err = config.DB.Limit(5).Find(&bookings).Error
	if err != nil {
		fmt.Println("Error:", err)
		return
	}
	
	for _, b := range bookings {
		fmt.Printf("Booking: %s, Status: %s, PaymentStatus: %s, Organizer: %s, Event: %s, BookingID (human): %s\n", b.ID, b.Status, b.PaymentStatus, b.OrganizerID, b.EventID, b.BookingID)
	}
}
