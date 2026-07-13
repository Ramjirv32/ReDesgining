package main

import (
	"fmt"
	"strings"

	gomail "gopkg.in/gomail.v2"
)

func main() {
	from := "events@ticpin.in"
	pass := "tnco qmio jhkr ldqb"
	cleanPass := strings.ReplaceAll(pass, " ", "")

	fmt.Printf("Testing SMTP for %s (cleaned pass length: %d)...\n", from, len(cleanPass))

	m := gomail.NewMessage()
	m.SetHeader("From", from)
	m.SetHeader("To", "ramjirv32@gmail.com")
	m.SetHeader("Subject", "Ticpin SMTP Test")
	m.SetBody("text/html", "This is a test email to verify SMTP credentials.")

	d := gomail.NewDialer("smtp.gmail.com", 465, from, cleanPass)
	d.SSL = true

	err := d.DialAndSend(m)
	if err != nil {
		fmt.Printf("❌ SMTP Test Failed: %v\n", err)
	} else {
		fmt.Println("✅ SMTP Test Succeeded! Email sent successfully.")
	}
}
