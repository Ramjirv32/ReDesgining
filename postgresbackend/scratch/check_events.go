package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/pkg/app"
)

func main() {
	app.InitApp()

	var totalCount int64
	config.DB.Model(&models.Event{}).Count(&totalCount)
	fmt.Printf("Total events in DB: %d\n", totalCount)

	var events []models.Event
	config.DB.Find(&events)
	for _, e := range events {
		fmt.Printf("ID: %s | Name: %s | Status: %s | Date: %s | EndDate: %s\n", e.ID, e.Name, e.Status, e.Date, e.EventEndDate)
	}
}
