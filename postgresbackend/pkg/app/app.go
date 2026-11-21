package app

import (
	"errors"
	stdlog "log"
	"net/url"
	"os"
	"strings"
	"time"

	cacheUtil "ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/middleware"
	"ticpin-backend/migrations"

	"ticpin-backend/models"
	dbindex "ticpin-backend/pkg/dbindex"
	adminroutes "ticpin-backend/routes/admin"
	"ticpin-backend/routes/auth"
	bookingroutes "ticpin-backend/routes/booking"
	"ticpin-backend/routes/cache"
	diningroutes "ticpin-backend/routes/dining"
	eventroutes "ticpin-backend/routes/event"
	manualbookingroutes "ticpin-backend/routes/manualbooking"
	mobileroutes "ticpin-backend/routes/mobile"
	newadminroutes "ticpin-backend/routes/newadmin"
	"ticpin-backend/routes/organizer"
	organizerAttendees "ticpin-backend/routes/organizer/attendes"
	organizerdining "ticpin-backend/routes/organizer/dining"
	organizerEvents "ticpin-backend/routes/organizer/events"
	organizerGateControl "ticpin-backend/routes/organizer/gatecontrol"
	organizerMyEvents "ticpin-backend/routes/organizer/myevents"
	organizerOverview "ticpin-backend/routes/organizer/overview"
	organizerplay "ticpin-backend/routes/organizer/play"
	passroutes "ticpin-backend/routes/pass"
	paymentroutes "ticpin-backend/routes/payment"
	playroutes "ticpin-backend/routes/play"
	"ticpin-backend/routes/profile"
	scannerroutes "ticpin-backend/routes/scanner"
	shortlinkroutes "ticpin-backend/routes/shortlink"
	"ticpin-backend/routes/user"
	"ticpin-backend/services/chat"
	userservice "ticpin-backend/services/user"
	"ticpin-backend/worker"

	"github.com/go-playground/validator/v10"
	json "github.com/goccy/go-json"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/compress"
	"github.com/gofiber/fiber/v2/middleware/cors"
	fiberRecover "github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/joho/godotenv"
	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"
)

var validate = validator.New()

