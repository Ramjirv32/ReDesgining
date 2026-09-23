package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	scannerctrl "ticpin-backend/controller/scanner"
	"ticpin-backend/models"
	"time"
)

func main() {
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("DB connect failed: %v", err)
	}

	var event models.Event
	if err := config.DB.Where("id = 'd24ad7aa-78ba-4408-bf4a-3b084a390dcf'").First(&event).Error; err != nil {
		log.Fatalf("Event fetch failed: %v", err)
	}

	location, _ := time.LoadLocation("Asia/Kolkata")
	nowLocal := time.Now().In(location)
	eventStart, eventEnd := scannerctrl.ScannerEventWindow(&event, location)

	fmt.Printf("Event Name: %s\n", event.Name)
	fmt.Printf("Event Date (UTC): %v\n", event.Date)
	fmt.Printf("Event Date (Asia/Kolkata): %v\n", event.Date.In(location))
	fmt.Printf("Event Time: %s\n", event.Time)
	fmt.Printf("Event EndDate: %v\n", event.EventEndDate)
	fmt.Printf("nowLocal: %v\n", nowLocal)
	fmt.Printf("eventStart: %v\n", eventStart)
	fmt.Printf("eventEnd: %v\n", eventEnd)
	fmt.Printf("nowLocal.Before(eventStart): %v\n", nowLocal.Before(eventStart))
}
