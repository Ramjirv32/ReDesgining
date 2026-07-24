# Ticpin - Event Booking & Management Platform

A comprehensive event booking and management platform with multiple applications for users, organizers, and administrators.

## 🏗️ Architecture

Ticpin is a multi-application platform consisting of:

- **Backend API** (Go/Fiber) - RESTful API with PostgreSQL, Redis, Firebase
- **User App** (Next.js) - Main booking platform for end users
- **Admin Dashboard** (Next.js) - Administrative control panel
- **Event Organizer Portal** (Next.js) - Event management interface
- **Play Organizer Portal** (Next.js) - Sports venue/turf management
- **Scanner App** - QR code verification system

## 📁 Project Structure

```
FinalTickpinDesgin/
├── postgresbackend/          # Go backend API
│   ├── api/                  # API handlers
│   ├── config/               # Configuration management
│   ├── controller/           # Business logic controllers
│   ├── models/               # Database models (GORM)
│   ├── routes/               # Route definitions
│   ├── services/             # Service layer
│   ├── cache/                # Redis caching
│   ├── middleware/           # Custom middleware
│   ├── worker/               # Background workers
│   ├── migrations/           # Database migrations
│   └── scripts/              # Utility scripts
├── ticpin/                   # User-facing Next.js app
│   ├── src/
│   │   ├── app/              # Next.js app directory
│   │   └── components/       # React components
│   └── public/               # Static assets
├── ticpin-admin/             # Admin dashboard
│   ├── app/                  # Next.js app directory
│   ├── components/           # React components
│   └── lib/                  # Utility libraries
├── organizer-event/          # Event organizer portal
│   ├── app/                  # Next.js app directory
│   ├── components/           # React components
│   └── store/                # State management
├── organizer-play/           # Play/turf organizer portal
│   ├── src/                  # Source code
│   └── public/              # Static assets
└── Scanner/                  # QR code scanner application
```

## 🚀 Tech Stack

### Backend (Go)
- **Framework**: Fiber v2.52.5 (high-performance HTTP framework)
- **Database**: PostgreSQL with GORM ORM
- **Cache**: Redis (go-redis v9)
- **Authentication**: Firebase Auth, JWT (golang-jwt/jwt)
- **File Storage**: Cloudinary
- **Email**: gomail
- **PDF Generation**: gofpdf
- **Logging**: zerolog
- **Environment**: godotenv

### Frontend (Next.js)
- **Framework**: Next.js 16.x (App Router)
- **UI Components**: Radix UI, shadcn/ui
- **Styling**: Tailwind CSS v4
- **State Management**: Zustand
- **Data Fetching**: TanStack Query
- **Charts**: Recharts
- **PDF**: jsPDF, html2canvas
- **QR Codes**: qrcode.react
- **Canvas**: Konva, react-konva
- **Deployment**: Cloudflare Workers (@opennextjs/cloudflare)
- **Authentication**: Firebase

## 🔧 Prerequisites

- **Go**: 1.25.0 or higher
- **Node.js**: 20.x or higher
- **PostgreSQL**: 14.x or higher
- **Redis**: 7.x or higher
- **pnpm**: Latest version (recommended)

## 📦 Installation

### Backend Setup

```bash
cd postgresbackend

# Install dependencies
go mod download

# Copy environment file
cp .env.example .env

# Configure environment variables
# Edit .env with your database credentials, API keys, etc.

# Run database migrations
go run cmd/init_schema/main.go

# Create indexes
go run cmd/create_indexes/main.go

# Run the server
go run main.go
```

### Frontend Setup

#### User Appticpin/
```bash
cd ticpin

# Install dependencies
pnpm install

# Copy environment file
cp .env.example .env.local

# Run development server
pnpm dev
```

#### Admin Dashboard
```bash
cd ticpin-admin

# Install dependencies
pnpm install

# Copy environment file
cp .env.example .env

# Run development server
pnpm dev
```

#### Event Organizer Portal
```bash
cd organizer-event

# Install dependencies
pnpm install

# Copy environment file
cp .env.example .env.local

# Run development server
pnpm dev
```

#### Play Organizer Portal
```bash
cd organizer-play

# Install dependencies
pnpm install

# Copy environment file
cp .env.example .env.local

# Run development server
pnpm dev
```

## 🔐 Environment Variables

