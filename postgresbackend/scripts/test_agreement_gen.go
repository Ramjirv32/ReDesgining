package main

import (
	"fmt"
	"os"
	"ticpin-backend/services/verification"
)

func main() {
	// A tiny 1x1 transparent PNG base64 signature for testing
	dummySignatureBase64 := "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="

	pdfBytes, err := verification.GenerateAgreementPDF(
		"test_organizer@ticpin.in",
		"17/06/2026, 2:15:30 pm",
		"192.168.1.1",
		dummySignatureBase64,
	)
	if err != nil {
		fmt.Printf("Error generating PDF: %v\n", err)
		os.Exit(1)
	}

	err = os.WriteFile("test_agreement_output.pdf", pdfBytes, 0644)
	if err != nil {
		fmt.Printf("Error writing PDF file: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("Success: test_agreement_output.pdf generated successfully!")
}
