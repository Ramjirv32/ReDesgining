package main

import (
	"encoding/json"
	"fmt"
	"io/ioutil"
	"os"
	"path/filepath"
	"reflect"
	"time"

	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	// 1. Load environment variables
	err := godotenv.Load("../.env")
	if err != nil {
		err = godotenv.Load(".env")
		if err != nil {
			fmt.Println("Warning: No .env file found. Proceeding with system environment variables.")
		}
	}

	// 2. Initialize App Config & Connect DB
	config.InitConfig()
	err = config.ConnectDB()
	if err != nil {
		fmt.Printf("Error connecting to database: %v\n", err)
		os.Exit(1)
	}

	db := config.DB
	if db == nil {
		fmt.Println("Error: Database connection is nil")
		os.Exit(1)
	}

	// 3. Create target dump directory
	dumpDir := "db_dumps"
	err = os.MkdirAll(dumpDir, 0755)
	if err != nil {
		fmt.Printf("Error creating dump directory: %v\n", err)
		os.Exit(1)
	}

	// 4. Retrieve all public tables from information_schema
	var tableNames []string
	query := "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
	err = db.Raw(query).Scan(&tableNames).Error
	if err != nil {
		fmt.Printf("Error listing tables: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("Found %d tables in public schema. Starting table dump...\n\n", len(tableNames))

	// 5. Query and dump each table
	for _, tableName := range tableNames {
		fmt.Printf("Dumping table: %s...\n", tableName)

		rows, err := db.Raw("SELECT * FROM " + tableName).Rows()
		if err != nil {
			fmt.Printf("  ❌ Error querying table %s: %v\n", tableName, err)
			continue
		}

		cols, err := rows.Columns()
		if err != nil {
			fmt.Printf("  ❌ Error getting columns for table %s: %v\n", tableName, err)
			rows.Close()
			continue
		}

		var tableData []map[string]interface{}

		for rows.Next() {
			// Create a slice of interface{} to hold the row values
			columns := make([]interface{}, len(cols))
			columnPointers := make([]interface{}, len(cols))
			for i := range columns {
				columnPointers[i] = &columns[i]
			}

			// Scan the row into the pointers
			if err := rows.Scan(columnPointers...); err != nil {
				fmt.Printf("  ❌ Error scanning row in table %s: %v\n", tableName, err)
				continue
			}

			// Create a map to hold JSON representation
			rowMap := make(map[string]interface{})
			for i, colName := range cols {
				val := columns[i]
				if val == nil {
					rowMap[colName] = nil
					continue
				}

				// Inspect and convert specific raw database driver types to json-compatible types
				vVal := reflect.ValueOf(val)
				switch vVal.Kind() {
				case reflect.Slice:
					// Treat slice of bytes as string (common for text/varchar/jsonb in driver)
					if b, ok := val.([]byte); ok {
						// Attempt to unmarshal as JSON if it looks like a JSON object or array
						var jsonTest interface{}
						if err := json.Unmarshal(b, &jsonTest); err == nil {
							rowMap[colName] = jsonTest
						} else {
							rowMap[colName] = string(b)
						}
					} else {
						rowMap[colName] = val
					}
				case reflect.Struct:
					// Parse timestamp / time structures
					if t, ok := val.(time.Time); ok {
						rowMap[colName] = t.Format(time.RFC3339)
					} else {
						rowMap[colName] = val
					}
				default:
					rowMap[colName] = val
				}
			}

			tableData = append(tableData, rowMap)
		}
		rows.Close()

		// Serialize to formatted JSON
		jsonData, err := json.MarshalIndent(tableData, "", "  ")
		if err != nil {
			fmt.Printf("  ❌ Error marshaling JSON for table %s: %v\n", tableName, err)
			continue
		}

		// Write to file
		fileName := filepath.Join(dumpDir, tableName+".json")
		err = ioutil.WriteFile(fileName, jsonData, 0644)
		if err != nil {
			fmt.Printf("  ❌ Error writing file %s: %v\n", fileName, err)
			continue
		}

		fmt.Printf("  ✅ Table '%s' successfully dumped (%d records) -> %s\n", tableName, len(tableData), fileName)
	}

	fmt.Println("\nDatabase tables dump completed successfully!")
}
