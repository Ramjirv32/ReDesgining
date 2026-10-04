package scanner

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	organizersvc "ticpin-backend/services/organizer"
	"ticpin-backend/services/organizer/attendes"
	"ticpin-backend/services/organizer/gatecontrol"
	otpService "ticpin-backend/services/otp"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm/clause"
)

type ScannerClaims struct {
	ID          string `json:"id"`
	OrganizerID string `json:"organizerId"`
	Email       string `json:"email"`
	Role        string `json:"role"`
	jwt.RegisteredClaims
}

type ScannerAccessInfo struct {
	EventID              string    `json:"event_id"`
	ScannerOpensAt       time.Time `json:"scanner_opens_at"`
	EventStartsAt        time.Time `json:"event_starts_at"`
	EventEndsAt          time.Time `json:"event_ends_at"`
	LifecycleStatus      string    `json:"lifecycle_status"` // "upcoming", "live", "completed", "cancelled"
	CanCheckIn           bool      `json:"can_check_in"`
	CanCheckOut          bool      `json:"can_check_out"`
	CheckInButtonText    string    `json:"check_in_button_text"`
	CheckInBlockedReason string    `json:"check_in_blocked_reason"`
	StatusMessage        string    `json:"status_message"`
}

func EvaluateScannerAccess(activeEvent *models.Event) ScannerAccessInfo {
	if activeEvent == nil || activeEvent.ID == "" || activeEvent.ID == "none" {
		return ScannerAccessInfo{
			EventID:              "none",
			LifecycleStatus:      "completed",
			CanCheckIn:           false,
			CanCheckOut:          false,
			CheckInButtonText:    "NO ACTIVE EVENT",
			CheckInBlockedReason: "No active event found",
			StatusMessage:        "No active event",
		}
	}

	location, err := time.LoadLocation(activeEvent.Timezone)
	if err != nil || activeEvent.Timezone == "" {
		location, _ = time.LoadLocation("Asia/Kolkata")
	}
	if location == nil {
		location = time.UTC
	}

	now := time.Now().In(location)
	startDate := activeEvent.Date.In(location)
	eventStartsAt := time.Date(startDate.Year(), startDate.Month(), startDate.Day(), 0, 0, 0, 0, location)

	for _, layout := range []string{"15:04", "15:04:05", "3:04 PM", "3:04PM", "3 PM", "3PM"} {
		if parsed, errParse := time.ParseInLocation(layout, strings.TrimSpace(activeEvent.Time), location); errParse == nil {
			eventStartsAt = time.Date(startDate.Year(), startDate.Month(), startDate.Day(), parsed.Hour(), parsed.Minute(), parsed.Second(), 0, location)
			break
		}
	}

	// Calculate gate opening time
	scannerOpensAt := eventStartsAt
	if activeEvent.Guide.GatesOpenBefore && activeEvent.Guide.GatesOpenBeforeValue > 0 {
		unit := strings.ToLower(strings.TrimSpace(activeEvent.Guide.GatesOpenBeforeUnit))
		switch unit {
		case "hours", "hour", "hrs", "hr":
			scannerOpensAt = scannerOpensAt.Add(-time.Duration(activeEvent.Guide.GatesOpenBeforeValue) * time.Hour)
		default:
			scannerOpensAt = scannerOpensAt.Add(-time.Duration(activeEvent.Guide.GatesOpenBeforeValue) * time.Minute)
		}
	}

	// Calculate event end time (respecting exact EventEndDate timestamp)
	var eventEndsAt time.Time
	if activeEvent.EventEndDate != nil && !activeEvent.EventEndDate.IsZero() {
		eventEndsAt = activeEvent.EventEndDate.In(location)
	} else {
		eventEndsAt = time.Date(startDate.Year(), startDate.Month(), startDate.Day(), 23, 59, 59, 999999999, location)
	}

	info := ScannerAccessInfo{
		EventID:        activeEvent.ID,
		ScannerOpensAt: scannerOpensAt,
		EventStartsAt:  eventStartsAt,
		EventEndsAt:    eventEndsAt,
	}

	if activeEvent.IsCanceled || strings.EqualFold(activeEvent.Status, "cancelled") {
		info.LifecycleStatus = "cancelled"
		info.CanCheckIn = false
		info.CanCheckOut = false
		info.CheckInButtonText = "CANCELLED"
		info.CheckInBlockedReason = "This event has been cancelled"
		info.StatusMessage = "Event Cancelled"
		return info
	}

	if ScannerEventBypassEnabled() {
		info.LifecycleStatus = "live"
		info.CanCheckIn = true
		info.CanCheckOut = true
		info.CheckInButtonText = "CHECK IN"
		info.StatusMessage = "Event Live (Bypass Enabled)"
		return info
	}

	nowDay := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, location)
	openDay := time.Date(scannerOpensAt.Year(), scannerOpensAt.Month(), scannerOpensAt.Day(), 0, 0, 0, 0, location)
	daysDiff := int(openDay.Sub(nowDay).Hours() / 24)

	if now.Before(scannerOpensAt) {
		info.LifecycleStatus = "upcoming"
		info.CanCheckIn = false
		info.CanCheckOut = false

		if daysDiff == 0 {
			info.CheckInBlockedReason = fmt.Sprintf("Scanner opens today at %s", scannerOpensAt.Format("03:04 PM"))
			info.CheckInButtonText = fmt.Sprintf("Opens at %s", scannerOpensAt.Format("03:04 PM"))
		} else if daysDiff == 1 {
			info.CheckInBlockedReason = fmt.Sprintf("Scanner opens tomorrow at %s", scannerOpensAt.Format("03:04 PM"))
			info.CheckInButtonText = fmt.Sprintf("Opens Tomorrow %s", scannerOpensAt.Format("03:04 PM"))
		} else {
			info.CheckInBlockedReason = fmt.Sprintf("Scanner opens on %s at %s", scannerOpensAt.Format("02 Jan 2006"), scannerOpensAt.Format("03:04 PM"))
			info.CheckInButtonText = fmt.Sprintf("Opens on %s", scannerOpensAt.Format("02 Jan"))
		}
		info.StatusMessage = info.CheckInBlockedReason
	} else if now.After(eventEndsAt) {
		info.LifecycleStatus = "completed"
		info.CanCheckIn = false
		info.CanCheckOut = false
		info.CheckInButtonText = "EVENT COMPLETED"
		info.CheckInBlockedReason = "This event has ended"
		info.StatusMessage = "Event Completed"
	} else {
		info.LifecycleStatus = "live"
		info.CanCheckIn = true
		info.CanCheckOut = true
		info.CheckInButtonText = "CHECK IN"
		info.CheckInBlockedReason = ""
		info.StatusMessage = "Event Live"
	}

	return info
}

func ScannerEventWindow(activeEvent *models.Event, location *time.Location) (time.Time, time.Time) {
	info := EvaluateScannerAccess(activeEvent)
	return info.ScannerOpensAt, info.EventEndsAt
}

func jwtSecret() []byte {
	return config.JWTSecret()
}

func ScannerEventBypassEnabled() bool {
	// Bypass is only permitted in non-production environments to prevent accidental misuse
	if config.IsProduction() {
		return false
	}
	return strings.EqualFold(strings.TrimSpace(os.Getenv("ALLOW_SCANNER_EVENT_BYPASS")), "true")
}

