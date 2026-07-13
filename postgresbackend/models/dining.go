package models

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
)

type DiningOffer struct {
	Discount string `json:"discount"`
	Code     string `json:"code"`
}

type DiningGuide struct {
	ID                     uint           `gorm:"primaryKey" json:"-"`
	DiningID               string         `gorm:"type:varchar(36);uniqueIndex;not null" json:"-"`
	Languages              []string       `gorm:"serializer:json;type:jsonb" json:"languages"`
	MinAge                 int            `json:"min_age"`
	TicketRequiredAboveAge int            `json:"ticket_required_above_age"`
	VenueType              string         `gorm:"type:varchar(100)" json:"venue_type"`
	AudienceType           string         `gorm:"type:varchar(100)" json:"audience_type"`
	IsKidFriendly          bool           `json:"is_kid_friendly"`
	IsPetFriendly          bool           `json:"is_pet_friendly"`
	Facilities             []string       `gorm:"serializer:json;type:jsonb" json:"facilities"`
	GatesOpenBefore        bool           `json:"gates_open_before"`
	GatesOpenBeforeValue   int            `json:"gates_open_before_value"`
	GatesOpenBeforeUnit    string         `gorm:"type:varchar(50)" json:"gates_open_before_unit"`
	DeletedAt              gorm.DeletedAt `gorm:"index" json:"-"`
}

type DiningFAQ struct {
	ID        uint           `gorm:"primaryKey" json:"-"`
	DiningID  string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Question  string         `gorm:"type:text" json:"question"`
	Answer    string         `gorm:"type:text" json:"answer"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type DiningPaymentDetails struct {
	ID            uint           `gorm:"primaryKey" json:"-"`
	DiningID      string         `gorm:"type:varchar(36);uniqueIndex;not null" json:"-"`
	OrganizerName string         `gorm:"type:varchar(255)" json:"organizer_name"`
	GSTIN         string         `gorm:"type:varchar(100)" json:"gstin"`
	AccountNumber string         `gorm:"type:varchar(100)" json:"account_number"`
	IFSC          string         `gorm:"type:varchar(100)" json:"ifsc"`
	AccountType   string         `gorm:"type:varchar(100)" json:"account_type"`
	DeletedAt     gorm.DeletedAt `gorm:"index" json:"-"`
}

type DiningContactPerson struct {
	ID        uint           `gorm:"primaryKey" json:"-"`
	DiningID  string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Name      string         `gorm:"type:varchar(255)" json:"name"`
	Email     string         `gorm:"type:varchar(255)" json:"email"`
	Mobile    string         `gorm:"type:varchar(50)" json:"mobile"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type DiningSalesContact struct {
	ID        uint           `gorm:"primaryKey" json:"-"`
	DiningID  string         `gorm:"type:varchar(36);index;not null" json:"-"`
	Email     string         `gorm:"type:varchar(255)" json:"email"`
	Mobile    string         `gorm:"type:varchar(50)" json:"mobile"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

type Dining struct {
	ID                 string                 `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID        string                 `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	Name               string                 `gorm:"type:varchar(255);not null" json:"name"`
	Description        string                 `gorm:"type:text" json:"description"`
	Category           string                 `gorm:"type:varchar(100)" json:"category"`
	SubCategory        string                 `gorm:"type:varchar(100)" json:"sub_category"`
	Date               time.Time              `json:"date"`
	Time               string                 `gorm:"type:varchar(50)" json:"time"`
	Duration           string                 `gorm:"type:varchar(50)" json:"duration"`
	City               string                 `gorm:"type:varchar(100)" json:"city"`
	VenueName          string                 `gorm:"type:varchar(255)" json:"venue_name"`
	VenueAddress       string                 `gorm:"type:text" json:"venue_address"`
	InstagramLink      string                 `gorm:"type:text" json:"instagram_link"`
	GoogleMapLink      string                 `gorm:"type:text" json:"google_map_link"`
	GoogleBusinessLink string                 `gorm:"type:text" json:"google_business_link"`
	PortraitImageURL   string                 `gorm:"type:text" json:"portrait_image_url"`
	LandscapeImageURL  string                 `gorm:"type:text" json:"landscape_image_url"`
	CardVideoURL       string                 `gorm:"type:text" json:"card_video_url"`
	GalleryURLs        []string               `gorm:"serializer:json;type:jsonb" json:"gallery_urls"`
	MenuURLs           []string               `gorm:"serializer:json;type:jsonb" json:"menu_urls"`
	Guide              DiningGuide            `gorm:"foreignKey:DiningID" json:"guide"`
	EventInstructions  string                 `gorm:"type:text" json:"event_instructions"`
	YoutubeVideoURL    string                 `gorm:"type:text" json:"youtube_video_url"`
	ProhibitedItems    []string               `gorm:"serializer:json;type:jsonb" json:"prohibited_items"`
	FAQs               []DiningFAQ            `gorm:"foreignKey:DiningID" json:"faqs"`
	PriceStartsFrom    float64                `gorm:"type:numeric(10,2);not null" json:"price_starts_from"`
	Terms              string                 `gorm:"type:text" json:"terms"`
	Payment            DiningPaymentDetails   `gorm:"foreignKey:DiningID" json:"payment"`
	PointsOfContact    []DiningContactPerson  `gorm:"foreignKey:DiningID" json:"points_of_contact"`
	SalesNotifications []DiningSalesContact   `gorm:"foreignKey:DiningID" json:"sales_notifications"`
	Status             string                 `gorm:"type:varchar(50)" json:"status"`
	CreatedAt          time.Time              `json:"createdAt"`
	UpdatedAt          time.Time              `json:"updatedAt"`
	DeletedAt          gorm.DeletedAt         `gorm:"index" json:"-"`
}

func (d *Dining) AfterFind(tx *gorm.DB) (err error) {
	_ = tx.Model(d).Association("Guide").Find(&d.Guide)
	_ = tx.Model(d).Association("FAQs").Find(&d.FAQs)
	_ = tx.Model(d).Association("Payment").Find(&d.Payment)
	_ = tx.Model(d).Association("PointsOfContact").Find(&d.PointsOfContact)
	_ = tx.Model(d).Association("SalesNotifications").Find(&d.SalesNotifications)
	return nil
}

func (d *Dining) UnmarshalJSON(data []byte) error {
	type Alias Dining
	aux := &struct {
		Date interface{} `json:"date"`
		*Alias
	}{
		Alias: (*Alias)(d),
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
				d.Date = parsedTime
			}
		}
	}
	return nil
}
