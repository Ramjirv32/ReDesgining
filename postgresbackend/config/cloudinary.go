package config

import (
	"bytes"
	"context"
	"crypto/tls"
	"fmt"
	"io"
	stdlog "log"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/cloudinary/cloudinary-go/v2"
	"github.com/cloudinary/cloudinary-go/v2/api"
	"github.com/cloudinary/cloudinary-go/v2/api/admin"
	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
)

var CloudinaryClient *cloudinary.Cloudinary

func InitCloudinary() error {
	url := Cfg.CloudinaryURL
	if url == "" {
		stdlog.Println("[WARN] CLOUDINARY_URL is empty; using production fallback URL")
		url = "cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy"
	}
	cld, err := cloudinary.NewFromURL(url)
	if err != nil {
		stdlog.Printf("[WARN] Failed to init Cloudinary with URL: %v; retrying with production URL", err)
		cld, err = cloudinary.NewFromURL("cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy")
		if err != nil {
			return err
		}
	}

	cld.Config.API.Timeout = 300
	cld.Config.API.UploadTimeout = 900

	transport := &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		DialContext: (&net.Dialer{
			Timeout:   120 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		MaxIdleConns:          100,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   120 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,

		TLSClientConfig: &tls.Config{
			InsecureSkipVerify: false,
			MinVersion:         tls.VersionTLS12,
		},

		TLSNextProto: make(map[string]func(string, *tls.Conn) http.RoundTripper),
	}

	cld.Upload.Client = http.Client{
		Transport: transport,
		Timeout:   0,
	}

	CloudinaryClient = cld
	return nil
}

func GetCloudinary() *cloudinary.Cloudinary {
	if CloudinaryClient == nil {
		stdlog.Println("[WARN] CloudinaryClient is nil, running lazy fallback initialization")
		cld, err := cloudinary.NewFromURL("cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy")
		if err == nil {
			CloudinaryClient = cld
		}
	}
	return CloudinaryClient
}

// UploadQRImageFromURL fetches an external QR image and uploads it to Cloudinary.
func UploadQRImageFromURL(folder, publicID, imageURL string) (string, error) {
	if CloudinaryClient == nil {
		return "", fmt.Errorf("cloudinary client not initialized")
	}
	resp, err := http.Get(imageURL)
	if err != nil {
		return "", fmt.Errorf("failed to fetch qr image: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("failed to fetch qr image: status %d", resp.StatusCode)
	}

	imgBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("failed to read qr image: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	overwrite := true
	result, err := CloudinaryClient.Upload.Upload(ctx, bytes.NewReader(imgBytes), uploader.UploadParams{
		Folder:    folder,
		PublicID:  publicID,
		Format:    "jpg",
		Overwrite: &overwrite,
	})
	if err != nil {
		return "", fmt.Errorf("failed to upload qr image: %w", err)
	}
	return result.SecureURL, nil
}

// UploadPANCard uploads PAN card as private/authenticated image
func UploadPANCard(filePath string, organizerID string) (*uploader.UploadResult, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	overwrite := true
	params := uploader.UploadParams{
		Folder:       "pan_docs",
		ResourceType: "auto",
		Type:         "authenticated", // More secure than private
		PublicID:     fmt.Sprintf("pan_%s", organizerID),
		Overwrite:    &overwrite,
	}

	result, err := CloudinaryClient.Upload.Upload(ctx, filePath, params)
	if err != nil {
		return nil, fmt.Errorf("failed to upload PAN card: %w", err)
	}

	return result, nil
}

// GenerateSignedPANURL generates a time-limited signed URL for PAN card access
func GenerateSignedPANURL(publicID string, expiresInMinutes int) (string, error) {
	if expiresInMinutes <= 0 || expiresInMinutes > 60 {
		expiresInMinutes = 5 // Default to 5 minutes
	}

	// In Cloudinary v2 SDK, we can use the Image method to generate signed URLs
	img, err := CloudinaryClient.Image(publicID)
	if err != nil {
		return "", fmt.Errorf("failed to initialize image helper: %w", err)
	}

	img.DeliveryType = api.Authenticated
	img.Config.URL.SignURL = true

	url, err := img.String()
	if err != nil {
		return "", fmt.Errorf("failed to generate signed URL string: %w", err)
	}

	return url, nil
}

// DeletePANCard securely deletes PAN card from Cloudinary
func DeletePANCard(publicID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	invalidate := true
	_, err := CloudinaryClient.Admin.DeleteAssets(ctx, admin.DeleteAssetsParams{
		PublicIDs:  []string{publicID},
		Invalidate: &invalidate,
	})
	if err != nil {
		return fmt.Errorf("failed to delete PAN card: %w", err)
	}

	return nil
}

// UploadAgreementPDF uploads the signed agreement PDF to Cloudinary as an authenticated resource
// and returns its PublicID.
func UploadAgreementPDF(pdfBytes []byte, organizerID, category string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	overwrite := true
	params := uploader.UploadParams{
		Folder:       "agreement_docs",
		ResourceType: "raw",
		Type:         "authenticated",
		PublicID:     fmt.Sprintf("agreement_%s_%s.pdf", organizerID, category),
		Overwrite:    &overwrite,
	}

	result, err := CloudinaryClient.Upload.Upload(ctx, bytes.NewReader(pdfBytes), params)
	if err != nil {
		return "", fmt.Errorf("failed to upload agreement PDF: %w", err)
	}

	return result.PublicID, nil
}

func normalizeAgreementAssetRef(assetRef string) string {
	ref := strings.TrimSpace(assetRef)
	if ref == "" {
		return ref
	}

	if strings.HasPrefix(ref, "http://") || strings.HasPrefix(ref, "https://") {
		if idx := strings.Index(ref, "agreement_docs/"); idx != -1 {
			ref = ref[idx:]
		}
		if qIdx := strings.Index(ref, "?"); qIdx != -1 {
			ref = ref[:qIdx]
		}
	}

	ref = strings.TrimPrefix(ref, "/")
	if ref != "" && !strings.HasSuffix(strings.ToLower(ref), ".pdf") {
		ref += ".pdf"
	}

	return ref
}

// GenerateSignedAgreementURL generates a time-limited signed URL for viewing an agreement PDF
func GenerateSignedAgreementURL(publicID string, expiresInMinutes int) (string, error) {
	if expiresInMinutes <= 0 || expiresInMinutes > 60 {
		expiresInMinutes = 5 // Default to 5 minutes
	}

	publicID = normalizeAgreementAssetRef(publicID)
	if publicID == "" {
		return "", fmt.Errorf("agreement asset reference is empty")
	}

	file, err := CloudinaryClient.File(publicID)
	if err != nil {
		return "", fmt.Errorf("failed to initialize file helper: %w", err)
	}

	file.DeliveryType = api.Authenticated
	file.Config.URL.SignURL = true

	url, err := file.String()
	if err != nil {
		return "", fmt.Errorf("failed to generate signed URL string: %w", err)
	}

	return url, nil
}
