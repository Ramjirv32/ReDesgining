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

	// 1. Check all organizer_verifications
	var verifs []map[string]interface{}
	config.DB.Table("organizer_verifications").Find(&verifs)
	fmt.Printf("organizer_verifications count: %d\n", len(verifs))
	for _, v := range verifs {
		fmt.Printf(" - Verif: ID=%v | OrgID=%v | Name=%v | PAN=%v\n", v["id"], v["organizer_id"], v["entity_name"], v["pan_number"])
	}

	// 2. Check all organizer_setups
	var setups []map[string]interface{}
	config.DB.Table("organizer_setups").Find(&setups)
	fmt.Printf("\norganizer_setups count: %d\n", len(setups))
	for _, s := range setups {
		fmt.Printf(" - Setup: ID=%v | OrgID=%v | Category=%v | PAN=%v\n", s["id"], s["organizer_id"], s["category"], s["pan"])
	}

	// 3. Search for any string starting with DNKPR in any column
	prefix := "DNKPR%"
	var columns []struct {
		TableName  string `gorm:"column:table_name"`
		ColumnName string `gorm:"column:column_name"`
	}

	config.DB.Raw(`
		SELECT table_name, column_name 
		FROM information_schema.columns 
		WHERE table_schema = 'public' 
		  AND data_type IN ('character varying', 'text', 'jsonb', 'json')
	`).Scan(&columns)

	fmt.Println("\nSearching for any text starting with 'DNKPR':")
	for _, col := range columns {
		var matches []string
		sqlStr := fmt.Sprintf("SELECT CAST(\"%s\" AS text) FROM \"%s\" WHERE CAST(\"%s\" AS text) ILIKE '%s' LIMIT 5", col.ColumnName, col.TableName, col.ColumnName, prefix)
		config.DB.Raw(sqlStr).Scan(&matches)
		if len(matches) > 0 {
			fmt.Printf(" 🎯 Table '%s', Column '%s' -> %v\n", col.TableName, col.ColumnName, matches)
		}
	}
}
