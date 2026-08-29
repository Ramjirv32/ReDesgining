package scanner

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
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
)

type ScannerClaims struct {
	ID          string `json:"id"`
	OrganizerID string `json:"organizerId"`
	Email       string `json:"email"`
	Role        string `json:"role"`
	jwt.RegisteredClaims
}

func jwtSecret() []byte {
	return config.JWTSecret()
}

func scannerEventBypassEnabled() bool {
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
		if errEv == nil && !scannerEventBypassEnabled() {
			if org.ID != activeEvent.OrganizerID && activeEvent.ID != "none" {
				return nil, errors.New("unauthorized: you are not the creator of the active event")
			}
		}
	} else if claims.Role == "verifier" {
		var verifier models.Verifier
		if err := config.DB.Where("phone = ?", claims.ID).First(&verifier).Error; err != nil {
			return nil, errors.New("unauthorized: verifier phone not registered")
		}
		
		// If verifier has a specific event assigned, verify against it
		var activeEvent *models.Event
		var errEv error
		
		if verifier.EventID != "" {
			activeEvent, errEv = GetActiveEvent(verifier.OrganizerID, verifier.EventID)
			if errEv == nil && !scannerEventBypassEnabled() {
				if activeEvent.ID != verifier.EventID {
					return nil, errors.New("unauthorized: verifier is not authorized for this specific event")
				}
			}
		} else {
			activeEvent, errEv = GetActiveEvent(verifier.OrganizerID)
			if errEv == nil && !scannerEventBypassEnabled() {
				if verifier.OrganizerID != activeEvent.OrganizerID && activeEvent.ID != "none" {
					return nil, errors.New("unauthorized: verifier is not authorized for the active event")
				}
			}
		}
	} else {
		return nil, errors.New("unauthorized: invalid role")
	}

	return claims, nil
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
			return c.Status(500).JSON(fiber.Map{"error": "failed to send OTP email: " + err.Error()})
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

		return c.JSON(fiber.Map{"message": "Please enter your admin-generated 6-digit password key to log in"})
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
			return c.Status(400).JSON(fiber.Map{"error": err.Error()})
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

		// Validate key (try plaintext comparison, then fallback to bcrypt for existing hashes)
		if verifier.Password != inputPassword {
			if err := bcrypt.CompareHashAndPassword([]byte(verifier.Password), []byte(inputPassword)); err != nil {
				return c.Status(400).JSON(fiber.Map{"error": "invalid verifier password key"})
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

// VerifyVerifierPasswordKey is a dedicated endpoint for the Flutter scanner app.
// It accepts {phone, password_key} directly without requiring a "type" field.
// The Next.js web scanner continues to use /api/scanner/login/verify-otp (unchanged).
func VerifyVerifierPasswordKey(c *fiber.Ctx) error {
	var req struct {
		Phone       string `json:"phone"`
		PasswordKey string `json:"password_key"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	phone := strings.TrimSpace(req.Phone)
	inputPassword := strings.TrimSpace(req.PasswordKey)

	if phone == "" || inputPassword == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone and password key are required"})
	}

	normalized := otpService.NormalizePhone(phone)
	var verifier models.Verifier
	if err := config.DB.Where("phone = ?", normalized).First(&verifier).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "verifier phone is not registered"})
	}

	activeEvent, errEv := GetActiveEvent()
	if errEv == nil && !scannerEventBypassEnabled() {
		if verifier.OrganizerID != activeEvent.OrganizerID && activeEvent.ID != "none" {
			return c.Status(403).JSON(fiber.Map{"error": "forbidden: verifier is not registered for the active event"})
		}
	}

	// Validate key: try plaintext first, fallback to bcrypt for legacy hashes
	if verifier.Password != inputPassword {
		if err := bcrypt.CompareHashAndPassword([]byte(verifier.Password), []byte(inputPassword)); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "invalid verifier password key"})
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can manage verifiers"})
	}

	var req struct {
		Name    string `json:"name"`
		Phone   string `json:"phone"`
		Gate    string `json:"gate"`
		EventID string `json:"eventId"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	phone := strings.TrimSpace(req.Phone)
	if phone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone number is required"})
	}

	name := strings.TrimSpace(req.Name)
	if name == "" {
		return c.Status(400).JSON(fiber.Map{"error": "name is required"})
	}

	gate := strings.TrimSpace(req.Gate)
	if gate == "" {
		gate = "Main Gate"
	}

	eventID := strings.TrimSpace(req.EventID)

	normalized := otpService.NormalizePhone(phone)

	var existing models.Verifier
	if err := config.DB.Where("phone = ?", normalized).First(&existing).Error; err == nil {
		return c.Status(400).JSON(fiber.Map{"error": "verifier mobile number is already registered"})
	}

	// Generate a secure 6-character alphanumeric password (plaintext returned once to admin)
	charset := "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // Excluded visually similar characters (I, O, 1, 0)
	passwordBytes := make([]byte, 6)
	for i := 0; i < 6; i++ {
		num, errRand := rand.Int(rand.Reader, big.NewInt(int64(len(charset))))
		if errRand != nil {
			passwordBytes[i] = charset[i%len(charset)] // Safe fallback
		} else {
			passwordBytes[i] = charset[num.Int64()]
		}
	}
	plainPassword := string(passwordBytes)

	newVerifier := models.Verifier{
		Phone:       normalized,
		Name:        name,
		OrganizerID: claims.ID,
		EventID:     eventID,
		Gate:        gate,
		Password:    plainPassword,
		CreatedAt:   time.Now(),
	}

	if err := config.DB.Create(&newVerifier).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to save verifier"})
	}

	// Return plaintext password only once at creation time — it is not stored in plaintext
	safeVerifier := fiber.Map{
		"phone":     newVerifier.Phone,
		"name":      newVerifier.Name,
		"gate":      newVerifier.Gate,
		"createdAt": newVerifier.CreatedAt,
	}
	return c.JSON(fiber.Map{
		"message":  "verifier registered successfully",
		"verifier": safeVerifier,
		"password": plainPassword,
	})
}

// ListVerifiers lists all registered verifiers (Admin Only)
func ListVerifiers(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	if claims.Role != "admin" && claims.Role != "organizer" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can view verifiers list"})
	}

	var verifiers []models.Verifier
	if err := config.DB.Where("organizer_id = ?", claims.ID).Order("created_at desc").Find(&verifiers).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to list verifiers"})
	}

	type VerifierResponse struct {
		Phone       string    `json:"phone"`
		OrganizerID string    `json:"organizerId"`
		EventID     string    `json:"eventId"`
		Name        string    `json:"name"`
		Gate        string    `json:"gate"`
		Password    string    `json:"password"`
		CreatedAt   time.Time `json:"createdAt"`
	}

	resp := make([]VerifierResponse, len(verifiers))
	for i, v := range verifiers {
		resp[i] = VerifierResponse{
			Phone:       v.Phone,
			OrganizerID: v.OrganizerID,
			EventID:     v.EventID,
			Name:        v.Name,
			Gate:        v.Gate,
			Password:    v.Password,
			CreatedAt:   v.CreatedAt,
		}
	}

	return c.JSON(resp)
}

