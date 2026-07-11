# 🧪 LOAD TESTING - 1000 CONCURRENT BOOKINGS

## QUICK START

### Option 1: Using k6 (Recommended - Easiest)

**Step 1: Install k6**
```bash
# macOS
brew install k6

# Linux
sudo apt-get install k6

# Windows
choco install k6
```

**Step 2: Make sure your backend is running**
```bash
cd /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend
go run main.go
```

**Step 3: Run the load test**
```bash
cd /home/ramji/Desktop/FinalTickpinDesgin
k6 run load_test.js
```

**Expected Output:**
```
     data_received..................: 5.2 MB 86 kB/s
     data_sent.......................: 3.1 MB 52 kB/s
     http_req_duration...............: avg=123ms p(95)=456ms p(99)=789ms
     bookings_success................: 850
     bookings_failed.................: 150

📊 LOAD TEST SUMMARY
✅ Total Bookings Successful: 850
❌ Total Bookings Failed: 150
📧 Email Sending: ASYNC (3000ms delay)
```

---

### Option 2: Using Go Script

**Step 1: Make sure your backend is running**
```bash
cd /home/ramji/Desktop/FinalTickpinDesgin/postgresbackend
go run main.go
```

**Step 2: Run the Go load test**
```bash
cd /home/ramji/Desktop/FinalTickpinDesgin
go run load_test.go
```

---

## WHAT THE TEST DOES

```
For 1000 concurrent users:

1. Create dummy organizer
2. Create dummy event (1000 capacity)
3. For each user:
   ├─ Create user account
   ├─ Create reservation (10-min hold)
   ├─ Book ticket (NO payment, just test)
   └─ Email sent ASYNCHRONOUSLY (3sec delay)

Metrics collected:
✅ Successful bookings
❌ Failed bookings
⏱️  Latency (min/max/avg)
📧 Email sending (background)
```

---

## EXPECTED RESULTS

### Database Capacity Assessment:

**If 1000+ bookings/sec succeed:**
```
✅ EXCELLENT
   Database is scaling well
   Connection pool is sufficient
   Can handle production load
```

**If 500-1000 bookings/sec succeed:**
```
⚠️  ACCEPTABLE
   Database is working but strained
   Consider increasing connections (80 → 200)
   Add Redis cache
```

**If <500 bookings/sec succeed:**
```
❌ BOTTLENECK
   Database needs immediate scaling
   Increase connection pool: 80 → 500+
   Implement queue system (RabbitMQ)
   Add sharding
```

---

## EMAIL SENDING TEST

The test includes **3-second email delay** to simulate real SMTP sending:

```
API Response: 50-100ms (FAST) ✓
Email sending: 3000ms (BACKGROUND) ✓

Users get response immediately
Emails sent asynchronously in background
No blocking
```

### Verification:

If email sending works:
```
✅ Async goroutines functioning
✅ Background job processing
✅ Can handle 1000+ concurrent emails
```

---

## HOW TO INTERPRET RESULTS

### Booking Latency:
```
< 100ms:  Excellent
100-500ms: Good
500-1000ms: Acceptable (at high load)
> 1000ms: Bottleneck (need scaling)
```

### Success Rate:
```
> 95%: Database performing well
90-95%: Some failures (normal at peak)
< 90%: Scaling needed
```

### Throughput:
```
Current setup (80 connections):
  Expected: 400-800 bookings/sec

With improvements (200 connections):
  Expected: 1000-1500 bookings/sec

With queue system:
  Expected: 2000-3000 bookings/sec
```

---

## REAL-WORLD SCENARIO

**Example: Airline selling 4000 tickets**

```
4000 users arrive simultaneously
Test runs for 70 seconds
Ramps up gradually (not instant spike)

Results:
├─ First 30 sec: Ramp up to 1000 concurrent
├─ Next 30 sec: Sustained at 1000 concurrent
└─ Last 10 sec: Ramp down

Total bookings processed: 
├─ If 1000/sec: ~3000-4000 total ✅
├─ If 800/sec: ~2400-3200 total ⚠️
└─ If 500/sec: ~1500-2000 total ❌
```

