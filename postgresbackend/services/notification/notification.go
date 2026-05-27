package notificationsvc

import (
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/worker"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

func Send(n *models.Notification) error {
	n.ID = uuid.New().String()
	n.CreatedAt = time.Now()

	err := config.DB.Create(n).Error
	if err != nil {
		return err
	}

	worker.Submit(func() {
		emails := make(map[string]bool)

		if n.TargetType == "all_users" || n.TargetType == "both" {
			var profiles []models.Profile
			config.DB.Select("email").Find(&profiles)
			for _, p := range profiles {
				if p.Email != "" {
					emails[p.Email] = true
				}
			}
		}

		if n.TargetType == "all_organizers" || n.TargetType == "both" {
			var orgs []models.Organizer
			config.DB.Select("email").Find(&orgs)
			for _, o := range orgs {
				if o.Email != "" {
					emails[o.Email] = true
				}
			}
		}

		if n.TargetType == "selected_users" {
			if len(n.RecipientIDs) > 0 {
				var profiles []models.Profile
				config.DB.Select("email").Where("user_id IN ?", n.RecipientIDs).Find(&profiles)
				for _, p := range profiles {
					if p.Email != "" {
						emails[p.Email] = true
					}
				}
			}
		}

		if n.TargetType == "selected_organizers" {
			if len(n.RecipientIDs) > 0 {
				var orgs []models.Organizer
				config.DB.Select("email").Where("id IN ?", n.RecipientIDs).Find(&orgs)
				for _, o := range orgs {
					if o.Email != "" {
						emails[o.Email] = true
					}
				}
			}
		}

		log.Info().Int("count", len(emails)).Msg("Starting broadcast to unique valid target emails")

		for email := range emails {
			if !strings.Contains(email, "@") || !strings.Contains(email, ".") {
				continue
			}
			err := config.SendNotificationEmail(email, n.Title, n.Description, n.ImageURL)
			if err != nil {
				log.Error().Err(err).Str("email", email).Msg("Failed to send notification email")
			} else {
				log.Info().Str("email", email).Msg("Notification email sent")
			}
		}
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
		recipientDetails := []map[string]interface{}{}

		if list[i].TargetType == "all_users" || list[i].TargetType == "both" {
			var users []models.User
			config.DB.Select("id, phone, name").Find(&users)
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
			config.DB.Select("id, email, name").Find(&orgs)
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
