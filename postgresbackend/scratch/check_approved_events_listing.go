package main

import (
	"fmt"
	"os"
	"ticpin-backend/config"
	eventservice "ticpin-backend/services/event"

	"github.com/joho/godotenv"
)

func main() {
	err := godotenv.Load("../.env")
	if err != nil {
		godotenv.Load(".env")
	}

	config.InitConfig()
	err = config.ConnectDB()
	if err != nil {
		fmt.Printf("DB connection failed: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("Running GetAll() simulated query...")
	events, nextCursor, err := eventservice.GetAll("", "", 50, "")
	if err != nil {
		fmt.Printf("Error calling GetAll: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("\nTotal events returned by GetAll(): %d\n", len(events))
	for i, ev := range events {
		fmt.Printf("[%d] ID: %s | Title: %s | Status: %s | EndDate: %v | CreatedAt: %s\n",
			i+1, ev.ID, ev.Name, ev.Status, ev.EventEndDate, ev.CreatedAt.Format("2006-01-02 15:04:05"))
	}
	fmt.Printf("Next Cursor: %s\n", nextCursor)
}