### Backend (.env)
```env
# Database
DATABASE_URL=postgresql://user:password@host:port/dbname?sslmode=require

# Firebase
FIREBASE_API_KEY=your_firebase_api_key
FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_STORAGE_BUCKET=your_bucket
FIREBASE_MESSAGING_SENDER_ID=your_sender_id
FIREBASE_APP_ID=your_app_id

# Cloudinary
CLOUDINARY_URL=cloudinary://api_key:api_secret@cloud_name

# Redis
REDIS_URL=redis://localhost:6379

# JWT
JWT_SECRET=your_jwt_secret

# Server
PORT=9000
ENV=development
```

### Frontend (.env.local)
```env
NEXT_PUBLIC_API_URL=http://localhost:9000
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
```

## 🗄️ Database Schema

The backend uses GORM for database modeling with the following main entities:

- **Users & Authentication**: User, Admin, Organizer, Profile
- **Events**: Event, EventGuide, Artist, TicketCategory, FAQ, ContactPerson
- **Bookings**: Booking, BookingTicket, EventReservation, ReservationTicket
- **Play Venues**: Play, PlayBooking, PlayBookingTicket, Court, PricingPlan
- **Dining**: Dining, DiningBooking, DiningFAQ, DiningGuide
- **Passes**: TicpinPass, PassBenefit
- **Coupons**: Coupon, CouponUsage
- **Gate Control**: Gate, GateControlLog, Verifier, VerifiedBooking
- **Notifications**: Notification, UserNotification
- **Chat**: ChatSession, ChatMessage
- **Audit**: AuditLog, Donation, PayoutSettlement

## 🚢 Deployment

### Backend Deployment

```bash
# Build the application
cd postgresbackend
go build -o ticpin-backend main.go

# Run with Docker
docker build -t ticpin-backend .
docker run -p 9000:9000 ticpin-backend
```

### Frontend Deployment (Cloudflare Workers)

```bash
# For each frontend app
cd ticpin  # or ticpin-admin, organizer-event, organizer-play

# Build and deploy
pnpm run deploy
```

### Deployment Scripts

The project includes several deployment scripts:
- `deploy.sh` - Main deployment script
- `deploy-all-frontends.sh` - Deploy all frontend apps
- `deploy-ticpin.sh` - Deploy user app
- `deploy-organizer-event.sh` - Deploy event organizer portal
- `deploy-scanner.sh` - Deploy scanner app

## 🧪 Testing

### Backend Testing
```bash
cd postgresbackend
go test ./...
```

### Frontend Testing
```bash
cd ticpin  # or other frontend apps
pnpm test
```

## 📊 Features

### User App
- Event discovery and booking
- Play/turf venue reservations
- Dining experience bookings
- QR code ticket generation
- Payment processing
- User authentication (Firebase)
- Profile management

### Admin Dashboard
- User management
- Organizer verification
- Event approval
- Revenue analytics
- System monitoring
- Audit logs

### Event Organizer Portal
- Event creation and management
- Ticket category setup
- Pricing management
- Booking management
- Analytics dashboard
- Contact person management

### Play Organizer Portal
- Venue/turf management
- Court scheduling
- Availability management
- Booking management
- Pricing plans
- Custom availability

### Backend API
- RESTful API design
- JWT authentication
- Redis caching
- Background workers
- PDF invoice generation
- Email notifications
- QR code generation
- File upload (Cloudinary)

## 🔧 Maintenance Scripts

The backend includes several utility scripts in `scripts/`:
- `clear_database.go` - Clear all database tables
- `dump_tables.go` - Export table data to JSON
- `check_duplicates.go` - Check for duplicate records
- `cleanup_expired_offers.go` - Clean up expired offers
- `cleanup_passes.go` - Clean up expired passes
- `generate_invoices.go` - Generate PDF invoices

## 📈 Performance

- **Database**: Composite indexes on frequently queried columns
- **Caching**: Redis for session data and frequently accessed data
- **API**: Fiber framework for high-performance HTTP handling
- **Frontend**: Next.js with static generation and server-side rendering
- **Deployment**: Cloudflare Workers for global edge deployment

## 🔒 Security

- Firebase Authentication for user management
- JWT token-based API authentication
- Environment variable configuration
- SQL injection prevention (GORM parameterized queries)
- XSS prevention (DOMPurify for HTML sanitization)
- CORS configuration
- Rate limiting (middleware)

## 📝 License

This project is proprietary software.

## 👥 Support

For support and inquiries, please contact the development team.

## 🔄 Version History

- **v1.0.0** - Initial release with core booking features
- **v1.1.0** - Added play/turf booking functionality
- **v1.2.0** - Added dining experience booking
- **v1.3.0** - Enhanced admin dashboard with analytics
- **v2.0.0** - Migration to Next.js 16 and Cloudflare Workers deployment

---

**Built with ❤️ for the Ticpin platform**
