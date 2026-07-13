#!/bin/bash

# Deployment script for ticpin (user frontend) to Cloudflare Pages

set -e

echo "=========================================="
echo "Deploying ticpin to Cloudflare"
echo "=========================================="

cd /home/ramji/Desktop/FinalTickpinDesgin/ticpin

# Set production backend URL (remove localhost)
export NEXT_PUBLIC_BACKEND_URL=https://go-backend.itzrvm2337.workers.dev
export BACKEND_URL=https://go-backend.itzrvm2337.workers.dev

# Set Cloudflare credentials (commented out to use active OAuth session)
# export CLOUDFLARE_API_TOKEN=cfut_CbnUa5ohL5DSaBfX5LosyKhMOc2Y96ROO2ig9Ca436d569d2
# export CLOUDFLARE_ACCOUNT_ID=edf373d1f4b386b52e61bd6297cae228

echo ""
echo "Step 1: Building ticpin..."
echo "=========================================="
npx opennextjs-cloudflare build

echo ""
echo "Step 2: Deploying to Cloudflare Workers..."
echo "=========================================="
npx opennextjs-cloudflare deploy

echo ""
echo "✅ Deployment complete!"
echo "=========================================="
echo "Frontend: https://ticpin.in"
echo "Backend: https://go-backend.itzrvm2337.workers.dev"
echo "=========================================="
