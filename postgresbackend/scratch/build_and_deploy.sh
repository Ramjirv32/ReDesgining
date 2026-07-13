#!/bin/bash
set -e

# Uses stored wrangler OAuth session (itzrvm2337@gmail.com) which has containers:write
# Do NOT set CLOUDFLARE_API_TOKEN here — it would override the OAuth session


IMAGE_TAG="go-backend-gobackend:latest"
REGISTRY="registry.cloudflare.com"

echo "🔨 Building Docker image with secrets baked in..."

docker build \
  --build-arg DATABASE_URL="postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true" \
  --build-arg JWT_SECRET="0EUIvUpeQ4/M5mEW6uIhxioHo0O18mnu8PdtvzQtE2w=" \
  --build-arg EVENTS_APP_PASSWORD="tnco qmio jhkr ldqb" \
  --build-arg ADMIN_APP_PASSWORD="tnco qmio jhkr ldqb" \
  --build-arg PLAY_APP_PASSWORD="irjs ojvn fbmh orht" \
  --build-arg DINING_APP_PASSWORD="whig xtqf vwsh dzrw" \
  --build-arg FIREBASE_API_KEY="AIzaSyAPV0uMltMrCiH2hWzWPhtSJMym650EmSE" \
  --build-arg FIREBASE_APP_ID="1:203643258055:web:75e756c24d6d3e380a2ae2" \
  --build-arg "FIREBASE_SERVICE_ACCOUNT_JSON={\"type\":\"service_account\",\"project_id\":\"ticpin-website\",\"private_key_id\":\"f745024109b284384ae7e2a38c812fb714a17b28\",\"client_email\":\"firebase-adminsdk-fbsvc@ticpin-website.iam.gserviceaccount.com\",\"client_id\":\"102027578202972861068\"}" \
  --build-arg RAZORPAY_KEY_ID="rzp_live_Sfoa7iPvGXuN0d" \
  --build-arg RAZORPAY_KEY_SECRET="8V7WvezqdMYbAJy6xhXfKkrU" \
  --build-arg RAZORPAY_WEBHOOK_SECRET="dharun" \
  --build-arg CASHFREE_CLIENT_ID="CF1205067D886NCG141OC73AAR5P0" \
  --build-arg CASHFREE_CLIENT_SECRET="cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959" \
  --build-arg CASHFREE_VERIFICATION_CLIENT_ID="CF1205067D886NCG141OC73AAR5P0" \
  --build-arg CASHFREE_VERIFICATION_CLIENT_SECRET="cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959" \
  --build-arg CLOUDINARY_URL="cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy" \
  --build-arg WHATSAPP_BEARER_TOKEN="EAAYLSSD8uYYBRleNZCvXwPTmHqfHGBbrZCowlyRiivt5g6WoZAR9Df2D2HGV72w9tyRfdZC9E5TCcyJGNKSHgjilpFUVzdr7skB4FYmi9LA4QyraLY5m3IAj6Q9v5MZBbr3mDpxiovDX70YYnQBZAxYEZCJlM2TDKtBRFBhOl1SJslZA75XLCzQ28jv23PABGoZAd9MjV11ZARlDCgfou501iGvi4IhCaYjlI0YamusxlQZBF5G2J6EZBczjrbRo16j49oXlZAm2vXtxYC8nd1aoYxVLq" \
  --build-arg TWILIO_ACCOUNT_SID="ACe58040ae6794748237c168dfa54d3c51" \
  --build-arg TWILIO_API_KEY_SID="SKa9093b056267df243cc91cb4128ac7aa" \
  --build-arg TWILIO_API_KEY_SECRET="DD77tma2YvXVij7ru0Gzh1lQil6i2bX6" \
  --build-arg TWILIO_SERVICE_SID="VA031227f319d7ae9e8ab7093391615d78" \
  --build-arg REDIS_PASSWORD="VssGRyHHBZiTpNTtku22sRNruuNOLnzapAZCADV9hNI=" \
  -t $IMAGE_TAG \
  .

echo "✅ Build complete!"
echo ""
echo "🚀 Deploying via wrangler..."
npx wrangler deploy

echo "✅ Deploy complete!"
