package config

import "os"

const defaultFirebaseServiceAccountJSON = `{"type": "service_account", "project_id": "ticpin-website", "private_key_id": "f745024109b284384ae7e2a38c812fb714a17b28", "private_key": "-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQDI23QajwK48BBR\nWSH8ZKWqGdy/FPz2fTeAqhPvderpCs/4MT/wsjz8toPJAj2sXmVlFJqzJoIglvZy\nNtjbzUKX5Jy+WydKnqqppuT12o0IuLHKoHN7fWkboYIa3w4tocosuXNR0N0JQmN+\nEU+ZWSR0kB3SekBc32ZUJtc90kmDcQtWv7y4tcY9IaE/x1vuq920r6qvmDoCmq0N\n5+4+wz4c1jXIsc3z0VqAVADtWI9C1fIobTGnK69mg59UoySMsf3kASJOBu7hKSPG\nByX3uEHlVwjTUJYmto56bYs7NVq8huoPhsaHtCFCX21SxKV5Tete2mXAP991Wudl\nq4p24NblAgMBAAECggEAEKD4iwVZfpmjZDS6p1Rm0b8b4zb33WlO+cg658mNpfcG\n8j+TkVgUTADJRtA4bmePQe/Tge73eX6+DwUi7YmgEIa1Al52EYuyyeJfFMqf//+Y\nepPPk8L1e3vi01oxqI37OLouxbCCyDQ2m/aPbjzu03al/WmxH+8/38oqajwZaXgC\nGnZDRXawGaT8euPzEBRv1h4z1ENG4588+76GUX3zrkam1hICTDs6eA0rgl30A+J+\nghDqhW6j0J3ZXOe8H3/BI5kV4UGjJg+qujaEAmNEv+YLUYbKM0CBsvtGbgel2rX4\nOUO6H9hpzdm+vjlcaLiXttT/GhxFM8npM+cj8Wtb6QKBgQDr9bJqYxbbYrHJh6Ne\nMAbwdQB3brCYEtEXpUiBDbfuPbFRIMja5u+lT/KcD56pIz5oqzxzmvSXJtq3e7bq\nOp36gowPCZcwZQp2irnNFaQebivgL4TFUsh1r+aeJrYzm4pf1wwrn3p1CdhufMHN\n3006gS6ivqXGMqpAxmgnKotsaQKBgQDZ6oxERnQbruUt8G669+lzjQnB709C9pZl\nxF5b6QTvKRlB5saqcuaO4B3ZecimI9B3u9ormcRDwCQ90EKbDp/5LDONPchwkMVV\nv9N58F+lw37xyXRULoW4R7EBVJ0qlHA49iGHqkLdwv5c0CHJnrKAOXFOS6YjlzZF\nmarv3RM3HQKBgClbnFUXXyc+6kiXlKPqqRy2dUl5xkwxaCLL3qR4IhgJCi5dH7d2\nqOSB2dVOy5F70vGHqgXdUCe6MLXeYlY1xgDlpuTv2mcqHqZedGik9Wo8B0a5LX1k\noCw4k6R+xorPJXbc+44d2tnuyte62EFcdW3evKzb27ScpsjJvfG3fE6ZAoGANunv\nLOlgKvW41QnIrZ75ml/JPLDUlXhUUBLbAGhJEQeXUM8Z8yv/Q7PgccRJtuxBhVq2\nUNRv6+7Iczc/AZn+4CiuWQJft1YUFFbBsPHM+JW6MK3mfaw3kEeoqEAtVuSPHxuP\nOYPDU+TmencMfKVcMAnJrsRLep6JU6K0u7tHM1UCgYBH7HmhK7YZJcHsvZTzzxx6\noeCDR1eO2cfj3L8Unkfhu132WlssZV8C7iI//pQ6P4CnUTTzUtrtnD6ah0kVi3be\nteTW/QZ5YDGVZSnGTIV+YzHeK/NxkxheVHvA18xITFbcyEWZj3h1R2VsEOPrIjF8\nNEE3b5I0LzyyaNxvzDAC2w==\n-----END PRIVATE KEY-----\n", "client_email": "firebase-adminsdk-fbsvc@ticpin-website.iam.gserviceaccount.com", "client_id": "102027578202972861068", "auth_uri": "https://accounts.google.com/o/oauth2/auth", "token_uri": "https://oauth2.googleapis.com/token", "auth_provider_x509_cert_url": "https://www.googleapis.com/oauth2/v1/certs", "client_x509_cert_url": "https://www.googleapis.com/robot/v1/metadata/x509/firebase-adminsdk-fbsvc%40ticpin-website.iam.gserviceaccount.com", "universe_domain": "googleapis.com"}`

