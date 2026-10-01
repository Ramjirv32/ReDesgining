package chat

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
	"gorm.io/gorm"
)

type SessionWithUnread struct {
	models.ChatSession
	UnreadCount int64 `json:"unreadCount"`
}

func adminIdentity(c *fiber.Ctx) (string, string) {
	id, _ := c.Locals("organizerId").(string)
	email, _ := c.Locals("email").(string)
	return id, email
}

// ListChatSessions fetches support chat sessions under the admin namespace
func ListChatSessions(c *fiber.Ctx) error {
	search := strings.TrimSpace(c.Query("search", ""))
	userType := c.Query("userType", "")
	category := c.Query("category", "")
	dateFilter := c.Query("dateFilter", "")
	limitStr := c.Query("limit", "10")
	pageStr := c.Query("page", "1")
	limit, _ := strconv.Atoi(limitStr)
	page, _ := strconv.Atoi(pageStr)

	if limit <= 0 {
		limit = 10
	}
	if page <= 0 {
		page = 1
	}
	offset := (page - 1) * limit

	query := config.DB.Model(&models.ChatSession{})

	if search != "" {
		like := "%" + search + "%"
		query = query.Where(
			"session_id ILIKE ? OR user_email ILIKE ? OR user_id ILIKE ? OR last_message ILIKE ?",
			like, like, like, like,
		)
	}

	if category != "" {
		query = query.Where("category = ?", category)
	}
	if userType != "" {
		query = query.Where("user_type = ?", userType)
	}

	if dateFilter != "" && dateFilter != "all" {
		now := time.Now()
		var startDate time.Time

		switch dateFilter {
		case "yesterday":
			startDate = now.AddDate(0, 0, -1)
			startDate = time.Date(startDate.Year(), startDate.Month(), startDate.Day(), 0, 0, 0, 0, startDate.Location())
			endDate := time.Date(startDate.Year(), startDate.Month(), startDate.Day(), 23, 59, 59, 0, startDate.Location())
			query = query.Where("created_at >= ? AND created_at <= ?", startDate, endDate)
		case "3days":
			startDate = now.AddDate(0, 0, -3)
			query = query.Where("created_at >= ?", startDate)
		case "week":
			startDate = now.AddDate(0, 0, -7)
			query = query.Where("created_at >= ?", startDate)
		case "2weeks":
			startDate = now.AddDate(0, 0, -14)
			query = query.Where("created_at >= ?", startDate)
		}
	}

	// Bug fix #7: allow filtering by status via query param; default to open queue
	statusFilter := c.Query("status", "")
	if statusFilter != "" && statusFilter != "all" {
		query = query.Where("status = ?", statusFilter)
	} else if statusFilter == "" {
		// Default admin queue: show only open tickets
		query = query.Where("status IN ?", []string{"pending", "active"})
	}
	// statusFilter == "all" → no status filter applied, all sessions visible

	var count int64
	// Fix: use NewDB to clone query before Count so paging state doesn't bleed
	query.Session(&gorm.Session{}).Count(&count)
	totalPages := (count + int64(limit) - 1) / int64(limit)

	var sessions []models.ChatSession
	err := query.Order("updated_at DESC").Limit(limit).Offset(offset).Find(&sessions).Error
	if err != nil {
		log.Error().Err(err).Msg("[NewAdmin-Chat] Failed to fetch sessions")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to fetch sessions"})
	}

	sessionsWithUnread := make([]SessionWithUnread, 0, len(sessions))
	if len(sessions) > 0 {
		sessionIDs := make([]string, len(sessions))
		for i, s := range sessions {
			sessionIDs[i] = s.SessionID
		}

		type unreadResult struct {
			SessionID   string `gorm:"column:session_id"`
			UnreadCount int64  `gorm:"column:unread_count"`
		}
		var unreadResults []unreadResult
		config.DB.Model(&models.ChatMessage{}).
			Select("session_id, COUNT(*) as unread_count").
			Where("session_id IN ? AND sender = ? AND is_read = ?", sessionIDs, "user", false).
			Group("session_id").
			Scan(&unreadResults)

		unreadMap := make(map[string]int64, len(unreadResults))
		for _, r := range unreadResults {
			unreadMap[r.SessionID] = r.UnreadCount
		}

		for _, session := range sessions {
			sessionsWithUnread = append(sessionsWithUnread, SessionWithUnread{
				ChatSession: session,
				UnreadCount: unreadMap[session.SessionID],
			})
		}
	}

	return c.JSON(fiber.Map{
		"sessions":    sessionsWithUnread,
		"totalPages":  totalPages,
		"currentPage": page,
		"total":       count,
	})
}

// GetChatMessages retrieves the chat message stream for a session
func GetChatMessages(c *fiber.Ctx) error {
	sessionID := c.Params("sessionId")
	if sessionID == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session ID required"})
	}

	var session models.ChatSession
	err := config.DB.Where("session_id = ?", sessionID).First(&session).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return c.Status(http.StatusNotFound).JSON(fiber.Map{"error": "Session not found"})
		}
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Database error"})
	}

	var messages []models.ChatMessage
	err = config.DB.Where("session_id = ?", sessionID).Order("created_at ASC").Find(&messages).Error
	if err != nil {
		log.Error().Err(err).Msg("[NewAdmin-Chat] Failed to fetch messages")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to fetch messages"})
	}

	return c.JSON(messages)
}

