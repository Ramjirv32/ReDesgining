package whatsapp

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/draw"
	"image/jpeg"
	"net/http"
	"os"

	"github.com/cloudinary/cloudinary-go/v2"
	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
	"github.com/skip2/go-qrcode"
)

// qrProcessSem bounds concurrent QR generation and Cloudinary uploads to avoid connection starvation
var qrProcessSem = make(chan struct{}, 25)

// ProcessQRTemplate downloads the template, generates the QR natively, merges them, and uploads to Cloudinary
func ProcessQRTemplate(templateURL, bookingID string) (string, error) {
	qrProcessSem <- struct{}{}
	defer func() { <-qrProcessSem }()

	// 1. Generate QR Code natively
	// Using High recovery and 480 pixel size to fit inside the white box with perfect margins
	qrImg, err := generateNativeQR(bookingID, 480)
	if err != nil {
		return "", fmt.Errorf("failed to generate native qr: %v", err)
	}

	// 2. Download Template Image
	tmplResp, err := http.Get(templateURL)
	if err != nil {
		return "", fmt.Errorf("failed to download template: %v", err)
	}
	defer tmplResp.Body.Close()

	tmplImg, _, err := image.Decode(tmplResp.Body)
	if err != nil {
		return "", fmt.Errorf("failed to decode template: %v", err)
	}

	// 3. Create merged image
	bounds := tmplImg.Bounds()
	mergedImg := image.NewRGBA(bounds)
	draw.Draw(mergedImg, bounds, tmplImg, image.Point{}, draw.Src)

	// 4. Overlay QR code perfectly centered in the box (X:300, Y:480)
	offset := image.Pt(300, 480)
	draw.Draw(mergedImg, qrImg.Bounds().Add(offset), qrImg, image.Point{}, draw.Over)

	// 5. Encode merged image to buffer
	buf := new(bytes.Buffer)
	err = jpeg.Encode(buf, mergedImg, &jpeg.Options{Quality: 90})
	if err != nil {
		return "", fmt.Errorf("failed to encode merged image: %v", err)
	}

	// 6. Upload to Cloudinary
	return uploadToCloudinary(buf.Bytes(), fmt.Sprintf("qr_ticket_%s", bookingID))
}

// GeneratePlainQR generates a plain QR code, uploads it, and returns the URL.
// Used as a fallback when there is no template or the template fails.
func GeneratePlainQR(bookingID string) (string, error) {
	qrProcessSem <- struct{}{}
	defer func() { <-qrProcessSem }()

	buf, err := qrcode.Encode(bookingID, qrcode.Medium, 500)
	if err != nil {
		return "", fmt.Errorf("failed to encode plain qr: %v", err)
	}
	return uploadToCloudinary(buf, fmt.Sprintf("qr_plain_%s", bookingID))
}

func generateNativeQR(text string, size int) (image.Image, error) {
	qr, err := qrcode.New(text, qrcode.Medium)
	if err != nil {
		return nil, err
	}
	// The native library has some built-in padding. We can let it scale automatically.
	// We disable default border because we are sizing it smaller than the white box to create a perfect margin.
	qr.DisableBorder = true
	
	// Image returns standard image.Image interface
	return qr.Image(size), nil
}

func uploadToCloudinary(fileData []byte, publicID string) (string, error) {
	cldURL := os.Getenv("CLOUDINARY_URL")
	if cldURL == "" {
		cldURL = "cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy"
	}
	cld, err := cloudinary.NewFromURL(cldURL)
	if err != nil {
		return "", fmt.Errorf("failed to init cloudinary: %v", err)
	}

	ctx := context.Background()
	
	uploadRes, err := cld.Upload.Upload(ctx, bytes.NewReader(fileData), uploader.UploadParams{
		Folder:         "events-qrcode",
		PublicID:       publicID,
		Overwrite:      apiBool(true),
		UniqueFilename: apiBool(false),
	})
	if err != nil {
		return "", fmt.Errorf("cloudinary upload failed: %v", err)
	}

	return uploadRes.SecureURL, nil
}

func apiBool(b bool) *bool {
	return &b
}
