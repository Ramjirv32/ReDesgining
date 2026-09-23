package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load(".env")

	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	oldPAN := "DNKPR0517MM"
	newPAN := "DNKPR0517R"

	// Find columns named pan or containing pan in name
	var columns []struct {
		TableName  string `gorm:"column:table_name"`
		ColumnName string `gorm:"column:column_name"`
	}

	config.DB.Raw(`
		SELECT table_name, column_name 
		FROM information_schema.columns 
		WHERE table_schema = 'public' 
		  AND (column_name ILIKE '%pan%' OR column_name ILIKE '%tax%' OR column_name ILIKE '%gov%')
	`).Scan(&columns)

	fmt.Println("Columns related to PAN/Tax found in schema:")
	for _, col := range columns {
		fmt.Printf(" - %s.%s\n", col.TableName, col.ColumnName)

		var count int64
		sqlCheck := fmt.Sprintf("SELECT COUNT(*) FROM \"%s\" WHERE UPPER(CAST(\"%s\" AS text)) = '%s'", col.TableName, col.ColumnName, oldPAN)
		config.DB.Raw(sqlCheck).Count(&count)
		if count > 0 {
			fmt.Printf("  🎯 EXACT MATCH FOUND! %s.%s has %d row(s) with %s\n", col.TableName, col.ColumnName, count, oldPAN)
			
			sqlUpdate := fmt.Sprintf("UPDATE \"%s\" SET \"%s\" = '%s' WHERE UPPER(CAST(\"%s\" AS text)) = '%s'", col.TableName, col.ColumnName, newPAN, col.ColumnName, oldPAN)
			res := config.DB.Exec(sqlUpdate)
			fmt.Printf("  ✅ Updated %d row(s) in %s.%s to %s\n", res.RowsAffected, col.TableName, col.ColumnName, newPAN)
		}
	}

	// Also check if any text/json column in ANY table has the exact string DNKPR0517MM
	var allTables []string
	config.DB.Raw("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'").Scan(&allTables)

	fmt.Println("\nChecking all tables for exact matches of DNKPR0517MM in any column...")
	for _, table := range allTables {
		var cols []string
		config.DB.Raw(fmt.Sprintf("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '%s' AND data_type IN ('character varying', 'text', 'jsonb', 'json')", table)).Scan(&cols)

		for _, col := range cols {
			var cnt int64
			config.DB.Raw(fmt.Sprintf("SELECT COUNT(*) FROM \"%s\" WHERE CAST(\"%s\" AS text) ILIKE '%%%s%%'", table, col, oldPAN)).Count(&cnt)
			if cnt > 0 {
				fmt.Printf("🎯 Match found in table '%s', column '%s': %d row(s)\n", table, col, cnt)
				res := config.DB.Exec(fmt.Sprintf("UPDATE \"%s\" SET \"%s\" = REPLACE(CAST(\"%s\" AS text), '%s', '%s') WHERE CAST(\"%s\" AS text) ILIKE '%%%s%%'", table, col, col, oldPAN, newPAN, col, oldPAN))
				fmt.Printf("  ✅ Updated %d row(s)\n", res.RowsAffected)
			}
		}
	}
}
