# postgresbackend Codebase Index

**Last Updated**: 2026-09-23 | **Total Go Files**: 359

## Quick Navigation

### Core Layers

| Layer | Path | Purpose |
|-------|------|---------|
| **Models** | `models/` | Data structures (37 files) |
| **Services** | `services/` | Business logic & integrations |
| **Controllers** | `controller/` | Request handlers |
| **Routes** | `routes/` | URL routing |
| **Middleware** | `middleware/` | Request processing (auth, cache, rate limit) |
| **Config** | `config/` | App & infrastructure setup |
| **Utils** | `utils/` | Helpers (validation, hashing, transactions) |
| **Cache** | `cache/` | Redis management |

---

## Data Models (`models/`)

**Core Entities:**
- `booking.go` - Booking records
- `event.go` - Events/shows
- `user.go` - Users
- `organizer.go` - Organizers/venues
- `admin.go` - Admins

**Secondary Entities:**
- `event_reservation.go`, `manualbooking.go`, `payout.go`, `pass.go`, `play.go`
- `gate.go`, `dining.go`, `chat.go`, `donation.go`
- `verification.go`, `otp.go`, `coupon.go`, `offer.go`
- `audit.go`, `notification.go`, `refresh_token.go`
- `user_like.go`, `lock.go`, `gate_control.go`, `ticket_qr_token.go`
- `credential_logs.go`, `verifier.go`, `profile.go`

---

## Services (`services/`)

**Core Services:**
| Service | Purpose |
|---------|---------|
| `booking/` | Booking logic + reminder_service.go |
| `notification/` | Email, WhatsApp, SMS delivery |
| `verification/` | Cashfree payment verification |
| `payment/` | Payment processing |
| `otp/` | OTP generation & validation |
| `auth/` | Authentication logic |

**Domain Services:**
- `event/` (event.go, lifecycle.go) - Event management
- `organizer/` - Organizer operations
- `user/` - User management
- `admin/` - Admin operations
- `newadmin/` - New admin portal logic
- `coupon/`, `offer/`, `pass/`, `play/`, `dining/`, `chat/`
- `tax/` - Tax PDF generation
- `whatsapp/` - WhatsApp integration
- `cache/` - Cache operations
- `mobile/` - Mobile API
- `bookingstatus/` - Booking status tracking

---

## Controllers (`controller/`)

**Request Handlers by Domain:**
```
admin/              → Admin operations
newadmin/           → New admin portal
auth/               → Login/signup
user/               → User management
booking/            → Booking operations (user/history.go)
organizer/          → Organizer features (dining/, verification/)
event/              → Event management
pass/               → Pass/ticket endpoints
payment/            → Webhook handlers (cashfree_webhook.go, razorpay_webhook.go)
verification/       → Verification endpoints
scanner/            → QR code scanning
mobile/             → Mobile API
cache/              → Cache management
dining/             → Dining features
manualbooking/      → Manual booking
play/               → Performance/play
profile/            → User profiles
otp/                → OTP endpoints
```

---

## Routes (`routes/`)

Maps URLs to controllers. One subdirectory per domain matching `controller/` structure.

**Key Routes:**
- `routes/admin/` - Admin panel endpoints
- `routes/newadmin/` - New admin portal endpoints
- `routes/auth/` - Authentication endpoints
- `routes/booking/` - Booking endpoints
- `routes/payment/` - Payment webhooks

---

## Middleware (`middleware/`)

| Middleware | Purpose |
|-----------|---------|
| `auth.go` | JWT authentication |
| `cache.go` | HTTP response caching |
| `ratelimit.go` | Request rate limiting |
| `auth_ratelimit.go` | Auth endpoint protection |
| `security_audit.go` | Security event logging |
| `mutation_invalidation.go` | Cache invalidation on writes |

---

## Configuration (`config/`)

| File | Purpose |
|------|---------|
| `database.go` | PostgreSQL connection |
| `app_config.go` | App-wide settings |
| `jwt.go` | JWT token settings |
| `firebase_admin.go` | Firebase Admin SDK |
| `mailer.go` | Email service setup |
| `cloudinary.go` | Image storage |
| `whatsapp.go` | WhatsApp API |
| `hardcoded_env.go` | Environment variables |

---

## Caching Layer (`cache/`)

- `manager.go` - Redis connection & operations
- `cache.go` - Caching utilities
- `watch.go` - Cache invalidation watcher

---

## Utilities (`utils/`)

- `validator.go` - Input validation
- `hash.go` - Password hashing (bcrypt likely)
- `transaction_helpers.go` - Database transaction helpers

---

## Database & Deployment

| Component | Purpose |
|-----------|---------|
| `migrations/` | Schema migrations |
| `pkg/dbindex/` | Database indexing utilities |
| `Dockerfile` | Container image |
| `docker-compose.yml` | Local dev environment |
| `Makefile` | Build commands |
| `vercel.json` | Vercel deployment config |
| `wrangler.toml` | Cloudflare Workers config |

---

## Development Tools (`cmd/`)

