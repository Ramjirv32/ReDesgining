package utils

import (
	"crypto/sha256"
	"encoding/hex"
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