func init() {
	hardcodedDefaults := map[string]string{
		"ENV":                                   "production",
		"TZ":                                    "Asia/Kolkata",
		"PORT":                                  "9000",
		"CORS_ORIGINS":                          "http://localhost:3000,http://localhost:3001,https://ticpin.in,https://www.ticpin.in,https://events.ticpin.in,https://new.itzrvm2337.workers.dev",
		"DATABASE_URL":                          "postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true",
		"JWT_SECRET":                            "0EUIvUpeQ4/M5mEW6uIhxioHo0O18mnu8PdtvzQtE2w=",
		"CLOUDINARY_URL":                        "cloudinary://874118331824771:nnmQdtsqEnbO9vFCgpqZBPuafEc@dk4oxsddy",
		"RAZORPAY_KEY_ID":                       "rzp_live_Sfoa7iPvGXuN0d",
		"NEXT_PUBLIC_RAZORPAY_KEY_ID":           "rzp_live_Sfoa7iPvGXuN0d",
		"RAZORPAY_KEY_SECRET":                   "8V7WvezqdMYbAJy6xhXfKkrU",
		"RAZORPAY_KEY":                          "rzp_live_Sfoa7iPvGXuN0d",
		"RAZORPAY_SECRET":                       "8V7WvezqdMYbAJy6xhXfKkrU",
		"RAZORPAY_WEBHOOK_SECRET":               "dharun",
		"CASHFREE_CLIENT_ID":                    "CF1205067D886NCG141OC73AAR5P0",
		"CASHFREE_CLIENT_SECRET":                "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959",
		"CASHFREE_VERIFICATION_CLIENT_ID":       "CF1205067D886NCG141OC73AAR5P0",
		"CASHFREE_VERIFICATION_CLIENT_SECRET":   "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959",
		"CASHFREE_VERIFICATION_URL":             "https://api.cashfree.com/verification",
		"CASHFREE_PAYMENT_URL":                  "https://api.cashfree.com/pg",
		"CASHFREE_VERIFICATION_USE_2FA":         "false",
		"PLAY_EMAIL":                            "play@ticpin.in",
		"PLAY_APP_PASSWORD":                     "irjs ojvn fbmh orht",
		"DINING_EMAIL":                          "dining@ticpin.in",
		"DINING_APP_PASSWORD":                   "whig xtqf vwsh dzrw",
		"EVENTS_EMAIL":                          "events@ticpin.in",
		"EVENTS_APP_PASSWORD":                   "tnco qmio jhkr ldqb",
		"ADMIN_EMAIL":                           "admin@ticpin.in",
		"ADMIN_ACC_EMAIL":                       "admin@ticpin.com",
		"ADMIN_APP_PASSWORD":                    "tnco qmio jhkr ldqb",
		"ADMIN_PHONE":                           "6383667872",
		"ADMIN_NAME":                            "Admin",
		"SMTP_PORT":                             "587",
		"SMTP_HOST":                             "smtp.gmail.com",
		"TICPIN_PASS_EMAIL":                     "ticpinpass@ticpin.in",
		"PAYMENT_TRAFFIC_WEIGHT_CASHFREE":       "1.0",
		"WHATSAPP_META_URL":                     "https://graph.facebook.com/v25.0/1056410054231777/messages",
		"WHATSAPP_BEARER_TOKEN":                 "EAAYLSSD8uYYBRleNZCvXwPTmHqfHGBbrZCowlyRiivt5g6WoZAR9Df2D2HGV72w9tyRfdZC9E5TCcyJGNKSHgjilpFUVzdr7skB4FYmi9LA4QyraLY5m3IAj6Q9v5MZBbr3mDpxiovDX70YYnQBZAxYEZCJlM2TDKtBRFBhOl1SJslZA75XLCzQ28jv23PABGoZAd9MjV11ZARlDCgfou501iGvi4IhCaYjlI0YamusxlQZBF5G2J6EZBczjrbRo16j49oXlZAm2vXtxYC8nd1aoYxVLq",
		"WHATSAPP_SANDBOX_PHONE":                "919345150564",
		"USE_FIREBASE":                          "true",
		"FIREBASE_API_KEY":                      "AIzaSyAPV0uMltMrCiH2hWzWPhtSJMym650EmSE",
		"FIREBASE_APP_ID":                       "1:203643258055:web:75e756c24d6d3e380a2ae2",
		"FIREBASE_SERVICE_ACCOUNT_JSON":         defaultFirebaseServiceAccountJSON,
		"FIREBASE_AUTH_DOMAIN":                  "ticpin-website.firebaseapp.com",
		"FIREBASE_PROJECT_ID":                   "ticpin-website",
		"FIREBASE_STORAGE_BUCKET":               "ticpin-website.firebasestorage.app",
		"FIREBASE_MESSAGING_SENDER_ID":          "203643258055",
		"FIREBASE_MEASUREMENT_ID":               "G-JCER68LZ3B",
		"TWILIO_ACCOUNT_SID":                    "ACe58040ae6794748237c168dfa54d3c51",
		"TWILIO_API_KEY_SID":                    "SKa9093b056267df243cc91cb4128ac7aa",
		"TWILIO_API_KEY_SECRET":                 "DD77tma2YvXVij7ru0Gzh1lQil6i2bX6",
		"TWILIO_SERVICE_SID":                    "VA031227f319d7ae9e8ab7093391615d78",
		"REDIS_HOST":                            "localhost",
		"REDIS_PORT":                            "6379",
		"REDIS_TIMEOUT_MS":                      "2000",
		"REDIS_PASSWORD":                        "VssGRyHHBZiTpNTtku22sRNruuNOLnzapAZCADV9hNI=",
	}

	for key, value := range hardcodedDefaults {
		if os.Getenv(key) == "" {
			_ = os.Setenv(key, value)
		}
	}
}
