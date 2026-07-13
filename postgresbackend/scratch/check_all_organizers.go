package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
	"gorm.io/gorm"
)

func main() {
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}

	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	email := "kpr2337@gmail.com"

	// Check ALL organizers including soft-deleted
	var orgs []models.Organizer
	config.DB.Unscoped().Where("email = ?", email).Find(&orgs)

	fmt.Printf("Found %d organizer(s) with email (including soft-deleted): %s\n\n", len(orgs), email)
	for _, org := range orgs {
		fmt.Printf("ID:            %s\n", org.ID)
		fmt.Printf("Email:         %s\n", org.Email)
		fmt.Printf("IsVerified:    %v\n", org.IsVerified)
		fmt.Printf("EventStatus:   %s\n", org.EventStatus)
		fmt.Printf("CategoryStatus:%v\n", org.CategoryStatus)
		fmt.Printf("DeletedAt:     %v\n", org.DeletedAt)
		fmt.Printf("CreatedAt:     %v\n", org.CreatedAt)
		fmt.Println("---")
	}

	// Also check most recently created organizers
	fmt.Println("\nLast 5 organizers created (any email):")
	var recent []models.Organizer
	config.DB.Unscoped().Order("created_at desc").Limit(5).Find(&recent)
	for _, org := range recent {
		deleted := ""
		if org.DeletedAt.Valid {
			deleted = " [DELETED]"
		}
		fmt.Printf("ID: %s | Email: %s | EventStatus: %s | Created: %v%s\n", org.ID, org.Email, org.EventStatus, org.CreatedAt.Format("2006-01-02 15:04"), deleted)
	}

	// Also check organizers whose category_status has events pending
	fmt.Println("\nOrganizers with events=pending (not approved):")
	var pending []models.Organizer
	config.DB.Unscoped().Where("event_status = ?", "pending").Order("created_at desc").Limit(10).Find(&pending)
	for _, org := range pending {
		fmt.Printf("ID: %s | Email: %s | CreatedAt: %v\n", org.ID, org.Email, org.CreatedAt.Format("2006-01-02 15:04"))
	}

	// Check category_status field  
	fmt.Println("\nChecking OrganizerSetup for kpr2337@gmail.com organizer:")
	var setup models.OrganizerSetup
	err := config.DB.Where("organizer_id = ?", "5371ed11-bbac-4a6c-98d7-94d4a4af3699").First(&setup).Error
	if err != nil {
		fmt.Printf("No setup found: %v\n", err)
	} else {
		fmt.Printf("Setup ID: %s | Category: %s | Verified: %v\n", setup.ID, setup.Category, setup.BackupVerified)
	}

	// Check the category_status field in organizers table
	type RawOrg struct {
		ID             string
		Email          string
		EventStatus    string
		CategoryStatus gorm.DeletedAt
	}
	var raw struct {
		CategoryStatusRaw string `gorm:"column:category_status"`
		EventStatus       string `gorm:"column:event_status"`
	}
	config.DB.Raw("SELECT category_status::text, event_status FROM organizers WHERE id = '5371ed11-bbac-4a6c-98d7-94d4a4af3699'").Scan(&raw)
	fmt.Printf("\nRaw DB category_status for 5371ed11: %s\n", raw.CategoryStatusRaw)
	fmt.Printf("Raw DB event_status for 5371ed11: %s\n", raw.EventStatus)

	_ = os.Stdout
}
