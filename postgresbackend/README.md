# Ticpin Platform — Architecture & Database Schema Documentation

This document provides a comprehensive blueprint of the **Ticpin Platform**'s architecture, including its frontend interface, backend API service, and database models.

---

## 1. System Architecture Overview

The Ticpin ecosystem is built around a modern client-server model designed for high performance, modularity, and smooth transactional flows for ticket purchasing, dining reservations, and turf bookings.

```mermaid
graph TD
    Client[Next.js Client App / React Web + Mobile] <-->|JSON REST APIs / WebSockets| Backend[Go Fiber REST API]
    Backend <-->|GORM / Connection Pool| DB[(PostgreSQL Database)]
    Backend <-->|Caching & Session Locks| Cache[(Redis Cache)]
    Backend <-->|Media Uploads| Cloudinary[Cloudinary CDN]
    Backend <-->|Auth Tokens| Firebase[Firebase Auth Admin SDK]
    Backend <-->|Payment Checkouts| Cashfree[Cashfree Gateway]
    Backend <-->|Transacation Alerts| SMTP[SMTP Mailer / Gmail API]
    Backend <-->|Mobile Text Alerts| WhatsApp[WhatsApp Business API]
```

### Key Modules:
1. **Frontend Client (`/ticpin`)**:
   * Built on **Next.js** with TypeScript, styling via **TailwindCSS** and custom modern CSS components.
   * Gated via server-side session authentication guards and client stores (Zustand-based stores like `useReservationStore`, identity/auth status).
   * Fully responsive with dedicated views for standard screens and optimized layouts for mobile phones.

2. **Backend API (`/postgresbackend`)**:
   * Developed in **Golang** using the high-performance **Fiber** web framework.
   * Uses **GORM** for ORM Mapping, Schema Migration, and transactional integrity.
   * Connects to **PostgreSQL** with customized pool parameters (`SetMaxOpenConns(80)`, `SetMaxIdleConns(25)`) to handle high concurrency.
   * Leverages **Redis** for state caching and synchronization of database changes.
   * Implements custom background execution runners for cleanup operations (e.g. expiring bookings, clearing slot-locks, and renewal processing).

3. **External Services & integrations**:
   * **Firebase Admin SDK**: Performs backend verification of authentication tokens.
   * **Cloudinary CDN**: Serves as the storage provider for uploaded PAN cards, signatures, and event banners.
   * **Cashfree Payment Gateway**: Processes redirects, checkout flows, refunds, and payout status updates.
   * **SMTP / WhatsApp API**: Triggers transaction confirmation notices, ticketing vouchers, and sales summaries.

---

## 2. Directory Structure

```
postgresbackend/
├── cmd/                # Entrypoint triggers
├── config/             # Config loader, Firebase connection, DB setups, Cloudinary configurations
├── controller/         # Request handling, request validating, business logic controllers
│   ├── admin/
│   ├── auth/
│   ├── booking/
│   ├── dining/
│   ├── event/
│   ├── mobile/
│   └── organizer/
├── middleware/         # Security headers, logging, recovery, audit logs
├── models/             # Go structs mapping database schemas (PostgreSQL tables)
├── pkg/                # Helper libraries (e.g. app setup, validation helper)
├── routes/             # Path routing declarations mapping controllers to paths
├── services/           # Heavy services (e.g. PDF generation, email templates, Pass services)
├── worker/             # Background job runner orchestration
├── main.go             # Backend start handler (launches services & expiry cleaning goroutines)
└── wrangler.toml       # Cloudflare Workers configuration (when deployed as container/worker)
```

---

## 3. Database Schema & Data Models

All data storage is managed in a **PostgreSQL** database. GORM is utilized to enforce constraints, handle serialization of nested objects (using `jsonb`), and organize database transactions.

Below is the detailed reference of all tables and database entities:

### 3.1. Authentication & Security Entities

#### `User`
Tracks standard platform customer logins.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key) — Unique user ID (typically matches Firebase UID).
  * `Email` (`varchar(255)`) — Registered user email.
  * `Phone` (`varchar(20)`) — Mobile number.

#### `Profile`
Contains customer profiles and billing information.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `UserID` (`varchar(36)`, Index) — Linked User record.
  * `Name` (`varchar(255)`) — Full name.
  * `Gender` / `DOB` / `ProfilePhoto`
  * `Address` / `City` / `State` / `Country` / `Pincode` — Billing addresses.

#### `OTPRecord`
Manages verification OTPs for phone validation.
* **Fields**:
  * `Phone` (`varchar(20)`)
  * `OTP` (`varchar(10)`)
  * `ExpiresAt` (`timestamp`)

#### `AuditLog`
Stores a security trail for administrative and sensitive mutations.
* **Fields**:
  * `ID` (`uint`, Primary Key)
  * `ActorID` / `ActorEmail` — Administrator/user identifier.
  * `Action` / `IPAddress` / `UserAgent`
  * `Details` (`text`)
  * `CreatedAt` (`timestamp`)

---

### 3.2. Merchant / Organizer Entities

#### `Organizer`
Stores verified merchants who list events, venues, and dining.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `Name` (`varchar(255)`) / `Email` (`varchar(255)`, Unique) / `Phone` (`varchar(20)`, Unique)
  * `Role` (`varchar(50)`) — Merchant permissions roles.
  * `OrganizerCategory` (`jsonb`) — Registered category domains (e.g., Events, Play, Dining).
  * `IsVerified` (`boolean`) — KYC compliance flag.
  * `PANCardURL` / `PANCardStatus` — Proof of Identity documents.

