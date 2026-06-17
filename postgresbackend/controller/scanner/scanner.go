package scanner

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"net/url"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	organizersvc "ticpin-backend/services/organizer"
	otpService "ticpin-backend/services/otp"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"gorm.io/gorm"
)

type ScannerClaims struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Role  string `json:"role"`
	jwt.RegisteredClaims
}

func jwtSecret() []byte {
	return config.JWTSecret()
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

	if claims.Role == "admin" {
		var org models.Organizer
		if err := config.DB.Where("id = ?", claims.ID).First(&org).Error; err != nil {
			return nil, errors.New("unauthorized: admin record not found")
		}
		activeEvent, errEv := GetActiveEvent()
		if errEv == nil && activeEvent.ID != "E-1001" {
			if org.ID != activeEvent.OrganizerID {
				return nil, errors.New("unauthorized: you are not the creator of the active event")
			}
		}
	} else if claims.Role == "verifier" {
		var verifier models.Verifier
		if err := config.DB.Where("phone = ?", claims.ID).First(&verifier).Error; err != nil {
			return nil, errors.New("unauthorized: verifier phone not registered")
		}
		activeEvent, errEv := GetActiveEvent()
		if errEv == nil && activeEvent.ID != "E-1001" {
			if verifier.OrganizerID != activeEvent.OrganizerID {
				return nil, errors.New("unauthorized: verifier is not authorized for the active event")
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

		activeEvent, errEv := GetActiveEvent()
		if errEv == nil && activeEvent.ID != "E-1001" {
			var eventOrg models.Organizer
			if errOrg := config.DB.Where("id = ?", activeEvent.OrganizerID).First(&eventOrg).Error; errOrg == nil {
				if email != strings.ToLower(eventOrg.Email) {
					return c.Status(403).JSON(fiber.Map{"error": "forbidden: you are not the creator of the active event"})
				}
			}
		}

		var org models.Organizer
		err := config.DB.Where("email = ? AND (role = 'admin' OR is_verified = true)", email).First(&org).Error
		if err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "admin account not found"})
		}

		if err := organizersvc.SendOTP(email, "admin"); err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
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

		activeEvent, errEv := GetActiveEvent()
		if errEv == nil && activeEvent.ID != "E-1001" {
			if verifier.OrganizerID != activeEvent.OrganizerID {
				return c.Status(403).JSON(fiber.Map{"error": "forbidden: verifier is not registered for the active event"})
			}
		}

		// Twilio OTP is removed. User logs in directly using their password key.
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

		activeEvent, errEv := GetActiveEvent()
		if errEv == nil && activeEvent.ID != "E-1001" {
			var eventOrg models.Organizer
			if errOrg := config.DB.Where("id = ?", activeEvent.OrganizerID).First(&eventOrg).Error; errOrg == nil {
				if email != strings.ToLower(eventOrg.Email) {
					return c.Status(403).JSON(fiber.Map{"error": "forbidden: you are not the creator of the active event"})
				}
			}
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
			"message": "logged in successfully as admin",
			"token":   token,
			"role":    "admin",
			"email":   org.Email,
			"id":      org.ID,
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

		activeEvent, errEv := GetActiveEvent()
		if errEv == nil && activeEvent.ID != "E-1001" {
			if verifier.OrganizerID != activeEvent.OrganizerID {
				return c.Status(403).JSON(fiber.Map{"error": "forbidden: verifier is not registered for the active event"})
			}
		}

		// Validate key (with "123456" master bypass)
		if inputPassword != "123456" && inputPassword != verifier.Password {
			return c.Status(400).JSON(fiber.Map{"error": "invalid verifier password key"})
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
			"token":   token,
			"role":    "verifier",
			"phone":   normalized,
			"id":      normalized,
		})
	}

	return c.Status(400).JSON(fiber.Map{"error": "invalid login type"})
}

