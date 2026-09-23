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

	uploadRes, err := cld.Upload.Upload(ctx, "../../merged_frame.jpg", uploader.UploadParams{
		Folder:         "events-qrcode",
		PublicID:       "merged_frame_test",
		Overwrite:      apiBool(true),
		UniqueFilename: apiBool(false),
	})
	if err != nil {
		fmt.Printf("❌ Cloudinary upload failed: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("%s", uploadRes.SecureURL)
}

func apiBool(b bool) *bool {
	return &b
}