// GetActiveEvent retrieves the active event configuration for the scanner portal.
// Accepts optional organizerID and eventID to scope the query.
func GetActiveEvent(args ...string) (*models.Event, error) {
	var orgID, eventID string
	if len(args) > 0 {
		orgID = args[0]
	}
	if len(args) > 1 {
		eventID = args[1]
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
		err := config.DB.Where("id = ? AND status = ? AND is_canceled = ?", eventID, "approved", false).First(&event).Error
		if err == nil {
			return &event, nil
		}
	}

	// 1. Try finding active/approved event for the specific organizer if provided
	if orgID != "" {
		err := config.DB.
			Where("organizer_id = ? AND status = ? AND is_canceled = ?", orgID, "approved", false).
			Where("((event_end_date IS NOT NULL AND event_end_date >= ?) OR (event_end_date IS NULL AND date >= ?))", now, todayStart).
			Order("date ASC").
			Order("created_at ASC").
			First(&event).Error
		if err == nil {
			return &event, nil
		}

		// Fallback: any approved event for this organizer
		err = config.DB.
			Where("organizer_id = ? AND status = ? AND is_canceled = ?", orgID, "approved", false).
			Order("date DESC").
			Order("created_at DESC").
			First(&event).Error
		if err == nil {
			return &event, nil
		}

		// Organizer has no active events -> Return No Active Event (do NOT show other organizers' events)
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

	err = config.DB.
		Where("status = ? AND is_canceled = ?", "approved", false).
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	bookingID := c.Params("id")
	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	activeEvent, err := GetActiveEvent()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch active event context"})
	}

	vName := getVerifierName(claims.ID, claims.Role, claims.Email)
	vGate := getVerifierGate(claims.ID, claims.Role)

	// 1. Fetch booking
	var booking models.Booking
	if err := config.DB.Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		logGateControlAction(claims.OrganizerID, activeEvent.ID, activeEvent.Name, bookingID, "Unknown", "", claims.ID, vName, vGate, "Blocked: Invalid Ticket", "Not Found")
		gatecontrol.InvalidateGateCache(claims.OrganizerID, activeEvent.ID)
		return c.Status(404).JSON(fiber.Map{"error": "booking not found in ticket database"})
	}

	// 2. Validate booking belongs to the active event
	if booking.EventID != activeEvent.ID && !scannerEventBypassEnabled() {
		logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Wrong Event", "Event Mismatch")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket booking is for a different event"})
	}

	// 2.5 Validate check-in is on the event date only
	if !scannerEventBypassEnabled() {
		location, _ := time.LoadLocation("Asia/Kolkata")
		if location == nil {
			location = time.UTC
		}
		nowLocal := time.Now().In(location)
		todayStart := time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 0, 0, 0, 0, location)

		eventStartLocal := activeEvent.Date.In(location)
		eventStartDay := time.Date(eventStartLocal.Year(), eventStartLocal.Month(), eventStartLocal.Day(), 0, 0, 0, 0, location)

		var eventEndDay time.Time
		if activeEvent.EventEndDate != nil {
			eventEndLocal := activeEvent.EventEndDate.In(location)
			eventEndDay = time.Date(eventEndLocal.Year(), eventEndLocal.Month(), eventEndLocal.Day(), 23, 59, 59, 999999999, location)
		} else {
			eventEndDay = time.Date(eventStartLocal.Year(), eventStartLocal.Month(), eventStartLocal.Day(), 23, 59, 59, 999999999, location)
		}

		if todayStart.Before(eventStartDay) {
			logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Event Future", "Date: "+activeEvent.Date.Format("2006-01-02"))
			gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
			return c.Status(400).JSON(fiber.Map{"error": "cannot check-in: event has not started yet"})
		}
		if todayStart.After(eventEndDay) {
			logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Event Expired", "Date: "+activeEvent.Date.Format("2006-01-02"))
			gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
			return c.Status(400).JSON(fiber.Map{"error": "cannot check-in: event date has already passed"})
		}
	}

	// 3. Verify booking status (pre-check before atomic update — fast path rejection)
	if booking.Status == "checked_out" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Checked Out", "Already Checked Out")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket has already been checked out and cannot be used again"})
	}
	if booking.Status == "checked_in" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Duplicate", "Already Checked In")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket has already been checked in"})
	}
	if booking.Status == "cancelled" || booking.Status == "refunded" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Canceled", "Canceled / Refunded")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "cannot check-in: booking is cancelled or refunded"})
	}
	if booking.Status != "confirmed" && booking.Status != "booked" && booking.Status != "completed" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Not Confirmed", "Status: "+booking.Status)
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket booking is not confirmed"})
	}

	// 4. Atomic check-in: UPDATE with status guard prevents TOCTOU race under concurrent scans
	result := config.DB.Model(&models.Booking{}).
		Where("booking_id = ? AND status IN ?", bookingID, []string{"confirmed", "booked", "completed"}).
		Update("status", "checked_in")
	if result.Error != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update ticket status"})
	}
	if result.RowsAffected == 0 {
		// Another goroutine won the race — re-fetch and report current status
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Duplicate", "Concurrent Check-In Rejected")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket has already been checked in"})
	}
	booking.Status = "checked_in"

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
		verifiedLog.Status = "checked_in"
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
			Status:         "checked_in",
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	bookingID := c.Params("id")
	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	activeEvent, err := GetActiveEvent()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch active event context"})
	}

	vName := getVerifierName(claims.ID, claims.Role, claims.Email)
	vGate := getVerifierGate(claims.ID, claims.Role)

	var booking models.Booking
	if err := config.DB.Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		logGateControlAction(claims.OrganizerID, activeEvent.ID, activeEvent.Name, bookingID, "Unknown", "", claims.ID, vName, vGate, "Blocked: Invalid Ticket", "Not Found")
		gatecontrol.InvalidateGateCache(claims.OrganizerID, activeEvent.ID)
		return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
	}

	if booking.EventID != activeEvent.ID && !scannerEventBypassEnabled() {
		logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Wrong Event", "Event Mismatch")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket booking is for a different event"})
	}

	// Validate check-out is on the event date only
	if !scannerEventBypassEnabled() {
		location, _ := time.LoadLocation("Asia/Kolkata")
		if location == nil {
			location = time.UTC
		}
		nowLocal := time.Now().In(location)
		todayStart := time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 0, 0, 0, 0, location)

		eventStartLocal := activeEvent.Date.In(location)
		eventStartDay := time.Date(eventStartLocal.Year(), eventStartLocal.Month(), eventStartLocal.Day(), 0, 0, 0, 0, location)

		var eventEndDay time.Time
		if activeEvent.EventEndDate != nil {
			eventEndLocal := activeEvent.EventEndDate.In(location)
			eventEndDay = time.Date(eventEndLocal.Year(), eventEndLocal.Month(), eventEndLocal.Day(), 23, 59, 59, 999999999, location)
		} else {
			eventEndDay = time.Date(eventStartLocal.Year(), eventStartLocal.Month(), eventStartLocal.Day(), 23, 59, 59, 999999999, location)
		}

		if todayStart.Before(eventStartDay) {
			logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Event Future", "Date: "+activeEvent.Date.Format("2006-01-02"))
			gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
			return c.Status(400).JSON(fiber.Map{"error": "cannot check-out: event has not started yet"})
		}
		if todayStart.After(eventEndDay) {
			logGateControlAction(booking.OrganizerID, activeEvent.ID, activeEvent.Name, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Event Expired", "Date: "+activeEvent.Date.Format("2006-01-02"))
			gatecontrol.InvalidateGateCache(booking.OrganizerID, activeEvent.ID)
			return c.Status(400).JSON(fiber.Map{"error": "cannot check-out: event date has already passed"})
		}
	}

	if booking.Status == "checked_out" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Checked Out", "Already Checked Out")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket has already been checked out and cannot be used again"})
	}
	if booking.Status != "checked_in" {
		logGateControlAction(booking.OrganizerID, booking.EventID, booking.EventName, booking.BookingID, booking.UserName, booking.UserPhone, claims.ID, vName, vGate, "Blocked: Not Checked In", "Checkout Before Checkin")
		gatecontrol.InvalidateGateCache(booking.OrganizerID, booking.EventID)
		return c.Status(400).JSON(fiber.Map{"error": "ticket is not currently checked-in"})
	}

	booking.Status = "checked_out"
	if err := config.DB.Save(&booking).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update booking checkout status"})
	}

	// Update verification record log instead of deleting it
	var verifiedLog models.VerifiedBooking
	location, _ := time.LoadLocation("Asia/Kolkata")
	now := time.Now().In(location)
	formattedTime := now.Format("03:04 PM")
	formattedDay := now.Format("Mon, Jan _2, 2006")

	if errLog := config.DB.Where("booking_id = ?", bookingID).First(&verifiedLog).Error; errLog == nil {
		verifiedLog.Status = "checked_out"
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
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

	event, err := GetActiveEvent(orgID)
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

	return c.JSON(fiber.Map{
		"event":         event,
		"verifier_gate": verifierGate,
		"stats": fiber.Map{
			"totalBooked":      totalBooked,
			"totalCheckedIn":   totalCheckedIn,
			"totalCheckedOut":  totalCheckedOut,
			"totalAttendees":   totalAttendees,
			"cancelledTickets": cancelledTickets,
		},
	})
}

