package config

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"os"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

var (
	jwtSecretCached   []byte
	isProdCached      bool
	initializedConfig bool
)

func InitJWT(secret string, isProd bool) {
	if len(secret) < 32 {
		log.Fatal("FATAL: JWT_SECRET must be at least 32 characters long for security")
	}
	jwtSecretCached = []byte(secret)
	isProdCached = isProd
	initializedConfig = true
}

func JWTSecret() []byte {
	if !initializedConfig {
		s := Cfg.JWTSecret

		// In production, MUST be set
		if s == "" && Cfg.Env == "production" {
			log.Fatal("FATAL: JWT_SECRET environment variable must be set in production. " +
				"Generate a secure 32+ character random string with: openssl rand -base64 32")
		}

		// In development, generate random secret
		if s == "" {
			log.Println("WARNING: JWT_SECRET not set in development. Using generated secret.")
			s = "dev-secret-" + time.Now().Format("20060102150405") // Unique per startup
		}

		// Validate minimum length
		if len(s) < 32 {
			log.Fatal("FATAL: JWT_SECRET must be at least 32 characters long for security")
		}

		jwtSecretCached = []byte(s)
		initializedConfig = true
	}
	return jwtSecretCached
}

// ValidateJWTConfiguration checks JWT configuration on startup
func ValidateJWTConfiguration() error {
	secret := JWTSecret()
	if len(secret) < 32 {
		return errors.New("JWT secret must be at least 32 characters")
	}
	if Cfg.Env == "production" && Cfg.JWTSecret == "" {
		return errors.New("JWT_SECRET environment variable must be set in production")
	}
	return nil
}

func IsProduction() bool {
	return isProdCached || Cfg.Env == "production"
}

type OrganizerClaims struct {
	OrganizerID    string            `json:"organizerId"`
	Email          string            `json:"email"`
	Role           string            `json:"role"`
	IsAdmin        bool              `json:"isAdmin"`
	CategoryStatus map[string]string `json:"categoryStatus"`
	jwt.RegisteredClaims
}

type SessionInfo struct {
	ID             string            `json:"id"`
	Email          string            `json:"email"`
	Vertical       string            `json:"vertical"`
	IsAdmin        bool              `json:"isAdmin"`
	CategoryStatus map[string]string `json:"categoryStatus"`
}

func AdminAccessCookieName() string {
	if IsProduction() {
		return "__Host-ticpin-admin-access"
	}
	return "ticpin_admin_access"
}

func AdminSessionCookieName() string {
	if IsProduction() {
		return "__Host-ticpin-admin-session"
	}
	return "ticpin_admin_session"
}

func GenerateOrganizerToken(organizerID, email, role string, isAdmin bool, categoryStatus map[string]string) (string, error) {

	if role == "" {
		if isAdmin {
			role = "admin"
		} else {
			role = "organizer"
		}
	}

	claims := OrganizerClaims{
		OrganizerID:    organizerID,
		Email:          email,
		Role:           role,
		IsAdmin:        isAdmin,
		CategoryStatus: categoryStatus,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(7 * 24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(JWTSecret())
}

func SetAuthCookies(c *fiber.Ctx, organizerID, email, role, vertical string, isAdmin bool, categoryStatus map[string]string) error {
	token, err := GenerateOrganizerToken(organizerID, email, role, isAdmin, categoryStatus)
	if err != nil {
		return err
	}
	if categoryStatus == nil {
		categoryStatus = map[string]string{}
	}

	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_token",
		Value:    token,
		HTTPOnly: true,
		Secure:   IsProduction(),
		SameSite: "Lax",
		Path:     "/",
		MaxAge:   7 * 24 * 60 * 60,
	})

	info := SessionInfo{
		ID:             organizerID,
		Email:          email,
		Vertical:       vertical,
		IsAdmin:        isAdmin,
		CategoryStatus: categoryStatus,
	}
	raw, _ := json.Marshal(info)
	encoded := base64.StdEncoding.EncodeToString(raw)
	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_session",
		Value:    encoded,
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: "Lax",
		Path:     "/",
		MaxAge:   7 * 24 * 60 * 60,
	})

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    "organizer",
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: "Lax",
		Path:     "/",
		MaxAge:   7 * 24 * 60 * 60,
	})
	return nil
}

