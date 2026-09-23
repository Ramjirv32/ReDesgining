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

	fmt.Printf("🔍 Searching for PAN %s in database...\n", oldPAN)

	// 1. Search in organizer_setups
	var countSetups int64
	config.DB.Table("organizer_setups").Where("pan = ?", oldPAN).Count(&countSetups)
	fmt.Printf("Found %d row(s) in organizer_setups table with pan = %s\n", countSetups, oldPAN)

	if countSetups > 0 {
		res := config.DB.Table("organizer_setups").Where("pan = ?", oldPAN).Update("pan", newPAN)
		if res.Error != nil {
			fmt.Printf("❌ Error updating organizer_setups: %v\n", res.Error)
		} else {
			fmt.Printf("✅ Updated %d row(s) in organizer_setups to %s\n", res.RowsAffected, newPAN)
		}
	}

	// 2. Search in organizer_verifications
	var countVerif int64
	config.DB.Table("organizer_verifications").Where("pan_number = ? OR pan = ?", oldPAN, oldPAN).Count(&countVerif)
	fmt.Printf("Found %d row(s) in organizer_verifications table\n", countVerif)

	if countVerif > 0 {
		res1 := config.DB.Table("organizer_verifications").Where("pan_number = ?", oldPAN).Update("pan_number", newPAN)
		res2 := config.DB.Table("organizer_verifications").Where("pan = ?", oldPAN).Update("pan", newPAN)
		fmt.Printf("✅ Updated organizer_verifications rows: pan_number (%d), pan (%d)\n", res1.RowsAffected, res2.RowsAffected)
	}

	// 3. Search in organizers table (if pan / pan_number exists)
	var countOrgs int64
	config.DB.Table("organizers").Where("pan = ? OR pan_number = ?", oldPAN, oldPAN).Count(&countOrgs)
	fmt.Printf("Found %d row(s) in organizers table\n", countOrgs)

	if countOrgs > 0 {
		res1 := config.DB.Table("organizers").Where("pan = ?", oldPAN).Update("pan", newPAN)
		res2 := config.DB.Table("organizers").Where("pan_number = ?", oldPAN).Update("pan_number", newPAN)
		fmt.Printf("✅ Updated organizers rows: pan (%d), pan_number (%d)\n", res1.RowsAffected, res2.RowsAffected)
	}

	// 4. Also search for any JSON fields or other tables containing oldPAN
	var textMatches []struct {
		TableName  string `gorm:"column:table_name"`
		ColumnName string `gorm:"column:column_name"`
	}

	query := `
		SELECT table_name, column_name 
		FROM information_schema.columns 
		WHERE table_schema = 'public' 
		  AND data_type IN ('character varying', 'text', 'jsonb', 'json')
	`
	config.DB.Raw(query).Scan(&textMatches)

	fmt.Printf("Scanning %d text/varchar columns across database for string '%s'...\n", len(textMatches), oldPAN)
	for _, col := range textMatches {
		var matchCount int64
		sqlStr := fmt.Sprintf("SELECT COUNT(*) FROM \"%s\" WHERE CAST(\"%s\" AS text) LIKE '%%%s%%'", col.TableName, col.ColumnName, oldPAN)
		config.DB.Raw(sqlStr).Count(&matchCount)
		if matchCount > 0 {
			fmt.Printf("🎯 Match found in table '%s', column '%s': %d row(s)\n", col.TableName, col.ColumnName, matchCount)
			
			// Execute UPDATE statement replacing old string with new string
			updateSql := fmt.Sprintf("UPDATE \"%s\" SET \"%s\" = REPLACE(CAST(\"%s\" AS text), '%s', '%s')", col.TableName, col.ColumnName, col.ColumnName, oldPAN, newPAN)
			res := config.DB.Exec(updateSql)
			if res.Error != nil {
				fmt.Printf("  ❌ Failed to update %s.%s: %v\n", col.TableName, col.ColumnName, res.Error)
			} else {
				fmt.Printf("  ✅ Successfully replaced %s with %s in %s.%s (%d rows affected)\n", oldPAN, newPAN, col.TableName, col.ColumnName, res.RowsAffected)
			}
		}
	}

	fmt.Println("🎉 Database PAN update scan completed!")
}
