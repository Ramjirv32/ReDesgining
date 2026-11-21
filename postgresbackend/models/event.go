package models

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
)

type FAQ struct {
	ID       uint   `gorm:"primaryKey" json:"-"`
	EventID  string `gorm:"type:varchar(36);index;constraint:OnDelete:CASCADE" json:"-"`
	Question string `gorm:"type:text" json:"question"`
	Answer   string `gorm:"type:text" json:"answer"`
}

type ContactPerson struct {
	ID      uint   `gorm:"primaryKey" json:"-"`
	EventID string `gorm:"type:varchar(36);index;constraint:OnDelete:CASCADE" json:"-"`
	Name    string `gorm:"type:varchar(255)" json:"name"`
	Email   string `gorm:"type:varchar(255)" json:"email"`
	Mobile  string `gorm:"type:varchar(50)" json:"mobile"`
}

type SalesContact struct {
	ID      uint   `gorm:"primaryKey" json:"-"`
	EventID string `gorm:"type:varchar(36);index;constraint:OnDelete:CASCADE" json:"-"`
	Email   string `gorm:"type:varchar(255)" json:"email"`
	Mobile  string `gorm:"type:varchar(50)" json:"mobile"`
}

type EventGuide struct {
	ID                     uint     `gorm:"primaryKey" json:"-"`
	EventID                string   `gorm:"type:varchar(36);uniqueIndex;constraint:OnDelete:CASCADE" json:"-"`
	Languages              []string `gorm:"serializer:json;type:jsonb" json:"languages"`
	MinAge                 int      `json:"min_age"`
	TicketRequiredAboveAge int      `json:"ticket_required_above_age"`
	VenueType              string   `gorm:"type:varchar(100)" json:"venue_type"`
	AudienceType           string   `gorm:"type:varchar(100)" json:"audience_type"`
	IsKidFriendly          bool     `json:"is_kid_friendly"`
	IsPetFriendly          bool     `json:"is_pet_friendly"`
	Facilities             []string `gorm:"serializer:json;type:jsonb" json:"facilities"`
	GatesOpenBefore        bool     `json:"gates_open_before"`
	GatesOpenBeforeValue   int      `json:"gates_open_before_value"`
	GatesOpenBeforeUnit    string   `gorm:"type:varchar(50)" json:"gates_open_before_unit"`
}

type Artist struct {
	ID          uint   `gorm:"primaryKey" json:"-"`
	EventID     string `gorm:"type:varchar(36);index;constraint:OnDelete:CASCADE" json:"-"`
	Name        string `gorm:"type:varchar(255)" json:"name"`
	ImageURL    string `gorm:"type:text" json:"image_url"`
	Description string `gorm:"type:text" json:"description"`
	OrderNumber int    `gorm:"type:integer;default:0" json:"order_number"`
}