// GenerateScannerToken generates JWT for scanner admin or verifier
func GenerateScannerToken(id, email, role string) (string, error) {
	claims := ScannerClaims{
		ID:    id,
		Email: email,
		Role:  role,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(7 * 24 * time.Hour)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(jwtSecret())
}

// AuthenticateScanner decodes the token from Authorization header or cookie
func AuthenticateScanner(c *fiber.Ctx) (*ScannerClaims, error) {
	tokenStr := c.Cookies("ticpin_token")
	if tokenStr == "" {
		authHeader := c.Get("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			tokenStr = authHeader[7:]
		}
	}

	if tokenStr == "" {
		return nil, errors.New("unauthorized: missing token")
	}

	claims := &ScannerClaims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fiber.ErrUnauthorized
		}
		return jwtSecret(), nil
	})
	if err != nil || !token.Valid {
		return nil, errors.New("unauthorized: invalid or expired token")
	}

	if claims.Role == "admin" || claims.Role == "organizer" {
		userID := claims.ID
		if userID == "" {
			userID = claims.OrganizerID
		}

		var org models.Organizer
		if err := config.DB.Where("id = ?", userID).First(&org).Error; err != nil {
			return nil, errors.New("unauthorized: admin/organizer record not found")
		}

		// Update claims.ID so downstream functions work interchangeably
		claims.ID = userID

		activeEvent, errEv := GetActiveEvent(org.ID)
		if errEv == nil && !ScannerEventBypassEnabled() {
			if org.ID != activeEvent.OrganizerID && activeEvent.ID != "none" {
				return nil, errors.New("unauthorized: you are not the creator of the active event")
			}
		}
	} else if claims.Role == "verifier" {
		var assignment models.VerifierEventAssignment
		if errA := config.DB.Where("phone = ? AND is_active = true", claims.ID).First(&assignment).Error; errA != nil {
			var verifier models.Verifier
			if errV := config.DB.Where("phone = ?", claims.ID).First(&verifier).Error; errV != nil {
				return nil, errors.New("unauthorized: verifier phone not registered")
			}
		}
		// Event authorization is deliberately deferred to the scan handler,
		// which has the request's event_id and can validate the exact active
		// assignment. Authenticating against a globally active event here
		// would allow the wrong event context to be selected.
	} else {
		return nil, errors.New("unauthorized: invalid role")
	}

	return claims, nil
}

// authorizeScannerEvent binds every scan to the event supplied by the scanner.
// Verifier access is granted only by an active event assignment (with the
// legacy Verifier.EventID retained for deployments that have not migrated).
func AuthorizeScannerEvent(claims *ScannerClaims, eventID string) (*models.Event, error) {
	eventID = strings.TrimSpace(eventID)
	if eventID == "" {
		return nil, errors.New("event_id is required")
	}

	var event models.Event
	if err := config.DB.Where("id = ?", eventID).First(&event).Error; err != nil {
		return nil, errors.New("event not found")
	}

	if claims.Role == "verifier" {
		var assignment models.VerifierEventAssignment
		err := config.DB.Where("phone = ? AND event_id = ? AND is_active = true AND revoked_at IS NULL", claims.ID, eventID).First(&assignment).Error
		if err == nil {
			return &event, nil
		}
		var verifier models.Verifier
		if err := config.DB.Where("phone = ? AND event_id = ?", claims.ID, eventID).First(&verifier).Error; err == nil {
			return &event, nil
		}
		return nil, errors.New("You are not a verifier of this event")
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return nil, errors.New("invalid scanner role")
	}
	if event.OrganizerID != claims.ID && event.OrganizerID != claims.OrganizerID {
		return nil, errors.New("You are not a verifier of this event")
	}
	return &event, nil
}

// SendScannerOTP handles sending login OTP for both Admin (email) and Verifier (phone)
func SendScannerOTP(c *fiber.Ctx) error {
	var req struct {
		Type  string `json:"type"` // "admin" or "verifier"
		Email string `json:"email"`
		Phone string `json:"phone"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if req.Type == "admin" {
		email := strings.TrimSpace(strings.ToLower(req.Email))
		if email == "" {
			return c.Status(400).JSON(fiber.Map{"error": "admin email is required"})
		}

		var org models.Organizer
		err := config.DB.Where("LOWER(email) = LOWER(?) AND (role = 'admin' OR role = 'organizer' OR is_verified = true)", email).First(&org).Error
		if err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "organizer account not found for this email"})
		}

		if err := organizersvc.SendOTP(email, "admin"); err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}

		return c.JSON(fiber.Map{"message": "admin OTP sent to email successfully"})
	} else if req.Type == "verifier" {
		phone := strings.TrimSpace(req.Phone)
		if phone == "" {
			return c.Status(400).JSON(fiber.Map{"error": "verifier mobile number is required"})
		}

		normalized := otpService.NormalizePhone(phone)
		var verifier models.Verifier
		err := config.DB.Where("phone = ?", normalized).First(&verifier).Error
		if err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "verifier phone is not registered by Admin"})
		}

		isCooldown, remaining, err := otpService.SendOTP(normalized, "verifier")
		if err != nil {
			if strings.HasPrefix(err.Error(), "cooldown:") {
				msg := strings.TrimPrefix(err.Error(), "cooldown:")
				return c.Status(429).JSON(fiber.Map{"error": msg})
			}
			fmt.Printf("[SCANNER OTP ERROR] for %s: %v\n", normalized, err)
			return c.Status(500).JSON(fiber.Map{"error": "failed to send verifier WhatsApp OTP: " + err.Error()})
		}
		if isCooldown {
			return c.JSON(fiber.Map{
				"message":   fmt.Sprintf("OTP already sent. Please wait %d seconds before requesting again.", remaining),
				"cooldown":  true,
				"remaining": remaining,
			})
		}
		return c.JSON(fiber.Map{"message": "verifier OTP sent to WhatsApp"})
	}

	return c.Status(400).JSON(fiber.Map{"error": "invalid login type"})
}

// VerifyScannerOTP validates the OTP and issues a JWT token
func VerifyScannerOTP(c *fiber.Ctx) error {
	var req struct {
		Type  string `json:"type"` // "admin" or "verifier"
		Email string `json:"email"`
		Phone string `json:"phone"`
		OTP   string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if req.Type == "admin" {
		email := strings.TrimSpace(strings.ToLower(req.Email))
		if email == "" || req.OTP == "" {
			return c.Status(400).JSON(fiber.Map{"error": "email and OTP are required"})
		}

		org, err := organizersvc.VerifyOTP(email, req.OTP, "admin")
		if err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
		}

		token, err := GenerateScannerToken(org.ID, org.Email, "admin")
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "failed to generate session token"})
		}

		// Set Cookie
		c.Cookie(&fiber.Cookie{
			Name:     "ticpin_token",
			Value:    token,
			HTTPOnly: true,
			Secure:   config.IsProduction(),
			SameSite: "Lax",
			Path:     "/",
			MaxAge:   7 * 24 * 60 * 60,
		})

		return c.JSON(fiber.Map{
			"token":   token,
			"message": "logged in successfully as admin",
			"role":    "admin",
			"email":   org.Email,
			"id":      org.ID,
			"name":    org.Name,
		})
	} else if req.Type == "verifier" {
		phone := strings.TrimSpace(req.Phone)
		inputPassword := strings.TrimSpace(req.OTP)

		if inputPassword == "" {
			var pReq struct {
				Password string `json:"password"`
			}
			_ = c.BodyParser(&pReq)
			inputPassword = strings.TrimSpace(pReq.Password)
		}

		if phone == "" || inputPassword == "" {
			return c.Status(400).JSON(fiber.Map{"error": "phone and password key are required"})
		}

		normalized := otpService.NormalizePhone(phone)
		var verifier models.Verifier
		err := config.DB.Where("phone = ?", normalized).First(&verifier).Error
		if err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "verifier phone is not registered"})
		}

		// New verifier authentication uses a WhatsApp OTP. Keep the legacy
		// password fallback temporarily so existing scanner users can migrate.
		otpVerified := false
		if _, err := otpService.VerifyOTP(normalized + ":" + inputPassword); err == nil {
			otpVerified = true
		}
		if !otpVerified && verifier.Password != inputPassword {
			if err := bcrypt.CompareHashAndPassword([]byte(verifier.Password), []byte(inputPassword)); err != nil {
				return c.Status(400).JSON(fiber.Map{"error": "invalid verifier OTP"})
			}
		}

		token, err := GenerateScannerToken(normalized, normalized, "verifier")
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "failed to generate session token"})
		}

		c.Cookie(&fiber.Cookie{
			Name:     "ticpin_token",
			Value:    token,
			HTTPOnly: true,
			Secure:   config.IsProduction(),
			SameSite: "Lax",
			Path:     "/",
			MaxAge:   7 * 24 * 60 * 60,
		})

		return c.JSON(fiber.Map{
			"token":   token,
			"message": "logged in successfully as verifier",
			"role":    "verifier",
			"phone":   verifier.Phone,
			"id":      verifier.Phone,
			"name":    verifier.Name,
			"gate":    verifier.Gate,
		})
	}

	return c.Status(400).JSON(fiber.Map{"error": "invalid login type"})
}

// VerifyVerifierPasswordKey is retained as a compatibility route for the
// Flutter scanner. New clients must send a WhatsApp OTP, not a password key.
func VerifyVerifierPasswordKey(c *fiber.Ctx) error {
	var req struct {
		Phone string `json:"phone"`
		OTP   string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	phone := strings.TrimSpace(req.Phone)
	inputOTP := strings.TrimSpace(req.OTP)

	if phone == "" || inputOTP == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone and OTP are required"})
	}

	normalized := otpService.NormalizePhone(phone)
	var verifier models.Verifier
	if err := config.DB.Where("phone = ?", normalized).First(&verifier).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "verifier phone is not registered"})
	}

	if _, err := otpService.VerifyOTP(normalized + ":" + inputOTP); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid verifier OTP"})
	}

	token, err := GenerateScannerToken(normalized, normalized, "verifier")
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to generate session token"})
	}

	c.Cookie(&fiber.Cookie{
		Name:     "ticpin_token",
		Value:    token,
		HTTPOnly: true,
		Secure:   config.IsProduction(),
		SameSite: "Lax",
		Path:     "/",
		MaxAge:   7 * 24 * 60 * 60,
	})

	return c.JSON(fiber.Map{
		"message": "logged in successfully as verifier",
		"role":    "verifier",
		"phone":   normalized,
		"id":      normalized,
		"name":    verifier.Name,
		"token":   token,
	})
}

// CreateVerifier registers a unique phone number in database (Admin Only)
func CreateVerifier(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can manage verifiers"})
	}

	var req struct {
		Name              string `json:"name"`
		Phone             string `json:"phone"`
		Gate              string `json:"gate"`
		EventID           string `json:"eventId"`
		EventIDUnderscore string `json:"event_id"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	phone := strings.TrimSpace(req.Phone)
	if phone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone number is required"})
	}

	normalized := otpService.NormalizePhone(phone)
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = normalized
	}

	gate := strings.TrimSpace(req.Gate)
	if gate == "" {
		gate = "Main Gate"
	}

	eventID := strings.TrimSpace(req.EventID)
	if eventID == "" {
		eventID = strings.TrimSpace(req.EventIDUnderscore)
	}
	if eventID != "" {
		var event models.Event
		if err := config.DB.Where("id = ? AND organizer_id = ?", eventID, claims.ID).First(&event).Error; err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "event does not belong to this organizer"})
		}
	}

	var existing models.Verifier
	if err := config.DB.Where("phone = ?", normalized).First(&existing).Error; err == nil {
		if eventID != "" {
			var assignment models.VerifierEventAssignment
			err := config.DB.Where("phone = ? AND event_id = ?", normalized, eventID).First(&assignment).Error
			if err == nil && assignment.IsActive {
				return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": "verifier is already assigned to this event"})
			}
			if err != nil {
				assignment = models.VerifierEventAssignment{
					ID: uuid.New().String(), Phone: normalized, OrganizerID: claims.ID,
					EventID: eventID, Gate: gate, Role: "verifier", IsActive: true, CreatedAt: time.Now(),
				}
				if createErr := config.DB.Create(&assignment).Error; createErr != nil {
					fmt.Printf("CreateVerifier assignment error: %v\n", createErr)
					return c.Status(500).JSON(fiber.Map{"error": "failed to save verifier assignment"})
				}
			} else {
				assignment.Gate = gate
				assignment.OrganizerID = claims.ID
				assignment.IsActive = true
				assignment.RevokedAt = nil
				if saveErr := config.DB.Save(&assignment).Error; saveErr != nil {
					fmt.Printf("CreateVerifier assignment save error: %v\n", saveErr)
					return c.Status(500).JSON(fiber.Map{"error": "failed to restore verifier assignment"})
				}
			}
		}
		return c.JSON(fiber.Map{
			"message":  "verifier assigned successfully",
			"verifier": fiber.Map{"phone": existing.Phone, "name": existing.Name, "gate": gate, "eventId": eventID},
		})
	}

	newVerifier := models.Verifier{
		Phone:       normalized,
		Name:        name,
		OrganizerID: claims.ID,
		EventID:     eventID,
		Gate:        gate,
		// New verifiers authenticate with WhatsApp OTP. Keep this column empty
		// for legacy-account compatibility without creating new passwords.
		Password:  "",
		CreatedAt: time.Now(),
	}

	if err := config.DB.Create(&newVerifier).Error; err != nil {
		fmt.Printf("CreateVerifier verifier error: %v\n", err)
		return c.Status(500).JSON(fiber.Map{"error": "failed to save verifier"})
	}
	if eventID != "" {
		assignment := models.VerifierEventAssignment{
			ID: uuid.New().String(), Phone: normalized, OrganizerID: claims.ID,
			EventID: eventID, Gate: gate, Role: "verifier", IsActive: true, CreatedAt: time.Now(),
		}
		if err := config.DB.Create(&assignment).Error; err != nil {
			fmt.Printf("CreateVerifier new assignment error: %v\n", err)
			return c.Status(500).JSON(fiber.Map{"error": "failed to save verifier assignment"})
		}
	}

	safeVerifier := fiber.Map{
		"phone":     newVerifier.Phone,
		"name":      newVerifier.Name,
		"gate":      newVerifier.Gate,
		"createdAt": newVerifier.CreatedAt,
	}
	return c.JSON(fiber.Map{
		"message":  "verifier registered successfully",
		"verifier": safeVerifier,
	})
}

