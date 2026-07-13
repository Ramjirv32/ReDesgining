#!/bin/bash

# Deployment script for organizer-event to Cloudflare Pages
# This script builds and deploys the organizer-event frontend

set -e  # Exit on error

echo "=========================================="
echo "Deploying organizer-event to Cloudflare"
echo "=========================================="

# Change to project directory
cd /home/ramji/Desktop/FinalTickpinDesgin/organizer-event

# Set Cloudflare credentials
export CLOUDFLARE_API_TOKEN=cfut_CbnUa5ohL5DSaBfX5LosyKhMOc2Y96ROO2ig9Ca436d569d2
export CLOUDFLARE_ACCOUNT_ID=edf373d1f4b386b52e61bd6297cae228

# Set production backend URLs
export NEXT_PUBLIC_BACKEND_URL=https://go-backend.itzrvm2337.workers.dev
export BACKEND_URL=https://go-backend.itzrvm2337.workers.dev

echo ""
echo "Step 1: Building organizer-event..."
echo "=========================================="
pnpm run build

echo ""
echo "Step 2: Deploying to Cloudflare Pages..."
echo "=========================================="
pnpm run deploy

echo ""
echo "✅ Deployment complete!"
echo "=========================================="
echo "Frontend: https://events.ticpin.in"
echo "Backend: https://go-backend.itzrvm2337.workers.dev"
echo "=========================================="
