package chat

import (
	chatctrl "ticpin-backend/controller/newadmin/chat"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/chat/sessions", chatctrl.ListChatSessions)
	router.Get("/chat/sessions/:sessionId/messages", chatctrl.GetChatMessages)
	router.Post("/chat/sessions/:sessionId/messages", chatctrl.SendChatMessage)
	router.Post("/chat/sessions/:sessionId/accept", chatctrl.AcceptChatSession)
	router.Post("/chat/sessions/:sessionId/end", chatctrl.EndChatSession)
	router.Put("/chat/sessions/:sessionId/read", chatctrl.MarkChatAsRead)
}
