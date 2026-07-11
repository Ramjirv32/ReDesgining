#!/bin/bash

# Organizer-Event Deployment Script
# Deploys Next.js app to Cloudflare Workers

set -e  # Exit on error

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_DIR="$SCRIPT_DIR/organizer-event"

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Functions
print_header() {
    echo -e "\n${BLUE}========================================${NC}"
    echo -e "${BLUE}$1${NC}"
    echo -e "${BLUE}========================================${NC}\n"
}

print_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

print_error() {
    echo -e "${RED}❌ $1${NC}"
}

print_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

print_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

# Main deployment flow
main() {
    print_header "Organizer-Event Deployment to Cloudflare"
    
    # Step 1: Check prerequisites
    print_header "Step 1: Checking Prerequisites"
    
    if ! command -v node &> /dev/null; then
        print_error "Node.js is not installed"
        exit 1
    fi
    print_success "Node.js found: $(node --version)"
    
    if ! command -v npm &> /dev/null; then
        print_error "npm is not installed"
        exit 1
    fi
    print_success "npm found: $(npm --version)"
    
    if ! command -v wrangler &> /dev/null; then
        print_warning "Wrangler not found globally, installing..."
        npm install -g wrangler
    fi
    print_success "Wrangler found: $(wrangler --version)"
    
    # Step 2: Verify directory
    print_header "Step 2: Verifying Project Directory"
    
    if [ ! -d "$PROJECT_DIR" ]; then
        print_error "Project directory not found: $PROJECT_DIR"
        exit 1
    fi
    print_success "Project directory found: $PROJECT_DIR"
    
    cd "$PROJECT_DIR"
    print_info "Working directory: $(pwd)"
    
    # Step 3: Set environment variables
    print_header "Step 3: Setting Cloudflare Credentials"
    
    # Check if token is in .env
    if [ -f ".env" ]; then
        if grep -q "CLOUDFLARE_API_TOKEN" ".env"; then
            print_info "Loading Cloudflare credentials from .env"
            export $(grep -E '^CLOUDFLARE_API_TOKEN' .env | xargs)
            export $(grep -E '^CLOUDFLARE_ACCOUNT_ID' .env | xargs)
        else
            print_error "Cloudflare credentials not found in .env"
            print_info "Please add:"
            print_info "CLOUDFLARE_API_TOKEN=your_token_here"
            print_info "CLOUDFLARE_ACCOUNT_ID=your_account_id_here"
            exit 1
        fi
    else
        print_warning ".env file not found, using system environment variables"
    fi
    
    if [ -z "$CLOUDFLARE_API_TOKEN" ]; then
        print_error "CLOUDFLARE_API_TOKEN not set"
        exit 1
    fi
    print_success "Cloudflare credentials loaded"
    
    # Step 4: Verify authentication
    print_header "Step 4: Verifying Cloudflare Authentication"
    
    if ! wrangler whoami 2>/dev/null; then
        print_error "Cloudflare authentication failed"
        print_info "Possible solutions:"
        print_info "1. Regenerate API token with Worker permissions"
        print_info "2. Ensure token is not truncated"
        print_info "3. Check token has correct permissions:"
        print_info "   - Account.Workers.Subdomain"
        print_info "   - Account.Workers and KV Storage.Read/Write"
        print_info "4. Visit: https://dash.cloudflare.com/profile/api-tokens"
        exit 1
    fi
    print_success "Cloudflare authentication successful"
    
    # Step 5: Install dependencies
    print_header "Step 5: Installing Dependencies"
    
    if [ ! -d "node_modules" ]; then
        print_info "Installing npm packages..."
        npm install
        print_success "Dependencies installed"
    else
        print_info "Dependencies already installed"
    fi
    
    # Step 6: Build application
    print_header "Step 6: Building Application"
    
    print_info "Running: npm run build"
    npm run build || {
        print_error "Build failed"
        print_info "Check the error messages above"
        exit 1
    }
    print_success "Build completed successfully"
    
    # Step 7: Deploy to Cloudflare
    print_header "Step 7: Deploying to Cloudflare"
    
    print_info "Running: npm run deploy"
    
    if npm run deploy; then
        print_success "Deployment completed successfully!"
        
        print_header "Deployment Complete"
        print_success "Your app has been deployed to Cloudflare Workers"
        
        # Get worker name
        WORKER_NAME=$(grep '"name"' wrangler.jsonc | head -1 | sed 's/.*"\([^"]*\)".*/\1/')
        
        print_info "Worker name: $WORKER_NAME"
        print_info "To view deployments: wrangler deployments list"
        print_info "To view logs: wrangler tail"
        
        echo ""
        print_header "Next Steps"
        print_info "1. Monitor the deployment: wrangler tail"
        print_info "2. Test the app in your browser"
        print_info "3. Configure custom domain (if needed)"
        print_info "4. Set up monitoring and alerts"
        print_info "5. Review environment variables in dashboard"
        
        return 0
    else
        print_error "Deployment failed"
        print_info "Check the error messages above"
        print_info "Common issues:"
        print_info "1. Invalid or expired API token"
        print_info "2. Insufficient permissions"
        print_info "3. Worker already exists with different config"
        print_info "4. Network connectivity issue"
        return 1
    fi
}

# Run main function
main
EXIT_CODE=$?

print_header "Deployment Status"
if [ $EXIT_CODE -eq 0 ]; then
    print_success "Deployment script completed successfully"
else
    print_error "Deployment script encountered errors (Exit code: $EXIT_CODE)"
fi

exit $EXIT_CODE
