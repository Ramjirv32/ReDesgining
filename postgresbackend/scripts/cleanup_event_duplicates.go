package main

import (
	"fmt"
	"os"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

type cleanupQuery struct {
	name string
	sql  string
}

func main() {
	if err := godotenv.Load("../.env"); err != nil {
		_ = godotenv.Load(".env")
	}

	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB connection failed: %v\n", err)
		os.Exit(1)
	}

	queries := []cleanupQuery{
		{
			name: "event points of contact",
			sql: `
DELETE FROM contact_people
WHERE id IN (
	SELECT id FROM (
		SELECT id,
			ROW_NUMBER() OVER (
				PARTITION BY event_id, LOWER(BTRIM(COALESCE(email, ''))), BTRIM(COALESCE(mobile, ''))
				ORDER BY id ASC
			) AS row_num
		FROM contact_people
	) ranked
	WHERE row_num > 1
)`,
		},
		{
			name: "event sales notifications",
			sql: `
DELETE FROM sales_contacts
WHERE id IN (
	SELECT id FROM (
		SELECT id,
			ROW_NUMBER() OVER (
				PARTITION BY event_id, LOWER(BTRIM(COALESCE(email, ''))), BTRIM(COALESCE(mobile, ''))
				ORDER BY id ASC
			) AS row_num
		FROM sales_contacts
	) ranked
	WHERE row_num > 1
)`,
		},
		{
			name: "event artists",
			sql: `
DELETE FROM artists
WHERE id IN (
	SELECT id FROM (
		SELECT id,
			ROW_NUMBER() OVER (
				PARTITION BY event_id, LOWER(BTRIM(COALESCE(name, '')))
				ORDER BY id ASC
			) AS row_num
		FROM artists
	) ranked
	WHERE row_num > 1
)`,
		},
		{
			name: "event ticket categories",
			sql: `
DELETE FROM ticket_categories
WHERE id IN (
	SELECT id FROM (
		SELECT id,
			ROW_NUMBER() OVER (
				PARTITION BY event_id, LOWER(BTRIM(COALESCE(name, '')))
				ORDER BY id ASC
			) AS row_num
		FROM ticket_categories
	) ranked
	WHERE row_num > 1
)`,
		},
	}

	for _, query := range queries {
		result := config.DB.Exec(query.sql)
		if result.Error != nil {
			fmt.Printf("Failed cleaning %s: %v\n", query.name, result.Error)
			os.Exit(1)
		}
		fmt.Printf("Cleaned %s: %d duplicate rows removed\n", query.name, result.RowsAffected)
	}
}
