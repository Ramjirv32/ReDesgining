package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Failed to connect to DB: %v", err)
	}

	db := config.DB

	oldEmail := "velronatechnologies@gmail.com"
	newEmail := "ramjib929@gmail.com"

	// 1. Direct update on organizers table if present
	res := db.Exec(`UPDATE organizers SET email = ? WHERE email = ?`, newEmail, oldEmail)
	fmt.Printf("organizers update: %d rows affected, error: %v\n", res.RowsAffected, res.Error)

	// 2. Direct query to check organizers table
	type Org struct {
		ID    string
		Email string
		Name  string
	}
	var orgs []Org
	db.Raw(`SELECT id, email, name FROM organizers`).Scan(&orgs)
	fmt.Println("\nAll Organizers in DB:")
	for _, o := range orgs {
		fmt.Printf("  ID: %s | Email: %s | Name: %s\n", o.ID, o.Email, o.Name)
	}
}
