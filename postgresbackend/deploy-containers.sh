#!/bin/bash

# ============================================================================
# Cloudflare Containers Deployment Script - Go Backend
# ============================================================================
# This script deploys the Go backend to Cloudflare Containers with all secrets

set -e

echo "🚀 Cloudflare Containers Deployment Script"
echo "=========================================="
echo ""

# Check if wrangler is installed
if ! command -v wrangler &> /dev/null; then
    echo "❌ wrangler not found. Installing..."
    npm install -g @cloudflare/wrangler
fi

echo "✅ wrangler is installed"
echo ""

# Step 1: Login
echo "📝 Step 1: Authenticating with Cloudflare..."
wrangler login
echo "✅ Logged in successfully"
echo ""

# Step 2: Set secrets
echo "🔐 Step 2: Setting environment secrets..."
echo ""

# Database
echo "Setting DATABASE_URL..."
echo "postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true" | wrangler secret put DATABASE_URL

# JWT
echo "Setting JWT_SECRET..."
echo "0EUIvUpeQ4/M5mEW6uIhxioHo0O18mnu8PdtvzQtE2w=" | wrangler secret put JWT_SECRET

# Firebase
echo "Setting FIREBASE_API_KEY..."
echo "AIzaSyAPV0uMltMrCiH2hWzWPhtSJMym650EmSE" | wrangler secret put FIREBASE_API_KEY

echo "Setting FIREBASE_APP_ID..."
echo "1:203643258055:web:75e756c24d6d3e380a2ae2" | wrangler secret put FIREBASE_APP_ID

# Razorpay
echo "Setting RAZORPAY_KEY_ID..."
echo "rzp_live_Sfoa7iPvGXuN0d" | wrangler secret put RAZORPAY_KEY_ID

echo "Setting RAZORPAY_KEY_SECRET..."
echo "8V7WvezqdMYbAJy6xhXfKkrU" | wrangler secret put RAZORPAY_KEY_SECRET

echo "Setting RAZORPAY_WEBHOOK_SECRET..."
echo "dharun" | wrangler secret put RAZORPAY_WEBHOOK_SECRET

# Cashfree
echo "Setting CASHFREE_CLIENT_ID..."
echo "CF1205067D886NCG141OC73AAR5P0" | wrangler secret put CASHFREE_CLIENT_ID

echo "Setting CASHFREE_CLIENT_SECRET..."
echo "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959" | wrangler secret put CASHFREE_CLIENT_SECRET

echo "Setting CASHFREE_VERIFICATION_CLIENT_ID..."
echo "CF1205067D886NCG141OC73AAR5P0" | wrangler secret put CASHFREE_VERIFICATION_CLIENT_ID

echo "Setting CASHFREE_VERIFICATION_CLIENT_SECRET..."
echo "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959" | wrangler secret put CASHFREE_VERIFICATION_CLIENT_SECRET

# Email Passwords
echo "Setting PLAY_APP_PASSWORD..."
echo "irjs ojvn fbmh orht" | wrangler secret put PLAY_APP_PASSWORD

echo "Setting DINING_APP_PASSWORD..."
echo "whig xtqf vwsh dzrw" | wrangler secret put DINING_APP_PASSWORD

echo "Setting EVENTS_APP_PASSWORD..."
echo "tnco qmio jhkr ldqb" | wrangler secret put EVENTS_APP_PASSWORD

echo "Setting ADMIN_APP_PASSWORD..."
echo "tnco qmio jhkr ldqb" | wrangler secret put ADMIN_APP_PASSWORD

# Cloudinary
echo "Setting CLOUDINARY_URL..."
echo "cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy" | wrangler secret put CLOUDINARY_URL

