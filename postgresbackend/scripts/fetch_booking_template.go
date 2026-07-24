package main

import (
	"fmt"
	"io"
	"net/http"
)

const (
	TWILIO_API_KEY_SID    = "SKa9093b056267df243cc91cb4128ac7aa"
	TWILIO_API_KEY_SECRET = "DD77tma2YvXVij7ru0Gzh1lQil6i2bX6"
	TEMPLATE_ID           = "HX8acaf6d8e35fe98ee5d71ae67e20583f"
)

func main() {
	url := fmt.Sprintf("https://content.twilio.com/v1/Content/%s", TEMPLATE_ID)

	req, _ := http.NewRequest("GET", url, nil)
	req.SetBasicAuth(TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET)

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("Error: %v\n", err)
		return
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)

	fmt.Printf("HTTP Status: %s\n", resp.Status)
	fmt.Printf("Response:\n%s\n", string(body))
}
