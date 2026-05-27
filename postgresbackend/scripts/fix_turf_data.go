// +build ignore

package main

import (
	"errors"
	"fmt"
	"log"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"github.com/joho/godotenv"
	"gorm.io/gorm"
)

func main() {
	godotenv.Load("../.env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal(err)
	}

	courts := []models.Court{
		{
			ID:       uuid.New().String(),
			Name:     "Primary Court",
			Type:     "Indoor Synthetic",
			Price:    600,
			ImageURL: "https://res.cloudinary.com/dk4oxsddy/image/upload/v1774884935/ticpin/media/ch20ncpc27zomfibaz2c.jpg",
		},
	}

	var play models.Play
	err := config.DB.Where("name = ?", "TurfX Arena Chennai").First(&play).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			fmt.Println("No venue found named 'TurfX Arena Chennai'.")
			return
		}
		log.Fatal(err)
	}

	play.Courts = courts
	err = config.DB.Save(&play).Error
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println("Successfully added sample court to TurfX Arena Chennai.")
}