// SendChatMessage broadcasts / logs a message into the session
func SendChatMessage(c *fiber.Ctx) error {
	sessionID := c.Params("sessionId")
	if sessionID == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session ID required"})
	}

	adminID, adminEmail := adminIdentity(c)
	if adminEmail == "" {
		adminEmail = "admin@ticpin.com"
	}

	var input struct {
		Message string `json:"message"`
	}

	if err := c.BodyParser(&input); err != nil {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}

	if strings.TrimSpace(input.Message) == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Message cannot be empty"})
	}

	var session models.ChatSession
	if err := config.DB.Where("session_id = ?", sessionID).First(&session).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Session not found"})
	}

	message := models.ChatMessage{
		ID:        uuid.New().String(),
		SessionID: sessionID,
		UserID:    adminID,
		UserEmail: adminEmail,
		UserType:  "admin",
		Message:   strings.TrimSpace(input.Message),
		Sender:    "admin",
		IsRead:    false,
		CreatedAt: time.Now(),
	}

	if err := config.DB.Create(&message).Error; err != nil {
		log.Error().Err(err).Msg("[NewAdmin-Chat] Failed to save message")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to save message"})
	}

	// Update session metadata
	config.DB.Model(&models.ChatSession{}).Where("session_id = ?", sessionID).Updates(map[string]interface{}{
		"updated_at":   time.Now(),
		"last_message": message.Message,
	})

	return c.Status(http.StatusCreated).JSON(message)
}

// AcceptChatSession transitions the chat session status to Active
func AcceptChatSession(c *fiber.Ctx) error {
	sessionID := c.Params("sessionId")
	if sessionID == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session ID required"})
	}

	var session models.ChatSession
	err := config.DB.Where("session_id = ?", sessionID).First(&session).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return c.Status(http.StatusNotFound).JSON(fiber.Map{"error": "Session not found"})
		}
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Database error"})
	}

	if session.Status != "pending" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session is not pending"})
	}

	now := time.Now()
	err = config.DB.Model(&models.ChatSession{}).Where("session_id = ?", sessionID).Updates(map[string]interface{}{
		"status":     "active",
		"updated_at": now,
	}).Error

	if err != nil {
		log.Error().Err(err).Msg("[NewAdmin-Chat] Failed to accept session")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to accept session"})
	}

	welcomeMsg := models.ChatMessage{
		ID:        uuid.New().String(),
		SessionID: sessionID,
		UserID:    session.UserID,
		UserEmail: session.UserEmail,
		UserType:  session.UserType,
		Category:  session.Category,
		Message:   "Hello! Welcome to Ticpin support. Your ticket has been accepted. How can I help you today?",
		Sender:    "admin",
		IsRead:    false,
		CreatedAt: now,
	}
	config.DB.Create(&welcomeMsg)

	return c.JSON(fiber.Map{"success": true, "message": "Session accepted successfully"})
}

// EndChatSession closes out the chat session
func EndChatSession(c *fiber.Ctx) error {
	sessionID := c.Params("sessionId")
	if sessionID == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session ID required"})
	}

	var session models.ChatSession
	err := config.DB.Where("session_id = ?", sessionID).First(&session).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return c.Status(http.StatusNotFound).JSON(fiber.Map{"error": "Session not found"})
		}
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Database error"})
	}

	if session.Status == "closed" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session is already closed"})
	}

	now := time.Now()
	err = config.DB.Model(&models.ChatSession{}).Where("session_id = ?", sessionID).Updates(map[string]interface{}{
		"status":     "closed",
		"closed_at":  &now,
		"updated_at": now,
	}).Error

	if err != nil {
		log.Error().Err(err).Msg("[NewAdmin-Chat] Failed to end session")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to end session"})
	}

	systemMsg := models.ChatMessage{
		ID:        uuid.New().String(),
		SessionID: sessionID,
		UserID:    session.UserID,
		UserEmail: session.UserEmail,
		UserType:  session.UserType,
		Category:  session.Category,
		Message:   "This chat has been ended by the administrator. You can view this conversation in history.",
		Sender:    "system",
		IsRead:    true,
		CreatedAt: now,
	}
	config.DB.Create(&systemMsg)

	return c.JSON(fiber.Map{"success": true, "message": "Session closed successfully"})
}

// MarkChatAsRead sets all user messages in the session as read
func MarkChatAsRead(c *fiber.Ctx) error {
	sessionID := c.Params("sessionId")
	if sessionID == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session ID required"})
	}

	err := config.DB.Model(&models.ChatMessage{}).Where(
		"session_id = ? AND sender = ? AND is_read = ?",
		sessionID, "user", false,
	).Updates(map[string]interface{}{"is_read": true}).Error

	if err != nil {
		log.Error().Err(err).Msg("[NewAdmin-Chat] Failed to mark as read")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to mark as read"})
	}

	return c.JSON(fiber.Map{"success": true})
}
