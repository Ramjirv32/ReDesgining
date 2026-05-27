package chat

import (
	"fmt"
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

func getSessions(c *fiber.Ctx) error {
	userType := c.Query("userType", "")
	userID := c.Query("userId", "")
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

	isAdmin := c.Query("admin", "false") == "true"
	query := config.DB.Model(&models.ChatSession{})

	if isAdmin {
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

		query = query.Where("status IN ?", []string{"pending", "active"})
	} else {
		if userType != "" {
			query = query.Where("user_type = ?", userType)
		}
		if userID != "" {
			query = query.Where("user_id = ?", userID)
		}
		if category != "" {
			query = query.Where("category = ?", category)
		}
	}

	var count int64
	query.Count(&count)
	totalPages := (count + int64(limit) - 1) / int64(limit)

	var sessions []models.ChatSession
	err := query.Order("updated_at DESC").Limit(limit).Offset(offset).Find(&sessions).Error
	if err != nil {
		log.Error().Err(err).Msg("Failed to fetch sessions")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to fetch sessions"})
	}

	if isAdmin {
		type SessionWithUnread struct {
			models.ChatSession
			UnreadCount int64 `json:"unreadCount"`
		}
		sessionsWithUnread := []SessionWithUnread{}

		for _, session := range sessions {
			var unreadCount int64
			config.DB.Model(&models.ChatMessage{}).Where(
				"session_id = ? AND sender = ? AND is_read = ?",
				session.SessionID, "user", false,
			).Count(&unreadCount)

			sessionsWithUnread = append(sessionsWithUnread, SessionWithUnread{
				ChatSession: session,
				UnreadCount: unreadCount,
			})
		}
		return c.JSON(fiber.Map{
			"sessions":    sessionsWithUnread,
			"totalPages":  totalPages,
			"currentPage": page,
		})
	}

	return c.JSON(fiber.Map{
		"sessions":    sessions,
		"totalPages":  totalPages,
		"currentPage": page,
	})
}

func createSession(c *fiber.Ctx) error {
	var input struct {
		UserID    string `json:"userId"`
		UserEmail string `json:"userEmail"`
		UserName  string `json:"userName"`
		UserType  string `json:"userType"`
		Category  string `json:"category"`
	}

	if err := c.BodyParser(&input); err != nil {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request"})
	}

	if strings.TrimSpace(input.UserID) == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "User ID is required"})
	}
	if strings.TrimSpace(input.UserEmail) == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "User email is required"})
	}
	if strings.TrimSpace(input.UserName) == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "User name is required"})
	}
	if strings.TrimSpace(input.UserType) == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "User type is required"})
	}
	if strings.TrimSpace(input.Category) == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Category is required"})
	}

	validUserTypes := map[string]bool{
		"user":      true,
		"organizer": true,
	}
	if !validUserTypes[input.UserType] {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Invalid user type. Must be 'user' or 'organizer'"})
	}

	validCategories := map[string]bool{
		"dining": true,
		"event":  true,
		"play":   true,
	}
	if !validCategories[input.Category] {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Invalid category. Must be 'dining', 'event', or 'play'"})
	}

	input.UserID = strings.TrimSpace(input.UserID)
	input.UserEmail = strings.TrimSpace(input.UserEmail)
	input.UserName = strings.TrimSpace(input.UserName)
	input.UserType = strings.TrimSpace(input.UserType)
	input.Category = strings.TrimSpace(input.Category)

	var existingSession models.ChatSession
	findErr := config.DB.Where(
		"user_id = ? AND category = ? AND status IN ?",
		input.UserID, input.Category, []string{"pending", "active"},
	).First(&existingSession).Error

	if findErr == nil {
		log.Info().Str("session_id", existingSession.SessionID).Str("user_id", input.UserID).Str("category", input.Category).Msg("Returning existing session")
		return c.Status(http.StatusOK).JSON(existingSession)
	}

	sessionID := generateSessionID()
	now := time.Now()

	session := models.ChatSession{
		ID:        uuid.New().String(),
		SessionID: sessionID,
		UserID:    input.UserID,
		UserEmail: input.UserEmail,
		UserName:  input.UserName,
		UserType:  input.UserType,
		Category:  input.Category,
		Status:    "pending",
		CreatedAt: now,
		UpdatedAt: now,
	}

	err := config.DB.Create(&session).Error
	if err != nil {
		log.Error().Err(err).Str("user_id", input.UserID).Str("user_type", input.UserType).Str("category", input.Category).Msg("Failed to create session")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to create session"})
	}

	ticketMsg := models.ChatMessage{
		ID:        uuid.New().String(),
		SessionID: sessionID,
		UserID:    input.UserID,
		UserEmail: input.UserEmail,
		UserType:  input.UserType,
		Category:  input.Category,
		Message:   fmt.Sprintf("New ticket raised by %s (%s) for %s support", input.UserName, input.UserEmail, input.Category),
		Sender:    "system",
		IsRead:    true,
		CreatedAt: now,
	}
	config.DB.Create(&ticketMsg)

	log.Info().Str("session_id", sessionID).Str("user_id", input.UserID).Str("user_type", input.UserType).Str("category", input.Category).Msg("Chat ticket raised")

	return c.Status(http.StatusCreated).JSON(session)
}

func endSession(c *fiber.Ctx) error {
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
		log.Error().Err(err).Str("session_id", sessionID).Msg("Failed to end session")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to end session"})
	}

	systemMsg := models.ChatMessage{
		ID:        uuid.New().String(),
		SessionID: sessionID,
		UserID:    session.UserID,
		UserEmail: session.UserEmail,
		UserType:  session.UserType,
		Category:  session.Category,
		Message:   "This chat has been ended by the administrator. You can view this conversation in history. Please raise a new ticket if you need further assistance.",
		Sender:    "system",
		IsRead:    true,
		CreatedAt: now,
	}
	config.DB.Create(&systemMsg)

	log.Info().Str("session_id", sessionID).Msg("Session closed by admin")

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Session closed successfully",
	})
}

func acceptSession(c *fiber.Ctx) error {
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
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session is not pending approval"})
	}

	now := time.Now()

	err = config.DB.Model(&models.ChatSession{}).Where("session_id = ?", sessionID).Updates(map[string]interface{}{
		"status":     "active",
		"updated_at": now,
	}).Error

	if err != nil {
		log.Error().Err(err).Str("session_id", sessionID).Msg("Failed to accept session")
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

	log.Info().Str("session_id", sessionID).Msg("Session accepted by admin")

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Session accepted successfully",
	})
}

func markAsRead(c *fiber.Ctx) error {
	sessionID := c.Params("sessionId")
	if sessionID == "" {
		return c.Status(http.StatusBadRequest).JSON(fiber.Map{"error": "Session ID required"})
	}

	err := config.DB.Model(&models.ChatMessage{}).Where(
		"session_id = ? AND sender = ? AND is_read = ?",
		sessionID, "user", false,
	).Updates(map[string]interface{}{"is_read": true}).Error

	if err != nil {
		log.Error().Err(err).Msg("Failed to mark as read")
		return c.Status(http.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to mark as read"})
	}

	return c.JSON(fiber.Map{"success": true})
}
