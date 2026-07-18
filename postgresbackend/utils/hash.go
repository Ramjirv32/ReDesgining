package utils

import (
	"crypto/sha256"
	"encoding/hex"
	"regexp"
	"strings"
)

func HashObjectID(id string) string {
	hash := sha256.Sum256([]byte(id))
	return strings.ToUpper(hex.EncodeToString(hash[:])[:8])
}

func HashString(s string) string {
	hash := sha256.Sum256([]byte(s))
	return strings.ToUpper(hex.EncodeToString(hash[:])[:8])
}

var (
	nonAlphanumericRegex = regexp.MustCompile(`[^a-z0-9 -]`)
	whitespaceRegex      = regexp.MustCompile(`\s+`)
	hyphenRegex          = regexp.MustCompile(`-+`)
)

func Slugify(text string) string {
	s := strings.ToLower(text)
	s = nonAlphanumericRegex.ReplaceAllString(s, "")
	s = whitespaceRegex.ReplaceAllString(s, "-")
	s = hyphenRegex.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	return s
}
