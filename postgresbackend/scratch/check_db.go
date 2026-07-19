package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
)

func main() {
	config.InitConfig()
	config.ConnectDB()

	var verified []models.VerifiedBooking
	config.DB.Find(&verified)

	fmt.Printf("--- VERIFIED BOOKINGS ---\n")
	for _, v := range verified {
		fmt.Printf("ID: %d, BookingID: %s, Status: %s, CheckIn: %s, CheckOut: %s\n", v.ID, v.BookingID, v.Status, v.CheckInTimeStr, v.CheckOutTimeStr)
	}
}
