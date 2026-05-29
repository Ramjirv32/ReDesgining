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

// InitFirebase initialises the Firebase Admin SDK.
// It works with just a Project ID — the SDK fetches Google's public keys
// automatically to verify ID tokens, so no service-account JSON is needed
// for phone-token verification.
// If FIREBASE_SERVICE_ACCOUNT_JSON is set, it is used for full admin access.
func InitFirebase() {
	if !Cfg.UseFirebase {
		fmt.Println("[Firebase] USE_FIREBASE=false — skipping Firebase Admin init")
		return
	}

	ctx := context.Background()

	var app *firebase.App
	var err error

	serviceAccountJSON := Cfg.FirebaseServiceAccount
	projectID := os.Getenv("FIREBASE_PROJECT_ID")

	if serviceAccountJSON != "" {
		opt := option.WithCredentialsJSON([]byte(serviceAccountJSON))
		app, err = firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, opt)
	} else {
		// Check for specific service account file names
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
			// No service account file found — Attempt default init
			app, err = firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID})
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