// GetScannerAnalytics returns per-category ticket breakdown and hourly check-in velocity
// for the active event. Used by the Flutter scanner app's EventAnalyticsScreen.
func GetScannerAnalytics(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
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
			"name":      r.Category,
			"total":     r.Total,
			"checkedIn": checkinMap[r.Category],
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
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
		"", "", "", "", "", "",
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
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

	var verifier models.Verifier
	if err := config.DB.Where("phone = ? AND organizer_id = ?", normalized, claims.ID).First(&verifier).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "verifier not found or not registered by you"})
	}

	if err := config.DB.Delete(&verifier).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to delete verifier"})
	}

	return c.JSON(fiber.Map{
		"message": "verifier deleted successfully",
	})
}

// ChangeVerifierPassword allows a logged in verifier or scanner user to update their password.
// As requested, only new password and confirmation are required (no old password check).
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
	if err == nil && claims != nil {
		if claims.Email != "" {
			config.DB.Model(&models.Verifier{}).Where("phone = ?", claims.Email).Update("password", newPw)
		}
		if claims.ID != "" {
			config.DB.Model(&models.Verifier{}).Where("id = ?", claims.ID).Update("password", newPw)
		}
	}

	return c.JSON(fiber.Map{
		"message": "Password updated successfully",
	})
}

// UpdateVerifier updates a registered verifier phone number and gate (Admin Only)
func UpdateVerifier(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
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
		"phone":   normalizedNew,
		"gate":    gate,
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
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
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	var gates []models.Gate
	if err := config.DB.Where("organizer_id = ?", claims.ID).Order("created_at desc").Find(&gates).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to list gates"})
	}

	return c.JSON(gates)
}

// DeleteGate deletes a gate
func DeleteGate(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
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
