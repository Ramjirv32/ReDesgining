package booking

import (
	"bytes"
	_ "embed"
	"fmt"
	"math"
	"strings"
	"sync"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/jung-kurt/gofpdf/v2"
)

//go:embed sign_converted.png
var signatureBytes []byte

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

// GenerateReceiptPDF generates the Payment Receipt as a PDF byte slice.
func GenerateReceiptPDF(b *models.Booking, orgName string) ([]byte, error) {
	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AddPage()
	pdf.SetMargins(10, 10, 10)

	// Company details at the very top (Prominent)
	pdf.SetFont("Arial", "B", 10)
	pdf.CellFormat(190, 5, "VELRONA TECHNOLOGIES PRIVATE LIMITED", "", 1, "L", false, 0, "")
	pdf.SetFont("Arial", "", 8)
	pdf.MultiCell(190, 4, "Address: 1st Floor 22B Kambar Street, Kamatchipuram, Ondipudur, Coimbatore, Tamil Nadu, 641016.\nPAN: AALCV3663L\nGSTIN: 33AALCV3663L1ZV", "", "L", false)
	pdf.Ln(4)

	// Document Title (Centered, filled background, clearly visible)
	pdf.SetFont("Arial", "B", 10)
	pdf.SetFillColor(230, 230, 230)
	pdf.CellFormat(190, 6, "PAYMENT RECEIPT", "1", 1, "C", true, 0, "")
	pdf.Ln(4)

	// Meta details: Transaction number & Date
	pdf.SetFont("Arial", "", 8)
	pdf.CellFormat(190, 4, fmt.Sprintf("TRANSACTION NUMBER: %s", b.PaymentID), "", 1, "R", false, 0, "")
	pdf.CellFormat(190, 4, fmt.Sprintf("RECEIPT DATE: %s", b.BookedAt.Format("January 02, 2006")), "", 1, "R", false, 0, "")
	pdf.Ln(4)

	// Header Separator line
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())

	// Event details (Left aligned as per user request)
	pdf.SetFont("Arial", "B", 9)
	eventText := fmt.Sprintf("EVENT NAME: %s", b.EventName)
	pdf.CellFormat(190, 8, eventText, "", 1, "L", false, 0, "")

	// Separator line
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())
	pdf.Ln(4)

	// Customer Info
	pdf.SetFont("Arial", "", 9)
	pdf.CellFormat(190, 5, "To,", "", 1, "L", false, 0, "")
	pdf.SetFont("Arial", "B", 10)
	pdf.CellFormat(190, 5, b.UserName, "", 1, "L", false, 0, "")
	pdf.Ln(4)

	// Columns widths (Total must be 190mm)
	widths := []float64{35, 30, 15, 10, 15, 12, 14, 13, 11, 11, 11, 13}
	headers := []string{"Particulars", "Entity", "Base Rate", "Qty", "Amount", "Disc", "w/o Ent", "Ent", "CGST", "SGST", "IGST", "Final"}

	// Table Headers
	pdf.SetFont("Arial", "B", 7)
	for i, h := range headers {
		pdf.CellFormat(widths[i], 8, h, "TB", 0, "C", false, 0, "")
	}
	pdf.Ln(8)

	pdf.SetFont("Arial", "", 7)
	totalQty := 0
	totalAmount := 0.0
	totalFinal := 0.0

	// 1. Tickets Row
	ticketQty := 0
	for _, t := range b.Tickets {
		ticketQty += t.Quantity
	}
	baseTicketQty := ticketQty
	if baseTicketQty <= 0 {
		baseTicketQty = 1
	}
	totalQty += ticketQty
	totalAmount += b.TicketPrice
	totalFinal += b.TicketPrice

	// Print Ticket row
	catName := "Ticket"
	if len(b.Tickets) > 0 && b.Tickets[0].Category != "" {
		catName = "Tickets - " + b.Tickets[0].Category
	}
	partText := truncateText(catName, 22)
	entityLine1, entityLine2 := splitStringToTwoLines(orgName, 20)

	pdf.CellFormat(widths[0], 7, partText, "", 0, "L", false, 0, "")
	pdf.CellFormat(widths[1], 7, entityLine1, "", 0, "L", false, 0, "")
	pdf.CellFormat(widths[2], 7, fmt.Sprintf("%.2f", b.TicketPrice/float64(baseTicketQty)), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[3], 7, fmt.Sprintf("%d", ticketQty), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[4], 7, fmt.Sprintf("%.2f", b.TicketPrice), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[5], 7, fmt.Sprintf("%.2f", b.DiscountAmount), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[6], 7, fmt.Sprintf("%.2f", b.TicketPrice-b.DiscountAmount), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[7], 7, "0.00", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[8], 7, "0.00", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[9], 7, "0.00", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[10], 7, "0.00", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[11], 7, fmt.Sprintf("%.2f", b.TicketPrice-b.DiscountAmount), "", 1, "C", false, 0, "")

	if entityLine2 != "" {
		pdf.CellFormat(widths[0], 3, "", "", 0, "L", false, 0, "")
		pdf.CellFormat(widths[1], 3, entityLine2, "", 0, "L", false, 0, "")
		pdf.CellFormat(widths[2], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[3], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[4], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[5], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[6], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[7], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[8], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[9], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[10], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[11], 3, "", "", 1, "C", false, 0, "")
	}

	// 2. Booking Fee Row
	bookingFeeInclusive := b.PlatformFee + b.TotalGST
	totalQty += 1
	totalAmount += b.PlatformFee
	totalFinal += bookingFeeInclusive

	bfLine1, bfLine2 := splitStringToTwoLines("Velrona Technologies Private Limited", 20)

	pdf.CellFormat(widths[0], 7, "Booking Fee", "", 0, "L", false, 0, "")
	pdf.CellFormat(widths[1], 7, bfLine1, "", 0, "L", false, 0, "")
	pdf.CellFormat(widths[2], 7, fmt.Sprintf("%.2f", b.PlatformFee), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[3], 7, "1", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[4], 7, fmt.Sprintf("%.2f", b.PlatformFee), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[5], 7, "0.00", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[6], 7, fmt.Sprintf("%.2f", b.PlatformFee), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[7], 7, "0.00", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[8], 7, fmt.Sprintf("%.2f", b.CGST), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[9], 7, fmt.Sprintf("%.2f", b.SGST), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[10], 7, fmt.Sprintf("%.2f", b.IGST), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[11], 7, fmt.Sprintf("%.2f", bookingFeeInclusive), "", 1, "C", false, 0, "")

	if bfLine2 != "" {
		pdf.CellFormat(widths[0], 3, "", "", 0, "L", false, 0, "")
		pdf.CellFormat(widths[1], 3, bfLine2, "", 0, "L", false, 0, "")
		pdf.CellFormat(widths[2], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[3], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[4], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[5], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[6], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[7], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[8], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[9], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[10], 3, "", "", 0, "C", false, 0, "")
		pdf.CellFormat(widths[11], 3, "", "", 1, "C", false, 0, "")
	}

	// Separator line
	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())

	// 3. Total Row
	pdf.SetFont("Arial", "B", 7)
	pdf.CellFormat(widths[0], 8, "TOTAL", "", 0, "L", false, 0, "")
	pdf.CellFormat(widths[1], 8, "", "", 0, "L", false, 0, "")
	pdf.CellFormat(widths[2], 8, "", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[3], 8, fmt.Sprintf("%d", totalQty), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[4], 8, fmt.Sprintf("%.2f", totalAmount), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[5], 8, fmt.Sprintf("%.2f", b.DiscountAmount), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[6], 8, fmt.Sprintf("%.2f", totalAmount-b.DiscountAmount), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[7], 8, "0.00", "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[8], 8, fmt.Sprintf("%.2f", b.CGST), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[9], 8, fmt.Sprintf("%.2f", b.SGST), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[10], 8, fmt.Sprintf("%.2f", b.IGST), "", 0, "C", false, 0, "")
	pdf.CellFormat(widths[11], 8, fmt.Sprintf("%.2f", totalFinal-b.DiscountAmount), "", 1, "C", false, 0, "")

	pdf.Line(10, pdf.GetY(), 200, pdf.GetY())
	pdf.Ln(6)

	// Notes & Summary (Side by side)
	currY := pdf.GetY()

	// Notes (Left)
	pdf.SetXY(10, currY)
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(90, 4, "NOTES", "", 1, "L", false, 0, "")
	pdf.SetFont("Arial", "", 8)
	pdf.CellFormat(90, 4, "- Booking Fee is applied on total of each item.", "", 1, "L", false, 0, "")
	pdf.CellFormat(90, 4, "- No signature required for digital receipt.", "", 1, "L", false, 0, "")
	pdf.CellFormat(90, 4, "- All amounts are in INR.", "", 1, "L", false, 0, "")

	// Summary Box (Right)
	pdf.SetXY(110, currY)
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(90, 4, "SUMMARY", "", 1, "L", false, 0, "")

	pdf.SetXY(110, pdf.GetY())
	pdf.SetFillColor(240, 240, 240)
	pdf.CellFormat(50, 6, "GROSS VALUE", "1", 0, "L", true, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", totalAmount), "1", 1, "R", true, 0, "")

	pdf.SetXY(110, pdf.GetY())
	pdf.CellFormat(50, 6, "ALL TAXES", "1", 0, "L", true, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", b.TotalGST), "1", 1, "R", true, 0, "")

	pdf.SetXY(110, pdf.GetY())
	pdf.CellFormat(50, 6, "RECEIPT VALUE", "1", 0, "L", true, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", totalFinal-b.DiscountAmount), "1", 1, "R", true, 0, "")

	// CIN Section
	pdf.Ln(10)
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

// GenerateInvoicePDF generates the Tax Invoice as a PDF byte slice.
func GenerateInvoicePDF(b *models.Booking) ([]byte, error) {
	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.AddPage()
	pdf.SetMargins(10, 10, 10)

	// Invoice Header (Company Details)
	pdf.SetFont("Arial", "B", 10)
	pdf.CellFormat(190, 5, "VELRONA TECHNOLOGIES PRIVATE LIMITED", "", 1, "L", false, 0, "")
	pdf.SetFont("Arial", "", 8)
	pdf.MultiCell(190, 4, "Address: 1st Floor 22B Kambar Street, Kamatchipuram, Ondipudur, Coimbatore, Tamil Nadu, 641016.\nPAN: AALCV3663L\nGSTIN: 33AALCV3663L1ZV", "", "L", false)
	pdf.Ln(4)

	// Section Title
	pdf.SetFont("Arial", "B", 10)
	pdf.SetFillColor(230, 230, 230)
	pdf.CellFormat(190, 6, "TAX INVOICE", "1", 1, "C", true, 0, "")

	// Metadata Table
	pdf.SetFont("Arial", "", 8)

	custState := b.State
	if custState == "" {
		custState = "N/A"
	}
	placeOfSupply := b.State
	if placeOfSupply == "" {
		if b.OrganizerState != "" {
			placeOfSupply = b.OrganizerState
		} else {
			placeOfSupply = "Tamil Nadu"
		}
	}
	orderID := b.OrderID
	if orderID == "" {
		// Fall back to the internal booking reference so Order ID is always distinct from Transaction Ref.
		if b.BookingID != "" {
			orderID = b.BookingID
		} else {
			orderID = "N/A"
		}
	}
	paymentID := b.PaymentID
	if paymentID == "" {
		paymentID = "N/A"
	}
	paymentGateway := b.PaymentGateway
	if paymentGateway == "" {
		paymentGateway = "N/A"
	}

	labels := []string{
		"Customer Details",
		"Customer GSTIN",
		"Customer Address",
		"Place of Supply",
		"Order ID",
		"Invoice Number",
		"Invoice Date",
		"Reverse Charge Applicability",
		"Payment Mode",
		"Transaction Ref. No.",
	}

	// Format customer details: Name/ Email/ Phone
	custDetailsVal := fmt.Sprintf("%s/ %s/ %s", b.UserName, b.UserEmail, b.UserPhone)

	// Format address with code
	stateCode := getStateCode(custState)
	addressVal := custState
	if stateCode != "" {
		addressVal = fmt.Sprintf("%s - %s", custState, stateCode)
	}

	supplyCode := getStateCode(placeOfSupply)
	supplyVal := placeOfSupply
	if supplyCode != "" {
		supplyVal = fmt.Sprintf("%s - %s", placeOfSupply, supplyCode)
	}

	values := []string{
		custDetailsVal,
		"N/A", // Customer GSTIN
		addressVal,
		supplyVal,
		orderID,
		fmt.Sprintf("VT/INV/%s", b.BookingID),
		b.BookedAt.Format("January 02, 2006"),
		"No",
		strings.ToUpper(paymentGateway),
		paymentID,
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
		pdf.SetX(100) // Force alignment to right column
		if len(text) > 75 {
			text = text[:72] + "..."
		}
		border := "LR"
		if i == len(values)-1 {
			border = "LRB"
		}
		pdf.CellFormat(100, 5, text, border, 1, "L", false, 0, "")
	}
	pdf.Ln(4)

	// Table columns: S No (15mm) | Description of Goods (135mm) | Amount (40mm)
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(15, 6, "S No.", "1", 0, "C", false, 0, "")
	pdf.CellFormat(135, 6, "Description of Goods", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, "Amount", "1", 1, "R", false, 0, "")

	pdf.SetFont("Arial", "", 8)
	// 1. Booking Fee Row
	baseBookingFee := b.PlatformFee
	pdf.CellFormat(15, 6, "1", "LR", 0, "C", false, 0, "")
	pdf.CellFormat(135, 6, "Booking Fee - "+b.EventName, "LR", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", baseBookingFee), "LR", 1, "R", false, 0, "")

	pdf.CellFormat(15, 5, "", "LRB", 0, "C", false, 0, "")
	pdf.CellFormat(135, 5, "SAC: 998554", "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 5, "", "LRB", 1, "R", false, 0, "")

	// 2. Less Discount
	discountVal := "-"
	if b.DiscountAmount > 0 {
		discountVal = fmt.Sprintf("%.2f", b.DiscountAmount)
	}
	pdf.CellFormat(15, 6, "", "LRB", 0, "C", false, 0, "")
	pdf.CellFormat(135, 6, "Less: Discount", "LRB", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, discountVal, "LRB", 1, "R", false, 0, "")

	// 3. GST Row
	if b.IGST > 0 {
		pdf.CellFormat(15, 6, "", "LRB", 0, "C", false, 0, "")
		pdf.CellFormat(135, 6, "IGST @18.00%", "LRB", 0, "L", false, 0, "")
		pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", b.IGST), "LRB", 1, "R", false, 0, "")
	} else {
		pdf.CellFormat(15, 6, "", "LR", 0, "C", false, 0, "")
		pdf.CellFormat(135, 6, "CGST @9.00%", "LR", 0, "L", false, 0, "")
		pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", b.CGST), "LR", 1, "R", false, 0, "")

		pdf.CellFormat(15, 6, "", "LRB", 0, "C", false, 0, "")
		pdf.CellFormat(135, 6, "SGST @9.00%", "LRB", 0, "L", false, 0, "")
		pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", b.SGST), "LRB", 1, "R", false, 0, "")
	}

	finalInvoiceAmount := (b.PlatformFee + b.TotalGST) - b.DiscountAmount

	// 4. Total Row
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(150, 6, "Total Amount", "1", 0, "L", false, 0, "")
	pdf.CellFormat(40, 6, fmt.Sprintf("%.2f", finalInvoiceAmount), "1", 1, "R", false, 0, "")
	pdf.Ln(4)

	// Amount in Words
	pdf.SetFont("Arial", "B", 8)
	wordsText := fmt.Sprintf("Amount in Words: %s", NumberToWords(finalInvoiceAmount))
	pdf.CellFormat(190, 5, wordsText, "", 1, "L", false, 0, "")
	pdf.Ln(10)

	// Signature Section
	pdf.Ln(2)
	_, currY = pdf.GetXY()
	pdf.SetFont("Arial", "B", 8)
	pdf.CellFormat(190, 4, "For VELRONA TECHNOLOGIES PRIVATE LIMITED", "", 1, "R", false, 0, "")
	pdf.RegisterImageOptionsReader("signature", gofpdf.ImageOptions{ImageType: "PNG"}, bytes.NewReader(signatureBytes))
	pdf.Image("signature", 140, currY+2, 50, 0, false, "", 0, "")
	pdf.Ln(18)
	pdf.CellFormat(190, 4, "Authorised Signatory", "", 1, "R", false, 0, "")

	// CIN Section
	pdf.Ln(10)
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

func PlayBookingToBooking(pb *models.PlayBooking) *models.Booking {
	tickets := []models.BookingTicket{}
	for _, t := range pb.Tickets {
		tickets = append(tickets, models.BookingTicket{
			Category: t.Category,
			Price:    t.Price,
			Quantity: t.Quantity,
		})
	}
	if len(tickets) == 0 {
		tickets = append(tickets, models.BookingTicket{
			Category: "Play Session",
			Price:    pb.OrderAmount,
			Quantity: 1,
		})
	}

	b := &models.Booking{
		ID:             pb.ID,
		BookingID:      pb.BookingID,
		UserEmail:      pb.UserEmail,
		UserName:       pb.UserName,
		UserPhone:      pb.UserPhone,
		UserID:         pb.UserID,
		State:          pb.State,
		EventName:      pb.VenueName,
		Tickets:        tickets,
		OrderAmount:    pb.OrderAmount,
		BookingFee:     pb.BookingFee,
		DiscountAmount: pb.DiscountAmount,
		CouponCode:     pb.CouponCode,
		OfferID:        pb.OfferID,
		OrderID:        pb.OrderID,
		GrandTotal:     pb.GrandTotal,
		PaymentID:      pb.PaymentID,
		PaymentGateway: pb.PaymentGateway,
		Status:         pb.Status,
		BookedAt:       pb.BookedAt,
		TicketPrice:    pb.OrderAmount,
		PlatformFee:    pb.BookingFee,
		CGST:           pb.CGST,
		SGST:           pb.SGST,
		IGST:           pb.IGST,
		TotalGST:       pb.TotalGST,
		TotalPayable:   pb.TotalPayable,
		OrganizerState: pb.OrganizerState,
		OrganizerID:    pb.OrganizerID,
	}

	PopulateTaxesAndBranding(b)
	return b
}

func DiningBookingToBooking(db *models.DiningBooking) *models.Booking {
	tickets := []models.BookingTicket{
		{
			Category: fmt.Sprintf("Dining - %d Guests", db.Guests),
			Price:    db.OrderAmount,
			Quantity: 1,
		},
	}

	b := &models.Booking{
		ID:             db.ID,
		BookingID:      db.BookingID,
		UserEmail:      db.UserEmail,
		UserName:       db.UserName,
		UserPhone:      db.UserPhone,
		UserID:         db.UserID,
		State:          db.State,
		EventName:      db.VenueName,
		Tickets:        tickets,
		OrderAmount:    db.OrderAmount,
		BookingFee:     db.BookingFee,
		DiscountAmount: db.DiscountAmount,
		CouponCode:     db.CouponCode,
		OfferID:        db.OfferID,
		OrderID:        db.OrderID,
		GrandTotal:     db.GrandTotal,
		PaymentID:      db.PaymentID,
		PaymentGateway: db.PaymentGateway,
		Status:         db.Status,
		BookedAt:       db.BookedAt,
		TicketPrice:    db.OrderAmount,
		PlatformFee:    db.BookingFee,
		CGST:           db.CGST,
		SGST:           db.SGST,
		IGST:           db.IGST,
		TotalGST:       db.TotalGST,
		TotalPayable:   db.TotalPayable,
		OrganizerState: db.OrganizerState,
		OrganizerID:    db.OrganizerID,
	}

	PopulateTaxesAndBranding(b)
	return b
}

var organizerStateCache sync.Map

func PopulateTaxesAndBranding(b *models.Booking) {
	if b.TicketPrice == 0 {
		b.TicketPrice = b.OrderAmount
	}
	bookingFeeInclusive := math.Round((b.BookingFee)*100) / 100
	if bookingFeeInclusive == 0 {
		bookingFeeInclusive = math.Round((b.TicketPrice*0.06)*100) / 100
	}

	basePlatformFee := math.Round((bookingFeeInclusive/1.18)*100) / 100
	totalGST := math.Round((bookingFeeInclusive-basePlatformFee)*100) / 100

	b.PlatformFee = basePlatformFee
	b.TotalGST = totalGST

	if b.OrganizerState == "" && b.OrganizerID != "" {
		if stateVal, ok := organizerStateCache.Load(b.OrganizerID); ok {
			b.OrganizerState = stateVal.(string)
		} else {
			var orgProfile models.OrganizerProfile
			if err := config.DB.Where("organizer_id = ?", b.OrganizerID).First(&orgProfile).Error; err == nil {
				b.OrganizerState = orgProfile.State
				organizerStateCache.Store(b.OrganizerID, orgProfile.State)
			}
		}
	}

	// Default to Tamil Nadu if still empty
	if b.OrganizerState == "" {
		b.OrganizerState = "Tamil Nadu"
	}

	orgStateClean := strings.ReplaceAll(strings.ToLower(strings.TrimSpace(b.OrganizerState)), " ", "")
	isTamilNadu := orgStateClean == "tamilnadu" || orgStateClean == "tn"
	if isTamilNadu {
		b.CGST = math.Round((totalGST/2)*100) / 100
		b.SGST = totalGST - b.CGST
		b.IGST = 0
	} else {
		b.CGST = 0
		b.SGST = 0
		b.IGST = totalGST
	}
	b.TotalPayable = b.TicketPrice + bookingFeeInclusive
	b.TransactionID = b.PaymentID
	b.PaymentStatus = b.Status
}

// Helper to truncate text if it exceeds a certain character limit
func truncateText(text string, maxLen int) string {
	if len(text) > maxLen {
		return text[:maxLen-3] + "..."
	}
	return text
}

// Helper to split a string into two lines at a space boundary if possible
func splitStringToTwoLines(text string, maxLen int) (string, string) {
	if len(text) <= maxLen {
		return text, ""
	}
	bestSpace := -1
	for i := maxLen; i >= 5; i-- {
		if i < len(text) && text[i] == ' ' {
			bestSpace = i
			break
		}
	}
	if bestSpace == -1 {
		for i := maxLen + 1; i < len(text)-5; i++ {
			if text[i] == ' ' {
				bestSpace = i
				break
			}
		}
	}
	var line1, line2 string
	if bestSpace != -1 {
		line1 = strings.TrimSpace(text[:bestSpace])
		line2 = strings.TrimSpace(text[bestSpace:])
	} else {
		line1 = text[:maxLen]
		line2 = text[maxLen:]
	}
	if len(line2) > maxLen {
		line2 = line2[:maxLen-3] + "..."
	}
	return line1, line2
}

// Helper to get Indian state GST code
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
