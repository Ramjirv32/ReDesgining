#!/bin/bash

# Master deployment script for all frontends
# Deploys: organizer-event, ticpin, ticpin-admin

set -e  # Exit on error

PROJECT_DIR="/home/ramji/Desktop/FinalTickpinDesgin"

# Cloudflare credentials
export CLOUDFLARE_API_TOKEN=cfut_CbnUa5ohL5DSaBfX5LosyKhMOc2Y96ROO2ig9Ca436d569d2
export CLOUDFLARE_ACCOUNT_ID=edf373d1f4b386b52e61bd6297cae228

# Production backend URL
export NEXT_PUBLIC_BACKEND_URL=https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io
export BACKEND_URL=https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io

echo ""
echo "╔════════════════════════════════════════════════════════╗"
echo "║   TICPIN FRONTEND DEPLOYMENT - All Projects           ║"
echo "╚════════════════════════════════════════════════════════╝"
echo ""

# Deploy 1: organizer-event
echo "┌────────────────────────────────────────────────────────┐"
echo "│ 1️⃣  Deploying organizer-event..."
echo "└────────────────────────────────────────────────────────┘"
cd "$PROJECT_DIR/organizer-event"
echo "Building..."
pnpm run build
echo "Deploying to Cloudflare..."
pnpm run deploy
echo "✅ organizer-event deployed!"
echo ""

# Deploy 2: ticpin (user frontend)
echo "┌────────────────────────────────────────────────────────┐"
echo "│ 2️⃣  Deploying ticpin (User Frontend)..."
echo "└────────────────────────────────────────────────────────┘"
cd "$PROJECT_DIR/ticpin"
echo "Building..."
pnpm run build
echo "Deploying to Cloudflare..."
pnpm run deploy
echo "✅ ticpin deployed!"
echo ""

# Deploy 3: ticpin-admin
echo "┌────────────────────────────────────────────────────────┐"
echo "│ 3️⃣  Deploying ticpin-admin (Admin Frontend)..."
echo "└────────────────────────────────────────────────────────┘"
cd "$PROJECT_DIR/ticpin-admin"
echo "Building..."
pnpm run build
echo "Deploying to Cloudflare..."
pnpm run deploy
echo "✅ ticpin-admin deployed!"
echo ""

echo "╔════════════════════════════════════════════════════════╗"
echo "║   ✅ ALL DEPLOYMENTS COMPLETE!                        ║"
echo "╚════════════════════════════════════════════════════════╝"
echo ""
echo "Deployed Services:"
echo "  • Organizer Event:  https://events.ticpin.in"
echo "  • User Frontend:    https://ticpin.in"
echo "  • Admin Frontend:   https://admin.ticpin.in"
echo "  • Backend API:      https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io"
echo ""