// ListVerifiers lists all registered verifiers (Admin/Organizer Only)
func ListVerifiers(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can view verifiers list"})
	}

	orgID := claims.ID
	if orgID == "" {
		orgID = claims.OrganizerID
	}

	eventID := strings.TrimSpace(c.Query("event_id"))
	if eventID == "" {
		eventID = strings.TrimSpace(c.Query("eventId"))
	}

	phonesMap := make(map[string]bool)
	gateByPhone := make(map[string]string)

	if eventID != "" {
		// 1. Fetch assignments for this specific event and organizer
		var assignments []models.VerifierEventAssignment
		config.DB.Where("organizer_id = ? AND event_id = ? AND is_active = ?", orgID, eventID, true).Find(&assignments)
		for _, a := range assignments {
			phonesMap[a.Phone] = true
			if a.Gate != "" {
				gateByPhone[a.Phone] = a.Gate
			}
		}

		// 2. Fetch direct verifiers tied to this event and organizer
		var directVerifiers []models.Verifier
		config.DB.Where("organizer_id = ? AND event_id = ?", orgID, eventID).Find(&directVerifiers)
		for _, v := range directVerifiers {
			phonesMap[v.Phone] = true
			if _, exists := gateByPhone[v.Phone]; !exists && v.Gate != "" {
				gateByPhone[v.Phone] = v.Gate
			}
		}
	} else {
		// Fetch all assignments and direct verifiers for this organizer
		var assignments []models.VerifierEventAssignment
		config.DB.Where("organizer_id = ? AND is_active = ?", orgID, true).Find(&assignments)
		for _, a := range assignments {
			phonesMap[a.Phone] = true
			if a.Gate != "" {
				gateByPhone[a.Phone] = a.Gate
			}
		}

		var directVerifiers []models.Verifier
		config.DB.Where("organizer_id = ?", orgID).Find(&directVerifiers)
		for _, v := range directVerifiers {
			phonesMap[v.Phone] = true
			if _, exists := gateByPhone[v.Phone]; !exists && v.Gate != "" {
				gateByPhone[v.Phone] = v.Gate
			}
		}
	}

	phones := make([]string, 0, len(phonesMap))
	var allPhoneVariants []string
	for p := range phonesMap {
		phones = append(phones, p)
		allPhoneVariants = append(allPhoneVariants, p)
		norm := otpService.NormalizePhone(p)
		if norm != "" && norm != p {
			allPhoneVariants = append(allPhoneVariants, norm)
		}
		digits := strings.TrimPrefix(norm, "+91")
		if digits != "" && digits != p {
			allPhoneVariants = append(allPhoneVariants, digits)
		}
	}

	var verifiersList []models.Verifier
	if len(allPhoneVariants) > 0 {
		config.DB.Where("phone IN ?", allPhoneVariants).Find(&verifiersList)
	}

	verifierByPhone := make(map[string]models.Verifier)
	for _, v := range verifiersList {
		verifierByPhone[v.Phone] = v
		norm := otpService.NormalizePhone(v.Phone)
		if norm != "" {
			verifierByPhone[norm] = v
		}
		digits := strings.TrimPrefix(norm, "+91")
		if digits != "" {
			verifierByPhone[digits] = v
		}
	}

	type VerifierResponse struct {
		Phone       string      `json:"phone"`
		OrganizerID string      `json:"organizerId"`
		EventID     string      `json:"eventId"`
		Name        string      `json:"name"`
		Gate        string      `json:"gate"`
		CreatedAt   time.Time   `json:"createdAt"`
		Assignments []fiber.Map `json:"assignments"`
	}

	resp := make([]VerifierResponse, 0, len(phones))
	for _, p := range phones {
		normP := otpService.NormalizePhone(p)
		digitsP := strings.TrimPrefix(normP, "+91")

		var assignments []models.VerifierEventAssignment
		q := config.DB.Where("(phone = ? OR phone = ? OR phone = ?) AND organizer_id = ? AND is_active = ?", p, normP, digitsP, orgID, true)
		if eventID != "" {
			q = q.Where("event_id = ?", eventID)
		}
		q.Order("created_at asc").Find(&assignments)

		assignmentResponse := make([]fiber.Map, 0, len(assignments))
		for _, assignment := range assignments {
			assignmentResponse = append(assignmentResponse, fiber.Map{
				"id":       assignment.ID,
				"eventId":  assignment.EventID,
				"gate":     assignment.Gate,
				"isActive": assignment.IsActive,
			})
		}

		assignedGate := "Main Gate"
		if g, ok := gateByPhone[p]; ok && g != "" {
			assignedGate = g
		}

		name := p
		createdAt := time.Now()
		if len(assignments) > 0 {
			createdAt = assignments[0].CreatedAt
		}

		if v, ok := verifierByPhone[p]; ok {
			if v.Name != "" {
				name = v.Name
			}
			if !v.CreatedAt.IsZero() {
				createdAt = v.CreatedAt
			}
			if (assignedGate == "" || assignedGate == "Main Gate") && v.Gate != "" {
				assignedGate = v.Gate
			}
		}

		resp = append(resp, VerifierResponse{
			Phone:       p,
			OrganizerID: orgID,
			EventID:     eventID,
			Name:        name,
			Gate:        assignedGate,
			CreatedAt:   createdAt,
			Assignments: assignmentResponse,
		})
	}

	return c.JSON(resp)
}

