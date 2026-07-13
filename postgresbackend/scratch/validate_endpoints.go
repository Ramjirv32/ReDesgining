package main

import (
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type OrganizerClaims struct {
	OrganizerID    string            `json:"organizerId"`
	Email          string            `json:"email"`
	Role           string            `json:"role"`
	IsAdmin        bool              `json:"isAdmin"`
	CategoryStatus map[string]string `json:"categoryStatus"`
	jwt.RegisteredClaims
}

func main() {
	// Secret key set in .env
	secretKey := []byte("SuperSecretKeyWithAtLeastThirtyTwoCharacters1234")

	claims := &OrganizerClaims{
		OrganizerID: "admin-dev-session",
		Email:       "admin@ticpin.in",
		Role:        "admin",
		IsAdmin:     true,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(24 * time.Hour)),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	tokenStr, err := token.SignedString(secretKey)
	if err != nil {
		fmt.Printf("Failed to generate token: %v\n", err)
		return
	}

	fmt.Println("Generated Admin Bypass Token successfully!")
	fmt.Printf("Token: %s\n\n", tokenStr)

	// List of endpoints to validate
	endpoints := []string{
		"http://localhost:9000/api/admin/organizers",
		"http://localhost:9000/api/admin/events",
		"http://localhost:9000/api/admin/users",
		"http://localhost:9000/api/admin/payouts",
		"http://localhost:9000/api/admin/receipt-verification/items?category=events",
		"http://localhost:9000/api/admin/dining",
		"http://localhost:9000/api/admin/play",
		"http://localhost:9000/api/admin/stats",
		"http://localhost:9000/api/admin/coupons",
		"http://localhost:9000/api/admin/offers",
		"http://localhost:9000/api/admin/notifications",
		"http://localhost:9000/api/admin/passes",
	}

	client := &http.Client{Timeout: 10 * time.Second}

	for _, url := range endpoints {
		req, err := http.NewRequest("GET", url, nil)
		if err != nil {
			fmt.Printf("Failed to create request for %s: %v\n", url, err)
			continue
		}

		req.Header.Set("Authorization", "Bearer "+tokenStr)
		req.Header.Set("X-Ticpin-Internal", "ticpin-ssr-secret")

		resp, err := client.Do(req)
		if err != nil {
			fmt.Printf("❌ %s - Request Failed: %v\n", url, err)
			continue
		}

		bodyBytes, _ := io.ReadAll(resp.Body)
		resp.Body.Close()

		if resp.StatusCode == http.StatusOK {
			fmt.Printf("✅ %s - SUCCESS (Status: %d, Response Length: %d bytes)\n", url, resp.StatusCode, len(bodyBytes))
		} else {
			fmt.Printf("❌ %s - FAILED (Status: %d, Response: %s)\n", url, resp.StatusCode, string(bodyBytes))
		}
	}
}
