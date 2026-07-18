#!/bin/bash

# ============================================================================
# Deploy Organizer-Event Frontend to Cloudflare Workers
# ============================================================================

set -e

echo "🚀 Deploying Organizer-Event Frontend to Cloudflare"
echo "========================================================"
echo ""

# Set Cloudflare credentials
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-edf373d1f4b386b52e61bd6297cae228}"
# Do not hardcode secret token
export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN}"

echo "✅ Cloudflare credentials set"
echo ""

# Navigate to organizer-event
cd /home/ramji/Desktop/FinalTickpinDesgin/organizer-event

echo "📦 Step 1: Building Next.js project..."
pnpm run build

if [ $? -ne 0 ]; then
    echo "❌ Build failed!"
    exit 1
fi

echo "✅ Build successful"
echo ""

echo "🚀 Step 2: Deploying to Cloudflare Workers..."
pnpm run deploy

if [ $? -ne 0 ]; then
    echo "❌ Deployment failed!"
    exit 1
fi

echo ""
echo "✅ Frontend deployment complete!"
echo ""
echo "Your frontend is now live at: https://organizer-event.itzrvm2337.workers.dev"
echo ""
echo "🎉 Full stack is now deployed:"
echo "   Backend (Go): https://go-backend.itzrvm2337.workers.dev"
echo "   Frontend (Next.js): https://organizer-event.itzrvm2337.workers.dev"
echo ""
echo "Next steps:"
echo "1. Test login flow: Go to https://organizer-event.itzrvm2337.workers.dev"
echo "2. Click 'Start your journey'"
echo "3. Create an event"
echo "4. Logout and verify cookie clearing"
echo ""