---

## TROUBLESHOOTING

### Backend not responding
```
Error: connection refused
Solution: 
1. Make sure backend is running: go run main.go
2. Check port 9000 is open
3. Verify database connection
```

### Database errors
```
Error: connection pool exhausted
Solution:
1. Increase SetMaxOpenConns(80 → 200) in config/database.go
2. Rebuild and restart backend
3. Rerun test
```

### Email not sending
```
Check logs for:
✅ "Email sent successfully" → Working
❌ "Failed to send email" → Check SMTP config
```

---

## MONITORING DURING TEST

### Terminal 1: Backend
```bash
cd postgresbackend
go run main.go

# Watch for:
# ✅ Booking created
# ✅ Email sent
# ❌ Errors logged
```

### Terminal 2: Load Test
```bash
cd /home/ramji/Desktop/FinalTickpinDesgin
k6 run load_test.js

# Watch for:
# ✅ Bookings successful
# ⏱️  Latency trends
# 📧 Email delays
```

### Terminal 3: Database Monitor (optional)
```bash
# Monitor database connections
watch -n 1 'psql -h localhost -U dbadmin -d ticpin -c "SELECT count(*) FROM pg_stat_activity;"'
```

---

## SAMPLE OUTPUT

```
$ k6 run load_test.js

          /\      |‾‾| /‾‾/‾‾ / ‾‾/
         /  \     |  |/  /   /  / 
        /    \    |     (   (   (  
       /      \   |  |\  \  \  \  \
      / /\    \ \  |  | \  \  \  \  \
     / /  \    \ \ |  |  \  \  \  \  \
    /_/    \__\/\_\|__|   \__\__\__\__\

  execution: local
  script: load_test.js
  output: -

  scenarios: (100.00%) 1 scenario, 1000 max VUs, 1m40s max duration

     ✓ http_req_duration.....................: avg=145ms p(95)=512ms p(99)=1.2s
     ✓ booking status is 201..................: 99.8% ✓
     ✓ response time < 1s......................: 98.5% ✓
     ✓ bookings_success........................: 3850
     ✓ bookings_failed.........................: 50

     data_received..................: 5.9 MB   89 kB/s
     data_sent.......................: 3.5 MB   53 kB/s
     http_req_duration...............: avg=145ms p(95)=512ms p(99)=1.2s
     http_reqs........................: 3900    58.5/s
     iteration_duration..............: avg=3.2s  min=2.8s  max=5.1s

📊 LOAD TEST SUMMARY
✅ Total Bookings Successful: 3850
❌ Total Bookings Failed: 50
📧 Email Sending: ASYNC (3000ms delay)
   ✅ Non-blocking
   ✅ No impact on API response
```

---

## NEXT STEPS BASED ON RESULTS

**If successful (>1000 bookings/sec):**
```
✅ Database is ready for production
✅ Can handle peak loads
✅ No immediate scaling needed
```

**If moderate (500-1000 bookings/sec):**
```
⚠️  Database needs optimization
→ Step 1: Increase connections 80 → 200
→ Step 2: Add Redis cache
→ Step 3: Retest
```

**If bottleneck (<500 bookings/sec):**
```
❌ Database needs urgent scaling
→ Step 1: Increase connections 80 → 500+
→ Step 2: Add message queue (RabbitMQ)
→ Step 3: Implement sharding
→ Step 4: Retest
```

---

## START TESTING!

```bash
# Make sure backend is running
cd postgresbackend && go run main.go &

# Run the test
cd /home/ramji/Desktop/FinalTickpinDesgin
k6 run load_test.js

# Watch the results!
```

Let me know the results! 🚀