# Firebase Service Account
echo "Setting FIREBASE_SERVICE_ACCOUNT_JSON..."
echo '{"type": "service_account", "project_id": "ticpin-website", "private_key_id": "f745024109b284384ae7e2a38c812fb714a17b28", "private_key": "-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQDI23QajwK48BBR\nWSH8ZKWqGdy/FPz2fTeAqhPvderpCs/4MT/wsjz8toPJAj2sXmVlFJqzJoIglvZy\nNtjbzUKX5Jy+WydKnqqppuT12o0IuLHKoHN7fWkboYIa3w4tocosuXNR0N0JQmN+\nEU+ZWSR0kB3SekBc32ZUJtc90kmDcQtWv7y4tcY9IaE/x1vuq920r6qvmDoCmq0N\n5+4+wz4c1jXIsc3z0VqAVADtWI9C1fIobTGnK69mg59UoySMsf3kASJOBu7hKSPG\nByX3uEHlVwjTUJYmto56bYs7NVq8huoPhsaHtCFCX21SxKV5Tete2mXAP991Wudl\nq4p24NblAgMBAAECggEAEKD4iwVZfpmjZDS6p1Rm0b8b4zb33WlO+cg658mNpfcG\n8j+TkVgUTADJRtA4bmePQe/Tge73eX6+DwUi7YmgEIa1Al52EYuyyeJfFMqf//+Y\nepPPk8L1e3vi01oxqI37OLouxbCCyDQ2m/aPbjzu03al/WmxH+8/38oqajwZaXgC\nGnZDRXawGaT8euPzEBRv1h4z1ENG4588+76GUX3zrkam1hICTDs6eA0rgl30A+J+\nghDqhW6j0J3ZXOe8H3/BI5kV4UGjJg+qujaEAmNEv+YLUYbKM0CBsvtGbgel2rX4\nOUO6H9hpzdm+vjlcaLiXttT/GhxFM8npM+cj8Wtb6QKBgQDr9bJqYxbbYrHJh6Ne\nMAbwdQB3brCYEtEXpUiBDbfuPbFRIMja5u+lT/KcD56pIz5oqzxzmvSXJtq3e7bq\nOp36gowPCZcwZQp2irnNFaQebivgL4TFUsh1r+aeJrYzm4pf1wwrn3p1CdhufMHN\n3006gS6ivqXGMqpAxmgnKotsaQKBgQDZ6oxERnQbruUt8G669+lzjQnB709C9pZl\nxF5b6QTvKRlB5saqcuaO4B3ZecimI9B3u9ormcRDwCQ90EKbDp/5LDONPchwkMVV\nv9N58F+lw37xyXRULoW4R7EBVJ0qlHA49iGHqkLdwv5c0CHJnrKAOXFOS6YjlzZF\nmarv3RM3HQKBgClbnFUXXyc+6kiXlKPqqRy2dUl5xkwxaCLL3qR4IhgJCi5dH7d2\nqOSB2dVOy5F70vGHqgXdUCe6MLXeYlY1xgDlpuTv2mcqHqZedGik9Wo8B0a5LX1k\noCw4k6R+xorPJXbc+44d2tnuyte62EFcdW3evKzb27ScpsjJvfG3fE6ZAoGANunv\nLOlgKvW41QnIrZ75ml/JPLDUlXhUUBLbAGhJEQeXUM8Z8yv/Q7PgccRJtuxBhVq2\nUNRv6+7Iczc/AZn+4CiuWQJft1YUFFbBsPHM+JW6MK3mfaw3kEeoqEAtVuSPHxuP\nOYPDU+TmencMfKVcMAnJrsRLep6JU6K0u7tHM1UCgYBH7HmhK7YZJcHsvZTzzxx6\noeCDR1eO2cfj3L8Unkfhu132WlssZV8C7iI//pQ6P4CnUTTzUtrtnD6ah0kVi3be\nteTW/QZ5YDGVZSnGTIV+YzHeK/NxkxheVHvA18xITFbcyEWZj3h1R2VsEOPrIjF8\nNEE3b5I0LzyyaNxvzDAC2w==\n-----END PRIVATE KEY-----\n", "client_email": "firebase-adminsdk-fbsvc@ticpin-website.iam.gserviceaccount.com", "client_id": "102027578202972861068", "auth_uri": "https://accounts.google.com/o/oauth2/auth", "token_uri": "https://oauth2.googleapis.com/token", "auth_provider_x509_cert_url": "https://www.googleapis.com/oauth2/v1/certs", "client_x509_cert_url": "https://www.googleapis.com/robot/v1/metadata/x509/firebase-adminsdk-fbsvc%40ticpin-website.iam.gserviceaccount.com", "universe_domain": "googleapis.com"}' | wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON

# WhatsApp
echo "Setting WHATSAPP_BEARER_TOKEN..."
echo "EAAYLSSD8uYYBRleNZCvXwPTmHqfHGBbrZCowlyRiivt5g6WoZAR9Df2D2HGV72w9tyRfdZC9E5TCcyJGNKSHgjilpFUVzdr7skB4FYmi9LA4QyraLY5m3IAj6Q9v5MZBbr3mDpxiovDX70YYnQBZAxYEZCJlM2TDKtBRFBhOl1SJslZA75XLCzQ28jv23PABGoZAd9MjV11ZARlDCgfou501iGvi4IhCaYjlI0YamusxlQZBF5G2J6EZBczjrbRo16j49oXlZAm2vXtxYC8nd1aoYxVLq" | wrangler secret put WHATSAPP_BEARER_TOKEN

# Twilio
echo "Setting TWILIO_ACCOUNT_SID..."
echo "ACe58040ae6794748237c168dfa54d3c51" | wrangler secret put TWILIO_ACCOUNT_SID

echo "Setting TWILIO_API_KEY_SID..."
echo "SKa9093b056267df243cc91cb4128ac7aa" | wrangler secret put TWILIO_API_KEY_SID

echo "Setting TWILIO_API_KEY_SECRET..."
echo "DD77tma2YvXVij7ru0Gzh1lQil6i2bX6" | wrangler secret put TWILIO_API_KEY_SECRET

echo "Setting TWILIO_SERVICE_SID..."
echo "VA031227f319d7ae9e8ab7093391615d78" | wrangler secret put TWILIO_SERVICE_SID

# Redis (if needed)
echo "Setting REDIS_PASSWORD..."
echo "VssGRyHHBZiTpNTtku22sRNruuNOLnzapAZCADV9hNI=" | wrangler secret put REDIS_PASSWORD

echo "✅ All secrets set successfully"
echo ""

# Step 3: Deploy
echo "🚀 Step 3: Deploying to Cloudflare Containers..."
echo ""
wrangler deploy
echo ""

echo "✅ Deployment complete!"
echo ""
echo "Next steps:"
echo "1. Get your deployment URL from the output above"
echo "2. Update /organizer-event/.env with the new backend URL"
echo "3. Redeploy frontend: cd ../organizer-event && npm run build && wrangler deploy"
echo "4. Test login → event creation → logout workflow"
echo ""