// GetActiveEvent retrieves the active event configuration for the scanner portal.
// Accepts optional organizerID and eventID to scope the query.
func GetActiveEvent(args ...string) (*models.Event, error) {
	var orgID, eventID string
	if len(args) > 0 {
		orgID = strings.TrimSpace(args[0])
	}
	if len(args) > 1 {
		eventID = strings.TrimSpace(args[1])
	}

	var event models.Event
	location, _ := time.LoadLocation("Asia/Kolkata")
	if location == nil {
		location = time.UTC
	}
	now := time.Now().In(location)
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, location)

	mockEvent := models.Event{
		ID:           "none",
		Name:         "No Active Event",
		VenueName:    "No Venue",
		VenueAddress: "No Venue Address",
		City:         "No City",
		Time:         "00:00 AM",
		Date:         now,
		Status:       "none",
	}

	// 0. Try finding the specific event if eventID is provided
	if eventID != "" {
		q := config.DB.Where("(id = ? OR slug = ?) AND status = ? AND is_canceled = ?", eventID, eventID, "approved", false)
		if orgID != "" {
			q = q.Where("organizer_id = ?", orgID)
		}
		if err := q.First(&event).Error; err == nil {
			return &event, nil
		}
	}

	// 1. Try finding active/approved event for the specific organizer if provided
	if orgID != "" {
		// First attempt: within active time window
		err := config.DB.
			Where("organizer_id = ? AND status = ? AND is_canceled = ?", orgID, "approved", false).
			Where("((event_end_date IS NOT NULL AND event_end_date >= ?) OR (event_end_date IS NULL AND date >= ?))", now, todayStart).
			Order("date ASC").
			Order("created_at ASC").
			First(&event).Error
		if err == nil {
			return &event, nil
		}
		// Organizer has no live approved events -> Return No Active Event
		return &mockEvent, nil
	}

	// 2. Global fallback for global admin or when no organizer filter is given
	err := config.DB.
		Where("status = ? AND is_canceled = ?", "approved", false).
		Where("((event_end_date IS NOT NULL AND event_end_date >= ?) OR (event_end_date IS NULL AND date >= ?))", now, todayStart).
		Order("date ASC").
		Order("created_at ASC").
		First(&event).Error
	if err == nil {
		return &event, nil
	}

	return &mockEvent, nil
}

// Helpers to fetch verifier info
func getVerifierName(phone string, role string, email string) string {
	if role == "verifier" {
		var v models.Verifier
		if err := config.DB.Where("phone = ?", phone).First(&v).Error; err == nil {
			return v.Name
		}
		return "Gate Officer"
	}
	return "Admin (" + email + ")"
}

func getVerifierGate(phone string, role string) string {
	if role == "verifier" {
		var v models.Verifier
		if err := config.DB.Where("phone = ?", phone).First(&v).Error; err == nil {
			return v.Gate
		}
	}
	return "Main Gate"
}

func logGateControlAction(organizerID, eventID, eventName, bookingID, userName, userPhone, verifierPhone, verifierName, gateName, status, detail string) {
	logEntry := models.GateControlLog{
		ID:                 uuid.New().String(),
		OrganizerID:        organizerID,
		EventID:            eventID,
		EventName:          eventName,
		BookingID:          bookingID,
		UserName:           userName,
		UserPhone:          userPhone,
		VerifierPhone:      verifierPhone,
		VerifierName:       verifierName,
		GateName:           gateName,
		Status:             status,
		VerificationDetail: detail,
		ScannedAt:          time.Now(),
	}
	if err := config.DB.Create(&logEntry).Error; err != nil {
		fmt.Printf("Error creating gate control log: %v\n", err)
	}
}

