package handler

import (
	"net/http"

	"ticpin-backend/pkg/app"

	"github.com/gofiber/adaptor/v2"
	"github.com/gofiber/fiber/v2"
)

var fiberApp *fiber.App

// init runs once at cold start — the correct pattern for Vercel serverless functions.
// Do NOT use app.Listen() here; Vercel manages the HTTP server itself.
func init() {
	fiberApp = app.InitApp()
}

// Handler is the exported entry point Vercel calls for every HTTP request.
func Handler(w http.ResponseWriter, r *http.Request) {
	r.RequestURI = r.URL.String()
	adaptor.FiberApp(fiberApp)(w, r)
}
