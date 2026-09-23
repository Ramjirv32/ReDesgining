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

	// 1. Remove empty/unconfigured placeholder for ramjib929@gmail.com if it has no linked data
	var emptyTargetID string
	db.Raw(`SELECT id FROM organizers WHERE email = ?`, newEmail).Scan(&emptyTargetID)
	if emptyTargetID != "" {
		fmt.Printf("Found existing organizer placeholder for %s with ID: %s. Deleting placeholder...\n", newEmail, emptyTargetID)
		db.Exec(`DELETE FROM organizers WHERE id = ?`, emptyTargetID)
	}

	// 2. Scan all string/varchar columns in public schema and update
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

	fmt.Println("==========================================================================")
	fmt.Printf("CHANGING EMAIL IN ALL DB TABLES: '%s' -> '%s'\n", oldEmail, newEmail)
	fmt.Println("==========================================================================")

	totalUpdatedTables := 0
	totalUpdatedRows := int64(0)

	for _, col := range columns {
		var count int64
		query := fmt.Sprintf(`SELECT COUNT(*) FROM "%s" WHERE "%s" = ?`, col.TableName, col.ColumnName)
		if err := db.Raw(query, oldEmail).Scan(&count).Error; err == nil && count > 0 {
			fmt.Printf("🔍 Found %d record(s) in table [%s], column [%s]\n", count, col.TableName, col.ColumnName)

			// Perform update
			updateQuery := fmt.Sprintf(`UPDATE "%s" SET "%s" = ? WHERE "%s" = ?`, col.TableName, col.ColumnName, col.ColumnName)
			res := db.Exec(updateQuery, newEmail, oldEmail)
			if res.Error != nil {
				fmt.Printf("  ❌ ERROR updating table [%s] column [%s]: %v\n", col.TableName, col.ColumnName, res.Error)
			} else {
				fmt.Printf("  ✅ Successfully updated %d row(s) in [%s].[%s]\n", res.RowsAffected, col.TableName, col.ColumnName)
				totalUpdatedTables++
				totalUpdatedRows += res.RowsAffected
			}
		}
	}

	fmt.Println("\n==========================================================================")
	fmt.Printf("SUMMARY: Updated %d row(s) across %d table(s)\n", totalUpdatedRows, totalUpdatedTables)
	fmt.Println("==========================================================================")

	fmt.Println("\n=== VERIFICATION OF OLD AND NEW EMAIL RECORD COUNTS ===")
	for _, col := range columns {
		var oldCnt, newCnt int64
		queryOld := fmt.Sprintf(`SELECT COUNT(*) FROM "%s" WHERE "%s" = ?`, col.TableName, col.ColumnName)
		queryNew := fmt.Sprintf(`SELECT COUNT(*) FROM "%s" WHERE "%s" = ?`, col.TableName, col.ColumnName)
		_ = db.Raw(queryOld, oldEmail).Scan(&oldCnt)
		_ = db.Raw(queryNew, newEmail).Scan(&newCnt)

		if oldCnt > 0 || newCnt > 0 {
			fmt.Printf("Table [%s].[%s] -> Old Email Count: %d | New Email Count: %d\n", col.TableName, col.ColumnName, oldCnt, newCnt)
		}
	}
}