- `add_indexes/` - Add database indexes
- `clear_cache/` - Clear Redis cache
- `find_booking/` - Debug booking lookup
- `flush_redis/` - Flush Redis
- `seed_admin/` - Create admin user

---

## Recent Changes (Git Status)

### Modified Files
- `config/database.go` - DB setup changes
- `main.go` - App initialization
- `models/booking.go` - Booking model updates
- `services/booking/reminder.go` - Reminder logic
- `services/notification/notification.go` - Notification updates
- `services/otp/otp.go` - OTP updates
- `services/verification/cashfree.go` - Payment verification
- `services/whatsapp/whatsapp.go` - WhatsApp integration
- `controller/verification/verification.go` - Verification logic
- `controller/organizer/verification/verification.go` - Organizer verification
- `middleware/auth.go` - Auth middleware
- `routes/admin/admin.go` - Admin routes
- `routes/newadmin/newadmin.go` - New admin routes
- `pkg/app/app.go` - App setup

### Deleted Files
- `controller/newadmin/booking_reminders.go` - Refactored

### New Files/Features
- `TAX_PDF_IMPLEMENTATION.md` - Tax PDF feature
- `controller/admin/bookingreminder/` - Booking reminder controller
- `controller/admin/payouts/` - Payout processing (tax_pdf.go)
- `services/booking/reminder_service.go` - Reminder service
- `services/tax/` - Tax PDF generation
- `ticpin-admin/components/newadminpanel/panels/` - Admin UI components:
  - `BookingReminders.tsx`
  - `TaxPDFDownloads.tsx`

---

## Key Integration Flows

### 🔐 Authentication
```
routes/auth → controller/auth → services/otp → OTP generation
                              → JWT token
middleware/auth.go → Token validation
```

### 📅 Booking Pipeline
```
routes/booking → controller/booking → services/booking
                                   → models/booking
                                   → reminder_service.go (scheduled)
services/notification → Email/WhatsApp confirmation
```

### 💳 Payment & Verification
```
routes/payment → controller/payment → Razorpay/Cashfree webhooks
               → services/verification/cashfree.go
               → services/notification (confirmation)
```

### 📧 Notifications
```
services/notification → Email (config/mailer.go)
                     → WhatsApp (services/whatsapp)
                     → In-app (models/notification)
```

### 📊 Admin Features
**Old Admin:**
- `routes/admin/` → `controller/admin/` → `services/admin/`

**New Admin:**
- `routes/newadmin/` → `controller/newadmin/` → `services/newadmin/`
- New features: Booking Reminders, Tax PDF Downloads

### 🧾 Tax PDF Generation
```
routes/admin/payouts → controller/admin/payouts/tax_pdf.go
                     → services/tax/
                     → PDF output
```

### ⚡ Caching Strategy
```
middleware/cache.go → Response caching
middleware/mutation_invalidation.go → Invalidation on writes
cache/manager.go → Redis operations
services/cache/ → Cache utilities
```

---

## External Integrations

| Service | Config | Purpose |
|---------|--------|---------|
| PostgreSQL | `config/database.go` | Primary DB |
| Redis | `cache/manager.go` | Caching |
| Firebase | `config/firebase_admin.go` | Admin SDK |
| Cloudinary | `config/cloudinary.go` | Image storage |
| Razorpay | `controller/payment/razorpay_webhook.go` | Payments |
| Cashfree | `services/verification/cashfree.go` | Payments |
| Twilio/WhatsApp | `services/whatsapp/`, `config/whatsapp.go` | Messaging |
| SendGrid/SMTP | `config/mailer.go` | Email |
| Cloudflare Workers | `wrangler.toml` | Serverless |
| Vercel | `vercel.json` | Deployment |

---

## Entry Points

- **Main App**: `main.go` + `pkg/app/app.go`
- **Routes Setup**: `routes/admin/admin.go`, `routes/newadmin/newadmin.go`
- **Middleware Stack**: `middleware/` files
- **Config Loading**: `config/` files

---

## Performance Optimizations

- ✅ Rate limiting (auth + general)
- ✅ Redis caching layer
- ✅ HTTP cache middleware
- ✅ Cache invalidation on mutations
- ✅ Database indexing (pkg/dbindex/)
- ✅ Connection pooling (implied in config/database.go)
- ⚠️ Pagination (needs verification in booking/history.go)

---

## Search Tips

**Find booking logic:**
- `grep -r "booking" services/booking/`
- `models/booking.go` for schema
- `controller/booking/` for endpoints

**Find admin features:**
- Old: `routes/admin/`, `controller/admin/`, `services/admin/`
- New: `routes/newadmin/`, `controller/newadmin/`, `services/newadmin/`

**Find notifications:**
- `services/notification/` main logic
- `services/whatsapp/`, `config/mailer.go` integrations

**Find auth:**
- `controller/auth/` endpoints
- `services/otp/` OTP logic
- `middleware/auth.go` JWT validation
- `config/jwt.go` JWT config

**Find payments:**
- `controller/payment/` webhooks
- `services/verification/cashfree.go` verification
- `controller/admin/payouts/` payout processing

