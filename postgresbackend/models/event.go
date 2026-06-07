package models

import (
	"time"
)

type FAQ struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

type ContactPerson struct {
	Name   string `json:"name"`
	Email  string `json:"email"`
	Mobile string `json:"mobile"`
}

type SalesContact struct {
	Email  string `json:"email"`
	Mobile string `json:"mobile"`
}

type EventGuide struct {
	Languages              []string `json:"languages"`
	MinAge                 int      `json:"min_age"`
	TicketRequiredAboveAge int      `json:"ticket_required_above_age"`
	VenueType              string   `json:"venue_type"`
	AudienceType           string   `json:"audience_type"`
	IsKidFriendly          bool     `json:"is_kid_friendly"`
	IsPetFriendly          bool     `json:"is_pet_friendly"`
	Facilities             []string `json:"facilities"`
	GatesOpenBefore        bool     `json:"gates_open_before"`
	GatesOpenBeforeValue   int      `json:"gates_open_before_value"`
	GatesOpenBeforeUnit    string   `json:"gates_open_before_unit"`
}

type Artist struct {
	Name        string `json:"name"`
	ImageURL    string `json:"image_url"`
	Description string `json:"description"`
}

type TicketCategory struct {
	Name     string  `json:"name"`
	Price    float64 `json:"price"`
	Capacity int     `json:"capacity"`
	ImageURL string  `json:"image_url"`
	HasImage bool    `json:"has_image"`
}

type PaymentDetails struct {
	OrganizerName string `json:"organizer_name"`
	GSTIN         string `json:"gstin"`
	AccountNumber string `json:"account_number"`
	IFSC          string `json:"ifsc"`
	AccountType   string `json:"account_type"`
}

type Event struct {
	ID                 string           `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID        string           `gorm:"index;type:varchar(36)" json:"organizer_id"`
	Name               string           `gorm:"type:varchar(255)" json:"name" validate:"required"`
	Description        string           `gorm:"type:text" json:"description" validate:"required"`
	Category           string           `gorm:"type:varchar(100)" json:"category" validate:"required"`
	SubCategory        string           `gorm:"type:varchar(100)" json:"sub_category"`
	Date               time.Time        `json:"date" validate:"required"`
	Time               string           `gorm:"type:varchar(50)" json:"time" validate:"required"`
	Duration           string           `gorm:"type:varchar(50)" json:"duration"`
	City               string           `gorm:"type:varchar(100)" json:"city" validate:"required"`
	VenueName          string           `gorm:"type:varchar(255)" json:"venue_name" validate:"required"`
	VenueAddress       string           `gorm:"type:text" json:"venue_address"`
	GoogleMapLink      string           `gorm:"type:text" json:"google_map_link"`
	InstagramLink      string           `gorm:"type:text" json:"instagram_link"`
	PortraitImageURL   string           `gorm:"type:text" json:"portrait_image_url"`
	LandscapeImageURL  string           `gorm:"type:text" json:"landscape_image_url"`
	CardVideoURL       string           `gorm:"type:text" json:"card_video_url"`
	GalleryURLs        []string         `gorm:"serializer:json;type:jsonb" json:"gallery_urls"`
	Guide              EventGuide       `gorm:"serializer:json;type:jsonb" json:"guide"`
	EventInstructions  string           `gorm:"type:text" json:"event_instructions"`
	YoutubeVideoURL    string           `gorm:"type:text" json:"youtube_video_url"`
	ProhibitedItems    []string         `gorm:"serializer:json;type:jsonb" json:"prohibited_items"`
	FAQs               []FAQ            `gorm:"serializer:json;type:jsonb" json:"faqs"`
	ArtistName         string           `gorm:"type:varchar(255)" json:"artist_name"`
	ArtistImageURL     string           `gorm:"type:text" json:"artist_image_url"`
	Artists            []Artist         `gorm:"serializer:json;type:jsonb" json:"artists"`
	TicketCategories   []TicketCategory `gorm:"serializer:json;type:jsonb" json:"ticket_categories"`
	TicketsNeededFor   string           `gorm:"type:varchar(100)" json:"tickets_needed_for"`
	PriceStartsFrom    float64          `json:"price_starts_from"`
	Terms              string           `gorm:"type:text" json:"terms"`
	Payment            PaymentDetails   `gorm:"serializer:json;type:jsonb" json:"payment"`
	PointsOfContact    []ContactPerson  `gorm:"serializer:json;type:jsonb" json:"points_of_contact"`
	SalesNotifications []SalesContact   `gorm:"serializer:json;type:jsonb" json:"sales_notifications"`
	Status             string           `gorm:"type:varchar(50)" json:"status"`
	TicketOpenDate     *time.Time       `gorm:"type:timestamp" json:"ticket_open_date"`
	TicketCloseDate    *time.Time       `gorm:"type:timestamp" json:"ticket_close_date"`
	EventEndDate       *time.Time       `gorm:"type:timestamp" json:"event_end_date"`
	Timezone           string           `gorm:"type:varchar(50);default:'Asia/Kolkata'" json:"timezone"`
	TotalTicketsAvailable int           `gorm:"type:integer;default:0" json:"total_tickets_available"`
	IsSalesPaused      bool             `gorm:"type:boolean;default:false" json:"is_sales_paused"`
	IsCanceled         bool             `gorm:"type:boolean;default:false" json:"is_canceled"`
	IsLayoutBased      bool             `gorm:"type:boolean;default:false" json:"is_layout_based"`
	LayoutJSON         string           `gorm:"type:text" json:"layout_json"`
	CreatedAt          time.Time        `json:"createdAt"`
	UpdatedAt          time.Time        `json:"updatedAt"`
}