type TicketCategory struct {
	ID        uint           `gorm:"primaryKey" json:"-"`
	EventID   string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Name      string         `gorm:"type:varchar(255);not null" json:"name"`
	Price     float64        `gorm:"type:numeric(10,2);not null" json:"price"`
	Capacity  int            `gorm:"type:integer;not null;check:capacity >= 0" json:"capacity"`
	ImageURL  string         `gorm:"type:text" json:"image_url"`
	HasImage  bool           `json:"has_image"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type PaymentDetails struct {
	ID            uint   `gorm:"primaryKey" json:"-"`
	EventID       string `gorm:"type:varchar(36);uniqueIndex;constraint:OnDelete:CASCADE" json:"-"`
	OrganizerName string `gorm:"type:varchar(255)" json:"organizer_name"`
	GSTIN         string `gorm:"type:varchar(100)" json:"gstin"`
	AccountNumber string `gorm:"type:varchar(100)" json:"account_number"`
	IFSC          string `gorm:"type:varchar(100)" json:"ifsc"`
	AccountType   string `gorm:"type:varchar(100)" json:"account_type"`
}

type Event struct {
	ID                string           `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID       string           `gorm:"index;type:varchar(36)" json:"organizer_id"`
	Slug              string           `gorm:"type:varchar(255);uniqueIndex" json:"slug"`
	Name              string           `gorm:"type:varchar(255)" json:"name" validate:"required"`
	Description       string           `gorm:"type:text" json:"description" validate:"required"`
	Category          string           `gorm:"type:varchar(100)" json:"category" validate:"required"`
	SubCategory       string           `gorm:"type:varchar(100)" json:"sub_category"`
	Date              time.Time        `json:"date" validate:"required"`
	Time              string           `gorm:"type:varchar(50)" json:"time" validate:"required"`
	Duration          string           `gorm:"type:varchar(50)" json:"duration"`
	City              string           `gorm:"type:varchar(100)" json:"city" validate:"required"`
	VenueName         string           `gorm:"type:varchar(255)" json:"venue_name" validate:"required"`
	VenueAddress      string           `gorm:"type:text" json:"venue_address"`
	GoogleMapLink     string           `gorm:"type:text" json:"google_map_link"`
	InstagramLink     string           `gorm:"type:text" json:"instagram_link"`
	PortraitImageURL  string           `gorm:"type:text" json:"portrait_image_url"`
	LandscapeImageURL string           `gorm:"type:text" json:"landscape_image_url"`
	CardVideoURL      string           `gorm:"type:text" json:"card_video_url"`
	GalleryURLs       []string         `gorm:"serializer:json;type:jsonb" json:"gallery_urls"`
	Guide             EventGuide       `gorm:"foreignKey:EventID;constraint:OnDelete:CASCADE" json:"guide"`
	EventInstructions string           `gorm:"type:text" json:"event_instructions"`
	YoutubeVideoURL   string           `gorm:"type:text" json:"youtube_video_url"`
	ProhibitedItems   []string         `gorm:"serializer:json;type:jsonb" json:"prohibited_items"`
	FAQs              []FAQ            `gorm:"foreignKey:EventID;constraint:OnDelete:CASCADE" json:"faqs"`
	QRTemplateURL     string           `gorm:"type:text" json:"qr_template_url"`
	ArtistName        string           `gorm:"type:varchar(255)" json:"artist_name"`
	ArtistImageURL    string           `gorm:"type:text" json:"artist_image_url"`
	Artists           []Artist         `gorm:"foreignKey:EventID;constraint:OnDelete:CASCADE" json:"artists"`
	TicketCategories  []TicketCategory `gorm:"foreignKey:EventID;constraint:OnDelete:CASCADE" json:"ticket_categories"`
	TicketsNeededFor  string           `gorm:"type:varchar(100)" json:"tickets_needed_for"`
	PriceStartsFrom   float64          `json:"price_starts_from"`
	// SoldOut is derived (never persisted) so clients can tell a sold-out event
	// apart from a free one: both have price_starts_from == 0.
	SoldOut               bool            `gorm:"-" json:"is_sold_out"`
	Terms                 string          `gorm:"type:text" json:"terms"`
	Payment               PaymentDetails  `gorm:"foreignKey:EventID;constraint:OnDelete:CASCADE" json:"payment"`
	PointsOfContact       []ContactPerson `gorm:"foreignKey:EventID;constraint:OnDelete:CASCADE" json:"points_of_contact"`
	SalesNotifications    []SalesContact  `gorm:"foreignKey:EventID;constraint:OnDelete:CASCADE" json:"sales_notifications"`
	Status                string          `gorm:"type:varchar(50)" json:"status"`
	TicketOpenDate        *time.Time      `gorm:"type:timestamp" json:"ticket_open_date"`
	TicketCloseDate       *time.Time      `gorm:"type:timestamp" json:"ticket_close_date"`
	EventEndDate          *time.Time      `gorm:"type:timestamp" json:"event_end_date"`
	Timezone              string          `gorm:"type:varchar(50);default:'Asia/Kolkata'" json:"timezone"`
	TotalTicketsAvailable int             `gorm:"type:integer;default:0;check:total_tickets_available >= 0" json:"total_tickets_available"`
	IsSalesPaused         bool            `gorm:"type:boolean;default:false" json:"is_sales_paused"`
	IsCanceled            bool            `gorm:"type:boolean;default:false" json:"is_canceled"`
	IsLayoutBased         bool            `gorm:"type:boolean;default:false" json:"is_layout_based"`
	LayoutJSON            string          `gorm:"type:text" json:"layout_json"`
	ShortURL              string          `gorm:"-" json:"short_url,omitempty"`
	ShortCode             string          `gorm:"-" json:"short_code,omitempty"`
	CreatedAt             time.Time       `json:"createdAt"`
	UpdatedAt             time.Time       `json:"updatedAt"`
	DeletedAt             gorm.DeletedAt  `gorm:"index" json:"-"`
}

