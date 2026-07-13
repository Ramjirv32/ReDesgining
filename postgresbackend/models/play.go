package models

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
)

type Court struct {
	ID        string         `gorm:"primaryKey;type:varchar(36)" json:"id"`
	PlayID    string         `gorm:"type:varchar(36);index;not null" json:"play_id"`
	Name      string         `gorm:"type:varchar(255);not null" json:"name"`
	Type      string         `gorm:"type:varchar(100)" json:"type"`
	Price     float64        `gorm:"type:numeric(10,2);not null" json:"price"`
	ImageURL  string         `gorm:"type:text" json:"image_url"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type PlayGuide struct {
	ID                        uint           `gorm:"primaryKey" json:"-"`
	PlayID                    string         `gorm:"type:varchar(36);uniqueIndex;not null" json:"-"`
	Facilities                []string       `gorm:"serializer:json;type:jsonb" json:"facilities"`
	IsPetFriendly             bool           `json:"is_pet_friendly"`
	OutsideFoodAllowed        bool           `json:"outside_food_allowed"`
	VenueLocationType         string         `gorm:"type:varchar(100)" json:"venue_location_type"`
	SurfaceType               string         `gorm:"type:varchar(100)" json:"surface_type"`
	CancellationsAllowed      bool           `json:"cancellations_allowed"`
	ChangingRoomsAvailable    bool           `json:"changing_rooms_available"`
	EquipmentRentalsAvailable bool           `json:"equipment_rentals_available"`
	MaxDuration               string         `gorm:"type:varchar(50)" json:"max_duration"`
	DeletedAt                 gorm.DeletedAt `gorm:"index" json:"-"`
}

type PlayPricingPlan struct {
	ID                uint           `gorm:"primaryKey" json:"-"`
	PlayID            string         `gorm:"type:varchar(36);index;not null" json:"-"`
	StartTime         string         `gorm:"type:time;not null" json:"start_time"`
	EndTime           string         `gorm:"type:time;not null" json:"end_time"`
	MinDuration       string         `gorm:"type:varchar(50)" json:"min_duration"`
	Price             float64        `gorm:"type:numeric(10,2);not null" json:"price"`
	WeekendPrice      float64        `gorm:"type:numeric(10,2);not null" json:"weekend_price"`
	UseWeekendPricing bool           `json:"use_weekend_pricing"`
	DeletedAt         gorm.DeletedAt `gorm:"index" json:"-"`
}

type PlayCustomAvailability struct {
	ID            uint           `gorm:"primaryKey" json:"-"`
	PlayID        string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Day           string         `gorm:"type:varchar(50)" json:"day"`
	Date          string         `gorm:"type:varchar(50)" json:"date"`
	OpeningTime   string         `gorm:"type:time;not null" json:"opening_time"`
	ClosingTime   string         `gorm:"type:time;not null" json:"closing_time"`
	Price         float64        `gorm:"type:numeric(10,2);not null" json:"price"`
	OpeningPeriod string         `gorm:"type:varchar(50)" json:"opening_period"`
	ClosingPeriod string         `gorm:"type:varchar(50)" json:"closing_period"`
	MinDuration   string         `gorm:"type:varchar(50)" json:"min_duration"`
	DeletedAt     gorm.DeletedAt `gorm:"index" json:"-"`
}

type PlayFAQ struct {
	ID        uint           `gorm:"primaryKey" json:"-"`
	PlayID    string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Question  string         `gorm:"type:text" json:"question"`
	Answer    string         `gorm:"type:text" json:"answer"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type PlayPaymentDetails struct {
	ID            uint           `gorm:"primaryKey" json:"-"`
	PlayID        string         `gorm:"type:varchar(36);uniqueIndex;not null" json:"-"`
	OrganizerName string         `gorm:"type:varchar(255)" json:"organizer_name"`
	GSTIN         string         `gorm:"type:varchar(100)" json:"gstin"`
	AccountNumber string         `gorm:"type:varchar(100)" json:"account_number"`
	IFSC          string         `gorm:"type:varchar(100)" json:"ifsc"`
	AccountType   string         `gorm:"type:varchar(100)" json:"account_type"`
	DeletedAt     gorm.DeletedAt `gorm:"index" json:"-"`
}

type PlayContactPerson struct {
	ID        uint           `gorm:"primaryKey" json:"-"`
	PlayID    string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Name      string         `gorm:"type:varchar(255)" json:"name"`
	Email     string         `gorm:"type:varchar(255)" json:"email"`
	Mobile    string         `gorm:"type:varchar(50)" json:"mobile"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type PlaySalesContact struct {
	ID        uint           `gorm:"primaryKey" json:"-"`
	PlayID    string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Email     string         `gorm:"type:varchar(255)" json:"email"`
	Mobile    string         `gorm:"type:varchar(50)" json:"mobile"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type Play struct {
	ID                   string                   `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID          string                   `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	Name                 string                   `gorm:"type:varchar(255)" json:"name" validate:"required"`
	Description          string                   `gorm:"type:text" json:"description" validate:"required"`
	Category             string                   `gorm:"type:varchar(100)" json:"category" validate:"required"`
	SubCategory          string                   `gorm:"type:varchar(100)" json:"sub_category"`
	Date                 time.Time                `json:"date" validate:"required"`
	Time                 string                   `gorm:"type:varchar(50)" json:"time" validate:"required"`
	Duration             string                   `gorm:"type:varchar(50)" json:"duration"`
	Courts               []Court                  `gorm:"foreignKey:PlayID" json:"courts" validate:"required,min=1"`
	City                 string                   `gorm:"type:varchar(100)" json:"city" validate:"required"`
	VenueName            string                   `gorm:"type:varchar(255)" json:"venue_name" validate:"required"`
	VenueAddress         string                   `gorm:"type:text" json:"venue_address" validate:"required"`
	GoogleMapLink        string                   `gorm:"type:text" json:"google_map_link"`
	InstagramLink        string                   `gorm:"type:text" json:"instagram_link"`
	PortraitImageURL     string                   `gorm:"type:text" json:"portrait_image_url"`
	LandscapeImageURL    string                   `gorm:"type:text" json:"landscape_image_url"`
	SecondaryBannerURL   string                   `gorm:"type:text" json:"secondary_banner_url"`
	CardVideoURL         string                   `gorm:"type:text" json:"card_video_url"`
	GalleryURLs          []string                 `gorm:"serializer:json;type:jsonb" json:"gallery_urls"`
	Guide                PlayGuide                `gorm:"foreignKey:PlayID" json:"guide"`
	PricingFormat        string                   `gorm:"type:varchar(50)" json:"pricing_format"`
	MinDuration          string                   `gorm:"type:varchar(50)" json:"min_duration"`
	PricePerSlot         float64                  `gorm:"type:numeric(10,2);not null" json:"price_per_slot"`
	WeekendPrice         float64                  `gorm:"type:numeric(10,2);not null" json:"weekend_price"`
	UseWeekendPricing    bool                     `json:"use_weekend_pricing"`
	PricingPlans         []PlayPricingPlan        `gorm:"foreignKey:PlayID" json:"pricing_plans"`
	CustomAvailabilities []PlayCustomAvailability `gorm:"foreignKey:PlayID" json:"custom_availabilities"`
	EventInstructions    string                   `gorm:"type:text" json:"event_instructions"`
	YoutubeVideoURL      string                   `gorm:"type:text" json:"youtube_video_url"`
	ProhibitedItems      []string                 `gorm:"serializer:json;type:jsonb" json:"prohibited_items"`
	FAQs                 []PlayFAQ                `gorm:"foreignKey:PlayID" json:"faqs"`
	ArtistName           string                   `gorm:"type:varchar(255)" json:"artist_name"`
	ArtistImageURL       string                   `gorm:"type:text" json:"artist_image_url"`
	TicketsNeededFor     string                   `gorm:"type:varchar(100)" json:"tickets_needed_for"`
	PriceStartsFrom      float64                  `gorm:"type:numeric(10,2);not null" json:"price_starts_from"`
	Terms                string                   `gorm:"type:text" json:"terms"`
	Payment              PlayPaymentDetails       `gorm:"foreignKey:PlayID" json:"payment"`
	PointsOfContact      []PlayContactPerson      `gorm:"foreignKey:PlayID" json:"points_of_contact"`
	SalesNotifications   []PlaySalesContact       `gorm:"foreignKey:PlayID" json:"sales_notifications"`
	Status               string                   `gorm:"type:varchar(50)" json:"status"`
	CreatedAt            time.Time                `json:"createdAt"`
	UpdatedAt            time.Time                `json:"updatedAt"`
	DeletedAt            gorm.DeletedAt           `gorm:"index" json:"-"`
}

func (p *Play) UnmarshalJSON(data []byte) error {
	type Alias Play
	aux := &struct {
		Date interface{} `json:"date"`
		*Alias
	}{
		Alias: (*Alias)(p),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}

	if aux.Date != nil {
		s, ok := aux.Date.(string)
		if ok {
			s = strings.TrimSpace(s)
			if s != "" && s != "null" {
				layouts := []string{
					time.RFC3339,
					"2006-01-02T15:04:05Z07:00",
					"2006-01-02T15:04:05",
					"2006-01-02",
					"2006-01-02 15:04:05",
				}
				var parsedTime time.Time
				var parseErr error
				for _, layout := range layouts {
					if t, err := time.Parse(layout, s); err == nil {
						parsedTime = t
						parseErr = nil
						break
					} else {
						parseErr = err
					}
				}
				if parseErr != nil {
					return fmt.Errorf("cannot parse time %q: %v", s, parseErr)
				}
				p.Date = parsedTime
			}
		}
	}
	return nil
}