func ClearAuthCookies(c *fiber.Ctx) {
	c.Cookie(&fiber.Cookie{Name: "ticpin_token", Value: "", MaxAge: -1, HTTPOnly: true, SameSite: "Lax", Path: "/"})
	c.Cookie(&fiber.Cookie{Name: "ticpin_session", Value: "", MaxAge: -1, HTTPOnly: false, SameSite: "Lax", Path: "/"})
	c.Cookie(&fiber.Cookie{Name: "active_role", Value: "", MaxAge: -1, HTTPOnly: false, SameSite: "Lax", Path: "/"})
}

func SetNewAdminAuthCookies(c *fiber.Ctx, organizerID, email string, categoryStatus map[string]string) error {
	token, err := GenerateOrganizerToken(organizerID, email, "admin", true, categoryStatus)
	if err != nil {
		return err
	}
	if categoryStatus == nil {
		categoryStatus = map[string]string{}
	}

	c.Cookie(&fiber.Cookie{
		Name:     AdminAccessCookieName(),
		Value:    token,
		HTTPOnly: true,
		Secure:   IsProduction(),
		SameSite: "Strict",
		Path:     "/",
		MaxAge:   12 * 60 * 60,
	})

	info := SessionInfo{
		ID:             organizerID,
		Email:          email,
		Vertical:       "admin",
		IsAdmin:        true,
		CategoryStatus: categoryStatus,
	}
	raw, _ := json.Marshal(info)
	encoded := base64.StdEncoding.EncodeToString(raw)
	c.Cookie(&fiber.Cookie{
		Name:     AdminSessionCookieName(),
		Value:    encoded,
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: "Strict",
		Path:     "/",
		MaxAge:   12 * 60 * 60,
	})

	return nil
}

func ClearNewAdminAuthCookies(c *fiber.Ctx) {
	c.Cookie(&fiber.Cookie{Name: AdminAccessCookieName(), Value: "", MaxAge: -1, HTTPOnly: true, SameSite: "Strict", Path: "/"})
	c.Cookie(&fiber.Cookie{Name: AdminSessionCookieName(), Value: "", MaxAge: -1, HTTPOnly: false, SameSite: "Strict", Path: "/"})
}

type UserClaims struct {
	UserID string `json:"userId"`
	Phone  string `json:"phone"`
	jwt.RegisteredClaims
}

type UserSessionInfo struct {
	ID    string `json:"id"`
	Phone string `json:"phone"`
	Name  string `json:"name,omitempty"`
}

func GenerateUserToken(userID, phone string) (string, error) {
	claims := UserClaims{
		UserID: userID,
		Phone:  phone,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(30 * 24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(JWTSecret())
}

func SetUserAuthCookies(c *fiber.Ctx, userID, phone, name string) error {
	token, err := GenerateUserToken(userID, phone)
	if err != nil {
		return err
	}

	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_user_token",
		Value:    token,
		HTTPOnly: true,
		Secure:   IsProduction(),
		SameSite: "Lax",
		Path:     "/",
		MaxAge:   30 * 24 * 60 * 60,
	})

	info := UserSessionInfo{
		ID:    userID,
		Phone: phone,
		Name:  name,
	}
	raw, _ := json.Marshal(info)
	encoded := base64.StdEncoding.EncodeToString(raw)
	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_user_session",
		Value:    encoded,
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: "Lax",
		Path:     "/",
		MaxAge:   30 * 24 * 60 * 60,
	})

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    "user",
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: "Lax",
		Path:     "/",
		MaxAge:   30 * 24 * 60 * 60,
	})
	return nil
}

func ClearUserAuthCookies(c *fiber.Ctx) {
	c.Cookie(&fiber.Cookie{Name: "ticpin_user_token", Value: "", MaxAge: -1, HTTPOnly: true, SameSite: "Lax", Path: "/"})
	c.Cookie(&fiber.Cookie{Name: "ticpin_user_session", Value: "", MaxAge: -1, HTTPOnly: false, SameSite: "Lax", Path: "/"})
	c.Cookie(&fiber.Cookie{Name: "active_role", Value: "", MaxAge: -1, HTTPOnly: false, SameSite: "Lax", Path: "/"})
}

func GetAdminEmail() string {
	email := os.Getenv("ADMIN_EMAIL")
	if email == "" {
		// ADMIN_EMAIL env var must be set in production — no hardcoded fallback
		return ""
	}
	return email
}
