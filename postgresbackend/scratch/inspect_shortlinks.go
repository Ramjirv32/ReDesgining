package main

import (
	"fmt"
	"github.com/joho/godotenv"
	"ticpin-backend/config"
	"ticpin-backend/models"
)

func main() {
	_ = godotenv.Load(".env", "../.env")
	config.InitConfig()
	_ = config.ConnectDB()

	var links []models.EventShortLink
	err := config.DB.Find(&links).Error
	if err != nil {
		fmt.Println("Error:", err)
		return
	}
	fmt.Printf("Total links in DB: %d\n", len(links))
	for _, l := range links {
		fmt.Printf("ID: %s | Code: %s | Slug: %s | Dest: %s\n", l.ID, l.ShortCode, l.EventSlug, l.DestinationURL)
	}

	// Also check columns in information_schema
	var columns []struct {
		ColumnName string `gorm:"column:column_name"`
		DataType   string `gorm:"column:data_type"`
	}
	config.DB.Raw("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'event_short_links'").Scan(&columns)
	fmt.Println("Columns in event_short_links:")
	for _, col := range columns {
		fmt.Printf("  - %s (%s)\n", col.ColumnName, col.DataType)
	}
}
