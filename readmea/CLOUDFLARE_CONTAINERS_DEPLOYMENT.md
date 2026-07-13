# Cloudflare Containers Deployment Guide - Go Backend

## ✅ Setup Complete

Your Go backend is already configured for Cloudflare Containers deployment in `wrangler.toml`.

---

## Step 1: Install Wrangler CLI

```bash
npm install -g @cloudflare/wrangler
```

Verify installation:
```bash
wrangler --version
```

---

## Step 2: Authenticate with Cloudflare

```bash
wrangler login
```

This will open a browser to authenticate. Follow the prompts.

---

## Step 3: Set Required Secrets

Set all sensitive environment variables as Wrangler secrets:

```bash
cd /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend

# Database
wrangler secret put DATABASE_URL
# Paste: postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true

# JWT
wrangler secret put JWT_SECRET
# Paste: 0EUIvUpeQ4/M5mEW6uIhxioHo0O18mnu8PdtvzQtE2w=

# Firebase
wrangler secret put FIREBASE_API_KEY
# Paste: AIzaSyAPV0uMltMrCiH2hWzWPhtSJMym650EmSE

wrangler secret put FIREBASE_APP_ID
# Paste: 1:203643258055:web:75e756c24d6d3e380a2ae2

# Razorpay
wrangler secret put RAZORPAY_KEY_ID
# Paste: rzp_live_Sfoa7iPvGXuN0d

wrangler secret put RAZORPAY_KEY_SECRET
# Paste: 8V7WvezqdMYbAJy6xhXfKkrU

# Cashfree
wrangler secret put CASHFREE_CLIENT_ID
# Paste: CF1205067D886NCG141OC73AAR5P0

wrangler secret put CASHFREE_CLIENT_SECRET
# Paste: cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959

# Email Passwords (SMTP)
wrangler secret put PLAY_APP_PASSWORD
# Paste: irjs ojvn fbmh orht

wrangler secret put DINING_APP_PASSWORD
# Paste: whig xtqf vwsh dzrw

wrangler secret put EVENTS_APP_PASSWORD
# Paste: tnco qmio jhkr ldqb

wrangler secret put ADMIN_APP_PASSWORD
# Paste: smmk omlg zpoj bvzs

# Cloudinary
wrangler secret put CLOUDINARY_URL
# Paste: cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy

# Firebase Service Account (copy entire JSON as one line)
wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
# Paste the entire JSON from .env file
```

---

## Step 4: Deploy to Cloudflare Containers

```bash
cd /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend

# Build and deploy the container
wrangler deploy
```

**This will:**
1. Build the Docker image from `Dockerfile`
2. Push it to Cloudflare's registry
3. Deploy to Cloudflare Containers
4. Provide you with a URL (e.g., `https://go-backend-xxxxx.containers.workers.dev`)

---

## Step 5: Update Frontend Environment Variables

Once deployed, update organizer-event `.env` with the new URL:

```bash
# /organizer-event/.env
NEXT_PUBLIC_BACKEND_URL=https://go-backend-xxxxx.containers.workers.dev
```

Replace `xxxxx` with your actual deployment URL from Step 4.

---

## Monitoring & Logs

### View live logs:
```bash
wrangler tail
```

### View past deployments:
```bash
wrangler deployments list
```

### Rollback to previous version:
```bash
wrangler rollback
```

---

## Troubleshooting

### Issue: "Error 1101: Worker threw exception"

**Solution:**
```bash
# View logs to see actual error
wrangler tail

# Common causes:
# 1. Missing database connection
# 2. Missing environment variables
# 3. Port not exposed correctly

# Redeploy with updated secrets:
wrangler deploy
```

### Issue: "Container failed to start"

**Check:**
```bash
# 1. Verify Dockerfile builds locally
docker build -t go-backend .

# 2. Run locally to test
docker run -p 9000:9000 \
  -e DATABASE_URL="..." \
  -e JWT_SECRET="..." \
  go-backend

# 3. If works locally, check secrets are set
wrangler secret list
```

### Issue: "CORS errors from frontend"

**Solution:** Update CORS_ORIGINS in wrangler.toml:
```toml
CORS_ORIGINS = "https://organizer-event-xxxxx.workers.dev,https://yourdomain.com"
```

Then redeploy:
```bash
wrangler deploy
```

---

## Important Notes

✅ **Costs:**
- Cloudflare Containers pricing: $10-50/month depending on usage
- Much cheaper than traditional VPS
- Includes global CDN

✅ **Security:**
- Secrets are encrypted and never exposed
- HTTPS by default
- DDoS protection included

✅ **Performance:**
- Deployed to global edge network
- Auto-scaling built-in
- No cold starts for reasonable load

✅ **Environment:**
- Supports Linux containers
- Can use any Dockerfile
- Redis, databases supported via networking

---

## Quick Reference: Deployment Commands

```bash
# Setup
wrangler login

# Deploy
wrangler deploy

# Monitor
wrangler tail

# View secrets
wrangler secret list

# Set secret
wrangler secret put KEY_NAME

# Rollback
wrangler rollback

# Check status
wrangler deployments list
```

---

## Next Steps

1. ✅ Run `wrangler login`
2. ✅ Set all secrets with `wrangler secret put`
3. ✅ Deploy with `wrangler deploy`
4. ✅ Get deployment URL
5. ✅ Update frontend `.env` with new URL
6. ✅ Test the connection

Done! Your Go backend is now running on Cloudflare Containers! 🎉

