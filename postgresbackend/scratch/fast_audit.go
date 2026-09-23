package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

type AuditResult struct {
	OrganizerID string
	Email       string
	Name        string
	Profiles    int64
	Setups      int64
	Events      int64
	Plays       int64
	Dinings     int64
	Bookings    int64
	Verifiers   int64
	Gates       int64
}

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB error: %v\n", err)
		return
	}

	fmt.Println("==========================================================================================================")
	fmt.Println("                       TICPIN FAST ORGANIZER RELATIONAL INTEGRITY AUDIT                                  ")
	fmt.Println("==========================================================================================================")

	var orgs []models.Organizer
	config.DB.Find(&orgs)

	validMap := make(map[string]*models.Organizer)
	for i := range orgs {
		validMap[orgs[i].ID] = &orgs[i]
	}

	fmt.Printf("Active Organizers in 'organizers' table: %d\n\n", len(orgs))

	results := make(map[string]*AuditResult)
	for _, o := range orgs {
		results[o.ID] = &AuditResult{
			OrganizerID: o.ID,
			Email:       o.Email,
			Name:        o.Name,
		}
	}

	checkTable := func(tableName string, countField func(orgID string, cnt int64)) int64 {
		type Row struct {
			OrganizerID string `gorm:"column:organizer_id"`
		}
		var rows []Row
		config.DB.Table(tableName).Select("organizer_id").Find(&rows)

		var orphans int64
		for _, r := range rows {
			if r.OrganizerID == "" {
				continue
			}
			if _, exists := validMap[r.OrganizerID]; exists {
				countField(r.OrganizerID, 1)
			} else {
				orphans++
				fmt.Printf("⚠️ ORPHAN IN TABLE %s -> organizer_id: %s\n", tableName, r.OrganizerID)
			}
		}
		return orphans
	}

	oProf := checkTable("organizer_profiles", func(id string, cnt int64) { results[id].Profiles += cnt })
	oSetup := checkTable("organizer_setups", func(id string, cnt int64) { results[id].Setups += cnt })
	oEvents := checkTable("events", func(id string, cnt int64) { results[id].Events += cnt })
	oPlays := checkTable("plays", func(id string, cnt int64) { results[id].Plays += cnt })
	oDinings := checkTable("dinings", func(id string, cnt int64) { results[id].Dinings += cnt })
	oBookings := checkTable("bookings", func(id string, cnt int64) { results[id].Bookings += cnt })
	oVerifiers := checkTable("verifiers", func(id string, cnt int64) { results[id].Verifiers += cnt })
	oGates := checkTable("gates", func(id string, cnt int64) { results[id].Gates += cnt })

	fmt.Println("\n----------------------------------------------------------------------------------------------------------")
	fmt.Printf("%-38s | %-32s | %-25s | Prof | Setup | Event | Verif | Gate | Bookings\n", "Organizer ID", "Email", "Name")
	fmt.Println("----------------------------------------------------------------------------------------------------------")

	for _, res := range results {
		fmt.Printf("%-38s | %-32s | %-25s | %4d | %5d | %5d | %5d | %4d | %8d\n",
			res.OrganizerID, res.Email, res.Name, res.Profiles, res.Setups, res.Events, res.Verifiers, res.Gates, res.Bookings)
	}

	fmt.Println("----------------------------------------------------------------------------------------------------------")
	fmt.Printf("TOTAL ORPHAN RECORDS FOUND ACROSS ALL TABLES:\n")
	fmt.Printf("   - organizer_profiles : %d\n", oProf)
	fmt.Printf("   - organizer_setups   : %d\n", oSetup)
	fmt.Printf("   - events             : %d\n", oEvents)
	fmt.Printf("   - plays              : %d\n", oPlays)
	fmt.Printf("   - dinings            : %d\n", oDinings)
	fmt.Printf("   - bookings           : %d\n", oBookings)
	fmt.Printf("   - verifiers          : %d\n", oVerifiers)
	fmt.Printf("   - gates              : %d\n", oGates)
	fmt.Println("==========================================================================================================")
}
