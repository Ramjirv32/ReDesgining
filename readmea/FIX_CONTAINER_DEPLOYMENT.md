# Fix Cloudflare Container Deployment - Go Backend Crashing

## Problem
```
✘ [ERROR] Error: Container exited with unexpected exit code: 1
```

**Root Cause:** Secrets are NOT being passed to the container. The DATABASE_URL and other secrets need to be set with `wrangler secret put`.

---

## Solution: Set All Secrets Properly

Run these commands in the `postgresbackend` directory:

```bash
cd /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend

# Step 1: Set critical secrets (required for startup)
wrangler secret put DATABASE_URL
# Paste: postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true

wrangler secret put JWT_SECRET
# Paste: 0EUIvUpeQ4/M5mEW6uIhxioHo0O18mnu8PdtvzQtE2w=

# Step 2: Set email credentials
wrangler secret put PLAY_APP_PASSWORD
# Paste: irjs ojvn fbmh orht

wrangler secret put DINING_APP_PASSWORD
# Paste: whig xtqf vwsh dzrw

wrangler secret put EVENTS_APP_PASSWORD
# Paste: tnco qmio jhkr ldqb

wrangler secret put ADMIN_APP_PASSWORD
# Paste: smmk omlg zpoj bvzs

# Step 3: Set payment secrets
wrangler secret put RAZORPAY_KEY_SECRET
# Paste: 8V7WvezqdMYbAJy6xhXfKkrU

wrangler secret put CASHFREE_CLIENT_SECRET
# Paste: cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959

wrangler secret put CASHFREE_VERIFICATION_CLIENT_SECRET
# Paste: cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959

# Step 4: Set other required secrets
wrangler secret put CLOUDINARY_URL
# Paste: cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy

wrangler secret put WHATSAPP_BEARER_TOKEN
# Paste: EAAYLSSD8uYYBRleNZCvXwPTmHqfHGBbrZCowlyRiivt5g6WoZAR9Df2D2HGV72w9tyRfdZC9E5TCcyJGNKSHgjilpFUVzdr7skB4FYmi9LA4QyraLY5m3IAj6Q9v5MZBbr3mDpxiovDX70YYnQBZAxYEZCJlM2TDKtBRFBhOl1SJslZA75XLCzQ28jv23PABGoZAd9MjV11ZARlDCgfou501iGvi4IhCaYjlI0YamusxlQZBF5G2J6EZBczjrbRo16j49oXlZAm2vXtxYC8nd1aoYxVLq

# Step 5: Set Firebase credentials
wrangler secret put FIREBASE_API_KEY
# Paste: AIzaSyAPV0uMltMrCiH2hWzWPhtSJMym650EmSE

wrangler secret put FIREBASE_APP_ID
# Paste: 1:203643258055:web:75e756c24d6d3e380a2ae2

# Step 6: Set Twilio credentials
wrangler secret put TWILIO_ACCOUNT_SID
# Paste: ACe58040ae6794748237c168dfa54d3c51

wrangler secret put TWILIO_API_KEY_SID
# Paste: SKa9093b056267df243cc91cb4128ac7aa

wrangler secret put TWILIO_API_KEY_SECRET
# Paste: DD77tma2YvXVij7ru0Gzh1lQil6i2bX6

wrangler secret put TWILIO_SERVICE_SID
# Paste: VA031227f319d7ae9e8ab7093391615d78

# Step 7: Set Redis password
wrangler secret put REDIS_PASSWORD
# Paste: VssGRyHHBZiTpNTtku22sRNruuNOLnzapAZCADV9hNI=

# Step 8: Set Firebase Service Account JSON (copy entire JSON)
wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
# Paste: {"type": "service_account", "project_id": "ticpin-website", ...}
```

---

## After Setting All Secrets: Redeploy

```bash
wrangler deploy
```

This will:
1. Rebuild the Docker image
2. Pass all secrets to the container
3. Redeploy with working configuration
4. Check logs with: `wrangler tail`

---

## Verify Secrets Are Set

```bash
wrangler secret list
```

Should show all secrets you just set.

---

## Quick Fix (Copy-Paste All At Once)

