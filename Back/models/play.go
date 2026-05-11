package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Court struct {
	ID       primitive.ObjectID `bson:"_id,omitempty" json:"id"`
	Name     string             `bson:"name" json:"name"`
	Type     string             `bson:"type" json:"type"`
	Price    float64            `bson:"price" json:"price"`
	ImageURL string             `bson:"image_url" json:"image_url"`
}

type PlayGuide struct {
	Facilities                []string `bson:"facilities" json:"facilities"`
	IsPetFriendly             bool     `bson:"is_pet_friendly" json:"is_pet_friendly"`
	OutsideFoodAllowed        bool     `bson:"outside_food_allowed" json:"outside_food_allowed"`
	VenueLocationType         string   `bson:"venue_location_type" json:"venue_location_type"`
	SurfaceType               string   `bson:"surface_type" json:"surface_type"`
	CancellationsAllowed      bool     `bson:"cancellations_allowed" json:"cancellations_allowed"`
	ChangingRoomsAvailable    bool     `bson:"changing_rooms_available" json:"changing_rooms_available"`
	EquipmentRentalsAvailable bool     `bson:"equipment_rentals_available" json:"equipment_rentals_available"`
	MaxDuration               string   `bson:"max_duration" json:"max_duration"`
}

type PricingPlan struct {
	StartTime         string  `bson:"start_time" json:"start_time"`
	EndTime           string  `bson:"end_time" json:"end_time"`
	MinDuration       string  `bson:"min_duration" json:"min_duration"`
	Price             float64 `bson:"price" json:"price"`
	WeekendPrice      float64 `bson:"weekend_price" json:"weekend_price"`
	UseWeekendPricing bool    `bson:"use_weekend_pricing" json:"use_weekend_pricing"`
}

type CustomAvailability struct {
	Day           string  `bson:"day" json:"day"`
	Date          string  `bson:"date" json:"date"`
	OpeningTime   string  `bson:"opening_time" json:"opening_time"`
	ClosingTime   string  `bson:"closing_time" json:"closing_time"`
	Price         float64 `bson:"price" json:"price"`
	OpeningPeriod string  `bson:"opening_period" json:"opening_period"`
	ClosingPeriod string  `bson:"closing_period" json:"closing_period"`
	MinDuration   string  `bson:"min_duration" json:"min_duration"`
}

type Play struct {
	ID                   primitive.ObjectID   `bson:"_id,omitempty" json:"id"`
	OrganizerID          primitive.ObjectID   `bson:"organizer_id" json:"organizer_id"`
	Name                 string               `bson:"name" json:"name" validate:"required"`
	Description          string               `bson:"description" json:"description" validate:"required"`
	Category             string               `bson:"category" json:"category" validate:"required"`
	SubCategory          string               `bson:"sub_category" json:"sub_category"`
	Date                 time.Time            `bson:"date" json:"date" validate:"required"`
	Time                 string               `bson:"time" json:"time" validate:"required"`
	Duration             string               `bson:"duration" json:"duration"`
	Courts               []Court              `bson:"courts" json:"courts" validate:"required,min=1"`
	City                 string               `bson:"city" json:"city" validate:"required"`
	VenueName            string               `bson:"venue_name" json:"venue_name" validate:"required"`
	VenueAddress         string               `bson:"venue_address" json:"venue_address" validate:"required"`
	GoogleMapLink        string               `bson:"google_map_link" json:"google_map_link"`
	InstagramLink        string               `bson:"instagram_link" json:"instagram_link"`
	PortraitImageURL     string               `bson:"portrait_image_url" json:"portrait_image_url"`
	LandscapeImageURL    string               `bson:"landscape_image_url" json:"landscape_image_url"`
	SecondaryBannerURL   string               `bson:"secondary_banner_url" json:"secondary_banner_url"`
	CardVideoURL         string               `bson:"card_video_url" json:"card_video_url"`
	GalleryURLs          []string             `bson:"gallery_urls" json:"gallery_urls"`
	Guide                PlayGuide            `bson:"guide" json:"guide"`
	PricingFormat        string               `bson:"pricing_format" json:"pricing_format"`
	MinDuration          string               `bson:"min_duration" json:"min_duration"`
	PricePerSlot         float64              `bson:"price_per_slot" json:"price_per_slot"`
	WeekendPrice         float64              `bson:"weekend_price" json:"weekend_price"`
	UseWeekendPricing    bool                 `bson:"use_weekend_pricing" json:"use_weekend_pricing"`
	PricingPlans         []PricingPlan        `bson:"pricing_plans" json:"pricing_plans"`
	CustomAvailabilities []CustomAvailability `bson:"custom_availabilities" json:"custom_availabilities"`
	EventInstructions    string               `bson:"event_instructions" json:"event_instructions"`
	YoutubeVideoURL      string               `bson:"youtube_video_url" json:"youtube_video_url"`
	ProhibitedItems      []string             `bson:"prohibited_items" json:"prohibited_items"`
	FAQs                 []FAQ                `bson:"faqs" json:"faqs"`
	ArtistName           string               `bson:"artist_name" json:"artist_name"`
	ArtistImageURL       string               `bson:"artist_image_url" json:"artist_image_url"`
	TicketsNeededFor     string               `bson:"tickets_needed_for" json:"tickets_needed_for"`
	PriceStartsFrom      float64              `bson:"price_starts_from" json:"price_starts_from"`
	Terms                string               `bson:"terms" json:"terms"`
	Payment              PaymentDetails       `bson:"payment" json:"payment"`
	PointsOfContact      []ContactPerson      `bson:"points_of_contact" json:"points_of_contact"`
	SalesNotifications   []SalesContact       `bson:"sales_notifications" json:"sales_notifications"`
	Status               string               `bson:"status" json:"status"`
	CreatedAt            time.Time            `bson:"createdAt" json:"createdAt"`
	UpdatedAt            time.Time            `bson:"updatedAt" json:"updatedAt"`
}