// PublicCheckIn verifies and records event ticket check-ins
func PublicCheckIn(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	bookingID := c.Params("id")
	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	var reqPayload struct {
		EventID              string         `json:"event_id"`
		EventIDLegacy        string         `json:"eventId"`
		TicketCategoryCounts map[string]int `json:"ticket_category_counts"`
		GateID               string         `json:"gate_id"`
	}
	_ = c.BodyParser(&reqPayload)
	vName := getVerifierName(claims.ID, claims.Role, claims.Email)
	vGate := getVerifierGate(claims.ID, claims.Role)

	// Resolve QR short token (from ticket_qr_tokens) to real booking_id if necessary
	var qrTokenRow models.TicketQRToken
	if err := config.DB.Where("token = ?", bookingID).First(&qrTokenRow).Error; err == nil && qrTokenRow.BookingID != "" {
		bookingID = qrTokenRow.BookingID
	}

	// 1. Fetch booking first
	var booking models.Booking
	if err := config.DB.Preload("Tickets").Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		logGateControlAction(claims.OrganizerID, "", "", bookingID, "Unknown", "", claims.ID, vName, vGate, "Blocked: Invalid Ticket", "Not Found")
		return c.Status(404).JSON(fiber.Map{"code": "BOOKING_NOT_FOUND", "error": "Not a valid QR"})
	}

	targetEventID := strings.TrimSpace(reqPayload.EventID)
	if targetEventID == "" {
		targetEventID = strings.TrimSpace(reqPayload.EventIDLegacy)
	}
	if targetEventID != "" && booking.EventID != targetEventID {
		logGateControlAction(booking.OrganizerID, targetEventID, "", booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Wrong Event", "Event Mismatch")
		return c.Status(400).JSON(fiber.Map{"code": "EVENT_MISMATCH", "error": "ticket booking is for a different event"})
	}

	activeEvent, errAuth := AuthorizeScannerEvent(claims, booking.EventID)
	if errAuth != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"code":  "SCANNER_NOT_ASSIGNED",
			"error": "You are not a verifier of this event",
		})
	}

	if activeEvent.Guide.EventID == "" {
		config.DB.Where("event_id = ?", activeEvent.ID).First(&activeEvent.Guide)
	}

	access := EvaluateScannerAccess(activeEvent)
	if !access.CanCheckIn && !ScannerEventBypassEnabled() {
		logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: "+access.StatusMessage, access.CheckInBlockedReason)
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)

		errorCode := "EVENT_NOT_LIVE"
		if access.LifecycleStatus == "completed" {
			errorCode = "EVENT_COMPLETED"
		}
		return c.Status(400).JSON(fiber.Map{
			"code":     errorCode,
			"error":    access.CheckInBlockedReason,
			"status":   access.LifecycleStatus,
			"event_id": activeEvent.ID,
		})
	}

	// Serialize scans for this booking. The lock covers the read/compute/write
	// sequence so concurrent scanners cannot both consume the same ticket.
	tx := config.DB.Begin()
	if tx.Error != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to start ticket transaction"})
	}
	defer tx.Rollback()
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Not a valid QR"})
	}
	if booking.EventID != activeEvent.ID {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "ticket booking is for a different event"})
	}

	// 3. Verify booking status while holding the booking row lock.
	if booking.Status == "cancelled" || booking.Status == "refunded" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Canceled", "Canceled / Refunded")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
		return c.Status(400).JSON(fiber.Map{"error": "cannot check-in: booking is cancelled or refunded"})
	}
	if booking.Status == "pending" || booking.Status == "failed" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Unpaid", "Status: "+booking.Status)
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
		return c.Status(400).JSON(fiber.Map{"error": "cannot check-in: booking payment is not confirmed"})
	}
	if booking.Status != "booked" && booking.Status != "confirmed" && booking.Status != "checked_in" && booking.Status != "partially_checked_in" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Invalid Status", "Status: "+booking.Status)
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
		return c.Status(400).JSON(fiber.Map{"error": "cannot check-in: invalid booking status"})
	}

	var tickets []models.BookingTicket
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("booking_id = ?", booking.BookingID).Find(&tickets).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to load ticket state"})
	}

	// Calculate current total quantity and checked-in count
	totalQty := 0
	currentCheckedIn := 0
	for _, t := range tickets {
		totalQty += t.Quantity
		currentCheckedIn += t.CheckedInCount
	}

	if totalQty > 0 && currentCheckedIn >= totalQty {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Duplicate", "Already Fully Checked In")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
		return c.Status(400).JSON(fiber.Map{"error": "all tickets in this booking have already been checked in"})
	}

	// 4. Update CheckedInCount for each ticket category
	if len(tickets) > 0 {
		for i, t := range tickets {
			catNameUpper := strings.ToUpper(t.Category)
			addCount := 0
			for k, v := range reqPayload.TicketCategoryCounts {
				if strings.ToUpper(k) == catNameUpper {
					addCount = v
					break
				}
			}
			if addCount > 0 {
				newChecked := t.CheckedInCount + addCount
				if newChecked > t.Quantity {
					newChecked = t.Quantity
				}
				tickets[i].CheckedInCount = newChecked
				// Use booking_id + category instead of id (id may be empty for legacy rows)
				if result := tx.Model(&models.BookingTicket{}).Where("booking_id = ? AND UPPER(category) = ?", booking.BookingID, strings.ToUpper(t.Category)).Update("checked_in_count", newChecked); result.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "failed to update ticket state"})
				}
			} else if len(reqPayload.TicketCategoryCounts) == 0 {
				tickets[i].CheckedInCount = t.Quantity
				if result := tx.Model(&models.BookingTicket{}).Where("booking_id = ? AND UPPER(category) = ?", booking.BookingID, strings.ToUpper(t.Category)).Update("checked_in_count", t.Quantity); result.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "failed to update ticket state"})
				}
			}
		}
	}

	// Calculate updated total checked-in count
	newTotalCheckedIn := 0
	for _, t := range tickets {
		newTotalCheckedIn += t.CheckedInCount
	}

	newStatus := "checked_in"
	if totalQty > 0 && newTotalCheckedIn < totalQty && newTotalCheckedIn > 0 {
		newStatus = "partially_checked_in"
	}

	if result := tx.Model(&models.Booking{}).Where("booking_id = ?", bookingID).Update("status", newStatus); result.Error != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update booking state"})
	}
	booking.Status = newStatus
	booking.Tickets = tickets
	if err := tx.Commit().Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to commit ticket state"})
	}

	// Get organizer details for logging
	var org models.Organizer
	_ = config.DB.Where("id = ?", booking.OrganizerID).First(&org)

	// Fetch verifier's gate if applicable
	gateName := "Main Gate"
	verifiedBy := claims.Email
	if claims.Role == "verifier" {
		verifiedBy = claims.ID // Phone number
		var v models.Verifier
		if errV := config.DB.Where("phone = ?", claims.ID).First(&v).Error; errV == nil {
			gateName = v.Gate
		}
	}

	location, _ := time.LoadLocation("Asia/Kolkata")
	now := time.Now().In(location)
	formattedTime := now.Format("03:04 PM")
	formattedDay := now.Format("Mon, Jan _2, 2006")

	var verifiedLog models.VerifiedBooking
	errLog := config.DB.Where("booking_id = ?", booking.BookingID).First(&verifiedLog).Error
	if errLog == nil {
		// Update existing log
		verifiedLog.Status = newStatus
		verifiedLog.CheckInTime = &now
		verifiedLog.CheckInTimeStr = formattedTime
		verifiedLog.VerifiedAt = now
		verifiedLog.VerifiedBy = verifiedBy
		verifiedLog.Gate = gateName
		verifiedLog.Day = formattedDay
		if errSave := config.DB.Save(&verifiedLog).Error; errSave != nil {
			fmt.Printf("Error updating verified booking log: %v\n", errSave)
		}
	} else {
		// Create new log
		verifiedLog = models.VerifiedBooking{
			BookingID:      booking.BookingID,
			EventID:        booking.EventID,
			EventName:      booking.EventName,
			OrganizerID:    booking.OrganizerID,
			OrganizerName:  org.Name,
			UserName:       booking.UserName,
			UserPhone:      booking.UserPhone,
			VerifiedBy:     verifiedBy,
			VerifiedAt:     now,
			Status:         newStatus,
			CheckInTime:    &now,
			CheckInTimeStr: formattedTime,
			Gate:           gateName,
			Day:            formattedDay,
		}
		if errCreate := config.DB.Create(&verifiedLog).Error; errCreate != nil {
			fmt.Printf("Error creating verified booking log: %v\n", errCreate)
		}
	}

	// Log successful verification in GateControlLog
	logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, gateName, "Verified", "OK")

	attendes.InvalidateAttendeesCache(booking.OrganizerID, booking.EventID)
	gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)

	return c.JSON(fiber.Map{
		"message":  "check-in approved and logged successfully",
		"booking":  booking,
		"verified": verifiedLog,
	})
}

