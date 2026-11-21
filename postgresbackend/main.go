package main

import (
	"context"
	stdlog "log"
	"os"
	"os/signal"
	"syscall"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/pkg/app"
	bookingsvc "ticpin-backend/services/booking"
	passsvc "ticpin-backend/services/pass"
	"ticpin-backend/services/payment"
	"ticpin-backend/worker"
	"time"

	"github.com/joho/godotenv"
	"github.com/rs/zerolog/log"
	"gorm.io/gorm"
)

func main() {
	// Load environment variables from .env file
	_ = godotenv.Load(".env", "../.env", "../../.env")

	// Enforce that all required environment variables are loaded
	if err := config.ValidateEnvironment(); err != nil {
		stdlog.Fatalf("Environment Configuration Error: %v", err)
	}

	config.InitConfig()
	config.InitFirebase()
	cache.InitRedis()
	// Validate JWT configuration on startup
	if err := config.ValidateJWTConfiguration(); err != nil {
		stdlog.Fatalf("JWT Configuration Error: %v", err)
	}

	fiberApp := app.InitApp()

	if os.Getenv("TICPIN_DISABLE_BACKGROUND_JOBS") != "true" {
		// Start background pass expiration runner
		go func() {
			// Wait a brief moment for database initialization to stabilize
			time.Sleep(5 * time.Second)
			log.Info().Msg("[Pass-Expiry] Running initial pass expiry cleanup...")
			if err := passsvc.ExpireOld(); err != nil {
				log.Error().Err(err).Msg("[Pass-Expiry] Initial pass expiry cleanup failed")
			}

			ticker := time.NewTicker(1 * time.Hour)
			defer ticker.Stop()
			for range ticker.C {
				log.Info().Msg("[Pass-Expiry] Running periodic pass expiry cleanup...")
				if err := passsvc.ExpireOld(); err != nil {
					log.Error().Err(err).Msg("[Pass-Expiry] Periodic pass expiry cleanup failed")
				}
			}
		}()

		// Start background event reservation expiry runner
		go func() {
			time.Sleep(7 * time.Second)
			log.Info().Msg("[Reservation-Expiry] Running initial reservation cleanup...")
			if config.DB != nil {
				var expiredIDs []string
				_ = config.DB.Model(&models.EventReservation{}).Where(
					"((status = 'PENDING' AND expires_at < ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at < ?) OR status = 'EXPIRED') AND (booking_id IS NULL OR booking_id = '')",
					time.Now(), time.Now(),
				).Pluck("id", &expiredIDs).Error

				if len(expiredIDs) > 0 {
					txErr := config.DB.Transaction(func(tx *gorm.DB) error {
						if err := tx.Where("reservation_id IN ?", expiredIDs).Delete(&models.ReservationTicket{}).Error; err != nil {
							return err
						}
						return tx.Where("id IN ?", expiredIDs).Delete(&models.EventReservation{}).Error
					})
					if txErr != nil {
						log.Error().Err(txErr).Msg("[Reservation-Expiry] Initial reservation cleanup failed")
					} else {
						cacheManager := cache.NewCacheManager()
						cacheManager.InvalidateEntityType("event")
					}
				}
			}

			ticker := time.NewTicker(30 * time.Second)
			defer ticker.Stop()
			for range ticker.C {
				if !cache.TryAcquireWorkerLock("reservation_expiry", 25*time.Second) {
					continue
				}
				if config.DB != nil {
					var expiredIDs []string
					_ = config.DB.Model(&models.EventReservation{}).Where(
						"((status = 'PENDING' AND expires_at < ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at < ?) OR status = 'EXPIRED') AND (booking_id IS NULL OR booking_id = '')",
						time.Now(), time.Now(),
					).Pluck("id", &expiredIDs).Error

					if len(expiredIDs) > 0 {
						txErr := config.DB.Transaction(func(tx *gorm.DB) error {
							if err := tx.Where("reservation_id IN ?", expiredIDs).Delete(&models.ReservationTicket{}).Error; err != nil {
								return err
							}
							return tx.Where("id IN ?", expiredIDs).Delete(&models.EventReservation{}).Error
						})
						if txErr != nil {
							log.Error().Err(txErr).Msg("[Reservation-Expiry] Periodic reservation cleanup failed")
						} else {
							cacheManager := cache.NewCacheManager()
							cacheManager.InvalidateEntityType("event")
						}
					}
				}
			}
		}()

		// Start 10-second Auto-Reconciliation Worker (reconciles dropped webhooks / unconfirmed payments almost instantly)
		go func() {
			time.Sleep(3 * time.Second)
			log.Info().Msg("[Auto-Reconciliation] Starting 10-second payment reconciliation worker...")
			if cache.TryAcquireWorkerLock("payment_reconciliation", 8*time.Second) {
				payment.ReconcilePendingBookings()
			}

			reconTicker := time.NewTicker(10 * time.Second)
			defer reconTicker.Stop()
			for range reconTicker.C {
				if !cache.TryAcquireWorkerLock("payment_reconciliation", 8*time.Second) {
					continue
				}
				payment.ReconcilePendingBookings()
			}
		}()

		// Start background slot-lock janitor (drops expired, never-converted holds)
		go func() {
			time.Sleep(9 * time.Second)
			log.Info().Msg("[SlotLock-Janitor] Running initial expired slot lock cleanup...")
			if cache.TryAcquireWorkerLock("slot_lock_janitor", 4*time.Minute) {
				if removed, err := bookingsvc.CleanupExpiredSlotLocks(context.Background()); err != nil {
					log.Error().Err(err).Msg("[SlotLock-Janitor] Initial slot lock cleanup failed")
				} else if removed > 0 {
					log.Info().Int64("removed", removed).Msg("[SlotLock-Janitor] Removed expired slot locks")
				}
			}

			lockTicker := time.NewTicker(5 * time.Minute)
			defer lockTicker.Stop()
			for range lockTicker.C {
				if !cache.TryAcquireWorkerLock("slot_lock_janitor", 4*time.Minute) {
					continue
				}
				if removed, err := bookingsvc.CleanupExpiredSlotLocks(context.Background()); err != nil {
					log.Error().Err(err).Msg("[SlotLock-Janitor] Periodic slot lock cleanup failed")
				} else if removed > 0 {
					log.Info().Int64("removed", removed).Msg("[SlotLock-Janitor] Removed expired slot locks")
				}
			}
		}()

		// Start automatic reminders for event, play, and dining bookings.
		bookingsvc.StartBookingReminderWorker()
	} else {
		log.Info().Msg("[Local Test] Background workers disabled by TICPIN_DISABLE_BACKGROUND_JOBS")
	}

	port := config.Cfg.Port

	go func() {
		if err := fiberApp.Listen("0.0.0.0:" + port); err != nil {
			log.Printf("Listen: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, os.Interrupt, syscall.SIGTERM)
	<-quit

	log.Info().Msg("Shutting down server...")
	if os.Getenv("VERCEL") != "1" {
		worker.Shutdown()
	}

	if err := fiberApp.ShutdownWithTimeout(10 * time.Second); err != nil {
		stdlog.Printf("Shutdown: %v", err)
	}

	// Stop Redis health‑check goroutine to avoid leaked background tasks
	cache.StopHealthCheck()

	// Gracefully disconnect PostgreSQL
	if config.DB != nil {
		sqlDB, err := config.DB.DB()
		if err == nil {
			sqlDB.Close()
			stdlog.Println("PostgreSQL connection closed")
		}
	}
	log.Info().Msg("Server exited")
}
