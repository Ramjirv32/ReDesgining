package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"

	"github.com/joho/godotenv"
)

type QRCodeRequest struct {
	Type          string                 `json:"type"`
	Name          string                 `json:"name"`
	Usage         string                 `json:"usage"`
	FixedAmount   bool                   `json:"fixed_amount"`
	PaymentAmount int                    `json:"payment_amount"` // In paise
	Description   string                 `json:"description,omitempty"`
	Notes         map[string]interface{} `json:"notes,omitempty"`
}

type QRCodeResponse struct {
	ID            string                 `json:"id"`
	Entity        string                 `json:"entity"`
	Type          string                 `json:"type"`
	Name          string                 `json:"name"`
	Usage         string                 `json:"usage"`
	FixedAmount   bool                   `json:"fixed_amount"`
	PaymentAmount int                    `json:"payment_amount"`
	Status        string                 `json:"status"`
	ImageURL      string                 `json:"image_url"`
	ShortURL      string                 `json:"short_url"`
	CloseBy       int64                  `json:"close_by"`
	Notes         map[string]interface{} `json:"notes"`
	Error         *struct {
		Description string `json:"description"`
	} `json:"error,omitempty"`
}

const htmlTemplate = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>TicPin - Razorpay Re 1.00 Dynamic QR Code Test</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700;800&display=swap" rel="stylesheet">
    <style>
        body { font-family: 'Outfit', sans-serif; }
    </style>
</head>
<body class="bg-zinc-950 text-white min-h-screen flex flex-col items-center justify-center p-4">
    
    <div class="max-w-lg w-full bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl space-y-6 text-center">
        <!-- Logo / Header -->
        <div class="flex items-center justify-center gap-2">
            <span class="text-2xl font-black tracking-tight text-red-500">TICPIN</span>
            <span class="text-xs bg-red-500/20 text-red-400 font-bold px-2.5 py-1 rounded-full uppercase tracking-wider">Razorpay QR Test</span>
        </div>

        <!-- Event Banner Card -->
        <div class="bg-gradient-to-r from-red-900/40 via-zinc-800 to-zinc-900 border border-red-500/30 rounded-2xl p-4 text-left space-y-1">
            <h2 class="text-xl font-bold text-white">Thalapathy Celebration 2026</h2>
            <p class="text-xs text-zinc-400">Live Music Concert • Gnamani Ammal Ground, Thenkasi</p>
            <div class="pt-2 flex items-center justify-between">
                <span class="text-xs text-zinc-400">Test Ticket Amount:</span>
                <span class="text-2xl font-black text-green-400">₹1.00</span>
            </div>
        </div>

        <!-- QR Code Container -->
        <div class="bg-white p-2 rounded-2xl flex flex-col items-center justify-center border-4 border-zinc-800 shadow-inner relative min-h-[380px]" id="qr-container">
            <div id="loading" class="flex flex-col items-center justify-center gap-3 p-8">
                <div class="w-10 h-10 border-4 border-red-500 border-t-transparent rounded-full animate-spin"></div>
                <p class="text-sm font-semibold text-zinc-700">Generating Re 1.00 Razorpay UPI QR Code...</p>
            </div>
            <img id="qr-image" class="hidden w-full max-w-[420px] h-auto object-contain rounded-xl shadow-md" alt="Razorpay UPI QR Code" />
        </div>

        <!-- Details & Instructions -->
        <div id="qr-info" class="hidden space-y-3 text-left bg-zinc-950/60 p-4 rounded-xl border border-zinc-800/80 text-xs">
            <div class="flex justify-between border-b border-zinc-800 pb-2">
                <span class="text-zinc-500">Razorpay QR ID:</span>
                <span class="font-mono font-bold text-zinc-300" id="qr-id">-</span>
            </div>
            <div class="flex justify-between border-b border-zinc-800 pb-2">
                <span class="text-zinc-500">Status:</span>
                <span class="font-bold text-emerald-400 uppercase" id="qr-status">ACTIVE</span>
            </div>
            <div class="flex justify-between">
                <span class="text-zinc-500">Expiry Window:</span>
                <span class="font-medium text-amber-400" id="qr-expiry">Single-use (Active)</span>
            </div>
        </div>

        <p class="text-xs text-zinc-400">📱 Open <b>Google Pay, PhonePe, Paytm, BHIM</b> or any UPI app and scan the QR code above to pay <b>₹1.00</b>.</p>

        <!-- Generate New QR Button -->
        <button id="btn-refresh" onclick="generateQR()" class="w-full bg-red-600 hover:bg-red-500 text-white font-bold py-3 px-4 rounded-xl transition-all duration-200 shadow-lg flex items-center justify-center gap-2 active:scale-95">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
            Generate Fresh Re 1.00 QR Code
        </button>

        <div class="text-[10px] text-zinc-600 font-mono pt-2">
            Server running on http://localhost:8500
        </div>
    </div>

    <script>
        async function generateQR() {
            const container = document.getElementById('qr-container');
            const loading = document.getElementById('loading');
            const qrImg = document.getElementById('qr-image');
            const qrInfo = document.getElementById('qr-info');
            const btn = document.getElementById('btn-refresh');

            loading.classList.remove('hidden');
            qrImg.classList.add('hidden');
            btn.disabled = true;
            btn.classList.add('opacity-50');

            try {
                const res = await fetch('/api/generate-qr', { method: 'POST' });
                const data = await res.json();

                if (res.ok && data.image_url) {
                    qrImg.src = data.image_url;
                    qrImg.classList.remove('hidden');
                    loading.classList.add('hidden');

                    document.getElementById('qr-id').innerText = data.id || '-';
                    document.getElementById('qr-status').innerText = (data.status || 'ACTIVE').toUpperCase();
                    qrInfo.classList.remove('hidden');
                } else {
                    alert('Failed to generate QR: ' + (data.error || 'Unknown error'));
                    loading.innerHTML = '<span class="text-red-500 text-xs">Failed to generate QR code. Check backend console.</span>';
                }
            } catch (err) {
                alert('Error connecting to backend: ' + err.message);
            } finally {
                btn.disabled = false;
                btn.classList.remove('opacity-50');
            }
        }

        // Auto load QR code on page load
        window.addEventListener('DOMContentLoaded', generateQR);
    </script>
