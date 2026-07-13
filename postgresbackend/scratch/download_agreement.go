package main

import (
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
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

	orgID := "5371ed11-bbac-4a6c-98d7-94d4a4af3699"
	category := "events"

	var setup models.OrganizerSetup
	err := config.DB.Where("organizer_id = ? AND category = ?", orgID, category).First(&setup).Error
	if err != nil {
		log.Fatalf("Failed to find organizer setup in DB: %v", err)
	}

	var pdfBytes []byte

	// 1. Check if we can generate PDF from signature data first (recommended if signed)
	if setup.Signature != "" {
		fmt.Println("Generating PDF from signature data...")
		pdfBytes, err = verifysvc.GenerateAgreementPDF(
			setup.SignatoryEmail,
			setup.SignedAt,
			setup.SignedIP,
			setup.Signature,
		)
		if err != nil {
			fmt.Printf("Warning: failed to generate PDF from signature data: %v. Will fall back to URL.\n", err)
		}
	}

	// 2. If signature generation failed or empty, try downloading from URL
	if len(pdfBytes) == 0 && setup.AgreementPDFURL != "" {
		fmt.Printf("Downloading PDF from stored URL/ID: %s\n", setup.AgreementPDFURL)
		
		// If it's a Cloudinary public ID, generate a signed URL first
		pdfURL := setup.AgreementPDFURL
		if !strings.HasPrefix(pdfURL, "http") {
			signedURL, err := config.GenerateSignedAgreementURL(pdfURL, 60)
			if err != nil {
				log.Fatalf("Failed to generate signed URL for asset ID: %v", err)
			}
			pdfURL = signedURL
		}

		resp, err := http.Get(pdfURL)
		if err != nil {
			log.Fatalf("Failed to download PDF: %v", err)
		}
		defer resp.Body.Close()

		if resp.StatusCode != http.StatusOK {
			log.Fatalf("Download failed, HTTP Status: %d", resp.StatusCode)
		}

		pdfBytes, err = io.ReadAll(resp.Body)
		if err != nil {
			log.Fatalf("Failed to read downloaded PDF bytes: %v", err)
		}
	}

	if len(pdfBytes) == 0 {
		log.Fatalf("No agreement PDF content could be generated or downloaded.")
	}

	// 3. Save to workspace path
	workspacePath := "/home/ramji/Desktop/FinalTickpinDesgin/agreement_events.pdf"
	err = os.WriteFile(workspacePath, pdfBytes, 0644)
	if err != nil {
		log.Fatalf("Failed to write PDF to workspace: %v", err)
	}
	fmt.Printf("Successfully saved PDF to workspace: %s\n", workspacePath)

	// 4. Save to brain directory path
	brainPath := "/home/ramji/.gemini/antigravity/brain/5e22adb6-a5b7-4370-a8da-18031328b074/agreement_events.pdf"
	err = os.WriteFile(brainPath, pdfBytes, 0644)
	if err == nil {
		fmt.Printf("Successfully saved PDF to brain artifacts: %s\n", brainPath)
	}
}
