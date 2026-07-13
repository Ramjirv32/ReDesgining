#!/bin/bash

# Test all Gmail SMTP credentials

test_email() {
  local email=$1
  local password=$2
  local name=$3
  
  # Remove spaces from password
  password_clean=$(echo "$password" | tr -d ' ')
  
  echo ""
  echo "╔════════════════════════════════════════╗"
  echo "║ Testing: $name"
  echo "║ Email: $email"
  echo "╚════════════════════════════════════════╝"
  
  curl --ssl-reqd \
    --url "smtps://smtp.gmail.com:465" \
    --user "$email:$password_clean" \
    --mail-from "$email" \
    --mail-rcpt "ramjib2311@gmail.com" \
    --upload-file - 2>&1 <<'EOF' | head -20
From: Test
To: ramjib2311@gmail.com
Subject: Test

Test
EOF
  
  echo ""
}

echo "Testing all Gmail credentials..."
echo ""

# Test each email
test_email "play@ticpin.in" "irjs ojvn fbmh orht" "PLAY_EMAIL"
test_email "dining@ticpin.in" "whig xtqf vwsh dzrw" "DINING_EMAIL"
test_email "events@ticpin.in" "tnco qmio jhkr ldqb" "EVENTS_EMAIL"
test_email "23cs139@kpriet.ac.in" "smmk omlg zpoj bvzs" "ADMIN_EMAIL"

echo ""
echo "If you see 'Login denied' or '535', the password is EXPIRED."
echo "If you see 'Authenticated' or no error, the password is VALID."
