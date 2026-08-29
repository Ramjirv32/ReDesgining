package main

import (
	"bytes"
	"fmt"
	"log"
	"math"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
	"github.com/jung-kurt/gofpdf/v2"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

var units = []string{"", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"}
var tens = []string{"", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"}

func intToWords(n int) string {
	if n == 0 {
		return ""
	}
	if n < 20 {
		return units[n]
	}
	if n < 100 {
		suffix := ""
		if n%10 != 0 {
			suffix = " " + units[n%10]
		}
		return tens[n/10] + suffix
	}
	if n < 1000 {
		suffix := ""
		if n%100 != 0 {
			suffix = " and " + intToWords(n%100)
		}
		return units[n/100] + " Hundred" + suffix
	}
	if n < 100000 {
		suffix := ""
		if n%1000 != 0 {
			suffix = " " + intToWords(n%1000)
		}
		return intToWords(n/1000) + " Thousand" + suffix
	}
	if n < 10000000 {
		suffix := ""
		if n%100000 != 0 {
			suffix = " " + intToWords(n%100000)
		}
		return intToWords(n/100000) + " Lakh" + suffix
	}
	suffix := ""
	if n%10000000 != 0 {
		suffix = " " + intToWords(n%10000000)
	}
	return intToWords(n/10000000) + " Crore" + suffix
}

func NumberToWords(num float64) string {
	if num == 0 {
		return "Zero Rupees"
	}
	rupees := int(num)
	paise := int((num-float64(rupees))*100 + 0.5)

	rupeesStr := ""
	if rupees > 0 {
		rupeesStr = intToWords(rupees) + " Rupees"
	}

	paiseStr := ""
	if paise > 0 {
		paiseStr = intToWords(paise) + " Paise"
	}

	if rupeesStr != "" && paiseStr != "" {
		return rupeesStr + " and " + paiseStr + " only"
	} else if rupeesStr != "" {
		return rupeesStr + " only"
	} else {
		return paiseStr + " only"
	}
}

func getStateCode(state string) string {
	state = strings.ToLower(strings.TrimSpace(state))
	switch state {
	case "jammu & kashmir", "jammu and kashmir":
		return "01"
	case "himachal pradesh":
		return "02"
	case "punjab":
		return "03"
	case "chandigarh":
		return "04"
	case "uttarakhand":
		return "05"
	case "haryana":
		return "06"
	case "delhi":
		return "07"
	case "rajasthan":
		return "08"
	case "uttar pradesh":
		return "09"
	case "bihar":
		return "10"
	case "sikkim":
		return "11"
	case "arunachal pradesh":
		return "12"
	case "nagaland":
		return "13"
	case "manipur":
		return "14"
	case "mizoram":
		return "15"
	case "tripura":
		return "16"
	case "meghalaya":
		return "17"
	case "assam":
		return "18"
	case "west bengal":
		return "19"
	case "jharkhand":
		return "20"
	case "odisha":
		return "21"
	case "chhattisgarh":
		return "22"
	case "madhya pradesh":
		return "23"
	case "gujarat":
		return "24"
	case "daman & diu", "daman and diu":
		return "25"
	case "dadra & nagar haveli", "dadra and nagar haveli":
		return "26"
	case "maharashtra":
		return "27"
	case "karnataka":
		return "29"
	case "goa":
		return "30"
	case "lakshadweep":
		return "31"
	case "kerala":
		return "32"
	case "tamil nadu", "tamilnadu":
		return "33"
	case "puducherry", "pondicherry":
		return "34"
	case "andaman & nicobar islands", "andaman and nicobar islands":
		return "35"
	case "telangana":
		return "36"
	case "andhra pradesh":
		return "37"
	case "ladakh":
		return "38"
	default:
		return "33"
	}
}

type DBBooking struct {
	BookingID      string    `gorm:"column:booking_id"`
	OrderID        string    `gorm:"column:order_id"`
	PaymentID      string    `gorm:"column:payment_id"`
	UserName       string    `gorm:"column:user_name"`
	UserEmail      string    `gorm:"column:user_email"`
	UserPhone      string    `gorm:"column:user_phone"`
	State          string    `gorm:"column:state"`
	EventName      string    `gorm:"column:event_name"`
	CreatedAt      time.Time `gorm:"column:created_at"`
	OrderAmount    float64   `gorm:"column:order_amount"`
	BookingFee     float64   `gorm:"column:booking_fee"`
	PlatformFee    float64   `gorm:"column:platform_fee"`
	TotalGST       float64   `gorm:"column:total_gst"`
	GrandTotal     float64   `gorm:"column:grand_total"`
	DiscountAmount float64   `gorm:"column:discount_amount"`
}

// drawHeader draws the company details header
func drawHeader(pdf *gofpdf.Fpdf) {
	pdf.SetFont("Arial", "B", 10)
	pdf.CellFormat(190, 5, "VELRONA TECHNOLOGIES PRIVATE LIMITED", "", 1, "L", false, 0, "")
	pdf.SetFont("Arial", "", 8)
	pdf.MultiCell(190, 4, "Address: 1st Floor 22B Kambar Street, Kamatchipuram, Ondipudur, Coimbatore, Tamil Nadu, 641016.\nPAN: AALCV3663L\nGSTIN: 33AALCV3663L1ZV", "", "L", false)
	pdf.Ln(4)
}

// drawMetadataBox draws the TAX INVOICE metadata box
func drawMetadataBox(pdf *gofpdf.Fpdf, orgDetails, orderID, invoiceNo, invoiceDate, paymentID string) {
	pdf.SetFont("Arial", "", 8) // Ensure normal regular font size 8

	labels := []string{
		"Organizer Details",
		"Organizer GSTIN",
		"Organizer Address",
		"Place of Supply",
		"Order ID",
		"Invoice Number",
		"Invoice Date",
		"Reverse Charge Applicability",
		"Payment Mode",
		"Transaction Ref. No.",
		"SAC Number",
	}

	values := []string{
		orgDetails,
		"N/A",
		"Tamil Nadu - 33",
		"Tamil Nadu - 33",
		orderID,
		invoiceNo,
		invoiceDate,
		"No",
		"RAZORPAY",
		paymentID,
		"998554",
	}

	currY := pdf.GetY()
	pdf.SetXY(10, currY)
	// Draw left metadata borders (Labels)
	for i, text := range labels {
		border := "L"
		if i == len(labels)-1 {
			border = "LB"
		}
		pdf.CellFormat(90, 5, text, border, 1, "L", false, 0, "")
	}

	pdf.SetXY(100, currY)
	// Draw right metadata borders (Values)
	for i, text := range values {
		pdf.SetX(100)
		if len(text) > 75 {
			text = text[:72] + "..."
		}
		border := "LR"
		if i == len(values)-1 {
			border = "LRB"
		}
		pdf.CellFormat(100, 5, text, border, 1, "L", false, 0, "")
	}
}

// drawTableBox draws a single booking box with GST and total amount
func drawTableBox(pdf *gofpdf.Fpdf, sNo int, description string, sac string, baseAmount float64, discount float64, cgst float64, sgst float64, igst float64, totalAmount float64) {
	// Table columns: S No (15mm) | Description (135mm) | Amount (40mm)
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(15, 6, "S No.", "1", 0, "C", false, 0, "")
	pdf.CellFormat(135, 6, "Description", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, "Amount", "1", 1, "R", false, 0, "")

	pdf.SetFont("Arial", "", 8)

	// Row 1: Item description
	pdf.CellFormat(15, 6, fmt.Sprintf("%d", sNo), "LR", 0, "C", false, 0, "")
	pdf.CellFormat(135, 6, description, "LR", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", baseAmount), "LR", 1, "R", false, 0, "")

	// Row 1b: SAC details
	pdf.CellFormat(15, 5, "", "LRB", 0, "C", false, 0, "")
	pdf.CellFormat(135, 5, "SAC: "+sac, "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 5, "", "LRB", 1, "R", false, 0, "")

	// Row 2: Discount (merged 150mm cell to connect correctly)
	discountVal := "-"
	if discount > 0 {
		discountVal = fmt.Sprintf("%.2f", discount)
	}
	pdf.CellFormat(150, 6, "Less: Discount", "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, discountVal, "LRB", 1, "R", false, 0, "")

	// Row 3 & 4: GST (merged 150mm cells to connect correctly) - Always show CGST and SGST
	pdf.CellFormat(150, 6, "CGST @9.00%", "LR", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", cgst), "LR", 1, "R", false, 0, "")

	pdf.CellFormat(150, 6, "SGST @9.00%", "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", sgst), "LRB", 1, "R", false, 0, "")

	// Row 5: Total Amount (merged 150mm cell)
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(150, 6, "Total Amount", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", totalAmount), "1", 1, "R", false, 0, "")
}

func main() {
	_ = godotenv.Load()
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require"
	}

	db, err := gorm.Open(postgres.New(postgres.Config{
		DSN:                  dsn,
		PreferSimpleProtocol: true,
	}), &gorm.Config{})
	if err != nil {
		log.Fatalf("❌ Failed to connect to database: %v", err)
	}

	eventID := "06224d1b-a7e9-4399-b005-956b4b47d9ab"

	type EventOrgResult struct {
		EventName string
		OrgName   string
		OrgEmail  string
		OrgPhone  string
	}
	var eventOrg EventOrgResult
	db.Raw(`
		SELECT e.name as event_name, COALESCE(o.name, '') as org_name, COALESCE(o.email, '') as org_email, COALESCE(o.phone, '') as org_phone
		FROM events e
		LEFT JOIN organizers o ON e.organizer_id = o.id
		WHERE e.id = ?
	`, eventID).Scan(&eventOrg)

	orgDetails := fmt.Sprintf("%s / %s", eventOrg.OrgName, eventOrg.OrgEmail)
	if eventOrg.OrgPhone != "" {
		orgDetails += " / " + eventOrg.OrgPhone
	}

	var bookings []DBBooking
	err = db.Raw(`
		SELECT booking_id, order_id, payment_id, user_name, user_email, user_phone, state, event_name, created_at, order_amount, booking_fee, platform_fee, total_gst, grand_total, discount_amount
		FROM bookings
		WHERE event_id = ? AND status IN ('booked','confirmed','completed','checked_in','checked_out')
		ORDER BY created_at ASC
	`, eventID).Scan(&bookings).Error
	if err != nil {
		log.Fatalf("❌ Failed to fetch bookings from database: %v", err)
	}

	fmt.Printf("Fetched %d real bookings for event: %s\n", len(bookings), eventOrg.EventName)

	// Try loading the signature image
	var signatureBytes []byte
	for _, path := range []string{"services/booking/sign_converted.png", "../services/booking/sign_converted.png", "sign_converted.png"} {
		signatureBytes, err = os.ReadFile(path)
		if err == nil {
			fmt.Printf("Loaded signature from: %s\n", path)
			break
		}
	}

	// Create PDF
	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(10, 10, 10)
	pdf.SetAutoPageBreak(false, 10)

	// Add Page 1
	pdf.AddPage()
	drawHeader(pdf)

	// Draw title on first page only
	pdf.SetFont("Arial", "B", 10)
	pdf.SetFillColor(230, 230, 230)
	pdf.CellFormat(190, 6, "TAX INVOICE", "1", 1, "C", true, 0, "")

	// Use details from first booking / organizer
	firstBooking := bookings[0]
	invoiceDate := time.Now().Format("January 02, 2006")
	drawMetadataBox(pdf, orgDetails, firstBooking.OrderID, "VT/INV/"+firstBooking.BookingID, invoiceDate, firstBooking.PaymentID)
	pdf.Ln(6)

	sNo := 1
	grandTotal := 0.0
	totalTax := 0.0

	for i, b := range bookings {
		eventName := b.EventName
		if eventName == "" {
			eventName = eventOrg.EventName
		}

		// Calculate taxes for Booking Fee (GST applies only to platform/booking fee)
		totalBF := b.BookingFee
		if totalBF == 0 {
			totalBF = b.PlatformFee
		}
		baseBF := math.Round((totalBF/1.18)*100) / 100
		totalGST_BF := b.TotalGST
		if totalGST_BF == 0 {
			totalGST_BF = math.Round((totalBF-baseBF)*100) / 100
		}
		cgstBF := math.Round((totalGST_BF/2)*100) / 100
		sgstBF := totalGST_BF - cgstBF

		// Ticket Booking (No additional GST added on ticket base price)
		totalTicket := b.OrderAmount
		if totalTicket == 0 {
			totalTicket = b.GrandTotal - totalBF
		}
		cgstTicket := 0.0
		sgstTicket := 0.0
		baseTicket := totalTicket

		totalTax += totalGST_BF

		// Check space for Box 1 (Booking Fee)
		neededBFSpace := 45.0
		if pdf.GetY()+neededBFSpace > 287 {
			pdf.AddPage()
			drawHeader(pdf)
		}
		drawTableBox(pdf, sNo, "Booking Fee - "+eventName, "998554", baseBF, 0.0, cgstBF, sgstBF, 0.0, totalBF)
		sNo++
		pdf.Ln(4)

		// Check space for Box 2 (Ticket Booking)
		neededTicketSpace := 45.0
		if i == len(bookings)-1 {
			neededTicketSpace += 68.0
		}

		if pdf.GetY()+neededTicketSpace > 287 {
			pdf.AddPage()
			drawHeader(pdf)
		}
		drawTableBox(pdf, sNo, "Ticket Booking - "+eventName, "9996", baseTicket, b.DiscountAmount, cgstTicket, sgstTicket, 0.0, totalTicket)
		sNo++
		pdf.Ln(4)

		grandTotal += totalBF + totalTicket
	}

	// Print Total Tax Box above Grand Total
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(150, 6, "TOTAL TAX (CGST + SGST)", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", totalTax), "1", 1, "R", false, 0, "")

	// Print Grand Total at the end of the document
	pdf.CellFormat(150, 6, "GRAND TOTAL", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", grandTotal), "1", 1, "R", false, 0, "")
	pdf.Ln(2)

	// Amount in Words & Tax in Words at the end of the document
	pdf.SetFont("Arial", "B", 8)
	wordsText := fmt.Sprintf("Amount in Words: %s", NumberToWords(grandTotal))
	pdf.CellFormat(190, 5, wordsText, "", 1, "L", false, 0, "")
	taxWordsText := fmt.Sprintf("Tax Amount in Words: %s", NumberToWords(totalTax))
	pdf.CellFormat(190, 5, taxWordsText, "", 1, "L", false, 0, "")
	pdf.Ln(4)

	// Signature Section at the end of the document
	pdf.Ln(2)
	_, currY := pdf.GetXY()
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(190, 4, "For VELRONA TECHNOLOGIES PRIVATE LIMITED", "", 1, "R", false, 0, "")
	if len(signatureBytes) > 0 {
		pdf.RegisterImageOptionsReader("signature", gofpdf.ImageOptions{ImageType: "PNG"}, bytes.NewReader(signatureBytes))
		pdf.Image("signature", 140, currY+2, 50, 0, false, "", 0, "")
	}
	pdf.Ln(18)
	pdf.CellFormat(190, 4, "Authorised Signatory", "", 1, "R", false, 0, "")

	// CIN Section at the bottom of the last page
	pdf.Ln(6)
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())
	pdf.Ln(2)
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(190, 4, "CIN: U73100TZ2025PTC035834", "", 1, "C", false, 0, "")
	pdf.Ln(2)
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())

	outputFilename := "thalapathy kacheri 2026.pdf"
	err = pdf.OutputFileAndClose(outputFilename)
	if err != nil {
		log.Fatalf("Error writing PDF: %v", err)
	}

	fmt.Printf("🎉 Success: '%s' containing %d real database bookings has been generated successfully!\n", outputFilename, len(bookings))
}
