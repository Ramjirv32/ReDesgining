#!/bin/bash

# Master deployment script for all frontends
# Deploys: organizer-event, ticpin, ticpin-admin

set -e  # Exit on error

PROJECT_DIR="/home/ramji/Desktop/FinalTickpinDesgin"

# Function to load environment variables from a .env file
load_env() {
    local env_file="$1"
    if [ -f "$env_file" ]; then
        echo "Loading environment variables from $env_file..."
        while IFS= read -r line || [ -n "$line" ]; do
            # Skip comments and empty lines
            [[ "$line" =~ ^#.*$ ]] && continue
            [[ -z "$line" ]] && continue
            
            # Extract key and value
            key=$(echo "$line" | cut -d= -f1)
            val=$(echo "$line" | cut -d= -f2-)
            
            # Strip quotes if present
            val="${val%\"}"
            val="${val#\"}"
            val="${val%\'}"
            val="${val#\'}"
            
            export "$key"="$val"
        done < "$env_file"
    fi
}

# Load root environment variables first
load_env "$PROJECT_DIR/.env"

# Fallbacks for Cloudflare and backend credentials if not set
export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-cfut_CbnUa5ohL5DSaBfX5LosyKhMOc2Y96ROO2ig9Ca436d569d2}"
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-edf373d1f4b386b52e61bd6297cae228}"
export NEXT_PUBLIC_BACKEND_URL="${NEXT_PUBLIC_BACKEND_URL:-https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io}"
export BACKEND_URL="${BACKEND_URL:-https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io}"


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
load_env ".env"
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
load_env ".env"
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
load_env ".env"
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
