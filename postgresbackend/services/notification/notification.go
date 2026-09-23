package notificationsvc

import (
	"strings"
	"sync"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/whatsapp"
	"ticpin-backend/worker"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

func Send(n *models.Notification, audienceReq AudienceRequest) error {
	recipients, err := ResolveAudience(audienceReq)
	if err != nil {
		return err
	}

	n.ID = uuid.New().String()
	n.CreatedAt = time.Now()
	if len(n.RecipientDetails) == 0 {
		n.RecipientDetails = []map[string]interface{}{audienceSummary(audienceReq, len(recipients))}
	}

	if err := config.DB.Create(n).Error; err != nil {
		return err
	}

	worker.Submit(func() {
		emails := make(map[string]bool)
		phones := make(map[string]bool)
		userIds := make(map[string]bool)
		for _, recipient := range recipients {
			if recipient.Email != "" {
				emails[recipient.Email] = true
			}
			if recipient.Phone != "" {
				phones[recipient.Phone] = true
			}
			if recipient.Type == "user" && recipient.ID != "" {
				userIds[recipient.ID] = true
			}
		}

		// Bulk insert UserNotification records for read state tracking
		if len(userIds) > 0 {
			userNotifications := make([]models.UserNotification, 0, len(userIds))
			for uID := range userIds {
				userNotifications = append(userNotifications, models.UserNotification{
					UserID:         uID,
					NotificationID: n.ID,
					IsRead:         false,
				})
			}
			const batchSize = 1000
			for i := 0; i < len(userNotifications); i += batchSize {
				end := i + batchSize
				if end > len(userNotifications) {
					end = len(userNotifications)
				}
				if err := config.DB.Create(userNotifications[i:end]).Error; err != nil {
					log.Error().Err(err).Msg("Failed to bulk create UserNotifications")
				}
			}
		}

		log.Info().Int("count", len(emails)).Msg("Starting parallel broadcast to unique valid target emails")

		// Parallel email broadcast (concurrency limit: 20)
		emailSem := make(chan struct{}, 20)
		var emailWg sync.WaitGroup

		for email := range emails {
			if !strings.Contains(email, "@") || !strings.Contains(email, ".") {
				continue
			}
			emailWg.Add(1)
			emailSem <- struct{}{}
			go func(targetEmail string) {
				defer func() {
					<-emailSem
					emailWg.Done()
				}()
				err := config.SendNotificationEmail(targetEmail, n.Title, n.Description, n.ImageURL)
				if err != nil {
					log.Error().Err(err).Str("email", targetEmail).Msg("Failed to send notification email")
				} else {
					log.Info().Str("email", targetEmail).Msg("Notification email sent")
				}
			}(email)
		}
		emailWg.Wait()
		log.Info().Int("count", len(emails)).Msg("Admin push notification email broadcast complete")

		// Parallel WhatsApp broadcast (AiSensy template "Event_remainder", concurrency limit: 5)
		log.Info().Int("count", len(phones)).Msg("Starting parallel WhatsApp broadcast to unique valid phone numbers")
		phoneSem := make(chan struct{}, 5)
		var phoneWg sync.WaitGroup
		for phone := range phones {
			phoneWg.Add(1)
			phoneSem <- struct{}{}
			go func(targetPhone string) {
				defer func() {
					<-phoneSem
					phoneWg.Done()
				}()
				if err := whatsapp.SendNotificationWhatsApp(targetPhone, n.Title, n.Description, n.ImageURL); err != nil {
					log.Error().Err(err).Str("phone", targetPhone).Msg("Failed to send WhatsApp notification")
				} else {
					log.Info().Str("phone", targetPhone).Msg("WhatsApp notification sent")
				}
			}(phone)
		}
		phoneWg.Wait()
		log.Info().Int("count", len(phones)).Msg("Admin push notification WhatsApp broadcast complete")
	})

	return nil
}

func GetAll() ([]models.Notification, error) {
	var list []models.Notification
	err := config.DB.Order("created_at DESC").Find(&list).Error
	if err != nil {
		return nil, err
	}

	for i := range list {
		if len(list[i].RecipientDetails) > 0 {
			continue
		}

		recipientDetails := []map[string]interface{}{}

		if list[i].TargetType == "all_users" || list[i].TargetType == "both" {
			var users []models.User
			config.DB.Select("id, phone, name").Limit(50).Find(&users)
			for _, u := range users {
				if u.Phone != "" {
					recipientDetails = append(recipientDetails, map[string]interface{}{
						"id":    u.ID,
						"phone": u.Phone,
						"name":  u.Name,
						"type":  "user",
					})
				}
			}
		}

		if list[i].TargetType == "all_organizers" || list[i].TargetType == "both" {
			var orgs []models.Organizer
			config.DB.Select("id, email, name").Limit(50).Find(&orgs)
			for _, o := range orgs {
				if o.Email != "" {
					recipientDetails = append(recipientDetails, map[string]interface{}{
						"id":    o.ID,
						"email": o.Email,
						"name":  o.Name,
						"type":  "organizer",
					})
				}
			}
		}

		if list[i].TargetType == "selected_users" {
			if len(list[i].RecipientIDs) > 0 {
				var users []models.User
				config.DB.Select("id, phone, name").Where("id IN ?", list[i].RecipientIDs).Find(&users)
				for _, u := range users {
					if u.Phone != "" {
						recipientDetails = append(recipientDetails, map[string]interface{}{
							"id":    u.ID,
							"phone": u.Phone,
							"name":  u.Name,
							"type":  "user",
						})
					}
				}
			}
		}

		if list[i].TargetType == "selected_organizers" {
			if len(list[i].RecipientIDs) > 0 {
				var orgs []models.Organizer
				config.DB.Select("id, email, name").Where("id IN ?", list[i].RecipientIDs).Find(&orgs)
				for _, o := range orgs {
					if o.Email != "" {
						recipientDetails = append(recipientDetails, map[string]interface{}{
							"id":    o.ID,
							"email": o.Email,
							"name":  o.Name,
							"type":  "organizer",
						})
					}
				}
			}
		}

		if len(recipientDetails) > 0 {
			list[i].RecipientDetails = recipientDetails
		}
	}

	return list, nil
}