// PublicCheckOut updates ticket status back to confirmed
func PublicCheckOut(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	bookingID := c.Params("id")
	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	var reqPayload struct {
		EventID              string         `json:"event_id"`
		EventIDLegacy        string         `json:"eventId"`
		TicketCategoryCounts map[string]int `json:"ticket_category_counts"`
		GateID               string         `json:"gate_id"`
	}
	vName := getVerifierName(claims.ID, claims.Role, claims.Email)
	vGate := getVerifierGate(claims.ID, claims.Role)

	// Resolve QR short token (from ticket_qr_tokens) to real booking_id if necessary
	var qrTokenRow models.TicketQRToken
	if err := config.DB.Where("token = ?", bookingID).First(&qrTokenRow).Error; err == nil && qrTokenRow.BookingID != "" {
		bookingID = qrTokenRow.BookingID
	}

	// 1. Fetch booking first
	var booking models.Booking
	if err := config.DB.Preload("Tickets").Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		logGateControlAction(claims.OrganizerID, "", "", bookingID, "Unknown", "", claims.ID, vName, vGate, "Blocked: Invalid Ticket", "Not Found")
		return c.Status(404).JSON(fiber.Map{"code": "BOOKING_NOT_FOUND", "error": "Not a valid QR"})
	}

	targetEventID := strings.TrimSpace(reqPayload.EventID)
	if targetEventID == "" {
		targetEventID = strings.TrimSpace(reqPayload.EventIDLegacy)
	}
	if targetEventID != "" && booking.EventID != targetEventID {
		logGateControlAction(booking.OrganizerID, targetEventID, "", booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Wrong Event", "Event Mismatch")
		return c.Status(400).JSON(fiber.Map{"code": "EVENT_MISMATCH", "error": "ticket booking is for a different event"})
	}

	activeEvent, errAuth := AuthorizeScannerEvent(claims, booking.EventID)
	if errAuth != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"code":  "SCANNER_NOT_ASSIGNED",
			"error": "You are not a verifier of this event",
		})
	}

	if activeEvent.Guide.EventID == "" {
		config.DB.Where("event_id = ?", activeEvent.ID).First(&activeEvent.Guide)
	}

	access := EvaluateScannerAccess(activeEvent)
	if !access.CanCheckOut && !ScannerEventBypassEnabled() {
		logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: "+access.StatusMessage, access.CheckInBlockedReason)
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)

		errorCode := "EVENT_NOT_LIVE"
		if access.LifecycleStatus == "completed" {
			errorCode = "EVENT_COMPLETED"
		}
		return c.Status(400).JSON(fiber.Map{
			"code":     errorCode,
			"error":    access.CheckInBlockedReason,
			"status":   access.LifecycleStatus,
			"event_id": activeEvent.ID,
		})
	}

	tx := config.DB.Begin()
	if tx.Error != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to start ticket transaction"})
	}
	defer tx.Rollback()
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Not a valid QR"})
	}
	if booking.EventID != activeEvent.ID {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "ticket booking is for a different event"})
	}
	var tickets []models.BookingTicket
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("booking_id = ?", booking.BookingID).Find(&tickets).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to load ticket state"})
	}

	totalQty := 0
	currentCheckedIn := 0
	for _, t := range tickets {
		totalQty += t.Quantity
		currentCheckedIn += t.CheckedInCount
	}

	if currentCheckedIn == 0 {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Not Checked In", "Checkout Before Checkin")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket is not currently checked-in"})
	}

	if len(tickets) > 0 {
		for i, t := range tickets {
			catNameUpper := strings.ToUpper(t.Category)
			removeCount := 0
			for k, v := range reqPayload.TicketCategoryCounts {
				if strings.ToUpper(k) == catNameUpper {
					removeCount = v
					break
				}
			}
			if removeCount > 0 {
				newChecked := t.CheckedInCount - removeCount
				if newChecked < 0 {
					newChecked = 0
				}
				tickets[i].CheckedInCount = newChecked
				// Use booking_id + category instead of id (id may be empty for legacy rows)
				if result := tx.Model(&models.BookingTicket{}).Where("booking_id = ? AND UPPER(category) = ?", booking.BookingID, strings.ToUpper(t.Category)).Update("checked_in_count", newChecked); result.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "failed to update ticket state"})
				}
			} else if len(reqPayload.TicketCategoryCounts) == 0 {
				tickets[i].CheckedInCount = 0
				if result := tx.Model(&models.BookingTicket{}).Where("booking_id = ? AND UPPER(category) = ?", booking.BookingID, strings.ToUpper(t.Category)).Update("checked_in_count", 0); result.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "failed to update ticket state"})
				}
			}
		}
	}

	newTotalCheckedIn := 0
	for _, t := range tickets {
		newTotalCheckedIn += t.CheckedInCount
	}

	newStatus := "confirmed"
	if newTotalCheckedIn > 0 && newTotalCheckedIn < totalQty {
		newStatus = "partially_checked_in"
	} else if newTotalCheckedIn == totalQty && totalQty > 0 {
		newStatus = "checked_in"
	} else if newTotalCheckedIn == 0 {
		newStatus = "confirmed"
	}

	if result := tx.Model(&models.Booking{}).Where("booking_id = ?", bookingID).Update("status", newStatus); result.Error != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update booking state"})
	}
	booking.Status = newStatus
	booking.Tickets = tickets
	if err := tx.Commit().Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to commit ticket state"})
	}

	// Update verification record log instead of deleting it
	var verifiedLog models.VerifiedBooking
	location, _ := time.LoadLocation("Asia/Kolkata")
	now := time.Now().In(location)
	formattedTime := now.Format("03:04 PM")
	formattedDay := now.Format("Mon, Jan _2, 2006")

	if errLog := config.DB.Where("booking_id = ?", bookingID).First(&verifiedLog).Error; errLog == nil {
		verifiedLog.Status = newStatus // sync with booking status, not hardcoded "checked_out"
		verifiedLog.CheckOutTime = &now
		verifiedLog.CheckOutTimeStr = formattedTime
		verifiedLog.Day = formattedDay
		if errSave := config.DB.Save(&verifiedLog).Error; errSave != nil {
			fmt.Printf("Error updating checkout log: %v\n", errSave)
		}
	} else {
		var org models.Organizer
		_ = config.DB.Where("id = ?", booking.OrganizerID).First(&org)

		verifiedLog = models.VerifiedBooking{
			BookingID:       booking.BookingID,
			EventID:         booking.EventID,
			EventName:       booking.EventName,
			OrganizerID:     booking.OrganizerID,
			OrganizerName:   org.Name,
			UserName:        booking.UserName,
			UserPhone:       booking.UserPhone,
			VerifiedBy:      claims.Email,
			VerifiedAt:      now,
			Status:          "checked_out",
			CheckOutTime:    &now,
			CheckOutTimeStr: formattedTime,
			Gate:            vGate,
			Day:             formattedDay,
		}
		if claims.Role == "verifier" {
			verifiedLog.VerifiedBy = claims.ID
		}
		config.DB.Create(&verifiedLog)
	}

	// Log successful checkout in GateControlLog
	logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, verifiedLog.Gate, "Checked Out", "OK")

	attendes.InvalidateAttendeesCache(booking.OrganizerID, booking.EventID)
	gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)

	return c.JSON(fiber.Map{
		"message":  "check-out processed successfully",
		"booking":  booking,
		"verified": verifiedLog,
	})
}

// LogoutScanner clears auth cookies for the scanner portal session
func LogoutScanner(c *fiber.Ctx) error {
	config.ClearAuthCookies(c)
	return c.JSON(fiber.Map{"message": "logged out successfully"})
}

// GetActiveEventAPI returns the active event along with booking stats
func GetActiveEventAPI(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	requestedEventID := strings.TrimSpace(c.Query("event_id"))
	if requestedEventID == "" {
		requestedEventID = strings.TrimSpace(c.Query("eventId"))
	}
	if claims.Role == "verifier" {
		if requestedEventID == "" {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{
				"code":  "EVENT_SELECTION_REQUIRED",
				"error": "select an assigned event before loading scanner statistics",
			})
		}
		event, authErr := AuthorizeScannerEvent(claims, requestedEventID)
		if authErr != nil {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "verifier is not authorized for this event"})
		}
		access := EvaluateScannerAccess(event)
		if access.LifecycleStatus != "live" {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{"code": "EVENT_NOT_LIVE", "error": "event is not live"})
		}
		return scannerEventStats(c, event, claims)
	}

	var orgID string
	if claims.Role == "admin" || claims.Role == "organizer" {
		orgID = claims.ID
		if orgID == "" {
			orgID = claims.OrganizerID
		}
	} else if claims.Role == "verifier" {
		var verifier models.Verifier
		if errV := config.DB.Where("phone = ?", claims.ID).First(&verifier).Error; errV == nil {
			orgID = verifier.OrganizerID
		}
	}

	event, err := GetActiveEvent(orgID, requestedEventID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch active event"})
	}

	var totalBooked int64
	var totalCheckedIn int64
	var totalCheckedOut int64
	var totalAttendees int64
	var cancelledTickets int64

	config.DB.Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN ?)", event.ID, bookingstatus.SaleStatuses()).
		Scan(&totalBooked)

	config.DB.Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status = 'checked_in')", event.ID).
		Scan(&totalCheckedIn)

	config.DB.Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status = 'checked_out')", event.ID).
		Scan(&totalCheckedOut)

	config.DB.Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN ?)", event.ID, bookingstatus.InactiveStatuses()).
		Scan(&cancelledTickets)

	totalAttendees = totalCheckedIn + totalCheckedOut

	var verifierGate string
	if claims.Role == "verifier" {
		var verifier models.Verifier
		if errV := config.DB.Where("phone = ?", claims.ID).First(&verifier).Error; errV == nil {
			verifierGate = verifier.Gate
		}
	}

	access := EvaluateScannerAccess(event)
	return c.JSON(fiber.Map{
		"event":            event,
		"event_id":         event.ID,
		"lifecycle_status": access.LifecycleStatus,
		"is_live":          (access.LifecycleStatus == "live"),
		"can_check_in":     access.CanCheckIn,
		"can_check_out":    access.CanCheckOut,
		"verifier_gate":    verifierGate,
		"stats": fiber.Map{
			"totalBooked":      totalBooked,
			"totalCheckedIn":   totalCheckedIn,
			"totalCheckedOut":  totalCheckedOut,
			"totalAttendees":   totalAttendees,
			"cancelledTickets": cancelledTickets,
		},
	})
}

