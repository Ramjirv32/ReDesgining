package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

type AuditSummary struct {
	OrganizerID string
	Email       string
	Name        string
	Profiles    int
	Setups      int
	Events      int
	Plays       int
	Dinings     int
	Bookings    int
	Verifiers   int
	Gates       int
}

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB error: %v\n", err)
		return
	}

	fmt.Println("================================================================================")
	fmt.Println("             TICPIN FULL DATABASE ORGANIZER RELATIONAL AUDIT                   ")
	fmt.Println("================================================================================")

	var orgs []models.Organizer
	if err := config.DB.Find(&orgs).Error; err != nil {
		fmt.Printf("Failed to fetch organizers: %v\n", err)
		return
	}

	orgMap := make(map[string]*models.Organizer)
	for i := range orgs {
		orgMap[orgs[i].ID] = &orgs[i]
	}

	fmt.Printf("Found %d active organizers in 'organizers' table.\n\n", len(orgs))

	summaries := make(map[string]*AuditSummary)
	for _, o := range orgs {
		summaries[o.ID] = &AuditSummary{
			OrganizerID: o.ID,
			Email:       o.Email,
			Name:        o.Name,
		}
	}

	// 1. Audit organizer_profiles
	var profiles []models.OrganizerProfile
	config.DB.Find(&profiles)
	orphanProfiles := 0
	for _, p := range profiles {
		if s, ok := summaries[p.OrganizerID]; ok {
			s.Profiles++
		} else {
			orphanProfiles++
			fmt.Printf("⚠️ ORPHAN PROFILE: ID=%s -> unknown OrganizerID=%s\n", p.ID, p.OrganizerID)
		}
	}

	// 2. Audit organizer_setups
	var setups []models.OrganizerSetup
	config.DB.Find(&setups)
	orphanSetups := 0
	for _, st := range setups {
		if s, ok := summaries[st.OrganizerID]; ok {
			s.Setups++
		} else {
			orphanSetups++
			fmt.Printf("⚠️ ORPHAN SETUP: ID=%s -> unknown OrganizerID=%s\n", st.ID, st.OrganizerID)
		}
	}

	// 3. Audit events
	var events []models.Event
	config.DB.Find(&events)
	orphanEvents := 0
	for _, e := range events {
		if s, ok := summaries[e.OrganizerID]; ok {
			s.Events++
		} else {
			orphanEvents++
			fmt.Printf("⚠️ ORPHAN EVENT: ID=%s Name=%q -> unknown OrganizerID=%s\n", e.ID, e.Name, e.OrganizerID)
		}
	}

	// 4. Audit plays
	var plays []models.Play
	config.DB.Find(&plays)
	orphanPlays := 0
	for _, pl := range plays {
		if s, ok := summaries[pl.OrganizerID]; ok {
			s.Plays++
		} else {
			orphanPlays++
			fmt.Printf("⚠️ ORPHAN PLAY: ID=%s Name=%q -> unknown OrganizerID=%s\n", pl.ID, pl.Name, pl.OrganizerID)
		}
	}

	// 5. Audit dinings
	var dinings []models.Dining
	config.DB.Find(&dinings)
	orphanDinings := 0
	for _, d := range dinings {
		if s, ok := summaries[d.OrganizerID]; ok {
			s.Dinings++
		} else {
			orphanDinings++
			fmt.Printf("⚠️ ORPHAN DINING: ID=%s Name=%q -> unknown OrganizerID=%s\n", d.ID, d.Name, d.OrganizerID)
		}
	}

	// 6. Audit bookings
	var bookings []models.Booking
	config.DB.Find(&bookings)
	orphanBookings := 0
	for _, b := range bookings {
		if s, ok := summaries[b.OrganizerID]; ok {
			s.Bookings++
		} else {
			orphanBookings++
			fmt.Printf("⚠️ ORPHAN BOOKING: ID=%s -> unknown OrganizerID=%s\n", b.ID, b.OrganizerID)
		}
	}

	// 7. Audit verifiers
	var verifiers []models.Verifier
	config.DB.Find(&verifiers)
	orphanVerifiers := 0
	for _, v := range verifiers {
		if s, ok := summaries[v.OrganizerID]; ok {
			s.Verifiers++
		} else {
			orphanVerifiers++
			fmt.Printf("⚠️ ORPHAN VERIFIER: Phone=%s Name=%q -> unknown OrganizerID=%s\n", v.Phone, v.Name, v.OrganizerID)
		}
	}

	// 8. Audit gates
	var gates []models.Gate
	config.DB.Find(&gates)
	orphanGates := 0
	for _, g := range gates {
		if s, ok := summaries[g.OrganizerID]; ok {
			s.Gates++
		} else {
			orphanGates++
			fmt.Printf("⚠️ ORPHAN GATE: ID=%s Name=%q -> unknown OrganizerID=%s\n", g.ID, g.Name, g.OrganizerID)
		}
	}

	// Print summary report table
	fmt.Println("\n--------------------------------------------------------------------------------------------------------")
	fmt.Println("                                ORGANIZER RELATIONAL INTEGRITY REPORT                                   ")
	fmt.Println("--------------------------------------------------------------------------------------------------------")
	fmt.Printf("%-38s | %-32s | %-25s | Prof | Setup | Event | Verif | Gate | Bookings\n", "Organizer ID", "Email", "Name")
	fmt.Println("--------------------------------------------------------------------------------------------------------")

	for _, s := range summaries {
		fmt.Printf("%-38s | %-32s | %-25s | %4d | %5d | %5d | %5d | %4d | %8d\n",
			s.OrganizerID, s.Email, s.Name, s.Profiles, s.Setups, s.Events, s.Verifiers, s.Gates, s.Bookings)
	}

	fmt.Println("--------------------------------------------------------------------------------------------------------")
	fmt.Printf("TOTAL ORPHAN RECORDS FOUND: Profiles: %d, Setups: %d, Events: %d, Plays: %d, Dinings: %d, Bookings: %d, Verifiers: %d, Gates: %d\n",
		orphanProfiles, orphanSetups, orphanEvents, orphanPlays, orphanDinings, orphanBookings, orphanVerifiers, orphanGates)
	fmt.Println("================================================================================================--------")
}
