package tax

import (
	"bytes"
	"fmt"
	"math"
	"os"
	"strconv"
	"strings"
	"time"

	"ticpin-backend/models"

	"github.com/jung-kurt/gofpdf/v2"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

var signatureBytes []byte

func init() {
	for _, path := range []string{
		"services/booking/sign_converted.png",
		"../services/booking/sign_converted.png",
		"sign_converted.png",
	} {
		if data, err := os.ReadFile(path); err == nil && len(data) > 0 {
			signatureBytes = data
			break
		}
	}
}

// GenerateTaxPDF generates a PDF using the same layout and formula pattern as the original invoice script.
func GenerateTaxPDF(itemName string, itemDate time.Time, itemTime string, organizerName string, organizerEmail string, organizerPhone string, bookings []interface{}, category string) ([]byte, error) {
	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(10, 10, 10)
	pdf.SetAutoPageBreak(false, 10)
	pdf.AddPage()
	drawHeader(pdf)

	pdf.SetFont("Arial", "B", 10)
	pdf.SetFillColor(230, 230, 230)
	pdf.CellFormat(190, 6, "TAX INVOICE", "1", 1, "C", true, 0, "")

	orgDetails := fmt.Sprintf("%s / %s", organizerName, organizerEmail)
	if organizerPhone != "" {
		orgDetails += " / " + organizerPhone
	}

	invoiceDate := time.Now().In(istLoc).Format("January 02, 2006")
	orderID := "N/A"
	paymentID := "N/A"
	invoiceNo := "VT/INV/N/A"
	for _, b := range bookings {
		if oid, ok := firstBookingString(b, "order_id"); ok && oid != "" {
			orderID = oid
		}
		if pid, ok := firstBookingString(b, "payment_id"); ok && pid != "" {
			paymentID = pid
		}
		if bid, ok := firstBookingString(b, "booking_id"); ok && bid != "" {
			invoiceNo = "VT/INV/" + bid
			break
		}
	}
	drawMetadataBox(pdf, orgDetails, orderID, invoiceNo, invoiceDate, paymentID)
	pdf.Ln(6)

	sNo := 1
	grandTotal := 0.0
	totalTax := 0.0

	for i, b := range bookings {
		totalBF, totalTicket, discountAmount, _, totalGSTBF, cgstBF, sgstBF := extractBookingTotals(b)
		baseBF := math.Round((totalBF/1.18)*100) / 100
		if baseBF == 0 && totalBF > 0 {
			baseBF = totalBF
		}
		baseTicket := totalTicket
		if baseTicket == 0 && totalTicket > 0 {
			baseTicket = totalTicket
		}

		if pdf.GetY()+45 > 287 {
			pdf.AddPage()
			drawHeader(pdf)
		}
		drawTableBox(pdf, sNo, "Booking Fee - "+itemName, "998554", baseBF, 0.0, cgstBF, sgstBF, 0.0, totalBF)
		sNo++
		pdf.Ln(4)

		neededTicketSpace := 45.0
		if i == len(bookings)-1 {
			neededTicketSpace += 68.0
		}
		if pdf.GetY()+neededTicketSpace > 287 {
			pdf.AddPage()
			drawHeader(pdf)
		}
		drawTableBox(pdf, sNo, "Ticket Booking - "+itemName, "9996", baseTicket, discountAmount, 0.0, 0.0, 0.0, totalTicket)
		sNo++
		pdf.Ln(4)

		grandTotal += totalBF + totalTicket
		totalTax += totalGSTBF
	}

	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(150, 6, "TOTAL TAX (CGST + SGST)", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", totalTax), "1", 1, "R", false, 0, "")
	pdf.CellFormat(150, 6, "GRAND TOTAL", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", grandTotal), "1", 1, "R", false, 0, "")
	pdf.Ln(2)

	pdf.SetFont("Arial", "B", 8)
	wordsText := fmt.Sprintf("Amount in Words: %s", NumberToWords(grandTotal))
	pdf.CellFormat(190, 5, wordsText, "", 1, "L", false, 0, "")
	taxWordsText := fmt.Sprintf("Tax Amount in Words: %s", NumberToWords(totalTax))
	pdf.CellFormat(190, 5, taxWordsText, "", 1, "L", false, 0, "")
	pdf.Ln(4)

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

	pdf.Ln(6)
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())
	pdf.Ln(2)
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(190, 4, "CIN: U73100TZ2025PTC035834", "", 1, "C", false, 0, "")
	pdf.Ln(2)
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())

	var buf bytes.Buffer
	err := pdf.Output(&buf)
	return buf.Bytes(), err
}

func firstBookingString(v interface{}, field string) (string, bool) {
	switch b := v.(type) {
	case *models.Booking:
		return bookingFieldStringFromStruct(b, field)
	case models.Booking:
		return bookingFieldStringFromStruct(&b, field)
	case *models.PlayBooking:
		return playBookingFieldStringFromStruct(b, field)
	case models.PlayBooking:
		return playBookingFieldStringFromStruct(&b, field)
	case *models.DiningBooking:
		return diningBookingFieldStringFromStruct(b, field)
	case models.DiningBooking:
		return diningBookingFieldStringFromStruct(&b, field)
	case map[string]interface{}:
		if val, ok := b[field]; ok {
			switch x := val.(type) {
			case string:
				return x, true
			case fmt.Stringer:
				return x.String(), true
			}
		}
	}
	return "", false
}

func bookingFieldStringFromStruct(b *models.Booking, field string) (string, bool) {
	switch field {
	case "booking_id":
		return b.BookingID, b.BookingID != ""
	case "order_id":
		return b.OrderID, b.OrderID != ""
	case "payment_id":
		return b.PaymentID, b.PaymentID != ""
	default:
		return "", false
	}
}

func playBookingFieldStringFromStruct(b *models.PlayBooking, field string) (string, bool) {
	switch field {
	case "booking_id":
		return b.BookingID, b.BookingID != ""
	case "order_id":
		return b.OrderID, b.OrderID != ""
	case "payment_id":
		return b.PaymentID, b.PaymentID != ""
	default:
		return "", false
	}
}

func diningBookingFieldStringFromStruct(b *models.DiningBooking, field string) (string, bool) {
	switch field {
	case "booking_id":
		return b.BookingID, b.BookingID != ""
	case "order_id":
		return b.OrderID, b.OrderID != ""
	case "payment_id":
		return b.PaymentID, b.PaymentID != ""
	default:
		return "", false
	}
}

func extractBookingTotals(v interface{}) (totalBF float64, totalTicket float64, discountAmount float64, bookingFee float64, totalGSTBF float64, cgstBF float64, sgstBF float64) {
	switch b := v.(type) {
	case *models.Booking:
		return extractFromBooking(*b)
	case models.Booking:
		return extractFromBooking(b)
	case *models.PlayBooking:
		return extractFromPlayBooking(*b)
	case models.PlayBooking:
		return extractFromPlayBooking(b)
	case *models.DiningBooking:
		return extractFromDiningBooking(*b)
	case models.DiningBooking:
		return extractFromDiningBooking(b)
	case map[string]interface{}:
		return mapTotals(b)
	default:
		return 0, 0, 0, 0, 0, 0, 0
	}
}

func extractFromBooking(b models.Booking) (float64, float64, float64, float64, float64, float64, float64) {
	totalBF := b.BookingFee
	if totalBF == 0 {
		totalBF = b.PlatformFee
	}
	totalTicket := b.OrderAmount
	if totalTicket == 0 {
		totalTicket = b.GrandTotal - totalBF
	}
	baseBF := math.Round((totalBF/1.18)*100) / 100
	totalGSTBF := b.TotalGST
	if totalGSTBF == 0 {
		totalGSTBF = math.Round((totalBF-baseBF)*100) / 100
	}
	cgstBF := math.Round((totalGSTBF/2)*100) / 100
	sgstBF := totalGSTBF - cgstBF
	return totalBF, totalTicket, b.DiscountAmount, b.BookingFee, totalGSTBF, cgstBF, sgstBF
}

func extractFromPlayBooking(b models.PlayBooking) (float64, float64, float64, float64, float64, float64, float64) {
	totalBF := b.BookingFee
	if totalBF == 0 {
		totalBF = b.OrderAmount * 0.06
	}
	totalTicket := b.OrderAmount
	if totalTicket == 0 {
		totalTicket = b.GrandTotal - totalBF
	}
	baseBF := math.Round((totalBF/1.18)*100) / 100
	totalGSTBF := b.TotalGST
	if totalGSTBF == 0 {
		totalGSTBF = math.Round((totalBF-baseBF)*100) / 100
	}
	cgstBF := math.Round((totalGSTBF/2)*100) / 100
	sgstBF := totalGSTBF - cgstBF
	return totalBF, totalTicket, b.DiscountAmount, b.BookingFee, totalGSTBF, cgstBF, sgstBF
}

func extractFromDiningBooking(b models.DiningBooking) (float64, float64, float64, float64, float64, float64, float64) {
	totalBF := b.BookingFee
	if totalBF == 0 {
		totalBF = b.OrderAmount * 0.06
	}
	totalTicket := b.OrderAmount
	if totalTicket == 0 {
		totalTicket = b.GrandTotal - totalBF
	}
	baseBF := math.Round((totalBF/1.18)*100) / 100
	totalGSTBF := b.TotalGST
	if totalGSTBF == 0 {
		totalGSTBF = math.Round((totalBF-baseBF)*100) / 100
	}
	cgstBF := math.Round((totalGSTBF/2)*100) / 100
	sgstBF := totalGSTBF - cgstBF
	return totalBF, totalTicket, b.DiscountAmount, b.BookingFee, totalGSTBF, cgstBF, sgstBF
}

func mapTotals(m map[string]interface{}) (float64, float64, float64, float64, float64, float64, float64) {
	bf, _ := asFloat(m["booking_fee"])
	orderAmount, _ := asFloat(m["order_amount"])
	discount, _ := asFloat(m["discount_amount"])
	grandTotal, _ := asFloat(m["grand_total"])
	totalGST, _ := asFloat(m["total_gst"])
	if bf == 0 {
		bf = grandTotal * 0.06
	}
	if orderAmount == 0 {
		orderAmount = grandTotal - bf
	}
	baseBF := math.Round((bf/1.18)*100) / 100
	if totalGST == 0 {
		totalGST = math.Round((bf-baseBF)*100) / 100
	}
	cgstBF := math.Round((totalGST/2)*100) / 100
	sgstBF := totalGST - cgstBF
	return bf, orderAmount, discount, bf, totalGST, cgstBF, sgstBF
}

func asFloat(v interface{}) (float64, bool) {
	switch x := v.(type) {
	case float64:
		return x, true
	case float32:
		return float64(x), true
	case int:
		return float64(x), true
	case int64:
		return float64(x), true
	case int32:
		return float64(x), true
	case string:
		parsed := strings.TrimSpace(x)
		if parsed == "" {
			return 0, false
		}
		f, err := strconv.ParseFloat(parsed, 64)
		if err != nil {
			return 0, false
		}
		return f, true
	default:
		return 0, false
	}
}

func drawHeader(pdf *gofpdf.Fpdf) {
	pdf.SetFont("Arial", "B", 10)
	pdf.CellFormat(190, 5, "VELRONA TECHNOLOGIES PRIVATE LIMITED", "", 1, "L", false, 0, "")
	pdf.SetFont("Arial", "", 8)
	pdf.MultiCell(190, 4, "Address: 1st Floor 22B Kambar Street, Kamatchipuram, Ondipudur, Coimbatore, Tamil Nadu, 641016.\nPAN: AALCV3663L\nGSTIN: 33AALCV3663L1ZV", "", "L", false)
	pdf.Ln(4)
}

func drawMetadataBox(pdf *gofpdf.Fpdf, orgDetails, orderID, invoiceNo, invoiceDate, paymentID string) {
	pdf.SetFont("Arial", "", 8)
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
	for i, text := range labels {
		border := "L"
		if i == len(labels)-1 {
			border = "LB"
		}
		pdf.CellFormat(90, 5, text, border, 1, "L", false, 0, "")
	}
	pdf.SetXY(100, currY)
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

func drawTableBox(pdf *gofpdf.Fpdf, sNo int, description string, sac string, baseAmount float64, discount float64, cgst float64, sgst float64, igst float64, totalAmount float64) {
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(15, 6, "S No.", "1", 0, "C", false, 0, "")
	pdf.CellFormat(135, 6, "Description", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, "Amount", "1", 1, "R", false, 0, "")

	pdf.SetFont("Arial", "", 8)
	pdf.CellFormat(15, 6, fmt.Sprintf("%d", sNo), "LR", 0, "C", false, 0, "")
	pdf.CellFormat(135, 6, description, "LR", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", baseAmount), "LR", 1, "R", false, 0, "")

	pdf.CellFormat(15, 5, "", "LRB", 0, "C", false, 0, "")
	pdf.CellFormat(135, 5, "SAC: "+sac, "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 5, "", "LRB", 1, "R", false, 0, "")

	discountVal := "-"
	if discount > 0 {
		discountVal = fmt.Sprintf("%.2f", discount)
	}
	pdf.CellFormat(150, 6, "Less: Discount", "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, discountVal, "LRB", 1, "R", false, 0, "")

	pdf.CellFormat(150, 6, "CGST @9.00%", "LR", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", cgst), "LR", 1, "R", false, 0, "")

	pdf.CellFormat(150, 6, "SGST @9.00%", "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", sgst), "LRB", 1, "R", false, 0, "")

	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(150, 6, "Total Amount", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", totalAmount), "1", 1, "R", false, 0, "")
}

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
	}
	if rupeesStr != "" {
		return rupeesStr + " only"
	}
	return paiseStr + " only"
}

func formatDateForFileName(t time.Time) string {
	return t.Format("2006_01_02")
}
