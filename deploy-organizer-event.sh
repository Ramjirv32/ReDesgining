#!/bin/bash

# Deployment script for organizer-event to Cloudflare Pages
# This script builds and deploys the organizer-event frontend

set -e  # Exit on error

echo "=========================================="
echo "Deploying organizer-event to Cloudflare"
echo "=========================================="

# Change to project directory
cd /home/ramji/Desktop/FinalTickpinDesgin/organizer-event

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

# Load root and local .env files
load_env "/home/ramji/Desktop/FinalTickpinDesgin/.env"
load_env "/home/ramji/Desktop/FinalTickpinDesgin/organizer-event/.env"

# Set credentials with fallbacks
export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN}"
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-edf373d1f4b386b52e61bd6297cae228}"
export NEXT_PUBLIC_BACKEND_URL="${NEXT_PUBLIC_BACKEND_URL:-https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io}"
export BACKEND_URL="${BACKEND_URL:-https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io}"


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
echo "Backend: https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io"
echo "=========================================="