func scannerEventStats(c *fiber.Ctx, event *models.Event, claims *ScannerClaims) error {
	var totalBooked, totalCheckedIn, totalCheckedOut, cancelledTickets int64
	config.DB.Table("booking_tickets").Select("COALESCE(SUM(quantity), 0)").Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN ?)", event.ID, bookingstatus.SaleStatuses()).Scan(&totalBooked)
	config.DB.Table("booking_tickets").Select("COALESCE(SUM(quantity), 0)").Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status = 'checked_in')", event.ID).Scan(&totalCheckedIn)
	config.DB.Table("booking_tickets").Select("COALESCE(SUM(quantity), 0)").Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status = 'checked_out')", event.ID).Scan(&totalCheckedOut)
	config.DB.Table("booking_tickets").Select("COALESCE(SUM(quantity), 0)").Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN ?)", event.ID, bookingstatus.InactiveStatuses()).Scan(&cancelledTickets)
	verifierGate := ""
	if claims.Role == "verifier" {
		var assignment models.VerifierEventAssignment
		if config.DB.Where("phone = ? AND event_id = ? AND is_active = true AND revoked_at IS NULL", claims.ID, event.ID).First(&assignment).Error == nil {
			verifierGate = assignment.Gate
		}
	}
	access := EvaluateScannerAccess(event)
	return c.JSON(fiber.Map{
		"event":            event,
		"event_id":         event.ID,
		"lifecycle_status": access.LifecycleStatus,
		"is_live":          (access.LifecycleStatus == "live"),
		"can_check_in":     access.CanCheckIn,
		"can_check_out":    access.CanCheckOut,
		"verifier_gate":    verifierGate,
		"stats": fiber.Map{
			"totalBooked": totalBooked, "totalCheckedIn": totalCheckedIn, "totalCheckedOut": totalCheckedOut,
			"totalAttendees": totalCheckedIn + totalCheckedOut, "cancelledTickets": cancelledTickets,
		},
	})
}

// GetScannerEvents returns every currently live event assigned to the verifier.
// Admins and organizers receive their own currently live events.
func GetScannerEvents(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	query := config.DB.Model(&models.Event{}).Preload("Guide").Where("status = ? AND is_canceled = ?", "approved", false)
	gates := map[string]string{}
	if claims.Role == "verifier" {
		var assignments []models.VerifierEventAssignment
		config.DB.Where("phone = ? AND is_active = ?", claims.ID, true).Find(&assignments)

		eventIDs := make([]string, 0, len(assignments))
		for _, assignment := range assignments {
			if assignment.EventID != "" {
				eventIDs = append(eventIDs, assignment.EventID)
				gates[assignment.EventID] = assignment.Gate
			}
		}

		var legacy models.Verifier
		if err := config.DB.Where("phone = ?", claims.ID).First(&legacy).Error; err == nil {
			if legacy.EventID != "" {
				eventIDs = append(eventIDs, legacy.EventID)
				gates[legacy.EventID] = legacy.Gate
			}
		}

		if len(eventIDs) > 0 {
			query = query.Where("id IN ?", eventIDs)
		} else {
			// Strictly return empty if no assignments are found
			return c.JSON(fiber.Map{"events": []fiber.Map{}})
		}
	} else if claims.Role == "admin" || claims.Role == "organizer" {
		query = query.Where("organizer_id = ?", claims.ID)
	} else {
		// Non-admin/non-organizer/non-verifier roles get no events
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "Access denied"})
	}

	var events []models.Event
	if err := query.Order("date ASC").Find(&events).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to load scanner events"})
	}

	includeAll := c.Query("all") == "true" || c.Query("status") == "all"
	result := make([]fiber.Map, 0, len(events))
	for _, event := range events {
		access := EvaluateScannerAccess(&event)
		if !includeAll && access.LifecycleStatus != "live" {
			continue // Strictly exclude completed and upcoming events from scanner homepage
		}

		isLive := (access.LifecycleStatus == "live")
		item := fiber.Map{
			"event":            event,
			"event_id":         event.ID,
			"lifecycle_status": access.LifecycleStatus,
			"is_live":          isLive,
			"can_check_in":     access.CanCheckIn,
			"can_check_out":    access.CanCheckOut,
			"scanner_opens_at": access.ScannerOpensAt.Format(time.RFC3339),
			"event_starts_at":  access.EventStartsAt.Format(time.RFC3339),
			"event_ends_at":    access.EventEndsAt.Format(time.RFC3339),
			"status_message":   access.StatusMessage,
		}
		if claims.Role == "verifier" {
			item["gate"] = gates[event.ID]
		}
		result = append(result, item)
	}
	return c.JSON(fiber.Map{"events": result})
}

// GetScannerAnalytics returns per-category ticket breakdown and hourly check-in velocity
// for the active event. Used by the Flutter scanner app's EventAnalyticsScreen.
func GetScannerAnalytics(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	var orgID string
	if claims.Role == "admin" || claims.Role == "organizer" {
		orgID = claims.ID
	} else if claims.Role == "verifier" {
		var verifier models.Verifier
		if errV := config.DB.Where("phone = ?", claims.ID).First(&verifier).Error; errV == nil {
			orgID = verifier.OrganizerID
		}
	}

	eventID := c.Query("event_id")
	event, err := GetActiveEvent(orgID, eventID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch active event"})
	}

	// ── Overall summary ──────────────────────────────────────────────────────
	var totalBooked, totalCheckedIn, totalCheckedOut int64

	config.DB.Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN ?)", event.ID, bookingstatus.SaleStatuses()).
		Scan(&totalBooked)

	config.DB.Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status = 'checked_in')", event.ID).
		Scan(&totalCheckedIn)

	config.DB.Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status = 'checked_out')", event.ID).
		Scan(&totalCheckedOut)

	// ── Per-category tier breakdown ──────────────────────────────────────────
	type catRow struct {
		Category string
		Total    int64
	}
	var totalRows []catRow
	config.DB.Raw(`
		SELECT bt.category, COALESCE(SUM(bt.quantity), 0) AS total
		FROM booking_tickets bt
		JOIN bookings b ON b.id = bt.booking_id
		WHERE b.event_id = ? AND b.status IN ?
		GROUP BY bt.category
		ORDER BY bt.category
	`, event.ID, bookingstatus.SaleStatuses()).Scan(&totalRows)

	var checkinRows []catRow
	config.DB.Raw(`
		SELECT bt.category, COALESCE(SUM(bt.quantity), 0) AS total
		FROM booking_tickets bt
		JOIN bookings b ON b.id = bt.booking_id
		WHERE b.event_id = ? AND b.status = 'checked_in'
		GROUP BY bt.category
	`, event.ID).Scan(&checkinRows)

	var checkoutRows []catRow
	config.DB.Raw(`
		SELECT bt.category, COALESCE(SUM(bt.quantity), 0) AS total
		FROM booking_tickets bt
		JOIN bookings b ON b.id = bt.booking_id
		WHERE b.event_id = ? AND b.status = 'checked_out'
		GROUP BY bt.category
	`, event.ID).Scan(&checkoutRows)

	checkinMap := map[string]int64{}
	for _, r := range checkinRows {
		checkinMap[r.Category] = r.Total
	}
	checkoutMap := map[string]int64{}
	for _, r := range checkoutRows {
		checkoutMap[r.Category] = r.Total
	}

	tiers := make([]fiber.Map, 0, len(totalRows))
	for _, r := range totalRows {
		tiers = append(tiers, fiber.Map{
			"name":       r.Category,
			"total":      r.Total,
			"checkedIn":  checkinMap[r.Category],
			"checkedOut": checkoutMap[r.Category],
		})
	}

	// ── Hourly check-in velocity (IST hours) ─────────────────────────────────
	type hourRow struct {
		Hour  int
		Count int64
	}
	var hourRows []hourRow
	config.DB.Raw(`
		SELECT EXTRACT(HOUR FROM check_in_time AT TIME ZONE 'Asia/Kolkata')::int AS hour,
		       COUNT(*) AS count
		FROM verified_bookings
		WHERE event_id = ? AND check_in_time IS NOT NULL
		GROUP BY hour
		ORDER BY hour
	`, event.ID).Scan(&hourRows)

	velocity := make([]fiber.Map, 0, len(hourRows))
	for _, r := range hourRows {
		h := r.Hour
		ampm := "AM"
		display := h
		if h == 0 {
			display = 12
		} else if h == 12 {
			ampm = "PM"
		} else if h > 12 {
			display = h - 12
			ampm = "PM"
		}
		velocity = append(velocity, fiber.Map{
			"hour":  h,
			"label": fmt.Sprintf("%02d:00 %s", display, ampm),
			"count": r.Count,
		})
	}

	return c.JSON(fiber.Map{
		"event": fiber.Map{
			"id":         event.ID,
			"name":       event.Name,
			"date":       event.Date,
			"venue_name": event.VenueName,
			"status":     event.Status,
		},
		"summary": fiber.Map{
			"totalBooked":     totalBooked,
			"totalCheckedIn":  totalCheckedIn,
			"totalCheckedOut": totalCheckedOut,
		},
		"ticketTiers":    tiers,
		"hourlyVelocity": velocity,
	})
}

