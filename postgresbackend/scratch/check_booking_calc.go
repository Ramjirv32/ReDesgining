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
	fmt.Printf("Booking Details in DB:\n")
	fmt.Printf("ID: %s\n", b.ID)
	fmt.Printf("BookingID: %s\n", b.BookingID)
	fmt.Printf("OrderAmount: %.2f\n", b.OrderAmount)
	fmt.Printf("TicketPrice: %.2f\n", b.TicketPrice)
	fmt.Printf("BookingFee: %.2f\n", b.BookingFee)
	fmt.Printf("PlatformFee: %.2f\n", b.PlatformFee)
	fmt.Printf("DiscountAmount: %.2f\n", b.DiscountAmount)
	fmt.Printf("GrandTotal: %.2f\n", b.GrandTotal)
	fmt.Printf("TotalPayable: %.2f\n", b.TotalPayable)
	fmt.Printf("PaymentID: %s\n", b.PaymentID)
}