#### `OrganizerSetup`
KYC, taxation, bank accounts, and merchant agreement contracts.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `OrganizerID` (`varchar(36)`, Index)
  * `Category` (`varchar(255)`)
  * `BankAccountNo` / `BankIfsc` / `BankName` / `AccountHolder` — Financial payout endpoints.
  * `GSTNumber` / `PAN` / `PANName` — Tax identification.
  * `Signature` (`text`) — Uploaded handwritten signatory validation.
  * `AgreementPDFURL` (`text`) — Autogenerated and signed agreement contract stored in Cloudinary.

---

### 3.3. Catalog Entities (Events, Play, Dining)

#### `Event`
Stores concert, festival, and show listings.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `OrganizerID` (`varchar(36)`, Index)
  * `Name` (`varchar(255)`) / `Description` (`text`) / `Category` (`varchar(100)`)
  * `Date` (`timestamp`) / `Time` (`varchar(50)`) / `EventEndDate` (`timestamp`)
  * `City` / `VenueName` / `VenueAddress` / `GoogleMapLink`
  * `PortraitImageURL` / `LandscapeImageURL` / `GalleryURLs` (`jsonb`)
  * `TicketCategories` (`jsonb`) — Array of custom ticket classes (category name, price, capacity).
  * `IsLayoutBased` / `LayoutJSON` — Configures custom visual seating grids.
  * `IsSalesPaused` / `IsCanceled` — Sales toggles.

#### `Play`
Manages sport venues, turfs, and courts.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `OrganizerID` (`varchar(36)`, Index)
  * `Name` / `Description` / `City` / `VenueName` / `VenueAddress`
  * `Courts` (`jsonb`) — Registered courts (name, surface type, price per court slot).
  * `PricingPlans` (`jsonb`) — Peak/off-peak pricing definitions.
  * `CustomAvailabilities` (`jsonb`) — Overwrites default availability on special dates.
  * `PortraitImageURL` / `LandscapeImageURL` / `GalleryURLs` (`jsonb`)

#### `Dining`
Manages restaurants, food experiences, and reservation packages.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `OrganizerID` (`varchar(36)`, Index)
  * `Name` / `Description` / `City` / `VenueName` / `VenueAddress`
  * `MenuURLs` (`jsonb`) — Cloudinary paths for digitised menus.
  * `PriceStartsFrom` / `Guide` / `FAQs` (`jsonb`)
  * `PortraitImageURL` / `LandscapeImageURL`

---

### 3.4. Transactional Entities (Bookings & Payments)

#### `Booking`
Event ticket sales records, processing CGST/SGST/IGST splits.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `BookingID` (`varchar(50)`, Unique Index) — Customer-facing transaction receipt ID.
  * `UserID` / `UserEmail` / `UserName` / `UserPhone` — Customer details.
  * `EventID` / `EventName` / `OrganizerID`
  * `Tickets` (`jsonb`) — Array of purchased tickets (Category, price, count).
  * `OrderAmount` / `BookingFee` / `DiscountAmount` / `GrandTotal`
  * `CGST` / `SGST` / `IGST` / `TotalGST` / `TotalPayable` — Tax calculations.
  * `PaymentID` / `OrderID` / `PaymentGateway` / `Status` — Transaction tracking metrics.
  * `PayoutStatus` / `NetPayout` / `PayoutProcessed` — Financial records for payment settlements with organizers.

#### `PlayBooking`
Booking records for turfs and courts.
* **Fields**:
  * `ID` / `BookingID` (`varchar(50)`, Unique Index)
  * `UserID` / `UserEmail` / `UserName` / `UserPhone`
  * `PlayID` / `VenueName` / `OrganizerID`
  * `Date` / `Slot` / `Duration` — Reservation details.
  * `GrandTotal` / `Status` / `PaymentID` / `OrderID`
  * `CGST` / `SGST` / `IGST` / `TotalGST` / `TotalPayable`

#### `DiningBooking`
Booking records for table reservations.
* **Fields**:
  * `ID` / `BookingID` (`varchar(50)`, Unique Index)
  * `UserID` / `UserEmail` / `UserName` / `UserPhone`
  * `DiningID` / `VenueName` / `OrganizerID`
  * `Date` / `TimeSlot` / `Guests` — Number of reserved seats.
  * `GrandTotal` / `Status` / `PaymentID` / `OrderID`
  * `CGST` / `SGST` / `IGST` / `TotalGST` / `TotalPayable`

#### `EventReservation`
Temporary database state holding tickets for 10 minutes during checkout to avoid overselling.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `EventID` (`varchar(36)`)
  * `UserID` (`varchar(255)`)
  * `Status` (`varchar(50)`) — `PENDING`, `PENDING_PAYMENT`, `CONFIRMED`, or `EXPIRED`.
  * `ExpiresAt` (`timestamp`) — Default 10 minutes from allocation.
  * `PaymentExpiresAt` (`timestamp`) — Lock-hold during external gateway transitions.

#### `TicpinPass`
Platform-wide premium membership passes giving discount benefits.
* **Fields**:
  * `ID` (`varchar(36)`, Primary Key)
  * `UserID` / `Phone`
  * `QRToken` (`varchar(255)`, Unique Index) — Scannable token validation.
  * `Status` / `StartDate` / `EndDate`
  * `Benefits` (`jsonb`) — Custom structs containing:
    * `TurfBookings` (Total, Used, Remaining count)
    * `DiningVouchers` (Total, Used, Value each)
    * `EventsDiscountActive` (boolean)
  * `Renewals` (`jsonb`) — History records of subscription renewals.

#### `Verifier` & `VerifiedBooking`
Security checks for validating client ticket QR codes at event entrances.
* **Fields**:
  * `Verifier`: `ID`, `OrganizerID`, `Email`, `Role`, `Password`.
  * `VerifiedBooking`: `ID`, `BookingID`, `VerifiedAt`, `VerifiedBy`.
