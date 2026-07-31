package main

import (
	"context"
	"fmt"
	"os"

	"github.com/cloudinary/cloudinary-go/v2"
	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
	"github.com/joho/godotenv"
)

func main() {
	fmt.Println("🚀 Uploading Test QR Code to Cloudinary Folder: events-qrcode")
	fmt.Println("==============================================================")

	if err := godotenv.Load(".env"); err != nil {
		godotenv.Load("../.env")
	}

	cldURL := os.Getenv("CLOUDINARY_URL")
	if cldURL == "" {
		cldURL = "cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy"
	}

	cld, err := cloudinary.NewFromURL(cldURL)
	if err != nil {
		fmt.Printf("❌ Failed to init Cloudinary: %v\n", err)
		os.Exit(1)
	}

	ctx := context.Background()

	// Upload a sample test QR image into folder "events-qrcode" with public ID "sample_qr_1001"
	sampleImageURL := "https://images.unsplash.com/photo-1595079676339-1534801ad6cf?w=500&auto=format&fit=crop&q=60"

	uploadRes, err := cld.Upload.Upload(ctx, sampleImageURL, uploader.UploadParams{
		Folder:         "events-qrcode",
		PublicID:       "sample_qr_1001",
		Overwrite:      apiBool(true),
		UniqueFilename: apiBool(false),
	})
	if err != nil {
		fmt.Printf("❌ Cloudinary upload failed: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("✅ Sample QR Code uploaded to Cloudinary successfully!")
	fmt.Println("==============================================================")
	fmt.Printf("📁 Cloudinary Folder:  events-qrcode\n")
	fmt.Printf("🖼️  Public ID:         %s\n", uploadRes.PublicID)
	fmt.Printf("🌐 Secure URL:         %s\n", uploadRes.SecureURL)
	fmt.Println("==============================================================")
	fmt.Println("\n📋 FOR TWILIO CONTENT TEMPLATE BUILDER:")
	fmt.Println("--------------------------------------------------------------")
	fmt.Println("1. In Twilio Media Header URL box, clear the field and paste:")
	fmt.Println("   https://res.cloudinary.com/dk4oxsddy/image/upload/events-qrcode/")
	fmt.Println("\n2. Click '+ Add variable' to append {{6}} (or your variable number):")
	fmt.Println("   https://res.cloudinary.com/dk4oxsddy/image/upload/events-qrcode/{{6}}")
	fmt.Println("\n3. In your Go backend code, pass the filename to variable 6:")
	fmt.Println(`   "ContentVariables": { "6": "sample_qr_1001.jpg" }`)
	fmt.Println("--------------------------------------------------------------\n")
}

func apiBool(b bool) *bool {
	return &b
}