Save this as `set-secrets.sh` and run with `bash set-secrets.sh`:

```bash
#!/bin/bash
cd /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend

echo "DATABASE_URL" | wrangler secret put DATABASE_URL || wrangler secret put DATABASE_URL <<< "postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true"
echo "JWT_SECRET" | wrangler secret put JWT_SECRET || wrangler secret put JWT_SECRET <<< "0EUIvUpeQ4/M5mEW6uIhxioHo0O18mnu8PdtvzQtE2w="
echo "PLAY_APP_PASSWORD" | wrangler secret put PLAY_APP_PASSWORD || wrangler secret put PLAY_APP_PASSWORD <<< "irjs ojvn fbmh orht"
echo "DINING_APP_PASSWORD" | wrangler secret put DINING_APP_PASSWORD || wrangler secret put DINING_APP_PASSWORD <<< "whig xtqf vwsh dzrw"
echo "EVENTS_APP_PASSWORD" | wrangler secret put EVENTS_APP_PASSWORD || wrangler secret put EVENTS_APP_PASSWORD <<< "tnco qmio jhkr ldqb"
echo "ADMIN_APP_PASSWORD" | wrangler secret put ADMIN_APP_PASSWORD || wrangler secret put ADMIN_APP_PASSWORD <<< "smmk omlg zpoj bvzs"
echo "RAZORPAY_KEY_SECRET" | wrangler secret put RAZORPAY_KEY_SECRET || wrangler secret put RAZORPAY_KEY_SECRET <<< "8V7WvezqdMYbAJy6xhXfKkrU"
echo "CASHFREE_CLIENT_SECRET" | wrangler secret put CASHFREE_CLIENT_SECRET || wrangler secret put CASHFREE_CLIENT_SECRET <<< "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959"
echo "CASHFREE_VERIFICATION_CLIENT_SECRET" | wrangler secret put CASHFREE_VERIFICATION_CLIENT_SECRET || wrangler secret put CASHFREE_VERIFICATION_CLIENT_SECRET <<< "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959"
echo "CLOUDINARY_URL" | wrangler secret put CLOUDINARY_URL || wrangler secret put CLOUDINARY_URL <<< "cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy"
echo "WHATSAPP_BEARER_TOKEN" | wrangler secret put WHATSAPP_BEARER_TOKEN || wrangler secret put WHATSAPP_BEARER_TOKEN <<< "EAAYLSSD8uYYBRleNZCvXwPTmHqfHGBbrZCowlyRiivt5g6WoZAR9Df2D2HGV72w9tyRfdZC9E5TCcyJGNKSHgjilpFUVzdr7skB4FYmi9LA4QyraLY5m3IAj6Q9v5MZBbr3mDpxiovDX70YYnQBZAxYEZCJlM2TDKtBRFBhOl1SJslZA75XLCzQ28jv23PABGoZAd9MjV11ZARlDCgfou501iGvi4IhCaYjlI0YamusxlQZBF5G2J6EZBczjrbRo16j49oXlZAm2vXtxYC8nd1aoYxVLq"
echo "FIREBASE_API_KEY" | wrangler secret put FIREBASE_API_KEY || wrangler secret put FIREBASE_API_KEY <<< "AIzaSyAPV0uMltMrCiH2hWzWPhtSJMym650EmSE"
echo "FIREBASE_APP_ID" | wrangler secret put FIREBASE_APP_ID || wrangler secret put FIREBASE_APP_ID <<< "1:203643258055:web:75e756c24d6d3e380a2ae2"
echo "REDIS_PASSWORD" | wrangler secret put REDIS_PASSWORD || wrangler secret put REDIS_PASSWORD <<< "VssGRyHHBZiTpNTtku22sRNruuNOLnzapAZCADV9hNI="

echo "✅ All secrets set!"
echo "Now run: wrangler deploy"
```

---

## Check Current Status

```bash
wrangler tail
```

After deploying with secrets, you should see:
```
GET https://go-backend.itzrvm2337.workers.dev/ - Ok
```

Instead of:
```
Exception Thrown @ 7/12/2026, 10:35:33 AM
```

