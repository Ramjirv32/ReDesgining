package config

import (
	"net/url"
	"strings"
)

// EventShortLinkDestination returns the canonical event URL for the current environment.
// Set TICPIN_EVENT_BASE_URL to localhost while testing and the production website when deployed.
func EventShortLinkDestination(slug string) string {
	base := getEnv("TICPIN_EVENT_BASE_URL", "https://ticpin.in")
	base = strings.TrimRight(strings.TrimSpace(base), "/")
	return base + "/events/" + url.PathEscape(slug)
}

// GetShortLinkBaseURL returns the base URL for short links (default: https://link.ticpin.in)
func GetShortLinkBaseURL() string {
	base := getEnv("TICPIN_SHORT_LINK_BASE_URL", "https://link.ticpin.in")
	return strings.TrimRight(strings.TrimSpace(base), "/")
}
