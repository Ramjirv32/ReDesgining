# 📈 SCALING ROADMAP - FROM 1K TO 4K BOOKINGS/SECOND

## Phase 1: QUICK WINS (1-2 weeks) - Reach 1.5-2K bookings/sec

### 1.1 Increase Database Connection Pool
**File:** `postgresbackend/config/database.go`

**Current:**
```go
sqlDB.SetMaxIdleConns(25)      // ← Too low
sqlDB.SetMaxOpenConns(80)      // ← Too low
```

**Recommended (Phase 1):**
```go
sqlDB.SetMaxIdleConns(50)      // Keep warm connections
sqlDB.SetMaxOpenConns(200)     // 2.5x improvement
sqlDB.SetConnMaxLifetime(5 * time.Minute)
```

**Impact:**
- Throughput: 800 → 1600 bookings/sec
- Cost: $0 (config change only)
- Risk: LOW
- Time: 5 minutes + testing

---

### 1.2 Add Rate Limiting
**Location:** `postgresbackend/middleware/`

**Create:** `ratelimit.go`

```go
package middleware

import (
    "github.com/gofiber/fiber/v2"
    "github.com/gofiber/fiber/v2/middleware/limiter"
    "time"
)

func RateLimitMiddleware() fiber.Handler {
    return limiter.New(limiter.Config{
        Max:        100,                    // Max 100 requests
        Expiration: 1 * time.Minute,        // Per minute
        KeyGenerator: func(c *fiber.Ctx) string {
            return c.IP() // Rate limit by IP
        },
        LimitReached: func(c *fiber.Ctx) error {
            return c.Status(429).JSON(fiber.Map{
                "error": "too many requests",
            })
        },
    })
}
```

**Register in routes:**
```go
// In main.go or routes setup
app.Post("/backend/api/events/*/book", middleware.RateLimitMiddleware(), CreateEventBooking)
```

**Impact:**
- Prevents abuse
- Protects from DDoS
- Cost: $0 (built-in to Fiber)
- Time: 30 minutes

---

### 1.3 Add Query Result Caching (Redis)
**Location:** `postgresbackend/cache/event_cache.go`

**New file:**
```go
package cache

import (
    "context"
    "encoding/json"
    "time"
    "github.com/redis/go-redis/v9"
)

type EventCache struct {
    redisClient *redis.Client
}

func NewEventCache(client *redis.Client) *EventCache {
    return &EventCache{redisClient: client}
}

// GetEventAvailability returns cached availability
func (ec *EventCache) GetEventAvailability(eventID string) (map[string]int, error) {
    ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
    defer cancel()
    
    key := "event:availability:" + eventID
    
    // Try Redis first
    val, err := ec.redisClient.Get(ctx, key).Result()
    if err == nil {
        var result map[string]int
        json.Unmarshal([]byte(val), &result)
        return result, nil
    }
    
    // If miss, fetch from DB and cache
    result := /* fetch from DB */
    
    // Cache for 30 seconds
    data, _ := json.Marshal(result)
    ec.redisClient.Set(ctx, key, string(data), 30*time.Second)
    
    return result, nil
}

// InvalidateEventAvailability clears cache on booking
func (ec *EventCache) InvalidateEventAvailability(eventID string) {
    ctx, _ := context.WithTimeout(context.Background(), 1*time.Second)
    ec.redisClient.Del(ctx, "event:availability:"+eventID)
}
```

**Impact:**
- Reduce DB reads by 50-70%
- Cost: $5-10/month (Redis Cloud)
- Time: 4-6 hours

**Setup Instructions:**
```bash
# Docker Compose (local testing)
docker run -d -p 6379:6379 redis:latest

# Redis Cloud (production)
# 1. Go to redis.com
# 2. Create free database
# 3. Copy connection string
```

---

## Phase 2: INFRASTRUCTURE (2-3 weeks) - Reach 2.5-3K bookings/sec

### 2.1 Implement Message Queue
**Technology:** RabbitMQ or AWS SQS

**Architecture:**
```
Frontend
   ↓
POST /api/events/*/book (validation only)
   ↓
Enqueue booking to RabbitMQ
   ↓
Return 202 Accepted immediately
   ↓
Worker processes 100+ bookings/sec from queue
   ↓
Booking stored in DB
   ↓
WebSocket notification to frontend
```

**RabbitMQ Setup (local):**
```bash
docker run -d -p 5672:5672 -p 15672:15672 rabbitmq:latest
```

