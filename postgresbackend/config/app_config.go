package config

import (
	"os"
)

type AppConfig struct {
	AdminEmail  string
	AdminPhone  string
	Env         string
	Port        string
	PostgresDSN string
	JWTSecret   string
	// Mailer settings
	PlayEmail              string
	PlayAppPass            string
	DiningEmail            string
	DiningAppPass          string
	EventsEmail            string
	EventsAppPass          string
	AdminAppPass           string
	CloudinaryURL          string
	WhatsAppMetaURL        string
	WhatsAppBearerToken    string
	WhatsAppSandboxPhone   string
	UseFirebase            bool
	FirebaseServiceAccount string
}

var Cfg *AppConfig

func InitConfig() {
	port := getEnv("WEBSITES_PORT", "")
	if port == "" {
		port = getEnv("PORT", "9000")
	}

	Cfg = &AppConfig{
		AdminEmail:             getEnv("ADMIN_ACC_EMAIL", "admin@ticpin.com"),
		AdminPhone:             getEnv("ADMIN_PHONE", "6383667872"),
		Env:                    getEnv("ENV", "development"),
		Port:                   port,
		PostgresDSN:            getEnv("DATABASE_URL", "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"),
		JWTSecret:              getEnv("JWT_SECRET", ""),
		PlayEmail:              getEnv("PLAY_EMAIL", ""),
		PlayAppPass:            getEnv("PLAY_APP_PASSWORD", ""),
		DiningEmail:            getEnv("DINING_EMAIL", ""),
		DiningAppPass:          getEnv("DINING_APP_PASSWORD", ""),
		EventsEmail:            getEnv("EVENTS_EMAIL", ""),
		EventsAppPass:          getEnv("EVENTS_APP_PASSWORD", ""),
		AdminAppPass:           getEnv("ADMIN_APP_PASSWORD", ""),
		CloudinaryURL:          getEnv("CLOUDINARY_URL", ""),
		WhatsAppMetaURL:        getEnv("WHATSAPP_META_URL", "https://graph.facebook.com/v25.0/1056410054231777/messages"),
		WhatsAppBearerToken:    getEnv("WHATSAPP_BEARER_TOKEN", "EAAYLSSD8uYYBRqgwJz0N2BQ5TrlzHbZCZBAovQjfya5UXohZApny5G1nMaSCUru2Utq1PZCElPWu4rfWShxqa0BUfQJGUu35OLkQnpA4hKkjyC6jqwJsURZAL9oiZBtZBtG1vZBhfo9E6CFzVqOqNrWjHkxeQkIYE3WeJ8vFRPlNUrtNIW9pumxm1cpaGAaYTwGln9nMjGnoxUc6SavgW0TLcV0ST0qiBxZC2HsrzlHpAj6Utj2U0doLN41v5TR3wDGrjQc5W3tgiaZBwtj7pL6ApU"),
		WhatsAppSandboxPhone:   getEnv("WHATSAPP_SANDBOX_PHONE", "919345150564"),
		UseFirebase:            getEnv("USE_FIREBASE", "false") == "true",
		FirebaseServiceAccount: getEnv("FIREBASE_SERVICE_ACCOUNT_JSON", ""),
	}
}

func getEnv(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok {
		return value
	}
	return fallback
}
