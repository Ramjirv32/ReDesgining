package models

import (
	"time"
)

type DiningOffer struct {
	Discount string `json:"discount"`
	Code     string `json:"code"`
}

type Dining struct {
	ID                 string             `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID        string             `gorm:"index;type:varchar(36)" json:"organizer_id"`
	Name               string             `gorm:"type:varchar(255)" json:"name"`
	Description        string             `gorm:"type:text" json:"description"`
	Category           string             `gorm:"type:varchar(100)" json:"category"`
	SubCategory        string             `gorm:"type:varchar(100)" json:"sub_category"`
	Date               time.Time          `json:"date"`
	Time               string             `gorm:"type:varchar(50)" json:"time"`
	Duration           string             `gorm:"type:varchar(50)" json:"duration"`
	City               string             `gorm:"type:varchar(100)" json:"city"`
	VenueName          string             `gorm:"type:varchar(255)" json:"venue_name"`
	VenueAddress       string             `gorm:"type:text" json:"venue_address"`
	InstagramLink      string             `gorm:"type:text" json:"instagram_link"`
	GoogleMapLink      string             `gorm:"type:text" json:"google_map_link"`
	GoogleBusinessLink string             `gorm:"type:text" json:"google_business_link"`
	PortraitImageURL   string             `gorm:"type:text" json:"portrait_image_url"`
	LandscapeImageURL  string             `gorm:"type:text" json:"landscape_image_url"`
	CardVideoURL       string             `gorm:"type:text" json:"card_video_url"`
	GalleryURLs        []string           `gorm:"serializer:json;type:jsonb" json:"gallery_urls"`
	MenuURLs           []string           `gorm:"serializer:json;type:jsonb" json:"menu_urls"`
	Guide              EventGuide         `gorm:"serializer:json;type:jsonb" json:"guide"`
	EventInstructions  string             `gorm:"type:text" json:"event_instructions"`
	YoutubeVideoURL    string             `gorm:"type:text" json:"youtube_video_url"`
	ProhibitedItems    []string           `gorm:"serializer:json;type:jsonb" json:"prohibited_items"`
	FAQs               []FAQ              `gorm:"serializer:json;type:jsonb" json:"faqs"`
	PriceStartsFrom    float64            `json:"price_starts_from"`
	Terms              string             `gorm:"type:text" json:"terms"`
	Payment            PaymentDetails     `gorm:"serializer:json;type:jsonb" json:"payment"`
	PointsOfContact    []ContactPerson    `gorm:"serializer:json;type:jsonb" json:"points_of_contact"`
	SalesNotifications []SalesContact     `gorm:"serializer:json;type:jsonb" json:"sales_notifications"`
	Status             string             `gorm:"type:varchar(50)" json:"status"`
	CreatedAt          time.Time          `json:"createdAt"`
	UpdatedAt          time.Time          `json:"updatedAt"`
}
