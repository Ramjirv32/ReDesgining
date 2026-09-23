sed -i '34,47d' /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend/services/organizer/myevents/myevents.go
cat << 'STRUCT' > tmp_struct.txt
type OrganizedEvent struct {
	ID               string       `json:"id"`
	Name             string       `json:"name"`
	Category         string       `json:"category"`
	CatType          string       `json:"catType"`
	DateTime         string       `json:"dateTime"`
	Year             string       `json:"year"`
	Status           string       `json:"status"`
	Capacity         int          `json:"capacity"`
	Sold             int          `json:"sold"`
	Remaining        int          `json:"remaining"`
	TiersCount       int          `json:"tiersCount"`
	Revenue          float64      `json:"revenue"`
	TotalUserPaid    float64      `json:"totalUserPaid"`
	BaseTicketSales  float64      `json:"baseTicketSales"`
	TicpinBookingFee float64      `json:"ticpinBookingFee"`
	ImageBg          string       `json:"imageBg"`
	Tiers            []TicketTier `json:"tiers"`
}
STRUCT
sed -i '33 r tmp_struct.txt' /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend/services/organizer/myevents/myevents.go