func InitApp() *fiber.App {
	// Load .env only if not on Vercel
	if os.Getenv("VERCEL") != "1" {
		godotenv.Load()
	}

	// CRITICAL: InitConfig must run before any config.Cfg access.
	// On Vercel, main() is never called so we must call it here.
	if config.Cfg == nil {
		config.InitConfig()
	}

	// Initialize Firebase Admin SDK
	config.InitFirebase()

	// Initialize Redis cache (gracefully falls back to in-memory if unavailable)
	cacheUtil.InitRedis()

	// Initialize database — log the error but do NOT call log.Fatalln on Vercel
	// (Fatalln calls os.Exit which terminates the serverless function immediately)
	if err := config.ConnectDB(); err != nil {
		stdlog.Printf("[WARN] PostgreSQL connection error: %v", err)
	} else {
		cacheUtil.CheckAndFlushOnDBChange(config.Cfg.PostgresDSN)
		cacheUtil.WatchDatabaseChanges(nil, "tt")

		// Additive, idempotent schema upgrades. Failures are logged, never fatal.
		if err := userservice.EnsureUserEmailColumn(); err != nil {
			stdlog.Printf("[WARN] users.email schema upgrade skipped: %v", err)
		}

		if os.Getenv("VERCEL") != "1" && os.Getenv("SKIP_MIGRATIONS") != "true" {
			if err := config.DB.AutoMigrate(&models.Gate{}, &models.Verifier{}, &models.VerifierEventAssignment{}, &models.VerifiedBooking{}, &models.GateControlLog{}); err != nil {
				stdlog.Printf("[WARN] Scanner GORM AutoMigrate error: %v", err)
			} else {
				stdlog.Println("✓ Scanner database schema migrated successfully")
				if result := config.DB.Exec(`
					INSERT INTO verifier_event_assignments
						(id, phone, organizer_id, event_id, gate, role, is_active, created_at, updated_at)
					SELECT gen_random_uuid()::text, v.phone, v.organizer_id, v.event_id, v.gate,
						'verifier', true, COALESCE(v.created_at, NOW()), NOW()
					FROM verifiers v
					WHERE NULLIF(v.event_id, '') IS NOT NULL
					ON CONFLICT (phone, event_id) DO NOTHING
				`); result.Error != nil {
					stdlog.Printf("[WARN] Verifier assignment compatibility backfill skipped: %v", result.Error)
				} else if result.RowsAffected > 0 {
					stdlog.Printf("✓ Backfilled %d legacy verifier event assignments", result.RowsAffected)
				}
				if err := config.DB.AutoMigrate(&models.OTPRecord{}); err != nil {
					stdlog.Printf("[WARN] OTP schema migration error: %v", err)
				}
			}

			// Targeted migration: add agreement_pdf_url to organizer_setups if missing
			if err := config.DB.AutoMigrate(&models.OrganizerSetup{}); err != nil {
				stdlog.Printf("[WARN] OrganizerSetup AutoMigrate error: %v", err)
			} else {
				stdlog.Println("✓ OrganizerSetup schema migrated (agreement_pdf_url)")
			}

			// Relational event schemas migration
			if err := config.DB.AutoMigrate(
				&models.Event{},
				&models.FAQ{},
				&models.ContactPerson{},
				&models.SalesContact{},
				&models.EventGuide{},
				&models.Artist{},
				&models.TicketCategory{},
				&models.PaymentDetails{},
			); err != nil {
				stdlog.Printf("[WARN] Event tables migration error: %v", err)
			} else {
				stdlog.Println("✓ Event relational tables migrated successfully")
			}
			// Relational play schemas migration
			if err := config.DB.AutoMigrate(
				&models.Play{},
				&models.Court{},
				&models.PlayGuide{},
				&models.PlayPricingPlan{},
				&models.PlayCustomAvailability{},
				&models.PlayFAQ{},
				&models.PlayPaymentDetails{},
				&models.PlayContactPerson{},
				&models.PlaySalesContact{},
			); err != nil {
				stdlog.Printf("[WARN] Play tables migration error: %v", err)
			} else {
				stdlog.Println("✓ Play relational tables migrated successfully")
			}

			// Relational dining schemas migration
			if err := config.DB.AutoMigrate(
				&models.Dining{},
				&models.DiningGuide{},
				&models.DiningFAQ{},
				&models.DiningPaymentDetails{},
				&models.DiningContactPerson{},
				&models.DiningSalesContact{},
			); err != nil {
				stdlog.Printf("[WARN] Dining tables migration error: %v", err)
			} else {
				stdlog.Println("✓ Dining relational tables migrated successfully")
			}

			// Relational coupon schemas migration
			if err := config.DB.AutoMigrate(
				&models.Coupon{},
				&models.CouponUsage{},
			); err != nil {
				stdlog.Printf("[WARN] Coupon tables migration error: %v", err)
			}

			// Relational booking and user normalization migration
			if err := config.DB.AutoMigrate(
				&models.User{},
				&models.Admin{},
				&models.Booking{},
				&models.BookingTicket{},
				&models.PlayBooking{},
				&models.PlayBookingTicket{},
				&models.DiningBooking{},
				&models.TicpinPass{},
				&models.PassBenefit{},
				&models.Organizer{},
				&models.OrganizerSetup{},
				&models.OrganizerProfile{},
				&models.Play{},
				&models.Court{},
				&models.PlayGuide{},
				&models.PlayPricingPlan{},
				&models.PlayCustomAvailability{},
				&models.PlayFAQ{},
				&models.PlayPaymentDetails{},
				&models.PlayContactPerson{},
				&models.PlaySalesContact{},
				&models.Dining{},
				&models.DiningGuide{},
				&models.DiningFAQ{},
				&models.DiningPaymentDetails{},
				&models.DiningContactPerson{},
				&models.DiningSalesContact{},
				&models.Coupon{},
				&models.CouponUsage{},
				&models.EventOffer{},
				&models.AuditLog{},
				&models.MediaLog{},
				&models.ChatMessage{},
				&models.ChatSession{},
				&models.ChatQuestion{},
				&models.Donation{},
				&models.EventReservation{},
				&models.ReservationTicket{},
				&models.SlotLock{},
				&models.TicketQRToken{},
				&models.OrganizerVerification{},
				&models.EmailChangeVerification{},
				&models.OrganizerMobileChangeLog{},
				&models.OrganizerEmailChangeLog{},
				&models.MobileChangeVerification{},
				&models.UserLike{},
				&models.Profile{},
				&models.Notification{},
				&models.UserNotification{},
				&models.Verifier{},
				&models.VerifiedBooking{},
				&models.GateControlLog{},
				&models.RefreshToken{},
				&models.EventShortLink{},
			); err != nil {
				stdlog.Printf("[WARN] Normalization tables migration error: %v", err)
			} else {
				stdlog.Println("✓ Normalized tables migrated successfully")
			}

		}
		// DISABLED: AutoMigrate runs on every startup and is not needed
		// Database schema is already created and stable
		// If you need to run migrations, do so manually with a migration tool
		/*
			if err := config.DB.AutoMigrate(
				&models.User{},
				&models.Profile{},
				&models.Event{},
				&models.EventReservation{},
				&models.ReservationTicket{},
				&models.Booking{},
				&models.PlayBooking{},
				&models.DiningBooking{},
				&models.TicpinPass{},
				&models.Organizer{},
				&models.OrganizerProfile{},
				&models.OrganizerSetup{},
				&models.UserLike{},
				&models.Coupon{},
				&models.EventOffer{},
				// &models.OTPRecord{}, // DEPRECATED: Using Twilio Verify instead
				&models.Notification{},
				&models.ChatSession{},
				&models.ChatMessage{},
				&models.ChatQuestion{},
				&models.AuditLog{},
				&models.Admin{},
				&models.OrganizerMobileChangeLog{},
				&models.OrganizerEmailChangeLog{},
				&models.MobileChangeVerification{},
			); err != nil {
				stdlog.Printf("[WARN] GORM AutoMigrate error: %v", err)
			} else {
				stdlog.Println("✓ Database schema migrated successfully")
			}
		*/
		stdlog.Println("✓ PostgreSQL database connected (migrations disabled)")

		// Reminder state is stored per booking in every booking table.
		for _, table := range []string{"bookings", "play_bookings", "dining_bookings"} {
			for _, column := range []string{
				"ADD COLUMN IF NOT EXISTS is_reminder_sent BOOLEAN DEFAULT false",
				"ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ",
				"ADD COLUMN IF NOT EXISTS reminder_attempted_at TIMESTAMPTZ",
				"ADD COLUMN IF NOT EXISTS reminder_status VARCHAR(50) DEFAULT 'NOT DONE'",
				"ADD COLUMN IF NOT EXISTS reminder_error TEXT",
			} {
				if err := config.DB.Exec("ALTER TABLE " + table + " " + column).Error; err != nil {
					stdlog.Printf("[WARN] Failed to ensure reminder column on %s: %v", table, err)
				}
			}
		}

		for _, col := range []string{
			"ADD COLUMN IF NOT EXISTS offer_discount_amount NUMERIC(10,2) DEFAULT 0",
			"ADD COLUMN IF NOT EXISTS coupon_discount_amount NUMERIC(10,2) DEFAULT 0",
			"ADD COLUMN IF NOT EXISTS ticpass_discount_amount NUMERIC(10,2) DEFAULT 0",
			"ADD COLUMN IF NOT EXISTS offer_id VARCHAR(36)",
			"ADD COLUMN IF NOT EXISTS offer_title VARCHAR(255)",
			"ADD COLUMN IF NOT EXISTS offer_discount_type VARCHAR(20)",
			"ADD COLUMN IF NOT EXISTS offer_discount_value NUMERIC(10,2) DEFAULT 0",
			"ADD COLUMN IF NOT EXISTS reminder_email_sent_at TIMESTAMPTZ",
			"ADD COLUMN IF NOT EXISTS reminder_whatsapp_sent_at TIMESTAMPTZ",
			"ADD COLUMN IF NOT EXISTS reminder_attempt_count INTEGER DEFAULT 0",
			"ADD COLUMN IF NOT EXISTS reminder_next_retry_at TIMESTAMPTZ",
		} {
			if err := config.DB.Exec("ALTER TABLE bookings " + col).Error; err != nil {
				stdlog.Printf("[WARN] Failed to ensure column on bookings: %v", err)
			}
		}

		/*
			// Ensure new manual booking tables exist even when general migrations are skipped.
			if err := config.DB.AutoMigrate(&models.Event{}, &models.ManualBookingAdmin{}, &models.ManualBooking{}, &models.ManualBookingTicket{}); err != nil {
				stdlog.Printf("[WARN] ManualBooking tables migration error: %v", err)
			} else {
				stdlog.Println("✓ ManualBooking tables migrated successfully")
			}

			// Ensure category_status column exists on organizers table
			if err := config.DB.Exec("ALTER TABLE organizers ADD COLUMN IF NOT EXISTS category_status JSONB DEFAULT '{}'").Error; err != nil {
				stdlog.Printf("[WARN] Failed to ensure category_status column on organizers: %v", err)
			} else {
				stdlog.Println("✓ Guaranteed category_status JSONB column on organizers table")
			}

			// Ensure is_email_sent column exists on booking tables
			if err := config.DB.Exec("ALTER TABLE bookings ADD COLUMN IF NOT EXISTS is_email_sent BOOLEAN DEFAULT false").Error; err != nil {
				stdlog.Printf("[WARN] Failed to ensure is_email_sent on bookings: %v", err)
			}
			_ = config.DB.Exec("ALTER TABLE play_bookings ADD COLUMN IF NOT EXISTS is_email_sent BOOLEAN DEFAULT false")
			_ = config.DB.Exec("ALTER TABLE dining_bookings ADD COLUMN IF NOT EXISTS is_email_sent BOOLEAN DEFAULT false")
			stdlog.Println("✓ Guaranteed is_email_sent column on booking tables")

			// Ensure checked_in_count column exists on booking_tickets
			if err := config.DB.Exec("ALTER TABLE booking_tickets ADD COLUMN IF NOT EXISTS checked_in_count INTEGER DEFAULT 0").Error; err != nil {
				stdlog.Printf("[WARN] Failed to ensure checked_in_count on booking_tickets: %v", err)
			} else {
				stdlog.Println("✓ Guaranteed checked_in_count column on booking_tickets table")
			}
		*/
	}

	if err := config.InitCloudinary(); err != nil {
		stdlog.Println("Cloudinary initialization error:", err)
	}

	zerolog.TimeFieldFormat = zerolog.TimeFormatUnix
	if os.Getenv("ENV") != "production" {
		log.Logger = log.Output(zerolog.ConsoleWriter{Out: os.Stderr})
	}

	app := fiber.New(fiber.Config{
		JSONEncoder:    json.Marshal,
		JSONDecoder:    json.Unmarshal,
		ReadBufferSize: 65536,
		ErrorHandler: func(c *fiber.Ctx, err error) error {
			code := fiber.StatusInternalServerError
			var e *fiber.Error
			if errors.As(err, &e) {
				code = e.Code
			}
			log.Error().Err(err).Int("status", code).Str("path", c.Path()).Msg("Server error caught by global ErrorHandler")
			if code == fiber.StatusNotFound {
				return c.Status(code).JSON(fiber.Map{"error": "Endpoint not found"})
			}
			return c.Status(code).JSON(fiber.Map{
				"error": "An unexpected server error occurred. Please try again.",
			})
		},
	})

	// CORS — single source of truth + explicit defaults
	defaultOrigins := "https://ticpin.in,https://www.ticpin.in,http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3004,http://127.0.0.1:3004,http://localhost:8080,http://localhost:8081,http://localhost:8082,http://127.0.0.1:8080,http://127.0.0.1:8081,http://127.0.0.1:8082,https://re-desgining-fxox.vercel.app,https://consoleadminticpin.ticpin.in,https://consoleadmin.ticpin.in,https://ticpin-admin.ticpin-org.workers.dev,https://manual-book.ticpin-org.workers.dev,https://manuakbook.ticpin.in,https://www.manuakbook.ticpin.in,https://manualbook.ticpin.in,https://www.manualbook.ticpin.in,https://manual-book.ticpin.in,https://www.manual-book.ticpin.in,https://link.ticpin.in,https://www.link.ticpin.in,https://ticpin-link.ticpin-org.workers.dev"
	envOrigins := os.Getenv("CORS_ORIGINS")
	corsOrigins := defaultOrigins
	if envOrigins != "" {
		corsOrigins = envOrigins + "," + defaultOrigins
	}

	allowedOriginList := strings.Split(corsOrigins, ",")
	for i, origin := range allowedOriginList {
		allowedOriginList[i] = strings.TrimSpace(origin)
	}
	app.Use(cors.New(cors.Config{
		AllowOrigins:     corsOrigins,
		AllowHeaders:     "Origin, Content-Type, Accept, Authorization, X-Ticpin-Internal",
		AllowMethods:     "GET,POST,PUT,DELETE,OPTIONS",
		AllowCredentials: true,
	}))

	// STRICT ACCESS ENFORCEMENT MIDDLEWARE
	app.Use(func(c *fiber.Ctx) error {
		// Allow health checks to pass without Origin
		if c.Path() == "/health" || c.Path() == "/api/health" {
			return c.Next()
		}

		// Public read-only endpoints do not require an Origin header, but an
		// untrusted Origin must still be rejected for authenticated requests.
		if c.Method() == "GET" || strings.HasPrefix(c.Path(), "/api/scanner") {
			path := c.Path()
			if strings.HasPrefix(path, "/api/scanner") ||
				strings.HasPrefix(path, "/api/events") ||
				strings.HasPrefix(path, "/api/manual-booking") ||
				strings.HasPrefix(path, "/api/play") ||
				strings.HasPrefix(path, "/api/dining") ||
				strings.HasPrefix(path, "/api/mobile") ||
				strings.HasPrefix(path, "/api/bookings/public/") ||
				strings.HasPrefix(path, "/api/coupons/") ||
				strings.HasPrefix(path, "/api/profiles/check-email") ||
				strings.HasPrefix(path, "/api/profiles/lookup-public") ||
				strings.HasPrefix(path, "/api/organizer/check-email") ||
				strings.HasPrefix(path, "/api/pass/check-email") ||
				strings.HasPrefix(path, "/api/chat/questions") {
				if c.Get("Origin") == "" {
					return c.Next()
				}
			}
		}

		origin := c.Get("Origin")
		internalKey := c.Get("X-Ticpin-Internal")

		// If it's a direct backend-to-backend Next.js request, check secret
		expectedSecret := os.Getenv("INTERNAL_API_SECRET")
		if expectedSecret == "" {
			expectedSecret = "ticpin-ssr-secret"
		}
		if internalKey != "" && internalKey == expectedSecret {
			return c.Next()
		}

		isValid := true
		if origin != "" {
			isValid = false
			for _, domain := range allowedOriginList {
				if domain == "" {
					continue
				}
				if matchesAllowedOrigin(origin, domain) {
					isValid = true
					break
				}
			}
		}

		if !isValid {
			return c.Status(403).JSON(fiber.Map{
				"error": "Forbidden: Direct API access is strictly restricted to authorized Ticpin clients.",
			})
		}

		return c.Next()
	})

	// Logging Middleware
	app.Use(func(c *fiber.Ctx) error {
		start := time.Now()
		err := c.Next()
		stop := time.Now()

		log.Info().
			Str("method", c.Method()).
			Str("path", c.Path()).
			Int("status", c.Response().StatusCode()).
			Dur("latency", stop.Sub(start)).
			Str("ip", c.IP()).
			Msg("HTTP Request")

		return err
	})

	// SECURITY: Audit middleware for sensitive operations
	app.Use(middleware.SecurityAuditMiddleware)

	// SECURITY: Rate limiting — applied globally before routes
	// app.Use(middleware.RateLimitByPath)

	// SECURITY: Baseline security headers
	app.Use(func(c *fiber.Ctx) error {
		c.Set("X-Content-Type-Options", "nosniff")
		c.Set("X-Frame-Options", "DENY")
		c.Set("X-XSS-Protection", "1; mode=block")
		c.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if config.IsProduction() {
			c.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		}
		return c.Next()
	})

	app.Use(fiberRecover.New())
	app.Use(compress.New(compress.Config{Level: compress.LevelDefault}))

	// Background tasks only if NOT on Vercel
	if os.Getenv("VERCEL") != "1" {
		worker.Init(50, 10000)
	}

	// Routes
	app.Get("/health", func(c *fiber.Ctx) error {
		return c.Status(200).JSON(fiber.Map{"status": "ok", "vercel": os.Getenv("VERCEL") == "1"})
	})

	// Static files handled by Vercel for web app, but if needed from backend:
	app.Static("/uploads", "./uploads")
	app.Use(middleware.InvalidateResponsesAfterMutation)

	organizer.OrganizerRoutes(app)
	organizerOverview.OverviewRoutes(app)
	organizerMyEvents.MyEventsRoutes(app)
	organizerAttendees.AttendeesRoutes(app)
	organizerGateControl.GateControlRoutes(app)
	organizerplay.PlayRoutes(app)
	organizerEvents.EventsRoutes(app)
	organizerdining.DiningRoutes(app)
	scannerroutes.ScannerRoutes(app)

	auth.AuthRoutes(app)
	user.UserRoutes(app)
	profile.ProfileRoutes(app)
	eventroutes.EventRoutes(app)
	playroutes.PlayRoutes(app)
	diningroutes.DiningRoutes(app)
	passroutes.PassRoutes(app)
	mobileroutes.RegisterMobileRoutes(app)

	newadminroutes.NewAdminRoutes(app)
	manualbookingroutes.RegisterRoutes(app)
	shortlinkroutes.RegisterRoutes(app)
	if os.Getenv("RUN_INDEXES") == "true" {
		dbindex.RunIndexes()
		if err := migrations.AddMissingIndexes(config.DB); err != nil {
			stdlog.Printf("[WARN] Failed to apply composite indexes: %v", err)
		}
	}
	adminroutes.AdminRoutes(app)
	bookingroutes.BookingRoutes(app)
	paymentroutes.PaymentRoutes(app)
	chat.SetupRoutes(app)
	cache.SetupCacheRoutes(app)

	app.Get("/db-test", func(c *fiber.Ctx) error {
		db, err := config.DB.DB()
		if err != nil {
			return c.Status(500).JSON(fiber.Map{
				"success": false,
				"error":   "Something went wrong. Please try again.",
			})
		}
		var now string

		err = db.QueryRow("SELECT NOW()").Scan(&now)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{
				"success": false,
				"error":   "Something went wrong. Please try again.",
			})
		}

		return c.JSON(fiber.Map{
			"success": true,
			"time":    now,
		})
	})

	app.Get("/api/health", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"status": "ok"})
	})

	return app
}

func matchesAllowedOrigin(candidate, allowed string) bool {
	if candidate == "" || allowed == "" {
		return false
	}

	if candidate == allowed || strings.HasPrefix(candidate, allowed+"/") {
		return true
	}

	allowedURL, err := url.Parse(allowed)
	if err != nil || allowedURL.Host == "" {
		return false
	}

	candidateURL, err := url.Parse(candidate)
	if err != nil || candidateURL.Host == "" {
		return false
	}

	if candidateURL.Scheme != allowedURL.Scheme {
		return false
	}

	if candidateURL.Host == allowedURL.Host || strings.HasSuffix(candidateURL.Host, "."+allowedURL.Host) {
		return true
	}

	if strings.HasSuffix(candidateURL.Host, ".ticpin.in") || strings.HasSuffix(candidateURL.Host, ".workers.dev") || candidateURL.Host == "ticpin.in" {
		return true
	}

	return false
}