// PublicEventDTO is the response DTO for public event API calls
type PublicEventDTO struct {
	ID                    string           `json:"id"`
	OrganizerID           string           `json:"organizer_id"`
	Slug                  string           `json:"slug"`
	Name                  string           `json:"name"`
	Description           string           `json:"description"`
	Category              string           `json:"category"`
	SubCategory           string           `json:"sub_category"`
	Date                  time.Time        `json:"date"`
	Time                  string           `json:"time"`
	Duration              string           `json:"duration"`
	City                  string           `json:"city"`
	VenueName             string           `json:"venue_name"`
	VenueAddress          string           `json:"venue_address"`
	GoogleMapLink         string           `json:"google_map_link"`
	InstagramLink         string           `json:"instagram_link"`
	PortraitImageURL      string           `json:"portrait_image_url"`
	LandscapeImageURL     string           `json:"landscape_image_url"`
	CardVideoURL          string           `json:"card_video_url"`
	GalleryURLs           []string         `json:"gallery_urls"`
	Guide                 EventGuide       `json:"guide"`
	EventInstructions     string           `json:"event_instructions"`
	YoutubeVideoURL       string           `json:"youtube_video_url"`
	ProhibitedItems       []string         `json:"prohibited_items"`
	FAQs                  []FAQ            `json:"faqs"`
	QRTemplateURL         string           `json:"qr_template_url"`
	ArtistName            string           `json:"artist_name"`
	ArtistImageURL        string           `json:"artist_image_url"`
	Artists               []Artist         `json:"artists"`
	TicketCategories      []TicketCategory `json:"ticket_categories"`
	TicketsNeededFor      string           `json:"tickets_needed_for"`
	PriceStartsFrom       float64          `json:"price_starts_from"`
	Terms                 string           `json:"terms"`
	Payment               PaymentDetails   `json:"payment"`
	PointsOfContact       []ContactPerson  `json:"points_of_contact"`
	SalesNotifications    []SalesContact   `json:"sales_notifications"`
	Status                string           `json:"status"`
	TicketOpenDate        *time.Time       `json:"ticket_open_date"`
	TicketCloseDate       *time.Time       `json:"ticket_close_date"`
	EventEndDate          *time.Time       `json:"event_end_date"`
	Timezone              string           `json:"timezone"`
	TotalTicketsAvailable int              `json:"total_tickets_available"`
	IsSalesPaused         bool             `json:"is_sales_paused"`
	IsCanceled            bool             `json:"is_canceled"`
	IsLayoutBased         bool             `json:"is_layout_based"`
	LayoutJSON            string           `json:"layout_json"`
	ShortURL              string           `json:"short_url,omitempty"`
	ShortCode             string           `json:"short_code,omitempty"`
	CreatedAt             time.Time        `json:"createdAt"`
	UpdatedAt             time.Time        `json:"updatedAt"`
	// Derived lifecycle fields
	LifecycleState string `json:"lifecycle_state"` // pending, approved, open, closed, expired
	CanBook        bool   `json:"can_book"`        // whether booking is currently allowed
	BookingReason  string `json:"booking_reason"`  // reason if can_book is false
}

