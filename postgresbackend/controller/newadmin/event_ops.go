package newadmin

import (
	"strings"

	"ticpin-backend/models"
	newadminsvc "ticpin-backend/services/newadmin"

	"github.com/gofiber/fiber/v2"
)

func adminIdentity(c *fiber.Ctx) (string, string) {
	id, _ := c.Locals("organizerId").(string)
	email, _ := c.Locals("email").(string)
	return id, email
}

func GetEventOperations(c *fiber.Ctx) error {
	ops, err := newadminsvc.GetEventOperations(c.Params("id"))
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event operations not found"})
	}
	return c.JSON(ops)
}

func ListEventBookings(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 50)
	bookings, total, err := newadminsvc.ListEventBookings(c.Params("id"), page, limit, c.Query("search"), c.Query("status"))
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{
		"data":  bookings,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

func GetEventFinancials(c *fiber.Ctx) error {
	financials, err := newadminsvc.GetEventFinancials(c.Params("id"))
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(financials)
}

func GetEventInventory(c *fiber.Ctx) error {
	inventory, err := newadminsvc.GetEventInventory(c.Params("id"))
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event inventory not found"})
	}
	return c.JSON(inventory)
}

func UpdateEventStatusNew(c *fiber.Ctx) error {
	var req struct {
		Status string `json:"status"`
		Reason string `json:"reason"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	adminID, adminEmail := adminIdentity(c)
	event, err := newadminsvc.UpdateEventStatus(c.Params("id"), req.Status, req.Reason, adminID, adminEmail, c.IP())
	if err != nil {
		status := 500
		if strings.Contains(err.Error(), "invalid") {
			status = 400
		}
		return c.Status(status).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "event status updated", "data": event})
}

func UpdateEventSales(c *fiber.Ctx) error {
	var req struct {
		IsSalesPaused bool `json:"is_sales_paused"`
		IsCanceled    bool `json:"is_canceled"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	adminID, adminEmail := adminIdentity(c)
	event, err := newadminsvc.UpdateEventSales(c.Params("id"), req.IsSalesPaused, req.IsCanceled, adminID, adminEmail, c.IP())
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "event sales controls updated", "data": event})
}

func ReplaceEventTicketCategories(c *fiber.Ctx) error {
	var req struct {
		TicketCategories []models.TicketCategory `json:"ticket_categories"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	adminID, adminEmail := adminIdentity(c)
	inventory, err := newadminsvc.ReplaceTicketCategories(c.Params("id"), req.TicketCategories, adminID, adminEmail, c.IP())
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "ticket categories updated", "data": inventory})
}

func ListEventGates(c *fiber.Ctx) error {
	gates, err := newadminsvc.ListEventGates(c.Params("id"))
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event gates not found"})
	}
	return c.JSON(gates)
}

func CreateEventGate(c *fiber.Ctx) error {
	var req struct {
		Name string `json:"name"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	adminID, adminEmail := adminIdentity(c)
	gate, err := newadminsvc.CreateEventGate(c.Params("id"), req.Name, adminID, adminEmail, c.IP())
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "gate created", "data": gate})
}

func DeleteEventGate(c *fiber.Ctx) error {
	adminID, adminEmail := adminIdentity(c)
	if err := newadminsvc.DeleteEventGate(c.Params("id"), c.Params("gateId"), adminID, adminEmail, c.IP()); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "gate deleted"})
}

func ListEventVerifiers(c *fiber.Ctx) error {
	verifiers, err := newadminsvc.ListEventVerifiers(c.Params("id"))
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event verifiers not found"})
	}
	return c.JSON(verifiers)
}

func CreateEventVerifier(c *fiber.Ctx) error {
	var req struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
		Gate  string `json:"gate"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	adminID, adminEmail := adminIdentity(c)
	verifier, tempKey, err := newadminsvc.CreateEventVerifier(c.Params("id"), req.Name, req.Phone, req.Gate, adminID, adminEmail, c.IP())
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{
		"message":  "verifier created",
		"data":     verifier,
		"temp_key": tempKey,
	})
}

func DeleteEventVerifier(c *fiber.Ctx) error {
	adminID, adminEmail := adminIdentity(c)
	if err := newadminsvc.DeleteEventVerifier(c.Params("id"), c.Params("phone"), adminID, adminEmail, c.IP()); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"message": "verifier deleted"})
}
