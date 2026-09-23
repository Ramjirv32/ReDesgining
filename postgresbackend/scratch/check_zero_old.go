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

	type ColumnInfo struct {
		TableName  string `gorm:"column:table_name"`
		ColumnName string `gorm:"column:column_name"`
	}

	var columns []ColumnInfo
	err := db.Raw(`
		SELECT table_name, column_name 
		FROM information_schema.columns 
		WHERE table_schema = 'public' 
		  AND data_type IN ('character varying', 'text');
	`).Scan(&columns).Error

	if err != nil {
		log.Fatalf("Failed to query information_schema: %v", err)
	}

	foundCount := 0
	for _, col := range columns {
		var count int64
		query := fmt.Sprintf(`SELECT COUNT(*) FROM "%s" WHERE "%s" = ?`, col.TableName, col.ColumnName)
		if err := db.Raw(query, oldEmail).Scan(&count).Error; err == nil && count > 0 {
			fmt.Printf("⚠️ Still found %d record(s) in [%s].[%s]\n", count, col.TableName, col.ColumnName)
			foundCount++
		}
	}

	if foundCount == 0 {
		fmt.Printf("✅ CONFIRMED: 0 occurrences of '%s' remain in any database table!\n", oldEmail)
	}
}
