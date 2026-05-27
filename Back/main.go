package main

import (
	"context"
	stdlog "log"
	"os"
	"os/signal"
	"syscall"
	"time"
	 "ticpin-backend/cache" 
	"ticpin-backend/config"
	"ticpin-backend/pkg/app"
	"ticpin-backend/worker"
	"github.com/joho/godotenv"
	"github.com/rs/zerolog/log"
)

func main() {
	// Load environment variables from .env file
	_ = godotenv.Load()
      cache.InitRedis()  
	// Validate JWT configuration on startup
	if err := config.ValidateJWTConfiguration(); err != nil {
		stdlog.Fatalf("JWT Configuration Error: %v", err)
	}

	fiberApp := app.InitApp()

	port := os.Getenv("PORT")
	if port == "" {
		port = "9000"
	}

	go func() {
		if err := fiberApp.Listen(":" + port); err != nil {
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

	// Gracefully disconnect MongoDB with timeout context
	if config.MongoClient != nil {
		// Create context with timeout for graceful shutdown
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		
		if err := config.MongoClient.Disconnect(ctx); err != nil {
			stdlog.Printf("MongoDB Disconnect: %v", err)
		}
	}
	log.Info().Msg("Server exited")
}
