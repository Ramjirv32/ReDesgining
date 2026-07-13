package main

import (
	"fmt"
	"github.com/cloudinary/cloudinary-go/v2"
)

func main() {
	url := "cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy"
	cld, err := cloudinary.NewFromURL(url)
	if err != nil {
		fmt.Printf("FAIL: %v\n", err)
		return
	}
	fmt.Printf("SUCCESS: %+v\n", cld)
}
