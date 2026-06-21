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
	err = config.DB.Where("event_id = ?", "29a60eb5-36e7-4783-898e-9ce5eb3ae71c").Find(&bookings).Error
	if err != nil {
		fmt.Println("Error:", err)
		return
	}
	
	for _, b := range bookings {
		fmt.Printf("Booking: %s, Status: %s, Organizer: %s, Event: %s\n", b.ID, b.Status, b.OrganizerID, b.EventID)
	}
	fmt.Printf("Total bookings found: %d\n", len(bookings))
}