// GetScannerAttendees proxies the organizer attendee list behind scanner JWT auth.
// Used by the Flutter scanner app's AttendeeListScreen.
func GetScannerAttendees(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	var orgID string
	if claims.Role == "admin" || claims.Role == "organizer" {
		orgID = claims.ID
	} else if claims.Role == "verifier" {
		var verifier models.Verifier
		if errV := config.DB.Where("phone = ?", claims.ID).First(&verifier).Error; errV == nil {
			orgID = verifier.OrganizerID
		}
	}

	eventID := c.Query("event_id")
	event, err := GetActiveEvent(orgID, eventID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch active event"})
	}

	query := strings.TrimSpace(c.Query("query"))
	category := strings.TrimSpace(c.Query("category"))
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 50)
	if limit > 200 {
		limit = 200
	}

	result, svcErr := attendes.GetAttendeesList(
		event.OrganizerID, event.ID,
		query, category,
		"", "", "", "", "", "", "",
		0, 0, page, limit,
	)
	if svcErr != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch attendees"})
	}

	return c.JSON(fiber.Map{"success": true, "data": result})
}

// DeleteVerifier deletes a registered verifier phone number (Admin Only)
func DeleteVerifier(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can manage verifiers"})
	}

	phoneRaw := c.Params("phone")
	if phoneRaw == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone parameter is required"})
	}
	phone, err := url.QueryUnescape(phoneRaw)
	if err != nil {
		phone = phoneRaw
	}

	normalized := otpService.NormalizePhone(phone)
	eventID := strings.TrimSpace(c.Query("event_id"))
	if eventID == "" {
		eventID = strings.TrimSpace(c.Query("eventId"))
	}

	digits := strings.TrimPrefix(normalized, "+91")

	if eventID != "" {
		// Event-scoped unassignment
		config.DB.Where("(phone = ? OR phone = ? OR phone = ?) AND organizer_id = ? AND event_id = ?", phone, normalized, digits, claims.ID, eventID).Delete(&models.VerifierEventAssignment{})
		config.DB.Model(&models.Verifier{}).Where("(phone = ? OR phone = ? OR phone = ?) AND organizer_id = ? AND event_id = ?", phone, normalized, digits, claims.ID, eventID).Update("event_id", "")
		return c.JSON(fiber.Map{
			"message": "verifier unassigned from event successfully",
		})
	}

	var verifier models.Verifier
	if err := config.DB.Where("(phone = ? OR phone = ? OR phone = ?) AND organizer_id = ?", phone, normalized, digits, claims.ID).First(&verifier).Error; err == nil {
		_ = config.DB.Delete(&verifier).Error
	}

	config.DB.Where("(phone = ? OR phone = ? OR phone = ?) AND organizer_id = ?", phone, normalized, digits, claims.ID).Delete(&models.VerifierEventAssignment{})

	return c.JSON(fiber.Map{
		"message": "verifier deleted successfully",
	})
}

// ChangeVerifierPassword allows a logged in verifier or scanner user to update their password.
func ChangeVerifierPassword(c *fiber.Ctx) error {
	var req struct {
		NewPassword string `json:"new_password"`
	}
	if err := c.BodyParser(&req); err != nil || strings.TrimSpace(req.NewPassword) == "" {
		return c.Status(400).JSON(fiber.Map{"error": "new_password is required"})
	}

	newPw := strings.TrimSpace(req.NewPassword)
	if len(newPw) < 4 {
		return c.Status(400).JSON(fiber.Map{"error": "password must be at least 4 characters long"})
	}

	claims, err := AuthenticateScanner(c)
	if err != nil || claims == nil {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: scanner authentication required"})
	}

	phoneOrID := claims.ID
	if phoneOrID == "" {
		phoneOrID = claims.Email
	}
	normalizedPhone := otpService.NormalizePhone(phoneOrID)

	res := config.DB.Model(&models.Verifier{}).Where("phone = ? OR phone = ? OR id = ?", phoneOrID, normalizedPhone, phoneOrID).Update("password", newPw)
	if res.Error != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update password"})
	}
	if res.RowsAffected == 0 {
		return c.Status(404).JSON(fiber.Map{"error": "verifier record not found"})
	}

	return c.JSON(fiber.Map{
		"message": "Password updated successfully",
	})
}

// UpdateVerifier updates a registered verifier phone number and gate (Admin Only)
func UpdateVerifier(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can manage verifiers"})
	}

	oldPhoneRaw := c.Params("phone")
	if oldPhoneRaw == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone parameter is required"})
	}
	oldPhone, err := url.QueryUnescape(oldPhoneRaw)
	if err != nil {
		oldPhone = oldPhoneRaw
	}
	normalizedOld := otpService.NormalizePhone(oldPhone)

	var req struct {
		Name     string `json:"name"`
		Phone    string `json:"phone"`
		Gate     string `json:"gate"`
		Password string `json:"password"`
		EventID  string `json:"eventId"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	newName := strings.TrimSpace(req.Name)
	newPhone := strings.TrimSpace(req.Phone)
	gate := strings.TrimSpace(req.Gate)
	password := strings.TrimSpace(req.Password)
	eventID := strings.TrimSpace(req.EventID)
	if newPhone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "new phone number is required"})
	}
	normalizedNew := otpService.NormalizePhone(newPhone)

	var verifier models.Verifier
	if err := config.DB.Where("phone = ? AND organizer_id = ?", normalizedOld, claims.ID).First(&verifier).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "verifier not found or not registered by you"})
	}

	if normalizedNew != normalizedOld {
		var existing models.Verifier
		if err := config.DB.Where("phone = ?", normalizedNew).First(&existing).Error; err == nil {
			return c.Status(400).JSON(fiber.Map{"error": "new phone number is already registered by another verifier"})
		}
	}

	updates := map[string]interface{}{
		"phone":    normalizedNew,
		"gate":     gate,
		"event_id": eventID,
	}
	if newName != "" {
		updates["name"] = newName
	}
	if password != "" {
		updates["password"] = password
	}

	errUpdate := config.DB.Model(&models.Verifier{}).Where("phone = ? AND organizer_id = ?", normalizedOld, claims.ID).Updates(updates).Error
	if errUpdate != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update verifier record"})
	}

	return c.JSON(fiber.Map{
		"message": "verifier updated successfully",
		"verifier": fiber.Map{
			"name":  newName,
			"phone": normalizedNew,
			"gate":  gate,
		},
	})
}

// CreateGate creates a new gate
func CreateGate(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can manage gates"})
	}

	var req struct {
		Name string `json:"name"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	name := strings.TrimSpace(req.Name)
	if name == "" {
		return c.Status(400).JSON(fiber.Map{"error": "gate name is required"})
	}

	gate := models.Gate{
		ID:          uuid.New().String(),
		OrganizerID: claims.ID,
		Name:        name,
		CreatedAt:   time.Now(),
	}

	if err := config.DB.Create(&gate).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to create gate"})
	}

	return c.JSON(fiber.Map{
		"message": "gate created successfully",
		"gate":    gate,
	})
}

// ListGates lists all gates for the organizer
func ListGates(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	gates := make([]models.Gate, 0)
	if err := config.DB.Where("organizer_id = ?", claims.ID).Order("created_at desc").Find(&gates).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to list gates"})
	}

	return c.JSON(gates)
}

// DeleteGate deletes a gate
func DeleteGate(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can manage gates"})
	}

	id := c.Params("id")
	if id == "" {
		return c.Status(400).JSON(fiber.Map{"error": "gate id required"})
	}

	if err := config.DB.Where("id = ? AND organizer_id = ?", id, claims.ID).Delete(&models.Gate{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to delete gate"})
	}

	return c.JSON(fiber.Map{"message": "gate deleted successfully"})
}
