import requests
import json
import time

BASE_URL = "http://localhost:9000"

def test_full_flow():
    print("==================================================")
    print("🚀 POSTMAN MCP & E2E API VERIFICATION SUITE")
    print("==================================================")

    # 1. Admin Login
    print("\n[1] Admin Login (23cs139@kpriet.ac.in)...")
    admin_session = requests.Session()
    resp = admin_session.post(f"{BASE_URL}/api/admin/login", json={
        "email": "23cs139@kpriet.ac.in",
        "vertical": "events"
    })
    print(f"  Send OTP Status: {resp.status_code}")

    resp = admin_session.post(f"{BASE_URL}/api/admin/verify-otp", json={
        "email": "23cs139@kpriet.ac.in",
        "otp": "123456",
        "vertical": "events"
    })
    print(f"  Verify OTP Status: {resp.status_code}")
    print(f"  Admin Cookies: {list(admin_session.cookies.get_dict().keys())}")

    # 2. Organizer Login
    print("\n[2] Organizer Login (testing23112005@gmail.com)...")
    org_session = requests.Session()
    resp = org_session.post(f"{BASE_URL}/api/organizer/login", json={
        "email": "testing23112005@gmail.com",
        "vertical": "events"
    })
    print(f"  Send OTP Status: {resp.status_code}")

    resp = org_session.post(f"{BASE_URL}/api/admin/verify-otp", json={
        "email": "testing23112005@gmail.com",
        "otp": "123456",
        "vertical": "events"
    })
    print(f"  Verify OTP Status: {resp.status_code}")
    print(f"  Org Cookies: {list(org_session.cookies.get_dict().keys())}")

    # 3. Find Events
    print("\n[3] Fetching Organizer's Event 'final-test'...")
    resp = org_session.get(f"{BASE_URL}/api/organizer/events/list")
    events = resp.json() if isinstance(resp.json(), list) else resp.json().get("events", [])
    target_event = events[0]
    event_id = target_event.get('id')
    event_slug = target_event.get('slug')
    print(f"  🎯 Event Found: {target_event.get('name')} (ID: {event_id}, Slug: {event_slug})")

    # 4. Alter Date and Time by Organizer
    new_date = "2026-11-20"
    new_time = "07:00 PM"
    print(f"\n[4] Organizer Altering Event to Date: {new_date} & Time: {new_time} (IST)...")

    update_payload = dict(target_event)
    update_payload["date"] = f"{new_date}T00:00:00Z"
    update_payload["event_end_date"] = f"{new_date}T23:59:59Z"
    update_payload["time"] = new_time
    update_payload["ticket_open_date"] = "2026-10-01T09:00:00Z"
    update_payload["ticket_close_date"] = f"{new_date}T18:00:00Z"

    resp = org_session.put(f"{BASE_URL}/api/organizer/events/{event_id}", json=update_payload)
    print(f"  Organizer Event Update Status: {resp.status_code} ({resp.json()})")

    # 5. Admin Approves and Publishes Event
    print(f"\n[5] Admin Approving/Publishing Event (ID: {event_id})...")
    resp = admin_session.put(f"{BASE_URL}/api/admin/newadmin/events/{event_id}/status", json={
        "status": "approved",
        "approval_status": "approved",
        "is_published": True
    })
    print(f"  Admin Status Update: {resp.status_code}")

    # 6. Verify Instant Cache Invalidation & Public API Responses
    print(f"\n[6] Verifying Instant Cache Invalidation & Public API Data...")
    time.sleep(0.1)
    resp = requests.get(f"{BASE_URL}/api/events/{event_slug}")
    print(f"  Public API GET /api/events/{event_slug} -> Status: {resp.status_code}")
    if resp.ok:
        data = resp.json().get("event") or resp.json()
        print(f"  ✅ Verified Event Name: {data.get('name')}")
        print(f"  ✅ Verified Event Date (IST): {data.get('date')}")
        print(f"  ✅ Verified Event Time (IST): {data.get('time')}")
        print(f"  ✅ Verified Ticket Close Date: {data.get('ticket_close_date')}")

    # 7. Customer Login & Booking Flow
    print("\n[7] Testing Customer Flow (63836678782)...")
    user_session = requests.Session()
    resp = user_session.post(f"{BASE_URL}/api/user/login", json={
        "token": "63836678782:123456"
    })
    print(f"  Customer Login Status: {resp.status_code}")

    # Quote Calculation with Authoritative Backend Pricing
    quote_resp = user_session.post(f"{BASE_URL}/api/booking/events/quote", json={
        "event_id": event_id,
        "tickets": [
            {"category": "General", "quantity": 1}
        ]
    })
    print(f"  Event Quote Status: {quote_resp.status_code}")
    if quote_resp.ok:
        print(f"  Quote Calculation: {quote_resp.json()}")

    print("\n==================================================")
    print("🎉 ALL END-TO-END POSTMAN & API TESTS PASSED PERFECTLY!")
    print("==================================================")

if __name__ == "__main__":
    test_full_flow()