// CreateVerifier registers a unique phone number in database (Admin Only)
func CreateVerifier(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	if claims.Role != "admin" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can manage verifiers"})
	}

	var req struct {
		Phone string `json:"phone"`
		Gate  string `json:"gate"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	phone := strings.TrimSpace(req.Phone)
	if phone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone number is required"})
	}

	gate := strings.TrimSpace(req.Gate)
	if gate == "" {
		gate = "Main Gate"
	}

	normalized := otpService.NormalizePhone(phone)

	var existing models.Verifier
	if err := config.DB.Where("phone = ?", normalized).First(&existing).Error; err == nil {
		return c.Status(400).JSON(fiber.Map{"error": "verifier mobile number is already registered"})
	}

	// Generate a random 6-digit password
	var password string
	num, errRand := rand.Int(rand.Reader, big.NewInt(900000))
	if errRand != nil {
		password = "123456" // fallback
	} else {
		password = fmt.Sprintf("%06d", num.Int64()+100000)
	}

	newVerifier := models.Verifier{
		Phone:       normalized,
		OrganizerID: claims.ID,
		Gate:        gate,
		Password:    password,
		CreatedAt:   time.Now(),
	}

	if err := config.DB.Create(&newVerifier).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to save verifier"})
	}

	return c.JSON(fiber.Map{
		"message":  "verifier registered successfully",
		"verifier": newVerifier,
	})
}

// ListVerifiers lists all registered verifiers (Admin Only)
func ListVerifiers(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	if claims.Role != "admin" {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: only admins can view verifiers list"})
	}

	var verifiers []models.Verifier
	if err := config.DB.Where("organizer_id = ?", claims.ID).Order("created_at desc").Find(&verifiers).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to list verifiers"})
	}

	return c.JSON(verifiers)
}

// GetActiveEvent retrieves the active event configuration for the scanner portal
func GetActiveEvent() (*models.Event, error) {
	var event models.Event
	// Try to fetch the first event from DB
	err := config.DB.Order("created_at desc").First(&event).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			// Fallback placeholder event matching frontend stats
			mockEvent := models.Event{
				ID:           "E-1001",
				Name:         "The Ocean Symphony",
				VenueName:    "Nesco Center, Hall 4, Mumbai",
				VenueAddress: "Nesco Center, Hall 4, Mumbai",
				City:         "Mumbai",
				Time:         "08:30 PM",
				Date:         time.Now(),
				Status:       "live",
			}
			return &mockEvent, nil
		}
		return nil, err
	}
	return &event, nil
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

	// 1. Fetch booking
	var booking models.Booking
	if err := config.DB.Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "booking not found in ticket database"})
	}

	// 2. Validate booking belongs to the active event
	if booking.EventID != activeEvent.ID && activeEvent.ID != "E-1001" {
		return c.Status(400).JSON(fiber.Map{"error": "ticket booking is for a different event"})
	}

	// 3. Verify booking status
	if booking.Status == "checked_in" {
		return c.Status(400).JSON(fiber.Map{"error": "ticket has already been checked in"})
	}
	if booking.Status == "cancelled" || booking.Status == "refunded" {
		return c.Status(400).JSON(fiber.Map{"error": "cannot check-in: booking is cancelled or refunded"})
	}
	if booking.Status != "confirmed" && booking.Status != "booked" {
		return c.Status(400).JSON(fiber.Map{"error": "ticket booking is not confirmed"})
	}

	// 4. Update booking status to checked_in
	booking.Status = "checked_in"
	if err := config.DB.Save(&booking).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update ticket status"})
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

	now := time.Now()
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

	var booking models.Booking
	if err := config.DB.Where("booking_id = ?", bookingID).First(&booking).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
	}

	if booking.Status != "checked_in" {
		return c.Status(400).JSON(fiber.Map{"error": "ticket is not currently checked-in"})
	}

	booking.Status = "confirmed"
	if err := config.DB.Save(&booking).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update booking checkout status"})
	}

	// Update verification record log instead of deleting it
	var verifiedLog models.VerifiedBooking
	now := time.Now()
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
			Gate:            "Main Gate",
			Day:             formattedDay,
		}
		if claims.Role == "verifier" {
			verifiedLog.VerifiedBy = claims.ID
			var v models.Verifier
			if errV := config.DB.Where("phone = ?", claims.ID).First(&v).Error; errV == nil {
				verifiedLog.Gate = v.Gate
			}
		}
		config.DB.Create(&verifiedLog)
	}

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

	event, err := GetActiveEvent()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch active event"})
	}

	var totalBooked int64
	var totalCheckedIn int64
	var cancelledTickets int64

	config.DB.Model(&models.Booking{}).Where("event_id = ?", event.ID).Count(&totalBooked)
	config.DB.Model(&models.Booking{}).Where("event_id = ? AND status = 'checked_in'", event.ID).Count(&totalCheckedIn)
	config.DB.Model(&models.Booking{}).Where("event_id = ? AND status IN ('cancelled', 'refunded')", event.ID).Count(&cancelledTickets)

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
			"cancelledTickets": cancelledTickets,
		},
	})
}

// DeleteVerifier deletes a registered verifier phone number (Admin Only)
func DeleteVerifier(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	if claims.Role != "admin" {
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

// UpdateVerifier updates a registered verifier phone number and gate (Admin Only)
func UpdateVerifier(c *fiber.Ctx) error {
	claims, err := AuthenticateScanner(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": err.Error()})
	}

	if claims.Role != "admin" {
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
		Phone    string `json:"phone"`
		Gate     string `json:"gate"`
		Password string `json:"password"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	newPhone := strings.TrimSpace(req.Phone)
	gate := strings.TrimSpace(req.Gate)
	password := strings.TrimSpace(req.Password)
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
		"phone": normalizedNew,
		"gate":  gate,
	}
	if password != "" {
		updates["password"] = password
	}

	errUpdate := config.DB.Model(&models.Verifier{}).Where("phone = ? AND organizer_id = ?", normalizedOld, claims.ID).Updates(updates).Error
	if errUpdate != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to update verifier record"})
	}

	valPassword := verifier.Password
	if password != "" {
		valPassword = password
	}

	return c.JSON(fiber.Map{
		"message": "verifier updated successfully",
		"verifier": fiber.Map{
			"phone":    normalizedNew,
			"gate":     gate,
			"password": valPassword,
		},
	})
}

