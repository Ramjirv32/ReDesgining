package main

import (
	"encoding/json"
	"fmt"
	"ticpin-backend/models"
)

func main() {
	payload := `{
		"ticket_open_date": "2026-06-25T10:00:00.000Z",
		"ticket_close_date": "2026-06-26T10:00:00Z",
		"event_end_date": "2026-06-27T10:00:00Z",
		"date": "2026-06-28T00:00:00Z"
	}`

	var event models.Event
	err := json.Unmarshal([]byte(payload), &event)
	if err != nil {
		fmt.Printf("Error: %v\n", err)
	}

	fmt.Printf("TicketOpenDate: %v\n", event.TicketOpenDate)
	fmt.Printf("TicketCloseDate: %v\n", event.TicketCloseDate)
	fmt.Printf("EventEndDate: %v\n", event.EventEndDate)
	fmt.Printf("Date: %v\n", event.Date)
}
