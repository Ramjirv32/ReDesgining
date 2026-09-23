package config

import (
	"fmt"
	"os"
	"strings"
	"github.com/joho/godotenv"
)

func init() {
	// Load environment variables from .env file during package initialization
	_ = godotenv.Load(".env", "../.env", "../../.env")
}

// ValidateEnvironment checks that all required environment variables are loaded and not empty.
func ValidateEnvironment() error {
	requiredVars := []string{
		"DATABASE_URL",
		"JWT_SECRET",
		"CLOUDINARY_URL",
		"RAZORPAY_KEY_ID",
		"RAZORPAY_KEY_SECRET",
		"RAZORPAY_WEBHOOK_SECRET",
		"CASHFREE_CLIENT_ID",
		"CASHFREE_CLIENT_SECRET",
		"PLAY_EMAIL",
		"PLAY_APP_PASSWORD",
		"DINING_EMAIL",
		"DINING_APP_PASSWORD",
		"EVENTS_EMAIL",
		"EVENTS_APP_PASSWORD",
		"ADMIN_EMAIL",
		"ADMIN_APP_PASSWORD",
		"ADMIN_PHONE",
		"WHATSAPP_BEARER_TOKEN",
		"FIREBASE_SERVICE_ACCOUNT_JSON",
		"REDIS_HOST",
		"REDIS_PORT",
	}

	var missing []string
	for _, v := range requiredVars {
		if strings.TrimSpace(os.Getenv(v)) == "" {
			missing = append(missing, v)
		}
	}

	if len(missing) > 0 {
		return fmt.Errorf("missing required environment variables: %s. Please define them in your environment or .env file", strings.Join(missing, ", "))
	}

	// Set default values for optional configuration values if not set
	if os.Getenv("ENV") == "" {
		_ = os.Setenv("ENV", "development")
	}
	if os.Getenv("TZ") == "" {
		_ = os.Setenv("TZ", "Asia/Kolkata")
	}
	if os.Getenv("PORT") == "" {
		_ = os.Setenv("PORT", "9000")
	}
	if os.Getenv("CORS_ORIGINS") == "" {
		_ = os.Setenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:3001,http://localhost:3004,http://127.0.0.1:3004,http://localhost:8080,http://localhost:8081,https://ticpin.in")
	}
	if os.Getenv("USE_FIREBASE") == "" {
		_ = os.Setenv("USE_FIREBASE", "true")
	}

	fmt.Println("✅ All environment variables loaded successfully")
	return nil
}