</body>
</html>
`

func main() {
	if err := godotenv.Load(".env"); err != nil {
		godotenv.Load("../.env")
	}

	keyID := os.Getenv("RAZORPAY_KEY_ID")
	keySecret := os.Getenv("RAZORPAY_KEY_SECRET")

	if keyID == "" || keySecret == "" {
		fmt.Println("❌ Error: RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is missing from .env")
		os.Exit(1)
	}

	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write([]byte(htmlTemplate))
	})

	http.HandleFunc("/api/generate-qr", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		reqPayload := QRCodeRequest{
			Type:          "upi_qr",
			Name:          "Thalapathy Celebration 2026",
			Usage:         "single_use",
			FixedAmount:   true,
			PaymentAmount: 100, // 100 paise = ₹1.00
			Description:   "Dummy Test Booking - Re 1",
			Notes: map[string]interface{}{
				"booking_id": fmt.Sprintf("BOOKING_%d", time.Now().Unix()),
				"event_name": "Thalapathy Celebration 2026",
			},
		}

		jsonBytes, _ := json.Marshal(reqPayload)
		req, err := http.NewRequest("POST", "https://api.razorpay.com/v1/payments/qr_codes", bytes.NewBuffer(jsonBytes))
		if err != nil {
			w.WriteHeader(500)
			json.NewEncoder(w).Encode(map[string]string{"error": "Something went wrong. Please try again."})
			return
		}

		req.Header.Set("Content-Type", "application/json")
		req.SetBasicAuth(keyID, keySecret)

		client := &http.Client{Timeout: 10 * time.Second}
		resp, err := client.Do(req)
		if err != nil {
			w.WriteHeader(500)
			json.NewEncoder(w).Encode(map[string]string{"error": "Something went wrong. Please try again."})
			return
		}
		defer resp.Body.Close()

		respBody, _ := io.ReadAll(resp.Body)

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(resp.StatusCode)
		w.Write(respBody)
	})

	port := "8500"
	fmt.Printf("\n🚀 Razorpay QR Code Test Web Server is running on http://localhost:%s\n", port)
	fmt.Printf("🌐 Open http://localhost:%s in your browser to scan the Re 1.00 QR Code!\n\n", port)

	if err := http.ListenAndServe(":"+port, nil); err != nil {
		fmt.Printf("❌ Failed to start server: %v\n", err)
	}
}
