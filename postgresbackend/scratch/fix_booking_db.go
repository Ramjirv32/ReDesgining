package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
)

func main() {
	config.InitConfig()
	config.ConnectDB()

	var b models.Booking
	if err := config.DB.Where("payment_id = ? OR id = ?", "pay_Tfc3Sbu2GStbHN", "936332c5-15d1-4c87-b9d7-274469a572fb").First(&b).Error; err != nil {
		fmt.Printf("Error finding booking: %v\n", err)
		return
	}

	fmt.Printf("BEFORE UPDATE:\n")
	fmt.Printf("BookingID: %s | OrderAmount: %.2f | TicketPrice: %.2f | BookingFee: %.2f | PlatformFee: %.2f | CGST: %.2f | SGST: %.2f | TotalGST: %.2f | GrandTotal: %.2f | TotalPayable: %.2f\n",
		b.BookingID, b.OrderAmount, b.TicketPrice, b.BookingFee, b.PlatformFee, b.CGST, b.SGST, b.TotalGST, b.GrandTotal, b.TotalPayable)

	// Update columns
	b.BookingFee = 0.18
	b.PlatformFee = 0.15
	b.CGST = 0.02
	b.SGST = 0.01
	b.IGST = 0.00
	b.TotalGST = 0.03
	b.GrandTotal = 3.15
	b.TotalPayable = 3.15

	if err := config.DB.Model(&b).Updates(map[string]interface{}{
		"booking_fee":   b.BookingFee,
		"platform_fee":  b.PlatformFee,
		"cgst":          b.CGST,
		"sgst":          b.SGST,
		"igst":          b.IGST,
		"total_gst":     b.TotalGST,
		"grand_total":   b.GrandTotal,
		"total_payable": b.TotalPayable,
	}).Error; err != nil {
		fmt.Printf("Error updating: %v\n", err)
		return
	}

	fmt.Printf("\nAFTER UPDATE:\n")
	fmt.Printf("BookingID: %s | OrderAmount: %.2f | TicketPrice: %.2f | BookingFee: %.2f | PlatformFee: %.2f | CGST: %.2f | SGST: %.2f | TotalGST: %.2f | GrandTotal: %.2f | TotalPayable: %.2f\n",
		b.BookingID, b.OrderAmount, b.TicketPrice, b.BookingFee, b.PlatformFee, b.CGST, b.SGST, b.TotalGST, b.GrandTotal, b.TotalPayable)
}
