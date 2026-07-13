#!/bin/bash

# Test email sending via backend
BACKEND_URL="https://go-backend.itzrvm2337.workers.dev"
EMAIL="ramjib2311@gmail.com"

echo "Testing email send to: $EMAIL"
echo "Backend: $BACKEND_URL"
echo ""

curl -X POST "$BACKEND_URL/api/organizer/send-otp" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"vertical\":\"events\"}" \
  -v
