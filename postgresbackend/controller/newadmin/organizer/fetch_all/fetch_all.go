package fetch_all

import (
	"github.com/gofiber/fiber/v2"
	fetchallSvc "ticpin-backend/services/newadmin/organizer/fetch_all"
	filterSvc "ticpin-backend/services/newadmin/organizer/filter"
)

func ListOrganizers(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 15)

	filters := filterSvc.OrganizerFilters{
		Search:   c.Query("search"),
		Phone:    c.Query("phone"),
		City:     c.Query("city"),
		DateFrom: c.Query("dateFrom"),
		DateTo:   c.Query("dateTo"),
		Vertical: c.Query("vertical"),
		Status:   c.Query("status"),
	}

	result, err := fetchallSvc.FetchOrganizers(page, limit, filters)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"data":       result.Data,
		"organizers": result.Data, // compatibility
		"total":      result.Total,
		"page":       result.Page,
		"limit":      result.Limit,
		"totalPages": result.TotalPages,
	})
}
