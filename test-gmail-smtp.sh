#!/bin/bash

# Test Gmail SMTP credentials
# This will verify if the events@ticpin.in app password is valid or expired

EMAIL="events@ticpin.in"
APP_PASSWORD="tncoqmioihkrldqb"  # Remove spaces from: tnco qmio jhkr ldqb
RECIPIENT="ramjib2311@gmail.com"

echo "Testing Gmail SMTP for: $EMAIL"
echo "Sending to: $RECIPIENT"
echo ""

curl --ssl-reqd \
  --url "smtps://smtp.gmail.com:465" \
  --user "$EMAIL:$APP_PASSWORD" \
  --mail-from "$EMAIL" \
  --mail-rcpt "$RECIPIENT" \
  --upload-file - <<'EOF'
From: events@ticpin.in
To: ramjib2311@gmail.com
Subject: Ticpin OTP Test Email

This is a test email to verify Gmail SMTP credentials are working.

If you see this email, the app password is VALID.
If you get a 535 error, the app password is EXPIRED.

EOF

echo ""
echo "If credentials are valid, you'll receive the email shortly."
echo "If credentials are expired, you'll see error 535."
