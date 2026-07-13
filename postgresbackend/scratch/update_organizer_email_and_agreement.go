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

	orgID := "5371ed11-bbac-4a6c-98d7-94d4a4af3699"
	category := "events"
	newEmail := "successeventsalm@gmail.com"
	newSignedAt := "12/7/2025, 10:21:45 PM"

	fmt.Printf("Updating Organizer ID: %s to Email: %s and SignedAt: %s...\n\n", orgID, newEmail, newSignedAt)

	// 1. Update Organizer table email
	var org models.Organizer
	if err := config.DB.Where("id = ?", orgID).First(&org).Error; err != nil {
		log.Fatalf("Organizer not found: %v", err)
	}
	org.Email = newEmail
	if err := config.DB.Save(&org).Error; err != nil {
		log.Fatalf("Failed to update Organizer email: %v", err)
	}
	fmt.Println("✅ Updated Organizer email successfully.")

	// 2. Fetch OrganizerSetup record to update and use signature data
	var setup models.OrganizerSetup
	if err := config.DB.Where("organizer_id = ? AND category = ?", orgID, category).First(&setup).Error; err != nil {
		log.Fatalf("OrganizerSetup not found: %v", err)
	}

	setup.SignatoryEmail = newEmail
	setup.SignedAt = newSignedAt

	if setup.Signature == "" {
		log.Fatalf("Error: Organizer signature is empty, cannot generate agreement PDF.")
	}

	// 3. Generate new agreement PDF with the updated details
	fmt.Println("Generating new agreement PDF from signature data...")
	pdfBytes, err := verifysvc.GenerateAgreementPDF(
		setup.SignatoryEmail,
		setup.SignedAt,
		setup.SignedIP,
		setup.Signature,
	)
	if err != nil {
		log.Fatalf("Failed to generate PDF: %v", err)
	}

	// 4. Upload to Cloudinary
	fmt.Println("Uploading new PDF to Cloudinary...")
	publicID, err := config.UploadAgreementPDF(pdfBytes, orgID, category)
	if err != nil {
		log.Fatalf("Cloudinary upload failed: %v", err)
	}
	fmt.Printf("✅ Uploaded to Cloudinary successfully. PublicID: %s\n", publicID)

	// 5. Update database with the new URL/PublicID
	setup.AgreementPDFURL = publicID
	if err := config.DB.Save(&setup).Error; err != nil {
		log.Fatalf("Failed to save updated OrganizerSetup: %v", err)
	}
	fmt.Println("✅ Successfully saved updated OrganizerSetup in Database.")

	// 6. Save PDF locally to workspace
	workspacePath := "/home/ramji/Desktop/FinalTickpinDesgin/agreement_events.pdf"
	if err := os.WriteFile(workspacePath, pdfBytes, 0644); err != nil {
		log.Fatalf("Failed to save PDF to workspace: %v", err)
	}
	fmt.Printf("✅ Saved PDF to workspace: %s\n", workspacePath)

	// 7. Save PDF locally to Desktop
	desktopPath := "/home/ramji/Desktop/agreement_events.pdf"
	if err := os.WriteFile(desktopPath, pdfBytes, 0644); err == nil {
		fmt.Printf("✅ Saved PDF to Desktop: %s\n", desktopPath)
	}
}