**Go Implementation:**
```go
// In controller/booking/event.go, replace direct DB call

func CreateEventBooking(c *fiber.Ctx) error {
    // Validate request (same as before)
    // ...
    
    // Instead of DB transaction, enqueue:
    job := BookingJob{
        UserID:      req.UserID,
        EventID:     req.EventID,
        Tickets:     req.Tickets,
        PaymentID:   req.PaymentID,
        OrderAmount: req.OrderAmount,
    }
    
    // Send to RabbitMQ
    queue.PublishBookingJob(job)
    
    // Return immediately with 202
    return c.Status(202).JSON(fiber.Map{
        "message": "booking queued",
        "status":  "processing",
    })
}
```

**Worker Process:**
```go
// New file: worker/booking_processor.go

func ProcessBookingQueue() {
    queue.ConsumeBookingJobs(func(job BookingJob) {
        // Actual booking creation happens here
        CreateEventBookingTx(job)
    })
}
```

**Impact:**
- Decouple API from booking logic
- Can scale workers independently
- Throughput: 1600 → 2500+ bookings/sec
- Cost: $10-30/month (RabbitMQ Cloud) or AWS SQS
- Time: 1-2 weeks

---

### 2.2 Async PDF Generation
**Current:** PDF generated during booking confirmation

**New:** Generate async, store in S3

```go
// File: services/booking/confirmation.go

func SendConfirmationEmail(orderID string, category string) error {
    // ... existing code ...
    
    // Instead of:
    // pdfBytes, err := GenerateReceiptPDF(booking, orgName)
    
    // Do:
    go func() {
        // Generate PDF async
        pdfBytes, err := GenerateReceiptPDF(booking, orgName)
        if err != nil {
            fmt.Printf("PDF generation failed: %v\n", err)
            return
        }
        
        // Upload to S3
        s3URL, err := uploadToS3("booking-receipts", booking.BookingID+".pdf", pdfBytes)
        if err != nil {
            fmt.Printf("S3 upload failed: %v\n", err)
            return
        }
        
        // Send email with S3 link (not attachment)
        config.SendBookingConfirmationWithLink(
            booking.UserEmail,
            booking.BookingID,
            s3URL,
        )
    }()
}
```

**S3 Setup:**
```go
// In config/s3.go
package config

import "github.com/aws/aws-sdk-go/aws/session"
import "github.com/aws/aws-sdk-go/service/s3/s3manager"

var s3Uploader *s3manager.Uploader

func InitS3() {
    sess := session.Must(session.NewSession())
    s3Uploader = s3manager.NewUploader(sess)
}
```

**Impact:**
- Remove PDF generation delay (100-500ms)
- Booking confirmation returns faster
- Cost: $0-5/month (S3 storage)
- Time: 3-4 hours

---

## Phase 3: ADVANCED (3-4 weeks) - Reach 3.5-4K bookings/sec

### 3.1 Database Sharding by Event
**Current:** Single PostgreSQL database (all events)

**New:** Shard by event_id

```
Event_001 → DB Shard 1
Event_002 → DB Shard 2
Event_003 → DB Shard 3
Event_004 → DB Shard 1 (wraps around)
```

**Implementation:**
```go
// In services/booking/shard.go

func GetShardID(eventID string) int {
    hash := hashlib.Hash(eventID)
    return hash % 4  // 4 database shards
}

func GetDB(eventID string) *gorm.DB {
    shardID := GetShardID(eventID)
    return databases[shardID]  // Array of DB connections
}

// Usage in booking creation:
func CreateEventBooking(c *fiber.Ctx) error {
    // ...
    db := GetDB(req.EventID)  // Get right shard
    db.Transaction(func(tx *gorm.DB) error {
        // Use sharded DB for this event
        return createBookingInTx(tx, req)
    })
}
```

**Impact:**
- 4 shards = 4x DB connection pool effectively
- Connection pool: 200 × 4 = 800 connections total
- Throughput: 2500 → 3500+ bookings/sec
- Cost: $100-200/month (4 DB instances)
- Time: 2-3 weeks
- Complexity: HIGH

---

### 3.2 CDN for Receipt Distribution
**Current:** Email with PDF attachment

**New:** PDF + email link via CloudFlare/CloudFront

