package main

import (
	"bytes"
	"fmt"
	"math"
	"os"
	"strings"
	"time"

	"github.com/jung-kurt/gofpdf/v2"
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
		return ""
	}
}

type MockBooking struct {
	BookingID      string
	OrderID        string
	PaymentID      string
	UserName       string
	UserEmail      string
	UserPhone      string
	State          string
	EventName      string
	BookedAt       time.Time
	TicketPrice    float64
	PlatformFee    float64
	DiscountAmount float64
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
func drawMetadataBox(pdf *gofpdf.Fpdf) {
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
		"Aravinthrajan k / aravinthrajan390@gmail.com / 7904040739",
		"N/A",
		"Tamil Nadu - 33",
		"Tamil Nadu - 33",
		"order_T2Ay8m4PZ2eTEq",
		"VT/INV/PB7B042N",
		"June 16, 2026",
		"No",
		"RAZORPAY",
		"pay_T2AyNrWIa2wura",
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
	// Try loading the signature image
	var signatureBytes []byte
	var err error
	for _, path := range []string{"services/booking/sign_converted.png", "../services/booking/sign_converted.png", "sign_converted.png"} {
		signatureBytes, err = os.ReadFile(path)
		if err == nil {
			fmt.Printf("Loaded signature from: %s\n", path)
			break
		}
	}
	if err != nil {
		fmt.Printf("Warning: signature file not found, running without signature drawing.\n")
	}

	// 20 Mock Bookings
	emails := []string{
		"aravinthrajan390@gmail.com",
		"ramjib929@gmail.com",
		"demork2337@gmail.com",
		"aravinthrajan7708@gmail.com",
	}
	names := []string{
		"AravinthRajanK",
		"Ramji Balasubramaniyan",
		"Demo RK",
		"Aravinth Rajan",
	}

	// Generate additional names and emails up to 20
	extraNames := []string{
		"Karthik Raja", "Santhosh Kumar", "Vijay Anand", "Praveen Kumar",
		"Dinesh Karthik", "Manoj Kumar", "Suriya Prakash", "Arun Kumar",
		"Hari Prasad", "Navaneethan S", "Ranjith Kumar", "Ganesh Moorthy",
		"Vignesh Raj", "Pradeep Singh", "Bhuvaneshwari S", "Nivedha R",
	}
	extraEmails := []string{
		"karthikraja.dev@gmail.com", "santhoshkumar.test@gmail.com", "vijayanand99@gmail.com", "praveenkumar.m@gmail.com",
		"dineshk.testing@gmail.com", "manojk2025@gmail.com", "suriyaprakash.p@gmail.com", "arunkumar.tech@gmail.com",
		"hariprasad.v@gmail.com", "navaneethan.s@gmail.com", "ranjithk.demo@gmail.com", "ganeshm.test@gmail.com",
		"vigneshraj.r@gmail.com", "pradeepsingh.dev@gmail.com", "bhuvaneshwari.s@gmail.com", "nivedhar.demo@gmail.com",
	}

	names = append(names, extraNames...)
	emails = append(emails, extraEmails...)

	var bookings []MockBooking
	// Start with a date in the past, e.g. June 1, 2026
	startDate := time.Date(2026, 6, 1, 10, 0, 0, 0, time.UTC)

	for i := 0; i < 20; i++ {
		// Keep the state "Tamil Nadu" for all bookings to be consistent with CGST/SGST only requirement
		state := "Tamil Nadu"

		// Vary prices and fees: make all amounts 200, 250, or 300
		ticketPrice := 200.00
		if i%3 == 1 {
			ticketPrice = 250.00
		} else if i%3 == 2 {
			ticketPrice = 300.00
		}

		platformFee := 200.00
		if i%3 == 1 {
			platformFee = 300.00
		} else if i%3 == 2 {
			platformFee = 250.00
		}

		bookings = append(bookings, MockBooking{
			BookingID:      fmt.Sprintf("PB7B042N%02d", i+1),
			OrderID:        fmt.Sprintf("order_T2Ay8m4PZ2eT%02d", i+1),
			PaymentID:      fmt.Sprintf("pay_T2AyNrWIa2wu%02d", i+1),
			UserName:       names[i],
			UserEmail:      emails[i],
			UserPhone:      fmt.Sprintf("98765432%02d", i+1),
			State:          state,
			EventName:      "Thalapathy Kacheri 2026",
			BookedAt:       startDate.AddDate(0, 0, i),
			TicketPrice:    ticketPrice,
			PlatformFee:    platformFee,
			DiscountAmount: 0.0,
		})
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

	// Draw metadata box immediately after (no Ln) so it connects perfectly
	drawMetadataBox(pdf)
	pdf.Ln(6)

	sNo := 1
	grandTotal := 0.0

	for i, b := range bookings {
		// Calculate taxes for Booking Fee
		totalBF := b.PlatformFee
		baseBF := math.Round((totalBF/1.18)*100) / 100
		totalGST_BF := math.Round((totalBF-baseBF)*100) / 100
		cgstBF := math.Round((totalGST_BF/2)*100) / 100
		sgstBF := totalGST_BF - cgstBF

		// Calculate taxes for Ticket Booking
		totalTicket := b.TicketPrice - b.DiscountAmount
		cgstTicket := totalTicket * 0.09
		sgstTicket := totalTicket * 0.09
		baseTicket := totalTicket - cgstTicket - sgstTicket

		// Each booking has 2 boxes. Height of one box is 41mm.
		// If we draw one box, we need 41mm + 4mm spacing = 45mm.
		// Check space for Box 1 (Booking Fee)
		neededBFSpace := 45.0
		if pdf.GetY()+neededBFSpace > 287 {
			pdf.AddPage()
			drawHeader(pdf)
		}
		drawTableBox(pdf, sNo, "Booking Fee - "+b.EventName, "998554", baseBF, 0.0, cgstBF, sgstBF, 0.0, totalBF)
		sNo++
		pdf.Ln(4)

		// Check space for Box 2 (Ticket Booking)
		neededTicketSpace := 45.0
		// If this is the last booking (index 19), we also need spacing for final totals and signatures
		if i == len(bookings)-1 {
			neededTicketSpace += 56.0
		}

		if pdf.GetY()+neededTicketSpace > 287 {
			pdf.AddPage()
			drawHeader(pdf)
		}
		drawTableBox(pdf, sNo, "Ticket Booking - "+b.EventName, "9996", baseTicket, b.DiscountAmount, cgstTicket, sgstTicket, 0.0, totalTicket)
		sNo++
		pdf.Ln(4)

		grandTotal += totalBF + totalTicket
	}

	// Print Grand Total at the end of the document
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(150, 6, "GRAND TOTAL", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", grandTotal), "1", 1, "R", false, 0, "")
	pdf.Ln(2)

	// Amount in Words at the end of the document
	pdf.SetFont("Arial", "B", 8)
	wordsText := fmt.Sprintf("Amount in Words: %s", NumberToWords(grandTotal))
	pdf.CellFormat(190, 5, wordsText, "", 1, "L", false, 0, "")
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

	err = pdf.OutputFileAndClose("tax_invoices_test.pdf")
	if err != nil {
		fmt.Printf("Error writing PDF: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("Success: tax_invoices_test.pdf containing 20 bookings has been generated successfully!")
}
