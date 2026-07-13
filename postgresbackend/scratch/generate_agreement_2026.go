package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"
	verifysvc "ticpin-backend/services/verification"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}

	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	if err := config.InitCloudinary(); err != nil {
		log.Fatalf("Cloudinary initialization failed: %v", err)
	}

	// Details
	signatoryEmail := "successeventsalm@gmail.com"
	signedAt := "12/7/2026, 10:21:45 PM"
	signedIP := "103.115.1.138"

	fmt.Printf("Generating Agreement PDF with:\n")
	fmt.Printf("  Email: %s\n", signatoryEmail)
	fmt.Printf("  Signed At: %s\n", signedAt)
	fmt.Printf("  Signed IP: %s\n\n", signedIP)

	// Fetch the organizer to get the signature
	orgID := "5371ed11-bbac-4a6c-98d7-94d4a4af3699"
	category := "events"

	var setup models.OrganizerSetup
	if err := config.DB.Where("organizer_id = ? AND category = ?", orgID, category).First(&setup).Error; err != nil {
		log.Fatalf("Failed to find organizer setup: %v", err)
	}

	if setup.Signature == "" {
		log.Fatalf("Error: Organizer signature is empty, cannot generate agreement PDF.")
	}

	// Generate agreement PDF with new details
	fmt.Println("Generating agreement PDF from signature data...")
	pdfBytes, err := verifysvc.GenerateAgreementPDF(
		signatoryEmail,
		signedAt,
		signedIP,
		setup.Signature,
	)
	if err != nil {
		log.Fatalf("Failed to generate PDF: %v", err)
	}

	// Save to workspace
	workspacePath := "/home/ramji/Desktop/FinalTickpinDesgin/agreement_successeventsalm_2026.pdf"
	if err := os.WriteFile(workspacePath, pdfBytes, 0644); err != nil {
		log.Fatalf("Failed to save PDF to workspace: %v", err)
	}
	fmt.Printf("✅ Successfully saved agreement PDF to: %s\n", workspacePath)

	// Also save to Desktop for easy access
	desktopPath := "/home/ramji/Desktop/agreement_successeventsalm_2026.pdf"
	if err := os.WriteFile(desktopPath, pdfBytes, 0644); err == nil {
		fmt.Printf("✅ Also saved to Desktop: %s\n", desktopPath)
	}

	fmt.Printf("\n✅ PDF Generated Successfully!\n")
	fmt.Printf("Size: %d bytes\n", len(pdfBytes))
}