```go
// In uploadToS3:
func uploadToS3(bucket, key string, data []byte) (string, error) {
    // Upload to S3
    s3URL := /* s3 URL */
    
    // Generate CloudFlare CDN URL
    cdnURL := fmt.Sprintf(
        "https://receipts.yourdomain.com/%s",
        key,
    )
    
    return cdnURL, nil
}
```

**CloudFlare Setup:**
```
1. Go to CloudFlare dashboard
2. Add S3 bucket as origin
3. Create zone for receipts.yourdomain.com
4. Cache policy: 7 days
```

**Impact:**
- Faster receipt downloads
- Reduced S3 egress costs
- Cost: Free-$20/month (CloudFlare)
- Time: 2 hours

---

### 3.3 Load Testing & Monitoring
**Tool:** k6.io

**Test Script:**
```javascript
// test-load.js
import http from 'k6/http';
import { check, sleep } from 'k6';

export let options = {
    stages: [
        { duration: '2m', target: 100 },    // Ramp to 100 users
        { duration: '5m', target: 1000 },   // Ramp to 1K users
        { duration: '5m', target: 4000 },   // Ramp to 4K users
        { duration: '2m', target: 0 },      // Ramp down
    ],
};

export default function () {
    // Create booking
    let res = http.post(
        'https://api.yourdomain.com/backend/api/events/123/book',
        JSON.stringify({
            user_id: __VU,  // Virtual user ID
            event_id: '123',
            tickets: [{ category: 'Premium', quantity: 1 }],
            payment_id: 'pay_' + Math.random(),
        })
    );
    
    check(res, {
        'status 200 or 201': (r) => r.status === 200 || r.status === 201,
        'response time < 500ms': (r) => r.timings.duration < 500,
    });
    
    sleep(1);
}
```

**Run:**
```bash
k6 run test-load.js
```

**Monitoring Stack:**
```
Prometheus (metrics collection)
    ↓
Grafana (visualization)
    ↓
AlertManager (alerts)
```

---

## Implementation Timeline

```
WEEK 1-2 (Phase 1): Quick Wins
├─ Mon: Increase DB connections → Deploy
├─ Tue: Load test (verify 1.6K/sec)
├─ Wed: Add rate limiting → Deploy
├─ Thu: Setup Redis cloud
├─ Fri: Implement caching → Deploy & test
└─ Testing: Load test at each step

WEEK 3-4 (Phase 2): Infrastructure
├─ Setup RabbitMQ
├─ Implement queue publishing
├─ Build worker processes
├─ Async PDF generation
├─ Setup S3 bucket
└─ Integration testing

WEEK 5-6 (Phase 3): Advanced
├─ Database sharding analysis
├─ Provision 4 database instances
├─ Implement shard routing
├─ Setup CloudFlare CDN
├─ Load test at 4K/sec
└─ Performance tuning

TOTAL: 6 weeks
Cost: $100-150/month infrastructure
Team: 2-3 engineers
```

---

## Monitoring Checklist

```
Monitor These Metrics:
┌─────────────────────────────────────┐
│ Database                            │
├─ Connection pool usage (target <80%)│
├─ Query latency (target <100ms)      │
├─ Lock wait time (target <50ms)      │
└─ Replication lag (target <1sec)     │

┌─────────────────────────────────────┐
│ Application                         │
├─ Request latency p50/p95/p99        │
├─ Error rate (target <0.1%)          │
├─ Queue depth (RabbitMQ)             │
├─ Memory usage per worker            │
└─ CPU usage                          │

┌─────────────────────────────────────┐
│ Business                            │
├─ Bookings per second (actual)       │
├─ Payment success rate (target >99%)  │
├─ Email delivery rate (target >99%)  │
└─ Customer complaints                │
```

---

## Risk Mitigation

| Risk | Likelihood | Mitigation |
|------|-----------|-----------|
| Database overload | HIGH | Queue system + sharding |
| Payment gateway rate limits | MEDIUM | Implement retry logic |
| Network partition (queue/DB) | MEDIUM | Circuit breakers + failover |
| Memory leak in workers | MEDIUM | Health checks + auto-restart |
| Cache invalidation bugs | MEDIUM | Comprehensive testing |
| Data loss during transition | LOW | Database backup before changes |

---

## Success Criteria

- ✅ Sustain 4000 bookings/sec for 1 hour
- ✅ p99 latency < 100ms
- ✅ Error rate < 0.1%
- ✅ 99.9% payment success rate
- ✅ Zero overbookings/double bookings
- ✅ All receipts delivered within 1 minute
- ✅ QR codes scanning within 500ms

