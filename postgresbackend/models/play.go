package models

import (
	"time"
)

type Court struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Type     string  `json:"type"`
	Price    float64 `json:"price"`
	ImageURL string  `json:"image_url"`
}

type PlayGuide struct {
	Facilities                []string `json:"facilities"`
	IsPetFriendly             bool     `json:"is_pet_friendly"`
	OutsideFoodAllowed        bool     `json:"outside_food_allowed"`
	VenueLocationType         string   `json:"venue_location_type"`
	SurfaceType               string   `json:"surface_type"`
	CancellationsAllowed      bool     `json:"cancellations_allowed"`
	ChangingRoomsAvailable    bool     `json:"changing_rooms_available"`
	EquipmentRentalsAvailable bool     `json:"equipment_rentals_available"`
	MaxDuration               string   `json:"max_duration"`
}

type PricingPlan struct {
	StartTime         string  `json:"start_time"`
	EndTime           string  `json:"end_time"`
	MinDuration       string  `json:"min_duration"`
	Price             float64 `json:"price"`
	WeekendPrice      float64 `json:"weekend_price"`
	UseWeekendPricing bool    `json:"use_weekend_pricing"`
}

type CustomAvailability struct {
	Day           string  `json:"day"`
	Date          string  `json:"date"`
	OpeningTime   string  `json:"opening_time"`
	ClosingTime   string  `json:"closing_time"`
	Price         float64 `json:"price"`
	OpeningPeriod string  `json:"opening_period"`
	ClosingPeriod string  `json:"closing_period"`
	MinDuration   string  `json:"min_duration"`
}

type Play struct {
	ID                   string               `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID          string               `gorm:"index;type:varchar(36)" json:"organizer_id"`
	Name                 string               `gorm:"type:varchar(255)" json:"name" validate:"required"`
	Description          string               `gorm:"type:text" json:"description" validate:"required"`
	Category             string               `gorm:"type:varchar(100)" json:"category" validate:"required"`
	SubCategory          string               `gorm:"type:varchar(100)" json:"sub_category"`
	Date                 time.Time            `json:"date" validate:"required"`
	Time                 string               `gorm:"type:varchar(50)" json:"time" validate:"required"`
	Duration             string               `gorm:"type:varchar(50)" json:"duration"`
	Courts               []Court              `gorm:"serializer:json;type:jsonb" json:"courts" validate:"required,min=1"`
	City                 string               `gorm:"type:varchar(100)" json:"city" validate:"required"`
	VenueName            string               `gorm:"type:varchar(255)" json:"venue_name" validate:"required"`
	VenueAddress         string               `gorm:"type:text" json:"venue_address" validate:"required"`
	GoogleMapLink        string               `gorm:"type:text" json:"google_map_link"`
	InstagramLink        string               `gorm:"type:text" json:"instagram_link"`
	PortraitImageURL     string               `gorm:"type:text" json:"portrait_image_url"`
	LandscapeImageURL    string               `gorm:"type:text" json:"landscape_image_url"`
	SecondaryBannerURL   string               `gorm:"type:text" json:"secondary_banner_url"`
	CardVideoURL         string               `gorm:"type:text" json:"card_video_url"`
	GalleryURLs          []string             `gorm:"serializer:json;type:jsonb" json:"gallery_urls"`
	Guide                PlayGuide            `gorm:"serializer:json;type:jsonb" json:"guide"`
	PricingFormat        string               `gorm:"type:varchar(50)" json:"pricing_format"`
	MinDuration          string               `gorm:"type:varchar(50)" json:"min_duration"`
	PricePerSlot         float64              `json:"price_per_slot"`
	WeekendPrice         float64              `json:"weekend_price"`
	UseWeekendPricing    bool                 `json:"use_weekend_pricing"`
	PricingPlans         []PricingPlan        `gorm:"serializer:json;type:jsonb" json:"pricing_plans"`
	CustomAvailabilities []CustomAvailability `gorm:"serializer:json;type:jsonb" json:"custom_availabilities"`
	EventInstructions    string               `gorm:"type:text" json:"event_instructions"`
	YoutubeVideoURL      string               `gorm:"type:text" json:"youtube_video_url"`
	ProhibitedItems      []string             `gorm:"serializer:json;type:jsonb" json:"prohibited_items"`
	FAQs                 []FAQ                `gorm:"serializer:json;type:jsonb" json:"faqs"`
	ArtistName           string               `gorm:"type:varchar(255)" json:"artist_name"`
	ArtistImageURL       string               `gorm:"type:text" json:"artist_image_url"`
	TicketsNeededFor     string               `gorm:"type:varchar(100)" json:"tickets_needed_for"`
	PriceStartsFrom      float64              `json:"price_starts_from"`
	Terms              string               `gorm:"type:text" json:"terms"`
	Payment              PaymentDetails       `gorm:"serializer:json;type:jsonb" json:"payment"`
	PointsOfContact      []ContactPerson      `gorm:"serializer:json;type:jsonb" json:"points_of_contact"`
	SalesNotifications   []SalesContact       `gorm:"serializer:json;type:jsonb" json:"sales_notifications"`
	Status               string               `gorm:"type:varchar(50)" json:"status"`
	CreatedAt          time.Time            `json:"createdAt"`
	UpdatedAt          time.Time            `json:"updatedAt"`
}