// ToPublicDTO converts an Event to a PublicEventDTO (base conversion without lifecycle)
func (e *Event) ToPublicDTO() PublicEventDTO {
	return PublicEventDTO{
		ID:                    e.ID,
		OrganizerID:           e.OrganizerID,
		Slug:                  e.Slug,
		Name:                  e.Name,
		Description:           e.Description,
		Category:              e.Category,
		SubCategory:           e.SubCategory,
		Date:                  e.Date,
		Time:                  e.Time,
		Duration:              e.Duration,
		City:                  e.City,
		VenueName:             e.VenueName,
		VenueAddress:          e.VenueAddress,
		GoogleMapLink:         e.GoogleMapLink,
		InstagramLink:         e.InstagramLink,
		PortraitImageURL:      e.PortraitImageURL,
		LandscapeImageURL:     e.LandscapeImageURL,
		CardVideoURL:          e.CardVideoURL,
		GalleryURLs:           e.GalleryURLs,
		Guide:                 e.Guide,
		EventInstructions:     e.EventInstructions,
		YoutubeVideoURL:       e.YoutubeVideoURL,
		ProhibitedItems:       e.ProhibitedItems,
		FAQs:                  e.FAQs,
		QRTemplateURL:         e.QRTemplateURL,
		ArtistName:            e.ArtistName,
		ArtistImageURL:        e.ArtistImageURL,
		Artists:               e.Artists,
		TicketCategories:      e.TicketCategories,
		TicketsNeededFor:      e.TicketsNeededFor,
		PriceStartsFrom:       e.PriceStartsFrom,
		Terms:                 e.Terms,
		Payment:               e.Payment,
		PointsOfContact:       e.PointsOfContact,
		SalesNotifications:    e.SalesNotifications,
		Status:                e.Status,
		TicketOpenDate:        e.TicketOpenDate,
		TicketCloseDate:       e.TicketCloseDate,
		EventEndDate:          e.EventEndDate,
		Timezone:              e.Timezone,
		TotalTicketsAvailable: e.TotalTicketsAvailable,
		IsSalesPaused:         e.IsSalesPaused,
		IsCanceled:            e.IsCanceled,
		IsLayoutBased:         e.IsLayoutBased,
		LayoutJSON:            e.LayoutJSON,
		CreatedAt:             e.CreatedAt,
		UpdatedAt:             e.UpdatedAt,
	}
}

func (e *Event) UnmarshalJSON(data []byte) error {
	type Alias Event
	aux := &struct {
		Date            interface{} `json:"date"`
		TicketOpenDate  interface{} `json:"ticket_open_date"`
		TicketCloseDate interface{} `json:"ticket_close_date"`
		EventEndDate    interface{} `json:"event_end_date"`
		*Alias
	}{
		Alias: (*Alias)(e),
	}
	if err := json.Unmarshal(data, &aux); err != nil {
		return err
	}

	parseTime := func(val interface{}) (time.Time, bool, error) {
		if val == nil {
			return time.Time{}, false, nil
		}
		s, ok := val.(string)
		if !ok {
			return time.Time{}, false, nil
		}
		s = strings.TrimSpace(s)
		if s == "" || s == "null" {
			return time.Time{}, false, nil
		}

		loc, err := time.LoadLocation("Asia/Kolkata")
		if err != nil {
			loc = time.Local
		}

		// Try standard format layouts
		layouts := []string{
			time.RFC3339,
			"2006-01-02T15:04:05Z07:00",
			"2006-01-02T15:04:05",
			"2006-01-02",
			"2006-01-02 15:04:05",
		}
		for _, layout := range layouts {
			if t, err := time.ParseInLocation(layout, s, loc); err == nil {
				return t, true, nil
			}
		}
		return time.Time{}, false, fmt.Errorf("cannot parse time %q", s)
	}

	if aux.Date != nil {
		t, ok, err := parseTime(aux.Date)
		if err != nil {
			return err
		}
		if ok {
			e.Date = t
		}
	}

	if aux.TicketOpenDate != nil {
		t, ok, err := parseTime(aux.TicketOpenDate)
		if err != nil {
			return err
		}
		if ok {
			e.TicketOpenDate = &t
		} else {
			e.TicketOpenDate = nil
		}
	}

	if aux.TicketCloseDate != nil {
		t, ok, err := parseTime(aux.TicketCloseDate)
		if err != nil {
			return err
		}
		if ok {
			e.TicketCloseDate = &t
		} else {
			e.TicketCloseDate = nil
		}
	}

	if aux.EventEndDate != nil {
		t, ok, err := parseTime(aux.EventEndDate)
		if err != nil {
			return err
		}
		if ok {
			e.EventEndDate = &t
		} else {
			e.EventEndDate = nil
		}
	}

	return nil
}
