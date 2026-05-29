package config

import (
	"context"
	"fmt"
	"os"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/auth"
	"google.golang.org/api/option"
)

var FirebaseAuth *auth.Client

// Hardcoded Firebase Service Account JSON for ticpin-website (Single line, properly formatted for JSON parser)
const HardcodedServiceAccountJSON = `{"type": "service_account", "project_id": "ticpin-website", "private_key_id": "f745024109b284384ae7e2a38c812fb714a17b28", "private_key": "-----BEGIN PRIVATE KEY-----\\nMIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQDI23QajwK48BBR\\nWSH8ZKWqGdy/FPz2fTeAqhPvderpCs/4MT/wsjz8toPJAj2sXmVlFJqzJoIglvZy\\nNtjbzUKX5Jy+WydKnqqppuT12o0IuLHKoHN7fWkboYIa3w4tocosuXNR0N0JQmN+\\nEU+ZWSR0kB3SekBc32ZUJtc90kmDcQtWv7y4tcY9IaE/x1vuq920r6qvmDoCmq0N\\n5+4+wz4c1jXIsc3z0VqAVADtWI9C1fIobTGnK69mg59UoySMsf3kASJOBu7hKSPG\\nByX3uEHlVwjTUJYmto56bYs7NVq8huoPhsaHtCFCX21SxKV5Tete2mXAP991Wudl\\nq4p24NblAgMBAAECggEAEKD4iwVZfpmjZDS6p1Rm0b8b4zb33WlO+cg658mNpfcG\\n8j+TkVgUTADJRtA4bmePQe/Tge73eX6+DwUi7YmgEIa1Al52EYuyyeJfFMqf//+Y\\nepPPk8L1e3vi01oxqI37OLouxbCCyDQ2m/aPbjzu03al/WmxH+8/38oqajwZaXgC\\nGnZDRXawGaT8euPzEBRv1h4z1ENG4588+76GUX3zrkam1hICTDs6eA0rgl30A+J+\\nghDqhW6j0J3ZXOe8H3/BI5kV4UGjJg+qujaEAmNEv+YLUYbKM0CBsvtGbgel2rX4\\nOUO6H9hpzdm+vjlcaLiXttT/GhxFM8npM+cj8Wtb6QKBgQDr9bJqYxbbYrHJh6Ne\\nMAbwdQB3brCYEtEXpUiBDbfuPbFRIMja5u+lT/KcD56pIz5oqzxzmvSXJtq3e7bq\\nOp36gowPCZcwZQp2irnNFaQebivgL4TFUsh1r+aeJrYzm4pf1wwrn3p1CdhufMHN\\n3006gS6ivqXGMqpAxmgnKotsaQKBgQDZ6oxERnQbruUt8G669+lzjQnB709C9pZl\\nxF5b6QTvKRlB5saqcuaO4B3ZecimI9B3u9ormcRDwCQ90EKbDp/5LDONPchwkMVV\\nv9N58F+lw37xyXRULoW4R7EBVJ0qlHA49iGHqkLdwv5c0CHJnrKAOXFOS6YjlzZF\\ marv3RM3HQKBgClbnFUXXyc+6kiXlKPqqRy2dUl5xkwxaCLL3qR4IhgJCi5dH7d2\\nqOSB2dVOy5F70vGHqgXdUCe6MLXeYlY1xgDlpuTv2mcqHqZedGik9Wo8B0a5LX1k\\noCw4k6R+xorPJXbc+44d2tnuyte62EFcdW3evKzb27ScpsjJvfG3fE6ZAoGANunv\\nLOlgKvW41QnIrZ75ml/JPLDUlXhUUBLbAGhJEQeXUM8Z8yv/Q7PgccRJtuxBhVq2\\nUNRv6+7Iczc/AZn+4CiuWQJft1YUFFbBsPHM+JW6MK3mfaw3kEeoqEAtVuSPHxuP\\nOYPDU+TmencMfKVcMAnJrsRLep6JU6K0u7tHM1UCgYBH7HmhK7YZJcHsvZTzzxx6\\noeCDR1eO2cfj3L8Unkfhu132WlssZV8C7iI//pQ6P4CnUTTzUtrtnD6ah0kVi3be\\nteTW/QZ5YDGVZSnGTIV+YzHeK/NxkxheVHvA18xITFbcyEWZj3h1R2VsEOPrIjF8\\nNEE3b5I0LzyyaNxvzDAC2w==\\n-----END PRIVATE KEY-----\\n", "client_email": "firebase-adminsdk-fbsvc@ticpin-website.iam.gserviceaccount.com", "client_id": "102027578202972861068", "auth_uri": "https://accounts.google.com/o/oauth2/auth", "token_uri": "https://oauth2.googleapis.com/token", "auth_provider_x509_cert_url": "https://www.googleapis.com/oauth2/v1/certs", "client_x509_cert_url": "https://www.googleapis.com/robot/v1/metadata/x509/firebase-adminsdk-fbsvc%40ticpin-website.iam.gserviceaccount.com", "universe_domain": "googleapis.com"}`

// InitFirebase initialises the Firebase Admin SDK.
func InitFirebase() {
	if FirebaseAuth != nil {
		return
	}

	// Force enable Firebase Auth in production/Vercel unless explicitly disabled
	useFirebase := Cfg.UseFirebase
	if os.Getenv("VERCEL") == "1" {
		useFirebase = true
	}

	if !useFirebase {
		fmt.Println("[Firebase] USE_FIREBASE=false — skipping Firebase Admin init")
		return
	}

	ctx := context.Background()

	var app *firebase.App
	var err error

	serviceAccountJSON := os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON")
	projectID := os.Getenv("FIREBASE_PROJECT_ID")
	if projectID == "" {
		projectID = "ticpin-website"
	}

	// 1. Try environment variable
	if serviceAccountJSON != "" {
		// fmt.Println("[Firebase] Successfully loaded credentials from environment variable")
		opt := option.WithCredentialsJSON([]byte(serviceAccountJSON))
		fmt.Println("[Firebase] Successfully loaded credentials from environment variable")
		app, err = firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, opt)

	} else {
		// 2. Try specific service account file names
		saFiles := []string{
			"ticpin-website-firebase-adminsdk-fbsvc-f745024109.json",
			"firebase-service-account.json",
		}

		var opt option.ClientOption
		for _, f := range saFiles {
			if _, errFile := os.Stat(f); errFile == nil {
				opt = option.WithCredentialsFile(f)
				break
			}
		}

		if opt != nil {
			app, err = firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, opt)
		} else {
			// 3. Fallback to our hardcoded JSON credentials (highly useful for Vercel/serverless)
			fmt.Println("[Firebase] No credentials JSON file found — using hardcoded credentials")
			opt = option.WithCredentialsJSON([]byte(HardcodedServiceAccountJSON))
			app, err = firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, opt)
		}
	}

	if err != nil {
		fmt.Printf("[Firebase] Init error: %v\n", err)
		return
	}

	FirebaseAuth, err = app.Auth(ctx)
	if err != nil {
		fmt.Printf("[Firebase] Auth client error: %v\n", err)
		return
	}

	fmt.Printf("[Firebase] Admin SDK ready (project: %s)\n", projectID)
}
