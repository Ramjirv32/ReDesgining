package config

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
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

		// In development, use a stable persistent secret across restarts
		if s == "" {
			s = "0EUIvUpeQ4/M5mEW6uIhxioHo0O18mnu8PdtvzQtE2w="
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
	return "ticpin_admin_access"
}

func AdminSessionCookieName() string {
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
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(30 * 24 * time.Hour)),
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

	// FIX: Add Domain attribute for multi-subdomain support (events.ticpin.in, play.ticpin.in, etc)
	domain := CookieDomain()

	// CRITICAL FIX: SameSite must be set based on environment
	// On production (HTTPS): SameSite=None; Secure=true (for cross-subdomain)
	// On localhost (HTTP): SameSite=Lax; Secure=false (HTTP only)
	sameSite := "Lax"
	if IsProduction() {
		sameSite = "None"
	}

	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_token",
		Value:    token,
		HTTPOnly: true,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   30 * 24 * 60 * 60,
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
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   30 * 24 * 60 * 60,
	})

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    "organizer",
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   30 * 24 * 60 * 60,
	})
	return nil
}

func ClearAuthCookies(c *fiber.Ctx) {
	// FIX: Add Domain attribute for multi-subdomain support
	domain := CookieDomain()
	expiredAt := time.Unix(0, 0)

	sameSite := "Lax"
	if IsProduction() {
		sameSite = "None"
	}

	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_token",
		Value:    "",
		HTTPOnly: true,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   -1,
		Expires:  expiredAt,
	})
	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_session",
		Value:    "",
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   -1,
		Expires:  expiredAt,
	})
	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_session_info",
		Value:    "",
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   -1,
		Expires:  expiredAt,
	})
	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    "",
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   -1,
		Expires:  expiredAt,
	})
}

/**
 * Get cookiedomain. On localhost (dev), must be empty. On production, use .ticpin.in
 *
 * LOCALHOST FIX: Next.js proxy at localhost:3000 proxies to backend at localhost:9000.
 * The backend response Set-Cookie header should NOT include Domain for localhost to work!
 */
func CookieDomain() string {
	env := Cfg.Env
	if env == "development" || env == "staging" {
		// For localhost development: NO domain
		// Cookies will be tied to the exact hostname (localhost)
		// This works because the Next.js proxy makes requests from localhost:3000 → localhost:3000
		return ""
	}

	// For production: .ticpin.in (works across all subdomains)
	return ".ticpin.in"
}

func SetNewAdminAuthCookies(c *fiber.Ctx, organizerID, email string, categoryStatus map[string]string) error {
	token, err := GenerateOrganizerToken(organizerID, email, "admin", true, categoryStatus)
	if err != nil {
		return err
	}
	if categoryStatus == nil {
		categoryStatus = map[string]string{}
	}

	// FIX: Add Domain attribute for multi-subdomain support
	domain := CookieDomain()

	c.Cookie(&fiber.Cookie{
		Name:     AdminAccessCookieName(),
		Value:    token,
		HTTPOnly: true,
		Secure:   IsProduction(),
		SameSite: "Strict",
		Path:     "/",
		Domain:   domain,
		MaxAge:   30 * 24 * 60 * 60,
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
		Domain:   domain,
		MaxAge:   30 * 24 * 60 * 60,
	})

	return nil
}

func ClearNewAdminAuthCookies(c *fiber.Ctx) {
	// FIX: Add Domain attribute for multi-subdomain support
	domain := CookieDomain()

	c.Cookie(&fiber.Cookie{Name: AdminAccessCookieName(), Value: "", MaxAge: -1, HTTPOnly: true, SameSite: "Strict", Path: "/", Domain: domain})
	c.Cookie(&fiber.Cookie{Name: AdminSessionCookieName(), Value: "", MaxAge: -1, HTTPOnly: false, SameSite: "Strict", Path: "/", Domain: domain})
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

	// FIX: Add Domain attribute for multi-subdomain support
	domain := CookieDomain()

	sameSite := "Lax"
	if IsProduction() {
		sameSite = "None"
	}

	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_user_token",
		Value:    token,
		HTTPOnly: true,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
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
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   30 * 24 * 60 * 60,
	})

	c.Cookie(&fiber.Cookie{
		Name:     "active_role",
		Value:    "user",
		HTTPOnly: false,
		Secure:   IsProduction(),
		SameSite: sameSite,
		Path:     "/",
		Domain:   domain,
		MaxAge:   30 * 24 * 60 * 60,
	})
	return nil
}

func ClearUserAuthCookies(c *fiber.Ctx) {
	// FIX: Add Domain attribute for multi-subdomain support
	domain := CookieDomain()

	sameSite := "Lax"
	if IsProduction() {
		sameSite = "None"
	}

	c.Cookie(&fiber.Cookie{Name: "ticpin_user_token", Value: "", MaxAge: -1, HTTPOnly: true, SameSite: sameSite, Path: "/", Domain: domain, Secure: IsProduction()})
	c.Cookie(&fiber.Cookie{Name: "ticpin_user_session", Value: "", MaxAge: -1, HTTPOnly: false, SameSite: sameSite, Path: "/", Domain: domain, Secure: IsProduction()})
	c.Cookie(&fiber.Cookie{Name: "ticpin_user_session_info", Value: "", MaxAge: -1, HTTPOnly: false, SameSite: sameSite, Path: "/", Domain: domain, Secure: IsProduction()})
	c.Cookie(&fiber.Cookie{Name: "active_role", Value: "", MaxAge: -1, HTTPOnly: false, SameSite: sameSite, Path: "/", Domain: domain, Secure: IsProduction()})
}

type ManualBookingClaims struct {
	AdminID string `json:"admin_id"`
	Email   string `json:"email"`
	EventID string `json:"event_id"`
	jwt.RegisteredClaims
}

func GenerateManualBookingToken(adminID, email, eventID string) (string, error) {
	claims := ManualBookingClaims{
		AdminID: adminID,
		Email:   email,
		EventID: eventID,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(12 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(JWTSecret())
}

func ParseManualBookingToken(tokenString string) (*ManualBookingClaims, error) {
	if tokenString == "" {
		return nil, errors.New("missing token")
	}
	claims := &ManualBookingClaims{}
	token, err := jwt.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return JWTSecret(), nil
	})
	if err != nil {
		return nil, err
	}
	if !token.Valid {
		return nil, errors.New("invalid token")
	}
	if claims.AdminID == "" {
		return nil, errors.New("not a manual booking token: missing admin_id")
	}
	return claims, nil
}

func ParseOrganizerToken(tokenString string) (*OrganizerClaims, error) {
	if tokenString == "" {
		return nil, errors.New("missing token")
	}
	claims := &OrganizerClaims{}
	token, err := jwt.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (interface{}, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return JWTSecret(), nil
	})
	if err != nil {
		return nil, err
	}
	if !token.Valid {
		return nil, errors.New("invalid token")
	}
	return claims, nil
}

func GetAdminEmail() string {
	email := os.Getenv("ADMIN_EMAIL")
	if email == "" {
		// ADMIN_EMAIL env var must be set in production — no hardcoded fallback
		return ""
	}
	return email
}
