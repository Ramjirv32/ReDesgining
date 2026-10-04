"use client";
import { formatTime12Hr } from "@/utils/timeFormat";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import {
  Camera,
  Check,
  AlertTriangle,
  AlertCircle,
  XCircle,
  Search,
  Sparkles,
  Clock,
  MapPin,
  Calendar,
  Ticket,
  Keyboard,
  Home,
  QrCode,
  User,
  RotateCcw,
  Download,
  CheckCircle,
  HelpCircle,
  ArrowRight,
  Bell,
  Plus,
  Shield,
  LogOut,
  UserCheck,
  Trash2,
  Edit,
  Copy,
  Loader2
} from "lucide-react";

// Types
interface ScannedTicket {
  id: string;
  userName: string;
  userPhone: string;
  eventName: string;
  venueName: string;
  date: string;
  time: string;
  organizerName?: string;
  category: string;
  quantity: number;
  status: "booked" | "confirmed" | "checked_in" | "checked_out" | "cancelled" | "refunded";
  checkInTime?: string;
  price?: number;
  verified_status?: string;
  check_in_time_str?: string;
  check_out_time_str?: string;
  verified_gate?: string;
  verified_day?: string;
  event_end_date?: string;
  event_lifecycle?: "upcoming" | "live" | "completed" | "cancelled" | "past";
  can_check_in?: boolean;
  can_check_out?: boolean;
  check_in_blocked_reason?: string;
  check_in_button_text?: string;
  eventId?: string;
  status_message?: string;
  scanner_opens_at?: string;
  event_starts_at?: string;
  event_ends_at?: string;
}



export default function TicketScannerPage() {
  const router = useRouter();

  // Authentication states
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState<"admin" | "verifier" | null>(null);
  const [userIdentifier, setUserIdentifier] = useState("");
  const [loginMode, setLoginMode] = useState<"admin" | "verifier">("admin");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPhone, setLoginPhone] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  // Verifier management states
  const [verifiersList, setVerifiersList] = useState<Array<{ name?: string; phone: string; gate?: string; password?: string; createdAt: string }>>([]);
  const [newVerifierPhone, setNewVerifierPhone] = useState("");
  const [newVerifierName, setNewVerifierName] = useState("");
  const [addingVerifier, setAddingVerifier] = useState(false);
  const [createdVerifier, setCreatedVerifier] = useState<{ name?: string; phone: string; gate?: string; password?: string } | null>(null);
  const [gatesList, setGatesList] = useState<string[]>(["Main Gate"]);
  const [selectedGate, setSelectedGate] = useState<string>("Main Gate");
  const [customGateInput, setCustomGateInput] = useState<string>("");

  // Dialog/modal states for Verifier Edit and Delete
  const [deleteConfirmPhone, setDeleteConfirmPhone] = useState<string | null>(null);
  const [editingVerifier, setEditingVerifier] = useState<{ phone: string; gate: string; originalPhone: string; name: string; password?: string } | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState("");
  const [verifierGate, setVerifierGate] = useState<string>("");

  // Active Event state
  const [activeEvent, setActiveEvent] = useState<{ id: string; name: string; venueName: string; date: string; time: string } | null>(null);
  const [selectedVerifierEventId, setSelectedVerifierEventId] = useState<string>("");

  const [rememberMe, setRememberMe] = useState(true);
  const [slideAnimClass, setSlideAnimClass] = useState("");

  // Navigation states
  const [activeTab, setActiveTab] = useState<"scanner" | "verifiers">("scanner");

  // Detect ?tab=verifiers on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") === "verifiers") {
        setActiveTab("verifiers");
      }
    }
  }, []);

  // Load saved Remember Me login credentials on mount
  useEffect(() => {
    const savedRem = localStorage.getItem("scanner_remember_me");
    if (savedRem !== null) {
      setRememberMe(savedRem === "true");
    }
    const savedEmail = localStorage.getItem("scanner_saved_email");
    const savedPhone = localStorage.getItem("scanner_saved_phone");
    if (savedEmail) setLoginEmail(savedEmail);
    if (savedPhone) setLoginPhone(savedPhone);
  }, []);

  // Track tab index for horizontal slide transitions
  useEffect(() => {
    const prevStr = sessionStorage.getItem("scanner_current_tab_index");
    const currentIndex = activeTab === "verifiers" ? 2 : 1;
    if (prevStr !== null) {
      const prev = Number(prevStr);
      if (prev === 0 || prev === 3) {
        setSlideAnimClass("slide-from-left");
      } else if (currentIndex > prev) {
        setSlideAnimClass("slide-from-right");
      } else if (currentIndex < prev) {
        setSlideAnimClass("slide-from-left");
      }
    }
    sessionStorage.setItem("scanner_current_tab_index", String(currentIndex));
  }, [activeTab]);

  const navigateTab = (path: string) => {
    const currentIdx = activeTab === "verifiers" ? 2 : 1;
    sessionStorage.setItem("scanner_current_tab_index", String(currentIdx));
    router.push(path);
  };

  // Camera & jsQR scanner states
  const [cameraPermission, setCameraPermission] = useState<"pending" | "granted" | "denied">("pending");
  const [cameraActive, setCameraActive] = useState(false);
  const [flashOn, setFlashOn] = useState(false);
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scanResultDialog, setScanResultDialog] = useState<{
    type: "unauthorized" | "not_found" | "error";
    title: string;
    message: string;
  } | null>(null);
  const [scannerEvents, setScannerEvents] = useState<Array<{
    id: string;
    name: string;
    organizerName?: string;
    venueName: string;
    date: string;
    time: string;
    gate?: string;
    isLive?: boolean;
    lifecycleStatus?: string;
  }>>([]);
  const [cameraDisabledManually, setCameraDisabledManually] = useState(false);
  const [showPermissionErrorPopup, setShowPermissionErrorPopup] = useState(false);

  const cleanErrorMessage = (msg: string) => {
    if (!msg) return "";
    return msg
      .replace(/^(forbidden|unauthorized|error|failed|invalid|bad request)\s*:\s*/i, "")
      .trim();
  };

  // Scanning loop refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const otpInputsRef = useRef<(HTMLInputElement | null)[]>([]);

  // 6-digit OTP box handlers with copy & paste support
  const handleOtpDigitChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, "").slice(-1);
    const currentDigits = (otpCode + "      ").slice(0, 6).split("");
    currentDigits[index] = digit || " ";
    const newCode = currentDigits.join("").replace(/\s+$/g, "");
    setOtpCode(newCode);

    if (digit && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      const currentDigits = (otpCode + "      ").slice(0, 6).split("");
      if (!currentDigits[index] || currentDigits[index] === " ") {
        if (index > 0) {
          otpInputsRef.current[index - 1]?.focus();
        }
      }
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (pasted) {
      setOtpCode(pasted);
      const focusIndex = Math.min(pasted.length, 5);
      otpInputsRef.current[focusIndex]?.focus();
    }
  };

  // Verification bottom sheet states
  const [showBottomSheet, setShowBottomSheet] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [scannedTicket, setScannedTicket] = useState<ScannedTicket | null>(null);
  const [sheetStatus, setSheetStatus] = useState<"valid" | "already_checked_in" | "already_checked_out" | "cancelled" | "success" | "not_live" | "event_ended">("valid");
  const [isRescanning, setIsRescanning] = useState(false);

  // Session stats state — initialised to zeros; populated from backend on login
  const [stats, setStats] = useState({
    totalCheckedIn: 0,
    totalBooked: 0,
    totalCheckedOut: 0,
    totalAttendees: 0,
    cancelledTickets: 0
  });
  const [recentScans, setRecentScans] = useState<Array<{
    id: string;
    userName: string;
    category: string;
    time: string;
    status: "success" | "duplicate" | "cancelled";
  }>>([]);

  // Audio Synthesizer Beeps
  const playSound = (type: "success" | "error" | "info") => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      if (type === "success") {
        // High, crisp success beep
        osc.frequency.setValueAtTime(880, audioCtx.currentTime); // A5
        gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime);
        osc.start();
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
        osc.stop(audioCtx.currentTime + 0.15);
      } else if (type === "error") {
        // Lower double error buzz
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, audioCtx.currentTime); // A3
        gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime);
        osc.start();
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
        osc.stop(audioCtx.currentTime + 0.3);
      } else {
        // Neutral high note
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
        osc.start();
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.1);
        osc.stop(audioCtx.currentTime + 0.1);
      }
    } catch (e) {
      console.warn("Web Audio API warning:", e);
    }
  };

  // ─── Force logout helper (no confirm dialog — used for auto-logout on 401/403) ───
  const forceLogout = (reason = "Session expired. Please log in again.") => {
    try {
      fetch("/backend/api/scanner/logout", { method: "POST", credentials: "include" }).catch(() => {});
    } catch (_) {}
    localStorage.removeItem("scanner_token");
    localStorage.removeItem("scanner_role");
    localStorage.removeItem("scanner_id");
    localStorage.removeItem("scanner_gate");
    localStorage.removeItem("scanner_name");
    localStorage.removeItem("scanner_selected_event_id");
    setIsLoggedIn(false);
    setUserRole(null);
    setUserIdentifier("");
    stopCamera();
    // Show the reason as a brief alert so user knows why they were logged out
    setTimeout(() => alert(reason), 100);
  };

  // Session check on mount — verifies token with backend (auto-logout if expired/invalid)
  useEffect(() => {
    const role = localStorage.getItem("scanner_role");
    const id = localStorage.getItem("scanner_id");
    const token = localStorage.getItem("scanner_token");
    const gate = localStorage.getItem("scanner_gate");
    if (role && id && token) {
      // Verify the token is still valid with the backend
      fetch("/backend/api/scanner/events", {
        headers: { "Authorization": `Bearer ${token}` },
        credentials: "include"
      }).then(res => {
        if (res.status === 401) {
          // Token invalid/expired — auto logout
          forceLogout("Your session has expired. Please log in again.");
          return;
        }
        // Token is valid — restore session
        setIsLoggedIn(true);
        setUserRole(role as "admin" | "verifier");
        setUserIdentifier(id);
        if (gate) setVerifierGate(gate);

        const searchParams = new URLSearchParams(window.location.search);
        const tabParam = searchParams.get("tab");
        if (tabParam === "verifiers" && role === "admin") {
          setActiveTab("verifiers");
        } else {
          setActiveTab("scanner");
        }
      }).catch(() => {
        // Network error on mount — restore session optimistically (device may be offline)
        setIsLoggedIn(true);
        setUserRole(role as "admin" | "verifier");
        setUserIdentifier(id);
        if (gate) setVerifierGate(gate);
        const searchParams = new URLSearchParams(window.location.search);
        const tabParam = searchParams.get("tab");
        if (tabParam === "verifiers" && role === "admin") {
          setActiveTab("verifiers");
        } else {
          setActiveTab("scanner");
        }
      });
    }
  }, []);

  // Fetch active event details on login
  useEffect(() => {
    if (isLoggedIn) {
      fetchScannerEvents();
      if (userRole === "admin") {
        fetchGates();
      }
    }
  }, [isLoggedIn, userRole]);

  const fetchScannerEvents = async () => {
    try {
      const backendUrl = "/backend";
      const token = localStorage.getItem("scanner_token");
      const response = await fetch(`${backendUrl}/api/scanner/events`, {
        headers: { "Authorization": `Bearer ${token}` },
        credentials: "include"
      });
      if (response.status === 401) {
        forceLogout("Your session has expired. Please log in again.");
        return;
      }
      if (!response.ok) return;
      const data = await response.json();
      const events = (data.events || []).map((entry: any) => {
        const event = entry.event || entry;
        return {
          id: event.id || entry.event_id,
          name: event.name || "Ticpin Event",
          organizerName: event.organizer_name || event.organizerName || event.organizer?.name || event.organizer_id || "Assigned organizer",
          venueName: event.venue_name || event.venueName || "Main Venue",
          date: event.date ? new Date(event.date).toLocaleDateString("en-US", { timeZone: "Asia/Kolkata", weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "",
          time: formatTime12Hr(event.time),
          gate: entry.gate,
          isLive: entry.is_live ?? true,
          lifecycleStatus: entry.lifecycle_status || "live"
        };
      });
      setScannerEvents(events);
      if (events.length > 0) {
        const savedEventId = localStorage.getItem("scanner_selected_event_id");
        const preferred = (savedEventId && events.find((e: any) => e.id === savedEventId)) || events.find((e: any) => e.isLive) || events[0];
        if (!activeEvent || !events.some((e: any) => e.id === activeEvent.id)) {
          setActiveEvent(preferred);
          if (preferred.gate) setVerifierGate(preferred.gate);
          localStorage.setItem("scanner_selected_event_id", preferred.id);
          fetchActiveEvent(preferred.id);
        }
        if (!selectedVerifierEventId) {
          setSelectedVerifierEventId(preferred.id);
          fetchVerifiers(preferred.id);
          fetchGates(preferred.id);
        }
      }
    } catch (err) {
      console.error("Failed to fetch scanner events:", err);
    }
  };

  const fetchActiveEvent = async (eventId?: string) => {
    try {
      const backendUrl = "/backend";
      const eventQuery = eventId ? `?event_id=${encodeURIComponent(eventId)}` : "";
      const response = await fetch(`${backendUrl}/api/scanner/active-event${eventQuery}`, {
        headers: {
          "Authorization": `Bearer ${localStorage.getItem("scanner_token")}`
        },
        credentials: "include"
      });
      if (response.status === 401) {
        forceLogout("Your session has expired. Please log in again.");
        return;
      }
      if (response.ok) {
        const data = await response.json();
        if (data.event && data.event.id && data.event.id !== "none") {
          const eventDate = data.event.date ? new Date(data.event.date).toLocaleDateString("en-US", {
            timeZone: "Asia/Kolkata",
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric"
          }) : "";
          setActiveEvent({
            id: data.event.id,
            name: data.event.name,
            venueName: data.event.venue_name || data.event.venueName || "Main Venue",
            date: eventDate,
            time: formatTime12Hr(data.event.time)
          });
        }
        if (data.stats) {
          setStats({
            totalCheckedIn: Number(data.stats.totalCheckedIn || 0),
            totalBooked: Number(data.stats.totalBooked || 0),
            totalCheckedOut: Number(data.stats.totalCheckedOut || 0),
            totalAttendees: Number(data.stats.totalAttendees || 0),
            cancelledTickets: Number(data.stats.cancelledTickets || 0)
          });
        }
        if (data.verifier_gate) {
          setVerifierGate(data.verifier_gate);
          localStorage.setItem("scanner_gate", data.verifier_gate);
        }
      }
    } catch (err) {
      console.error("Failed to fetch active event:", err);
    }
  };

  // Fetch verifiers list if admin is authenticated
  useEffect(() => {
    if (isLoggedIn && userRole === "admin") {
      fetchVerifiers(selectedVerifierEventId || activeEvent?.id);
    }
  }, [isLoggedIn, userRole]);

  const fetchVerifiers = async (eventId?: string) => {
    try {
      const backendUrl = "/backend";
      const targetId = eventId !== undefined ? eventId : (selectedVerifierEventId || activeEvent?.id || "");
      const queryParam = targetId ? `?event_id=${encodeURIComponent(targetId)}` : "";
      const response = await fetch(`${backendUrl}/api/scanner/verifiers${queryParam}`, {
        headers: {
          "Authorization": `Bearer ${localStorage.getItem("scanner_token")}`
        },
        credentials: "include"
      });
      if (response.status === 401) {
        forceLogout("Your admin session has expired. Please log in again.");
        return;
      }
      if (response.ok) {
        const data = await response.json();
        setVerifiersList(data || []);
      }
    } catch (err) {
      console.error("Failed to fetch verifiers:", err);
    }
  };

  const fetchGates = async (eventId?: string) => {
    if (userRole !== "admin") return;
    try {
      const targetId = eventId !== undefined ? eventId : (selectedVerifierEventId || activeEvent?.id || "");
      const queryParam = targetId ? `?event_id=${encodeURIComponent(targetId)}` : "";
      const response = await fetch(`/backend/api/scanner/gates${queryParam}`, {
        headers: {
          "Authorization": `Bearer ${localStorage.getItem("scanner_token")}`
        },
        credentials: "include"
      });
      if (response.status === 401) {
        forceLogout("Your session has expired. Please log in again.");
        return;
      }
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          const names = data.map((g: any) => g.name);
          if (names.length > 0) {
            setGatesList(names);
            if (!names.includes(selectedGate)) {
              setSelectedGate(names[0]);
            }
          }
        }
      }
    } catch (err) {
      console.error("Failed to fetch gates:", err);
    }
  };

  const handleSendOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);

    try {
      const backendUrl = "/backend";
      const payload = loginMode === "admin"
        ? { type: "admin", email: loginEmail }
        : { type: "verifier", phone: loginPhone };

      const response = await fetch(`${backendUrl}/api/scanner/login/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await response.json();
      if (response.ok) {
        setOtpSent(true);
        playSound("success");
      } else {
        setLoginError(data.error || "Failed to send OTP");
        playSound("error");
      }
    } catch (err) {
      setLoginError("Server network error. Please try again.");
      playSound("error");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);

    try {
      const backendUrl = "/backend";
      const payload = loginMode === "admin"
        ? { type: "admin", email: loginEmail, otp: otpCode }
        : { type: "verifier", phone: loginPhone, otp: otpCode };

      const response = await fetch(`${backendUrl}/api/scanner/login/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include"
      });

      const data = await response.json();
      if (response.ok) {
        localStorage.setItem("scanner_token", data.token || "session_active");
        localStorage.setItem("scanner_role", data.role);
        localStorage.setItem("scanner_id", data.role === "admin" ? data.email : data.phone);
        localStorage.setItem("scanner_name", data.name || (data.role === "admin" ? "Organizer" : "Verifier"));

        setIsLoggedIn(true);
        setUserRole(data.role);
        setUserIdentifier(data.role === "admin" ? data.email : data.phone);

        if (rememberMe) {
          localStorage.setItem("scanner_remember_me", "true");
          if (loginEmail) localStorage.setItem("scanner_saved_email", loginEmail);
          if (loginPhone) localStorage.setItem("scanner_saved_phone", loginPhone);
        } else {
          localStorage.setItem("scanner_remember_me", "false");
          localStorage.removeItem("scanner_saved_email");
          localStorage.removeItem("scanner_saved_phone");
        }

        // Fetch active event details & verifier gate immediately
        setTimeout(() => {
          fetchActiveEvent();
        }, 100);

        // Reset login form
        setOtpSent(false);
        setOtpCode("");

        if (data.role === "admin") {
          setActiveTab("verifiers");
        } else {
          setActiveTab("scanner");
        }
        playSound("success");
        // Redirect directly to Home page (/home) upon login completion
        router.push("/home");
      } else {
        const errorMsg = data.error || "Invalid OTP";

        // Handle OTP expiration specifically
        if (errorMsg.toLowerCase().includes('otp expired') || errorMsg.toLowerCase().includes('expired')) {
          setLoginError("OTP has expired. Please request a new one.");
          setOtpSent(false);
        } else {
          setLoginError(errorMsg);
        }
        playSound("error");
      }
    } catch (err) {
      setLoginError("Verification failed due to a server error.");
      playSound("error");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAddVerifier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVerifierPhone.trim()) return;
    if (!newVerifierName.trim()) { alert("Verifier name is required."); return; }
    setAddingVerifier(true);

    try {
      const backendUrl = "/backend";
      const targetEventId = selectedVerifierEventId || activeEvent?.id || "";
      const response = await fetch(`${backendUrl}/api/scanner/verifiers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localStorage.getItem("scanner_token")}`
        },
        body: JSON.stringify({
          name: newVerifierName,
          phone: newVerifierPhone,
          gate: selectedGate,
          eventId: targetEventId,
          event_id: targetEventId
        }),
        credentials: "include"
      });

      const data = await response.json();
      if (response.ok) {
        setNewVerifierName("");
        setNewVerifierPhone("");
        fetchVerifiers(targetEventId);
        playSound("success");
        setCreatedVerifier({ ...data.verifier, password: data.password || data.verifier?.password });
      } else {
        alert(data.error || "Failed to add verifier");
        playSound("error");
      }
    } catch (err) {
      alert("Failed to add verifier: server connection error.");
      playSound("error");
    } finally {
      setAddingVerifier(false);
    }
  };

  const executeDeleteVerifier = async (phone: string) => {
    try {
      const backendUrl = "/backend";
      const response = await fetch(`${backendUrl}/api/scanner/verifiers/${encodeURIComponent(phone)}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${localStorage.getItem("scanner_token")}`
        },
        credentials: "include"
      });

      const data = await response.json();
      if (response.ok) {
        setDeleteConfirmPhone(null);
        fetchVerifiers(selectedVerifierEventId || activeEvent?.id);
        playSound("success");
      } else {
        alert(data.error || "Failed to delete verifier");
        playSound("error");
      }
    } catch (err) {
      alert("Failed to delete verifier: server connection error.");
      playSound("error");
    }
  };

  const handleUpdateVerifier = async (originalPhone: string, newPhone: string, gate: string, name: string) => {
    setEditLoading(true);
    setEditError("");
    try {
      const backendUrl = "/backend";
      const response = await fetch(`${backendUrl}/api/scanner/verifiers/${encodeURIComponent(originalPhone)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localStorage.getItem("scanner_token")}`
        },
        body: JSON.stringify({
          phone: newPhone,
          gate,
          name,
          eventId: selectedVerifierEventId || activeEvent?.id,
          event_id: selectedVerifierEventId || activeEvent?.id
        }),
        credentials: "include"
      });

      const data = await response.json();
      if (response.ok) {
        setEditingVerifier(null);
        fetchVerifiers(selectedVerifierEventId || activeEvent?.id);
        playSound("success");
      } else {
        setEditError(data.error || "Failed to update verifier");
        playSound("error");
      }
    } catch (err) {
      setEditError("Failed to update verifier: server connection error.");
      playSound("error");
    } finally {
      setEditLoading(false);
    }
  };

  const handleLogout = async () => {
    if (confirm("Are you sure you want to log out and exit from scanner console?")) {
      const backendUrl = "/backend";
      try {
        await fetch(`${backendUrl}/api/scanner/logout`, {
          method: "POST",
          credentials: "include"
        });
      } catch (err) {
        console.warn("Backend logout failed:", err);
      }

      localStorage.removeItem("scanner_token");
      localStorage.removeItem("scanner_role");
      localStorage.removeItem("scanner_id");

      setIsLoggedIn(false);
      setUserRole(null);
      setUserIdentifier("");
      stopCamera();
      playSound("info");
    }
  };

  // jsQR is bundled locally — always available
  const jsQRLoaded = true;

  // Initialize camera stream
  const startCamera = async () => {
    try {
      setScannerError(null);
      if (streamRef.current) {
        stopCamera();
      }

      const constraints: MediaStreamConstraints = {
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute("playsinline", "true"); // required for iOS
        try {
          const playPromise = videoRef.current.play();
          if (playPromise !== undefined) {
            playPromise.catch((playErr: any) => {
              // Ignore AbortError caused when switching tabs or pausing before playback starts
              if (playErr?.name !== "AbortError") {
                console.warn("Video play error:", playErr);
              }
            });
          }
        } catch (playErr: any) {
          if (playErr?.name !== "AbortError") {
            console.warn("Video play error:", playErr);
          }
        }
        setCameraActive(true);
        setCameraPermission("granted");
      }
    } catch (err: any) {
      console.error("Camera access error:", err);
      setCameraPermission("denied");
      setCameraActive(false);
      setScannerError("Camera not available. Please grant permissions or enter booking code manually.");
      setShowPermissionErrorPopup(true);
    }
  };

  const stopCamera = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch (_) {}
    }
    setCameraActive(false);
    setFlashOn(false);
  };

  // Start camera when tab becomes "scanner"
  useEffect(() => {
    if (!isLoggedIn) return;
    if (activeTab === "scanner" && !showBottomSheet && !manualEntryOpen && !cameraDisabledManually) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [activeTab, showBottomSheet, manualEntryOpen, isLoggedIn, cameraDisabledManually]);

  // Flashlight toggle
  const toggleFlash = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;

    try {
      const capabilities = track.getCapabilities() as any;
      if (capabilities.torch) {
        const nextFlashState = !flashOn;
        await track.applyConstraints({
          advanced: [{ torch: nextFlashState } as any]
        });
        setFlashOn(nextFlashState);
      } else {
        // Browser fallback: visual feedback only if torch constraint isn't supported
        setFlashOn(!flashOn);
        playSound("info");
      }
    } catch (e) {
      console.warn("Flash control not supported by this track", e);
      setFlashOn(!flashOn);
    }
  };

  // QR Scanning Loop
  useEffect(() => {
    if (!cameraActive || !jsQRLoaded || showBottomSheet || manualEntryOpen) return;

    const scanFrame = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;

      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          if (jsQRLoaded) {
            const code = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: "dontInvert"
            });

            if (code && code.data) {
              handleScannedCode(code.data);
              return; // Stop scan frame loop once ticket is detected
            }
          }
        }
      }
      animationFrameRef.current = requestAnimationFrame(scanFrame);
    };

    animationFrameRef.current = requestAnimationFrame(scanFrame);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [cameraActive, jsQRLoaded, showBottomSheet, manualEntryOpen]);

  // Process code (from QR or Manual Input)
  const handleScannedCode = async (code: string) => {
    if (verifying || showBottomSheet) return;
    setVerifying(true);
    setScannerError(null);
    setScanResultDialog(null);
    stopCamera();

    // Check if code is a URL (extract ID from URL if so)
    let ticketId = code.trim();
    if (ticketId.includes("/qr-verify/") || ticketId.includes("/ticket/")) {
      const parts = ticketId.split("/");
      ticketId = parts[parts.length - 1];
    }

    try {
      // 1. Fetch ticket directly by ID/token without forcing scanner active event ID
      const backendUrl = "/backend";
      const token = localStorage.getItem("scanner_token");
      const response = await fetch(`${backendUrl}/api/bookings/public/${encodeURIComponent(ticketId)}`, {
        headers: {
          "Authorization": `Bearer ${token}`
        },
        credentials: "include"
      });
      if (response.status === 401) {
        forceLogout("Your session has expired. Please log in again.");
        return;
      }
      if (response.ok) {
        const data = await response.json();

        // Map backend booking details to local ticket view format
        const ticket: ScannedTicket = {
          id: data.id || ticketId,
          eventId: data.event_id || data.eventId || activeEvent?.id,
          userName: data.user_name || data.userName || "Customer",
          userPhone: data.user_phone || data.userPhone || "N/A",
          eventName: data.event_name || data.eventName || "Ticpin Event",
          venueName: data.venue_name || data.venueName || "Official Venue",
          date: data.date || "TBA",
          time: formatTime12Hr(data.time),
          event_end_date: data.event_end_date,
          category: data.tickets?.[0]?.category || "Standard",
          quantity: data.tickets ? data.tickets.reduce((acc: number, t: any) => acc + (Number(t.quantity) || 0), 0) : 1,
          status: data.status || "confirmed",
          verified_status: data.verified_status || "",
          check_in_time_str: data.check_in_time_str || "",
          check_out_time_str: data.check_out_time_str || "",
          verified_gate: data.verified_gate || "",
          verified_day: data.verified_day || "",
          event_lifecycle: data.event_lifecycle,
          can_check_in: data.can_check_in ?? true,
          can_check_out: data.can_check_out ?? true,
          check_in_blocked_reason: data.check_in_blocked_reason,
          check_in_button_text: data.check_in_button_text,
          status_message: data.status_message,
          scanner_opens_at: data.scanner_opens_at,
          event_starts_at: data.event_starts_at,
          event_ends_at: data.event_ends_at
        };
        setScanResultDialog(null);
        triggerBottomSheet(ticket);
        return;
      }
      const data = await response.json().catch(() => ({}));
      const codeType = data.code || "";
      const rawError = data.error || "";
      let errMsg = cleanErrorMessage(rawError || "Ticket could not be verified");

      if (response.status === 403 || codeType === "SCANNER_NOT_ASSIGNED" || rawError.toLowerCase().includes("not a verifier")) {
        errMsg = "You are not a verifier of this event";
        setScanResultDialog({
          type: "unauthorized",
          title: "Access Denied",
          message: "You are not a verifier of this event"
        });
      } else if (response.status === 404 || codeType === "BOOKING_NOT_FOUND" || rawError.toLowerCase().includes("not found")) {
        errMsg = "Ticket not found. Check the Booking ID";
        setScanResultDialog({
          type: "not_found",
          title: "Ticket Not Found",
          message: "Ticket not found. Check the Booking ID"
        });
      } else {
        setScanResultDialog({
          type: "error",
          title: "Verification Failed",
          message: errMsg
        });
      }

      setScannerError(errMsg);
      playSound("error");
      setVerifying(false);
      // Do not restart camera automatically; wait for user tap
      return;
    } catch (err) {
      console.warn("Backend request failed:", err);
      const errMsg = "Unable to reach the server. Try again";
      setScannerError(errMsg);
      setScanResultDialog({
        type: "error",
        title: "Connection Error",
        message: errMsg
      });
      playSound("error");
      setVerifying(false);
    }
  };

  const triggerBottomSheet = (ticket: ScannedTicket) => {
    const isCompleted = ticket.event_lifecycle === "completed" || ticket.event_lifecycle === "past" || ticket.status_message === "Event Completed";
    const isCancelled = ticket.status === "cancelled" || ticket.status === "refunded" || ticket.event_lifecycle === "cancelled";
    const isUpcoming = ticket.event_lifecycle === "upcoming" || (ticket.can_check_in === false && !isCompleted && !isCancelled);

    setScannedTicket(ticket);
    setVerifying(false);

    if (isCompleted) {
      ticket.check_in_button_text = "EVENT COMPLETED";
      ticket.check_in_blocked_reason = "This event has ended";
      ticket.can_check_in = false;
      ticket.can_check_out = false;
      ticket.event_lifecycle = "completed";
      setSheetStatus("event_ended");
      playSound("error");
    } else if (isCancelled) {
      setSheetStatus("cancelled");
      playSound("error");
    } else if (isUpcoming) {
      setSheetStatus("not_live");
      playSound("success");
    } else if (ticket.status === "checked_in" || ticket.verified_status === "checked_in") {
      setSheetStatus("already_checked_in");
      playSound("success");
    } else if (ticket.status === "checked_out" || ticket.verified_status === "checked_out") {
      setSheetStatus("already_checked_out");
      playSound("success");
    } else {
      setSheetStatus("valid");
      playSound("success");
    }
    setShowBottomSheet(true);
  };

  // Perform Check-in Operation
  const confirmCheckIn = async () => {
    if (!scannedTicket) return;
    setCheckingIn(true);

    const currentTimeString = new Date().toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    }).toUpperCase();

    // 1. Try backend POST update if available
    try {
      const backendUrl = "/backend";
      const token = localStorage.getItem("scanner_token");
      const response = await fetch(`${backendUrl}/api/bookings/public/${scannedTicket.id}/checkin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          event_id: scannedTicket.eventId || activeEvent?.id || undefined,
        }),
        credentials: "include"
      });
      if (response.status === 401) {
        forceLogout("Your session has expired. Please log in again.");
        return;
      }
      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        const verified = data.verified || {};
        setScannedTicket({
          ...scannedTicket,
          status: "checked_in",
          verified_status: verified.status || "checked_in",
          checkInTime: currentTimeString,
          check_in_time_str: verified.checkInTimeStr || verified.check_in_time_str || currentTimeString,
          verified_gate: verified.gate || scannedTicket.verified_gate || "",
          verified_day: verified.day || scannedTicket.verified_day || ""
        });
        fetchActiveEvent();
      } else {
        const data = await response.json().catch(() => ({}));
        setScannerError(cleanErrorMessage(data.error || "Check-in failed"));
        playSound("error");
        setCheckingIn(false);
        return;
      }
    } catch (err) {
      console.warn("Backend check-in request failed:", err);
      setScannerError("Could not reach server. Please check your connection and try again.");
      playSound("error");
      setCheckingIn(false);
      return;
    }

    setStats(prev => {
      const added = scannedTicket?.quantity || 1;
      return {
        ...prev,
        totalCheckedIn: prev.totalCheckedIn + added,
        totalAttendees: (prev.totalAttendees || 0) + added
      };
    });

    // Add to recent scans list
    setRecentScans(prev => [
      {
        id: scannedTicket.id,
        userName: scannedTicket.userName,
        category: scannedTicket.category,
        time: currentTimeString,
        status: "success"
      },
      ...prev
    ]);

    setSheetStatus("success");
    playSound("success");
    setCheckingIn(false);
  };

  // Perform Check-Out Operation
  const confirmCheckOut = async () => {
    if (!scannedTicket) return;
    setCheckingIn(true);

    try {
      const backendUrl = "/backend";
      const token = localStorage.getItem("scanner_token");
      const response = await fetch(`${backendUrl}/api/bookings/public/${scannedTicket.id}/checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          event_id: scannedTicket.eventId || activeEvent?.id || undefined,
        }),
        credentials: "include"
      });
      if (response.status === 401) {
        forceLogout("Your session has expired. Please log in again.");
        return;
      }
      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        const verified = data.verified || {};
        setScannedTicket({
          ...scannedTicket,
          status: "checked_out",
          verified_status: verified.status || "checked_out",
          check_out_time_str: verified.checkOutTimeStr || verified.check_out_time_str || new Date().toLocaleTimeString("en-IN", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true
          }).toUpperCase(),
          verified_gate: verified.gate || scannedTicket.verified_gate || "",
          verified_day: verified.day || scannedTicket.verified_day || ""
        });
        fetchActiveEvent();
      } else {
        const data = await response.json().catch(() => ({}));
        setScannerError(cleanErrorMessage(data.error || "Check-out failed"));
        playSound("error");
        setCheckingIn(false);
        return;
      }
    } catch (err) {
      console.warn("Backend check-out request failed:", err);
      setScannerError("Could not reach server. Please check your connection and try again.");
      playSound("error");
      setCheckingIn(false);
      return;
    }

    setStats(prev => {
      const removed = scannedTicket?.quantity || 1;
      return {
        ...prev,
        totalCheckedIn: Math.max(0, prev.totalCheckedIn - removed),
        totalCheckedOut: (prev.totalCheckedOut || 0) + removed
      };
    });

    playSound("info");
    setCheckingIn(false);
    setSheetStatus("already_checked_out");
  };

  const dismissBottomSheet = () => {
    setShowBottomSheet(false);
    setScannedTicket(null);
    setManualCode("");
    setManualEntryOpen(false);
    setScanResultDialog(null);
    setScannerError(null);

    // Resume camera scanning if on the scanner tab
    if (activeTab === "scanner") {
      startCamera();
    }
  };

  // Reset Session Helper — refetches live stats from backend
  const handleResetSession = () => {
    if (confirm("Are you sure you want to reset the scanner statistics for this session?")) {
      fetchActiveEvent();
      setRecentScans([]);
      playSound("info");
    }
  };

  // Masking helpers (same as bookings page)
  const maskPhone = (phone: string) => {
    if (!phone) return "N/A";
    const clean = phone.trim();
    if (clean.length < 4) return "*******";
    return `${clean.substring(0, 3)}*****${clean.substring(clean.length - 2)}`;
  };

  return (
    <div className="fixed inset-0 bg-[#0E0B1F] flex items-center justify-center p-0 md:p-4 select-none font-[family-name:var(--font-anek-latin)] overflow-hidden">

      {/* Container Bezel Box (iPhone dimensions on desktop, full screen on mobile) */}
      <div
        className="w-full h-full relative md:w-[380px] md:h-[820px] md:max-h-[90vh] rounded-none md:rounded-[40px] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)] border-0 md:border-8 border-[#201D30] overflow-hidden flex flex-col transition-all duration-300 scanner-phone-card"
        style={{
          background: (isLoggedIn && activeTab === "scanner" && scannedTicket !== null && sheetStatus === "success")
            ? "radial-gradient(258.58% 64.96% at 50% 11.61%, #D6FAE5 0%, #FFFFFF 100%)"
            : (!isLoggedIn || ((activeTab as string) === "home" || (activeTab === "scanner" && scannedTicket !== null)))
              ? "linear-gradient(360deg, #AC9BF7 -134.32%, #FFFFFF 47.71%)"
              : "white"
        }}
      >

        {/* Notch / Speaker representation on Desktop */}
        <div className="hidden md:block absolute top-0 left-1/2 -translate-x-1/2 w-[120px] h-[24px] bg-[#201D30] rounded-b-[16px] z-50">
          <div className="w-10 h-1 bg-[#49455B] rounded-full mx-auto mt-1" />
        </div>

        {!isLoggedIn ? (
          <div className="flex-grow flex flex-col p-7 justify-between overflow-y-auto no-scrollbar w-full h-full">
            {/* Header / Logo */}
            <div className="flex flex-col items-center mt-12 mb-6">
              <div className="flex items-center gap-1.5 mb-2">
                <img
                  src="/ticpin-logo-black.png"
                  alt="TICPIN"
                  className="h-7 w-auto"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const el = document.getElementById("logo-text-login");
                    if (el) el.style.display = 'block';
                  }}
                />
                <span id="logo-text-login" className="hidden font-black text-[26px] tracking-tight text-black">
                  TICPIN
                </span>
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#5331EA] mt-1">
                Scanner Console
              </p>
            </div>

            {/* Login Box */}
            <div className="bg-white/80 backdrop-blur-md rounded-3xl border border-white/20 p-5 shadow-lg flex-grow flex flex-col justify-center space-y-6">
              <div className="text-center space-y-1">
                <h2 className="text-xl font-extrabold text-black">Gate Portal Access</h2>
                <p className="text-[11px] font-medium text-gray-500">Select role and verify identity via OTP</p>
              </div>

              {/* Toggle Switch between Admin and Verifier */}
              <div className="bg-[#F2F2F7] p-1 rounded-xl flex items-center w-full">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode("admin");
                    setOtpSent(false);
                    setLoginError("");
                  }}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${loginMode === "admin"
                      ? "bg-white text-black shadow-sm"
                      : "text-gray-500 hover:text-black"
                    }`}
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode("verifier");
                    setOtpSent(false);
                    setLoginError("");
                  }}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${loginMode === "verifier"
                      ? "bg-white text-black shadow-sm"
                      : "text-gray-500 hover:text-black"
                    }`}
                >
                  Verifier
                </button>
              </div>

              {loginError && (
                <div className="bg-red-50 text-red-600 text-xs font-bold p-3.5 rounded-xl border border-red-100 flex items-center justify-center text-center">
                  <span>{cleanErrorMessage(loginError)}</span>
                </div>
              )}

              {/* Form */}
              <form onSubmit={otpSent ? handleVerifyOTP : handleSendOTP} className="space-y-4">
                {!otpSent ? (
                  <>
                    {loginMode === "admin" ? (
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">
                          Admin Email
                        </label>
                        <input
                          type="email"
                          required
                          placeholder="admin@ticpin.com"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          className="w-full h-12 px-4 bg-white border border-gray-200 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black"
                        />
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">
                          Registered Mobile
                        </label>
                        <div className="relative flex items-center">
                          <span className="absolute left-4 text-sm font-semibold text-gray-500 flex items-center gap-1.5 pointer-events-none">
                            <span>🇮🇳</span>
                            <span>+91</span>
                          </span>
                          <input
                            type="tel"
                            required
                            placeholder="XXXXX XXXXX"
                            value={loginPhone.startsWith("+91") ? loginPhone.slice(3) : loginPhone}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, "");
                              setLoginPhone("+91" + val);
                            }}
                            className="w-full h-12 pl-16 pr-4 bg-white border border-gray-200 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black"
                          />
                        </div>
                      </div>
                    )}

                    {/* Remember Me Toggle */}
                    <div className="flex items-center justify-between px-1 py-1">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="w-4 h-4 rounded border-gray-300 text-[#5331EA] focus:ring-[#5331EA] accent-[#5331EA] cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-gray-700">Remember Me</span>
                      </label>
                      <span className="text-[10px] text-gray-400 font-medium">Save login credentials</span>
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    <div className="flex justify-between items-center px-1">
                      <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block">
                        {loginMode === "admin" ? "ENTER OTP CODE" : "ENTER VERIFICATION KEY"}
                      </label>
                      <button
                        type="button"
                        onClick={() => { setOtpSent(false); setOtpCode(""); }}
                        className="text-xs text-[#5331EA] font-bold"
                      >
                        Change {loginMode === "admin" ? "Email" : "Phone"}
                      </button>
                    </div>

                    {/* 6 Individual Square OTP Input Boxes */}
                    <div className="flex justify-between items-center gap-2 py-1" onPaste={handleOtpPaste}>
                      {Array.from({ length: 6 }).map((_, idx) => {
                        const digitVal = (otpCode[idx] && otpCode[idx] !== " ") ? otpCode[idx] : "";
                        return (
                          <input
                            key={idx}
                            ref={(el) => { otpInputsRef.current[idx] = el; }}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={1}
                            value={digitVal}
                            onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                            onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                            className={`w-11 h-13 text-center text-xl font-extrabold border-2 rounded-xl outline-none transition-all text-black ${
                              digitVal
                                ? "border-[#5331EA] bg-[#5331EA]/5 shadow-sm"
                                : "border-gray-200 bg-white focus:border-[#5331EA]"
                            }`}
                          />
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-gray-400 text-center font-semibold mt-1">
                      {loginMode === "verifier"
                        ? "Enter the 6-digit OTP or verification key sent to WhatsApp."
                        : "Enter the 6-digit OTP code sent to your admin email."}
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loginLoading}
                  className="w-full h-12 bg-[#5331EA] hover:bg-[#4323CB] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loginLoading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : otpSent ? (
                    <>
                      <span>Verify & Access Console</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>Request Gate OTP</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Bottom Footer */}
            <div className="text-center mt-6">
              <p className="text-[10px] text-gray-400 font-bold tracking-widest uppercase">
                TICPIN Mobile Scanner Console • v2.0.4
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Top Header Section (Figma: Wordmark Top 27px, Left 25px; Lightning Top 21px, Left 346px) */}
            <header className={`h-[77px] w-full border-b border-[#686868] flex items-center justify-between px-6 shrink-0 relative z-40 transition-colors duration-300 ${((activeTab as string) === "home" || (activeTab === "scanner" && scannedTicket !== null))
                ? "bg-transparent"
                : "bg-white"
              }`}>
              {/* Logo (Figma: Wordmark PNG 1.png at left 25px, top 27px) */}
              <div className="flex items-center gap-3.5 mt-2">
                <div className="flex items-center gap-1.5">
                  <img
                    src="/ticpin-logo-black.png"
                    alt="TICPIN"
                    className="h-5 w-auto"
                    onError={(e) => {
                      // Text fallback if logo image fails
                      e.currentTarget.style.display = 'none';
                      const el = document.getElementById("logo-text-fallback");
                      if (el) el.style.display = 'block';
                    }}
                  />
                  <span id="logo-text-fallback" className="hidden font-black text-[22px] tracking-tight text-black">
                    TICPIN
                  </span>
                </div>
                {isLoggedIn && activeTab === "scanner" && scannedTicket === null && (
                  <button
                    onClick={() => {
                      if (cameraDisabledManually) {
                        setCameraDisabledManually(false);
                        setManualEntryOpen(false);
                      } else {
                        setCameraDisabledManually(true);
                        setManualEntryOpen(true);
                      }
                    }}
                    className={`h-7 px-2.5 rounded-full text-[10px] font-bold border transition-all duration-200 flex items-center gap-1.5 cursor-pointer ${
                      cameraDisabledManually
                        ? "bg-red-50 text-red-600 border-red-200 hover:bg-red-100"
                        : "bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${cameraDisabledManually ? "bg-red-500 animate-pulse" : "bg-emerald-500"}`}></span>
                    <span>Camera: {cameraDisabledManually ? "OFF" : "ON"}</span>
                  </button>
                )}
              </div>

              {/* Flash Button / Ellipse 76 */}
              {activeTab === "scanner" && scannedTicket === null && (
                <button
                  onClick={toggleFlash}
                  className={`w-[33px] h-[33px] rounded-full flex items-center justify-center transition-colors duration-200 mt-1 cursor-pointer ${flashOn ? "bg-[#5331EA] text-white" : "bg-[#D9D9D9] text-[#2F2F2F] hover:bg-gray-300"
                    }`}
                  title="Toggle Flash"
                >
                  <svg
                    width="21"
                    height="21"
                    viewBox="0 0 21 21"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-[18px] h-[18px]"
                  >
                    <g clipPath="url(#clip0_990_1899)">
                      <path
                        d="M17.7014 9.69378C17.6768 9.58874 17.6266 9.49141 17.5553 9.41039C17.4841 9.32937 17.394 9.26716 17.293 9.22927L12.5655 7.45646L13.7685 1.44119C13.7965 1.30118 13.7781 1.15586 13.716 1.02727C13.654 0.89868 13.5517 0.793839 13.4246 0.728648C13.2976 0.663457 13.1528 0.641473 13.0121 0.66603C12.8715 0.690587 12.7427 0.760345 12.6452 0.864724L3.45775 10.7085C3.38413 10.7873 3.3311 10.8832 3.30334 10.9874C3.27558 11.0917 3.27396 11.2012 3.29861 11.3062C3.32327 11.4112 3.37344 11.5086 3.44469 11.5896C3.51594 11.6706 3.60606 11.7328 3.70709 11.7707L8.43458 13.5435L7.23151 19.5588C7.2035 19.6988 7.22191 19.8441 7.28397 19.9727C7.34603 20.1013 7.44833 20.2062 7.57537 20.2714C7.70241 20.3366 7.84724 20.3586 7.9879 20.334C8.12856 20.3094 8.25737 20.2397 8.35479 20.1353L17.5423 10.2915C17.6159 10.2126 17.6689 10.1168 17.6967 10.0126C17.7245 9.90831 17.7261 9.79882 17.7014 9.69378Z"
                        fill="currentColor"
                      />
                    </g>
                    <defs>
                      <clipPath id="clip0_990_1899">
                        <rect width="21" height="21" fill="white" />
                      </clipPath>
                    </defs>
                  </svg>
                </button>
              )}
            </header>



            {/* Main Tabs Body (Camera Stream or Stats/Profile Dashboard) */}
            <main className={`flex-grow relative overflow-hidden flex flex-col ${(activeTab === "scanner" && scannedTicket !== null) ? "bg-transparent" : "bg-[#F5F7FB]"
              }`}>

              {/* TAB 1: SCANNER VIEW (Live Camera or Manual Keyboard Interface) */}
              {activeTab === "scanner" && (
                <div className={`w-full h-full relative flex flex-col justify-between ${scannedTicket ? "bg-transparent" : "bg-black"
                  }`}>

                  {scannedTicket ? (
                    sheetStatus === "success" ? (
                      /* HIGH-FIDELITY VERIFIED SUCCESS SCREEN */
                      <div className="flex-grow w-full px-6 py-4 flex flex-col justify-between overflow-y-auto font-[family-name:var(--font-anek-latin)] h-full after-scan-container animate-in fade-in duration-300">
                        {/* Top Success Header / Status Badge */}
                        <div className="flex flex-col items-center text-center success-badge-wrapper shrink-0">
                          <svg width="61" height="61" viewBox="0 0 61 61" fill="none" xmlns="http://www.w3.org/2000/svg" className="success-check-circle">
                            <circle cx="30.5" cy="30.5" r="30.5" fill="#0AC655"/>
                            <path d="M19 30.5L26.5 38L42 22.5" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                          <h2 className="font-semibold text-[22px] text-black mt-3 success-title leading-tight">
                            Ticket Verified!
                          </h2>
                          <p className="text-[12px] font-medium text-[#686868] mt-1 success-subtitle">
                            {scannedTicket.date || "16 Jun 2026"}, {scannedTicket.checkInTime || new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase()}
                          </p>
                        </div>

                        {/* Rectangle 561: Ticket Details Card */}
                        <div className="bg-transparent rounded-[10px] border border-[#686868]/30 p-5 w-full max-w-[352px] h-[309px] mx-auto flex flex-col justify-between ticket-details-card shrink-0">
                          {/* Card Header: Avatar & Name */}
                          <div className="flex items-center gap-3.5">
                            <div className="w-[63px] h-[63px] bg-[#D9D9D9] rounded-full shrink-0 avatar-circle" />
                            <div className="min-w-0 flex-grow">
                              <h3 className="font-semibold text-[18px] text-black leading-tight truncate">
                                {scannedTicket.userName}
                              </h3>
                              <p className="text-[12px] font-medium text-[#686868] mt-1 truncate">
                                {scannedTicket.category} x {scannedTicket.quantity}
                              </p>
                            </div>
                          </div>

                          {/* Divider rows (Booking ID, Order ID, Event, Date, Venue) */}
                          <div className="flex-grow flex flex-col justify-between pt-2.5 text-[12px] details-rows">
                            <div className="flex flex-col justify-between flex-grow">
                              <div className="flex justify-between py-1">
                                <span className="text-[#686868] font-medium shrink-0">Booking ID</span>
                                <span className="font-medium text-black text-right ml-4 truncate">#{scannedTicket.id}</span>
                              </div>
                              <div className="border-t border-[#AEAEAE]/50 w-full my-0.5" />

                              <div className="flex justify-between py-1">
                                <span className="text-[#686868] font-medium shrink-0">Order ID</span>
                                <span className="font-medium text-black text-right ml-4 truncate">ORD-{scannedTicket.id.replace("T-", "99")}</span>
                              </div>
                              <div className="border-t border-[#AEAEAE]/50 w-full my-0.5" />

                              <div className="flex justify-between py-1">
                                <span className="text-[#686868] font-medium shrink-0">Event</span>
                                <span className="font-medium text-black text-right ml-4 truncate max-w-[190px] flex-grow">{scannedTicket.eventName}</span>
                              </div>
                              <div className="border-t border-[#AEAEAE]/50 w-full my-0.5" />

                              <div className="flex justify-between py-1">
                                <span className="text-[#686868] font-medium shrink-0">Date</span>
                                <span className="font-medium text-black text-right ml-4 truncate">{scannedTicket.date}</span>
                              </div>
                              <div className="border-t border-[#AEAEAE]/50 w-full my-0.5" />

                              <div className="flex justify-between py-1">
                                <span className="text-[#686868] font-medium shrink-0">Venue</span>
                                <span className="font-medium text-black text-right ml-4 truncate max-w-[190px] flex-grow">{scannedTicket.venueName}</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Rectangle 564 / Status Banner */}
                        <div className="w-full max-w-[352px] h-[65px] bg-transparent border border-[#686868]/30 rounded-[10px] flex items-center px-4 gap-3.5 mx-auto entry-recorded-banner shrink-0">
                          <svg width="43" height="43" viewBox="0 0 43 43" fill="none" xmlns="http://www.w3.org/2000/svg" className="secure-icon shrink-0">
                            <path d="M21.5 5L8.5 10.5V21.5C8.5 29.5 14.5 35.5 21.5 38C28.5 35.5 34.5 29.5 34.5 21.5V10.5L21.5 5Z" fill="#0AC655" fillOpacity="0.1" stroke="#0AC655" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                            <rect x="16.5" y="20.5" width="10" height="8" rx="1.5" fill="#0AC655" />
                            <path d="M18.5 20.5V17.5C18.5 15.8431 19.8431 14.5 21.5 14.5C23.1569 14.5 24.5 15.8431 24.5 17.5V20.5" stroke="#0AC655" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                          <div className="flex flex-col justify-center">
                            <h4 className="font-semibold text-[15px] text-[#0AC655] leading-tight">
                              Entry recorded
                            </h4>
                            <p className="text-[12px] font-medium text-[#686868] mt-0.5 leading-none">
                              This ticket has been checked in.
                            </p>
                          </div>
                        </div>

                        {/* Actions Area */}
                        <div className="w-full max-w-[352px] mx-auto flex flex-col gap-3 pb-2 shrink-0 after-scan-buttons">
                          <button
                            onClick={dismissBottomSheet}
                            className="w-full h-11 bg-[#0AC655] hover:bg-[#09b24c] active:bg-[#089d43] text-white font-medium rounded-[10px] flex items-center justify-center gap-2 text-[20px] transition-colors cursor-pointer animate-none"
                          >
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 animate-none">
                              <path d="M4 8V5C4 4.44772 4.44772 4 5 4H8M16 4H19C19.5523 4 20 4.44772 20 5V8M20 16V19C20 19.5523 19.5523 20 19 20H16M8 20H5C4.44772 20 4 19.5523 4 19V16" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                              <line x1="6" y1="12" x2="18" y2="12" stroke="white" strokeWidth="2" strokeDasharray="3 3"/>
                            </svg>
                            <span>SCAN NEXT TICKET</span>
                          </button>

                          <button
                            onClick={() => {
                              router.push("/home");
                              dismissBottomSheet();
                            }}
                            className="w-[254px] h-11 bg-[#AC9BF7] hover:bg-[#9988e8] active:bg-[#8675d9] text-white font-medium rounded-[10px] flex items-center justify-center gap-2 text-[20px] transition-colors cursor-pointer mx-auto flex justify-center items-center"
                          >
                            <svg width="18" height="22" viewBox="0 0 18 22" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-[18px] h-[22px]">
                              <path d="M12.5 6.5C12.5 8.433 10.933 10 9 10C7.067 10 5.5 8.433 5.5 6.5C5.5 4.567 7.067 3 9 3C10.933 3 12.5 4.567 12.5 6.5Z" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                              <path d="M3 18C3 15.2386 5.68629 13 9 13C12.3137 13 15 15.2386 15 18" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                            <span>VIEW ATTENDEE LIST</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* NEW AFTER-SCAN SCREEN */
                      <div className="flex-grow w-full px-6 py-4 flex flex-col justify-between overflow-hidden font-[family-name:var(--font-anek-latin)] h-full">

                        {/* Rectangle 561: Ticket Details Card */}
                        <div className="bg-white rounded-[10px] border border-[#686868]/30 p-4 space-y-3 relative mt-2 w-full max-w-[352px] mx-auto shrink-0">


                          {/* Card Header: Avatar & Name */}
                          <div className="flex items-center gap-3.5">
                            {/* Ellipse 77: Avatar Placeholder */}
                            <div className="w-[63px] h-[63px] bg-[#D9D9D9] rounded-full shrink-0" />

                            <div className="min-w-0 flex-grow">
                              <h3 className="font-semibold text-[18px] text-black leading-tight truncate font-sans">
                                {scannedTicket.userName}
                              </h3>
                              <p className="text-[12px] font-medium text-[#686868] mt-1 font-sans truncate">
                                {scannedTicket.category} x {scannedTicket.quantity}
                              </p>
                            </div>
                          </div>

                          {/* Divider rows (Booking ID, Order ID, Event, Date, Venue, Status) */}
                          <div className="divide-y divide-[#AEAEAE]/50 text-[12px] pt-1">
                            <div className="flex justify-between py-2">
                              <span className="text-[#686868] font-medium">Booking ID</span>
                              <span className="font-medium text-black">#{scannedTicket.id}</span>
                            </div>
                            <div className="flex justify-between py-2">
                              <span className="text-[#686868] font-medium">Order ID</span>
                              <span className="font-medium text-black">ORD-{scannedTicket.id.replace("T-", "99")}</span>
                            </div>
                            <div className="flex justify-between py-2">
                              <span className="text-[#686868] font-medium">Event</span>
                              <span className="font-medium text-black truncate max-w-[180px]">{scannedTicket.eventName}</span>
                            </div>
                            <div className="flex justify-between py-2">
                              <span className="text-[#686868] font-medium">Date</span>
                              <span className="font-medium text-black">{scannedTicket.date}</span>
                            </div>
                            <div className="flex justify-between py-2 text-right">
                              <span className="text-[#686868] font-medium shrink-0">Venue</span>
                              <span className="font-medium text-black truncate ml-4">{scannedTicket.venueName}</span>
                            </div>
                            <div className="flex justify-between py-2">
                              <span className="text-[#686868] font-medium">Status</span>
                              <span className={`font-bold uppercase ${
                                sheetStatus === 'event_ended'
                                  ? 'text-[#A33D3D]'
                                  : sheetStatus === 'not_live'
                                  ? 'text-[#7E75A8]'
                                  : scannedTicket.status === 'checked_in' || scannedTicket.verified_status === 'checked_in'
                                  ? 'text-emerald-600'
                                  : scannedTicket.status === 'checked_out' || scannedTicket.verified_status === 'checked_out'
                                  ? 'text-gray-500'
                                  : scannedTicket.status === 'cancelled' || scannedTicket.status === 'refunded'
                                  ? 'text-red-500'
                                  : 'text-[#5331EA]'
                              }`}>
                                {sheetStatus === 'event_ended'
                                  ? 'EVENT COMPLETED'
                                  : sheetStatus === 'not_live'
                                  ? (scannedTicket.check_in_button_text || 'NOT LIVE')
                                  : (scannedTicket.status?.replace('_', ' ') || 'CONFIRMED')}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Actions Area */}
                        <div className="w-full max-w-[352px] mx-auto space-y-3 pb-2 shrink-0 text-center">
                          {sheetStatus === "event_ended" && (
                            <div className="space-y-3">
                              {scannedTicket.verified_status && (
                                <div className="text-xs font-semibold text-gray-600 bg-gray-100 p-2 rounded-lg text-center">
                                  Previous Activity: <span className="font-bold text-black capitalize">{scannedTicket.verified_status.replace('_', ' ')}</span> {scannedTicket.verified_day ? `(${scannedTicket.verified_day})` : ""}
                                </div>
                              )}
                              <button
                                disabled
                                className="w-full h-11 text-white bg-[#A33D3D] font-bold rounded-[10px] flex items-center justify-center text-[18px] cursor-not-allowed shadow-none uppercase tracking-wide px-3 text-center"
                              >
                                EVENT COMPLETED
                              </button>
                              <p className="text-[11px] text-center text-red-500 font-semibold leading-tight">
                                This event has ended • Tickets can no longer be checked in or out
                              </p>
                              <div className="flex gap-2 w-full pt-1">
                                <button
                                  type="button"
                                  onClick={dismissBottomSheet}
                                  className="flex-1 h-11 bg-[#5331EA] hover:bg-[#4323cb] text-white font-semibold rounded-[10px] flex items-center justify-center text-[14px] transition-colors shadow-none"
                                >
                                  BACK TO SCANNER
                                </button>
                                <button
                                  type="button"
                                  onClick={() => router.push("/home")}
                                  className="flex-1 h-11 bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold rounded-[10px] flex items-center justify-center text-[14px] transition-colors shadow-none"
                                >
                                  BACK TO HOME
                                </button>
                              </div>
                            </div>
                          )}

                          {sheetStatus === "already_checked_out" && (
                            <div className="flex flex-col gap-2 items-center text-sm font-medium text-gray-700 bg-gray-100 p-3 rounded-lg">
                              <div>Check-In: <span className="text-black">{scannedTicket.verified_day} {scannedTicket.check_in_time_str}</span></div>
                              <div>Check-Out: <span className="text-black">{scannedTicket.verified_day} {scannedTicket.check_out_time_str}</span></div>
                            </div>
                          )}

                          {sheetStatus === "already_checked_in" && (
                            <>
                              <div className="text-sm font-medium text-gray-700 bg-emerald-50 text-emerald-700 p-3 rounded-lg mb-2">
                                Checked-In: <span className="font-bold">{scannedTicket.verified_day} {scannedTicket.check_in_time_str}</span>
                              </div>
                              <button
                                onClick={confirmCheckOut}
                                disabled={checkingIn}
                                className="w-[254px] h-11 bg-[#CECECE] hover:bg-[#b5b5b5] text-[#ED4D1B] font-medium rounded-[10px] flex items-center justify-center text-[20px] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-none mx-auto block"
                              >
                                {checkingIn ? (
                                  <span className="inline-flex items-center gap-2">
                                    <Loader2 className="h-4 w-4 animate-spin" aria-label="Checking out" />
                                    PROCESSING...
                                  </span>
                                ) : "CHECK OUT"}
                              </button>
                            </>
                          )}

                          {sheetStatus === "cancelled" && (
                            <div className="space-y-3">
                              <button
                                disabled
                                className="w-full h-11 text-white bg-red-500 font-medium rounded-[10px] flex items-center justify-center text-[18px] cursor-not-allowed shadow-none"
                              >
                                TICKET CANCELLED
                              </button>
                              <div className="flex gap-2 w-full pt-1">
                                <button
                                  type="button"
                                  onClick={dismissBottomSheet}
                                  className="flex-1 h-11 bg-[#5331EA] hover:bg-[#4323cb] text-white font-semibold rounded-[10px] flex items-center justify-center text-[14px] transition-colors shadow-none"
                                >
                                  BACK TO SCANNER
                                </button>
                                <button
                                  type="button"
                                  onClick={() => router.push("/home")}
                                  className="flex-1 h-11 bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold rounded-[10px] flex items-center justify-center text-[14px] transition-colors shadow-none"
                                >
                                  BACK TO HOME
                                </button>
                              </div>
                            </div>
                          )}

                          {sheetStatus === "not_live" && (
                            <div className="space-y-3">
                              <button
                                disabled
                                className="w-full h-11 text-white bg-[#7E75A8] font-bold rounded-[10px] flex items-center justify-center text-[16px] cursor-not-allowed shadow-none uppercase tracking-wide px-3 text-center"
                              >
                                {scannedTicket?.check_in_button_text || "EVENT IS UPCOMING"}
                              </button>
                              <p className="text-[11px] text-center text-gray-500 font-semibold leading-tight">
                                {scannedTicket?.check_in_blocked_reason || "Scanner is not open today"}
                              </p>
                              <div className="flex gap-2 w-full pt-1">
                                <button
                                  type="button"
                                  onClick={dismissBottomSheet}
                                  className="flex-1 h-11 bg-[#5331EA] hover:bg-[#4323cb] text-white font-semibold rounded-[10px] flex items-center justify-center text-[14px] transition-colors shadow-none"
                                >
                                  BACK TO SCANNER
                                </button>
                                <button
                                  type="button"
                                  onClick={() => router.push("/home")}
                                  className="flex-1 h-11 bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold rounded-[10px] flex items-center justify-center text-[14px] transition-colors shadow-none"
                                >
                                  BACK TO HOME
                                </button>
                              </div>
                            </div>
                          )}

                          {sheetStatus === "valid" && (
                            <button
                              onClick={confirmCheckIn}
                              disabled={checkingIn}
                              className="w-full h-11 text-white bg-[#AC9BF7] hover:bg-[#907ef0] font-medium rounded-[10px] flex items-center justify-center text-[20px] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-none"
                            >
                              {checkingIn ? (
                                <span className="inline-flex items-center gap-2">
                                  <Loader2 className="h-4 w-4 animate-spin" aria-label="Checking in" />
                                  PROCESSING...
                                </span>
                              ) : "CHECK IN"}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  ) : (
                    <>
                      {/* Manual Entry Modal Input Toggle Overlay */}
                      {manualEntryOpen ? (
                        <div className="absolute inset-0 bg-[#0A0132]/95 flex flex-col justify-center px-6 z-30 transition-all duration-300 animate-in fade-in duration-200">
                          <div className="bg-white rounded-[24px] p-5 shadow-2xl border border-white/10 space-y-4">
                            <div className="flex justify-between items-center">
                              <h3 className="font-bold text-lg text-black flex items-center gap-2">
                                <Keyboard className="w-5 h-5 text-[#5331EA]" />
                                Manual Entry
                              </h3>
                              <button
                                onClick={() => setManualEntryOpen(false)}
                                className="text-gray-400 hover:text-black font-semibold text-sm cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>

                            <p className="text-xs text-gray-500">
                              Type the ticket booking ID / code below to verify.
                            </p>

                            <div className="relative">
                              <input
                                type="text"
                                placeholder="e.g. T-1001"
                                value={manualCode}
                                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                                className="w-full h-12 border border-[#E0E0E0] rounded-xl px-4 text-black font-mono font-bold tracking-widest text-center focus:outline-none focus:border-[#5331EA] text-base md:text-lg"
                                autoFocus
                              />
                            </div>

                            <button
                              onClick={() => {
                                if (manualCode.trim()) {
                                  setManualEntryOpen(false);
                                  handleScannedCode(manualCode);
                                }
                              }}
                              disabled={!manualCode.trim()}
                              className="w-full h-12 bg-[#5331EA] hover:bg-[#3d1bb8] text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                              Verify Booking
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {/* Live Video Viewer (Figma: Screenshot... width: 402px, height: 708px, top: 77px) */}
                      <div className="flex-grow w-full relative overflow-hidden bg-zinc-950 flex items-center justify-center">

                        {/* Live video track */}
                        <video
                          ref={videoRef}
                          className="absolute inset-0 w-full h-full object-cover"
                          playsInline
                          muted
                        />

                        {/* Hidden canvas for jsQR capture */}
                        <canvas ref={canvasRef} className="hidden" />

                        {/* Persistent Scan Result Modal (Unauthorized / Not Found / Error) */}
                        {scanResultDialog && (
                          <div className="absolute inset-0 bg-[#0A0132]/95 z-40 flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-200">
                            <div className="w-full max-w-[340px] bg-white rounded-[24px] p-6 shadow-2xl flex flex-col items-center space-y-4">
                              <div className={`w-16 h-16 rounded-full flex items-center justify-center ${
                                scanResultDialog.type === "unauthorized" ? "bg-rose-100 text-rose-600" :
                                scanResultDialog.type === "not_found" ? "bg-amber-100 text-amber-600" :
                                "bg-red-100 text-red-600"
                              }`}>
                                <AlertCircle className="w-9 h-9" />
                              </div>
                              <div className="space-y-1">
                                <h3 className="text-xl font-bold text-gray-900">
                                  {scanResultDialog.title}
                                </h3>
                                <p className="text-sm font-medium text-gray-600">
                                  {scanResultDialog.message}
                                </p>
                              </div>
                              <div className="w-full flex flex-col gap-2 pt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setScanResultDialog(null);
                                    setScannerError(null);
                                    startCamera();
                                  }}
                                  className="w-full h-11 bg-[#5331EA] hover:bg-[#4323cb] text-white font-semibold rounded-[12px] flex items-center justify-center text-[15px] transition-colors"
                                >
                                  BACK TO SCANNER
                                </button>
                                <button
                                  type="button"
                                  onClick={() => router.push("/home")}
                                  className="w-full h-11 bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold rounded-[12px] flex items-center justify-center text-[15px] transition-colors"
                                >
                                  BACK TO HOME
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Scan error banner */}
                        {scannerError && !scanResultDialog && (
                          <div className={`absolute top-5 left-5 right-5 z-30 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-xl transition-all ${
                            scannerError === "Event starts on Tomorrow" || scannerError.startsWith("Event starts on")
                              ? "border-amber-400/80 bg-amber-950/95 text-amber-100"
                              : scannerError === "Event is Closed"
                              ? "border-gray-400/50 bg-gray-900/95 text-gray-200"
                              : scannerError === "Not a valid QR" || scannerError.includes("not a verifier")
                              ? "border-rose-400/80 bg-rose-950/95 text-rose-100"
                              : "border-red-300/60 bg-red-950/85 text-white"
                          }`}>
                            {scannerError}
                          </div>
                        )}

                        {/* Camera Pending / Access Denied UI fallbacks */}
                        {cameraPermission !== "granted" || cameraDisabledManually ? (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#131121] px-8 text-center space-y-4 z-10">
                            <div className="w-16 h-16 bg-[#5331EA]/10 text-[#5331EA] rounded-full flex items-center justify-center">
                              <Camera className="w-8 h-8 animate-pulse" />
                            </div>
                            <div>
                              <h4 className="text-white font-bold text-base">
                                {cameraDisabledManually ? "Camera Disabled Manually" : "Camera Stream Inactive"}
                              </h4>
                              <p className="text-gray-400 text-xs mt-1.5 leading-relaxed">
                                {cameraDisabledManually
                                  ? "The camera has been disabled. You can type the ticket code manually or enable the camera from the top control."
                                  : "Allow camera permissions to scan tickets. Alternatively, type the ticket code manually."}
                              </p>
                            </div>
                            <div className="flex flex-col gap-2 w-full pt-2">
                              {cameraDisabledManually ? (
                                <button
                                  onClick={() => {
                                    setCameraDisabledManually(false);
                                    setManualEntryOpen(false);
                                  }}
                                  className="h-10 bg-[#5331EA] hover:bg-[#3d1bb8] text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  Enable Camera
                                </button>
                              ) : (
                                <button
                                  onClick={startCamera}
                                  className="h-10 bg-[#5331EA] hover:bg-[#3d1bb8] text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  Request Permission
                                </button>
                              )}
                              <button
                                onClick={() => setManualEntryOpen(true)}
                                className="h-10 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                              >
                                <Keyboard className="w-4 h-4" /> Enter Code Manually
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {/* QR scanning viewfinder box & screen overlay mask */}
                        {cameraPermission === "granted" && !manualEntryOpen && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10 overflow-hidden">

                            {/* Interactive Viewfinder Target */}
                            <div className="w-[70%] max-w-[260px] aspect-square relative border border-white/15 rounded-2xl bg-white/[0.08] shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]">
                              {/* 4 Premium corner bracket frames matching attached screenshot */}
                              <div className="absolute top-0 left-0 w-6 h-6 border-t-[1.5px] border-l-[1.5px] border-white/65 rounded-tl-[16px]" />
                              <div className="absolute top-0 right-0 w-6 h-6 border-t-[1.5px] border-r-[1.5px] border-white/65 rounded-tr-[16px]" />
                              <div className="absolute bottom-0 left-0 w-6 h-6 border-b-[1.5px] border-l-[1.5px] border-white/65 rounded-bl-[16px]" />
                              <div className="absolute bottom-0 right-0 w-6 h-6 border-b-[1.5px] border-r-[1.5px] border-white/65 rounded-br-[16px]" />
                            </div>

                            {/* Bottom Label (placed absolutely at the bottom area of the viewport) */}
                            <div className="absolute bottom-[8%] left-0 right-0 flex justify-center">
                              <span className="text-white text-xs font-semibold bg-black/70 px-4 py-1.5 rounded-full border border-white/10 tracking-wide text-center">
                                Align Ticket QR inside the frame
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Floating Manual Key Entry Trigger */}
                        {cameraPermission === "granted" && !manualEntryOpen && (
                          <button
                            onClick={() => setManualEntryOpen(true)}
                            className="absolute bottom-6 right-6 w-12 h-12 bg-white text-[#5331EA] rounded-full shadow-lg flex items-center justify-center hover:bg-gray-100 z-20 cursor-pointer"
                            title="Enter manually"
                          >
                            <Keyboard className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}



              {/* TAB 4: VERIFIER MANAGEMENT (Admin Only) */}
              {activeTab === "verifiers" && userRole === "admin" && (
                <div className="w-full h-full flex flex-col p-5 justify-between overflow-y-auto overflow-x-hidden no-scrollbar">
                  <div className="space-y-6 flex-grow">
                    {/* Heading */}
                    <div>
                      <h2 className="text-[22px] font-black text-black leading-none">Gate Verifiers</h2>
                      <p className="text-gray-400 text-xs mt-1 font-medium">Register and manage gate scanner accounts</p>
                    </div>

                    {/* Event Filter Dropdown */}
                    <div className="bg-white rounded-[24px] border border-[#EBEBEB] p-5 shadow-sm space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block">
                          Filter By Event
                        </label>
                        {scannerEvents.length > 0 && (
                          <span className="text-[10px] font-bold text-[#5331EA] bg-indigo-50 border border-indigo-100/50 px-2 py-0.5 rounded-full">
                            {scannerEvents.length} {scannerEvents.length === 1 ? "Event" : "Events"}
                          </span>
                        )}
                      </div>
                      <select
                        value={selectedVerifierEventId || activeEvent?.id || ""}
                        onChange={(e) => {
                          const newId = e.target.value;
                          setSelectedVerifierEventId(newId);
                          const chosen = scannerEvents.find(ev => ev.id === newId);
                          if (chosen) {
                            setActiveEvent(chosen);
                          }
                          fetchVerifiers(newId);
                          fetchGates(newId);
                        }}
                        className="w-full h-11 px-3.5 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none text-black font-semibold cursor-pointer"
                      >
                        {scannerEvents.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.name} {ev.date ? `(${ev.date})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Manage Gates */}
                    <div className="bg-white rounded-[24px] border border-[#EBEBEB] p-5 shadow-sm space-y-3">
                      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Manage Gates</h3>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Type Gate name (e.g. Gate 4)"
                          value={customGateInput}
                          onChange={(e) => setCustomGateInput(e.target.value)}
                          className="flex-grow h-11 px-4 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none text-black font-semibold"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const trimmed = customGateInput.trim();
                            if (trimmed) {
                              if (!gatesList.includes(trimmed)) {
                                setGatesList(prev => [...prev, trimmed]);
                              }
                              setSelectedGate(trimmed);
                              setCustomGateInput("");
                              playSound("success");
                            }
                          }}
                          className="h-11 px-4 bg-[#AC9BF7] hover:bg-[#9988e8] text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1 shrink-0 transition-all active:scale-[0.98] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Gate</span>
                        </button>
                      </div>
                    </div>

                    {/* Add Verifier Form */}
                    <div className="bg-white rounded-[24px] border border-[#EBEBEB] p-5 shadow-sm space-y-4">
                      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Register Scanner</h3>
                      <form onSubmit={handleAddVerifier} className="space-y-4">
                        {/* Name input */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                            Verifier Full Name
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Ramesh Kumar"
                            value={newVerifierName}
                            onChange={(e) => setNewVerifierName(e.target.value)}
                            className="w-full h-11 px-4 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black font-semibold"
                          />
                        </div>

                        {/* Gate selection dropdown */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                            Assign Gate
                          </label>
                          <select
                            value={selectedGate}
                            onChange={(e) => setSelectedGate(e.target.value)}
                            className="w-full h-11 px-4 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none text-black font-semibold cursor-pointer"
                          >
                            {gatesList.map((g, index) => (
                              <option key={index} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Phone input */}
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                            Verifier Phone Number
                          </label>
                          <div className="relative flex items-center">
                            <span className="absolute left-4 text-sm font-semibold text-gray-500 flex items-center gap-1.5 pointer-events-none">
                              <span>🇮🇳</span>
                              <span>+91</span>
                            </span>
                            <input
                              type="tel"
                              required
                              placeholder="XXXXX XXXXX"
                              value={newVerifierPhone.startsWith("+91") ? newVerifierPhone.slice(3) : newVerifierPhone}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, "");
                                setNewVerifierPhone("+91" + val);
                              }}
                              className="w-full h-11 pl-16 pr-4 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black font-semibold"
                            />
                          </div>
                        </div>

                        {/* Register submit button */}
                        <button
                          type="submit"
                          disabled={addingVerifier}
                          className="w-full h-11 bg-[#5331EA] hover:bg-[#4323CB] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 shrink-0 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50"
                        >
                          {addingVerifier ? (
                            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <>
                              <UserCheck className="w-4 h-4" />
                              <span>Create Verifier</span>
                            </>
                          )}
                        </button>
                      </form>
                    </div>

                    {/* Verifiers List */}
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider px-1">Authorized Numbers</h3>
                      <div className="w-full bg-white rounded-[20px] border border-[#EBEBEB] divide-y divide-[#F2F2F2] overflow-hidden shadow-sm max-h-[300px] overflow-y-auto no-scrollbar min-w-0">
                        {verifiersList.length === 0 ? (
                          <div className="p-8 text-center text-gray-400 text-xs font-medium space-y-2">
                            <UserCheck className="w-8 h-8 mx-auto text-gray-300 stroke-[1.5]" />
                            <p>No verifier mobile numbers registered yet.</p>
                          </div>
                        ) : (
                          verifiersList.map((v, i) => (
                            <div key={i} className="w-full flex justify-between items-center p-4 gap-2 min-w-0">
                              <div className="flex items-center gap-3 min-w-0 flex-grow">
                                <div className="w-8 h-8 bg-zinc-100 rounded-full flex items-center justify-center text-zinc-600 shrink-0">
                                  <UserCheck className="w-4 h-4" />
                                </div>
                                <div className="min-w-0 flex-grow">
                                  <div className="flex items-baseline gap-2 min-w-0">
                                    <p className="font-bold text-black text-sm truncate select-text" title={v.name || "Verifier"}>{v.name || "Verifier"}</p>
                                    <p className="text-[11px] text-gray-400 font-medium truncate select-text" title={v.phone}>{v.phone}</p>
                                  </div>
                                  <div className="flex items-center gap-2 mt-0.5 min-w-0">
                                    <span className="text-[10px] text-[#5331EA] font-extrabold bg-indigo-50 border border-indigo-100/50 px-1.5 py-0.5 rounded-md uppercase shrink-0">
                                      Key: {v.password || "123456"}
                                    </span>
                                    <span className="text-[10px] text-gray-500 font-semibold truncate shrink-0">
                                      {v.gate || "Main Gate"}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] font-bold text-gray-400 bg-gray-50 border border-gray-100 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                                  {new Date(v.createdAt).toLocaleDateString("en-IN", {
                                    timeZone: "Asia/Kolkata",
                                    day: "numeric",
                                    month: "short"
                                  })}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEditingVerifier({ phone: v.phone, gate: v.gate || "Main Gate", originalPhone: v.phone, name: v.name || "", password: v.password })}
                                  className="w-7 h-7 bg-indigo-50 hover:bg-indigo-100 text-[#5331EA] rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                  title="Edit Verifier"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmPhone(v.phone)}
                                  className="w-7 h-7 bg-red-50 hover:bg-red-100 text-red-500 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                  title="Delete Verifier"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </main>



            {/* Bottom Navigation Bar (Figma spec heights: home, scanner, profile top 795px to bottom 874px = 79px) */}
            <footer className={`h-[79px] w-full grid ${userRole === "admin" ? "grid-cols-4" : "grid-cols-3"} shrink-0 relative z-40 ${(activeTab === "scanner" && scannedTicket !== null)
              ? "bg-transparent border-t border-[#686868]/60"
              : "bg-white border-t border-[#F0F0F0]"
              }`}>

              {/* TAB 1: Home Button (Figma: Label left 30px, top 829px; Icon left 38px, top 795px) */}
              <button
                onClick={() => router.push("/home")}
                className="flex flex-col items-center justify-center cursor-pointer space-y-1"
              >
                <svg
                  className="w-[26px] h-[26px] transition-colors"
                  viewBox="0 0 28 28"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M10.6566 24.2362V20.6689C10.6566 19.7582 11.4002 19.02 12.3175 19.02H15.6707C16.1112 19.02 16.5337 19.1937 16.8452 19.5029C17.1567 19.8122 17.3317 20.2316 17.3317 20.6689V24.2362C17.3289 24.6148 17.4784 24.9788 17.7471 25.2475C18.0158 25.5162 18.3814 25.6673 18.7628 25.6673H21.0505C22.1189 25.6701 23.1446 25.2506 23.901 24.5016C24.6575 23.7525 25.0827 22.7355 25.0827 21.6748V11.512C25.0827 10.6552 24.7001 9.84247 24.0381 9.29276L16.2557 3.1225C14.902 2.04064 12.9623 2.07557 11.649 3.20546L4.0442 9.29276C3.35088 9.82626 2.93649 10.6414 2.91602 11.512V21.6644C2.91602 23.8751 4.72129 25.6673 6.94822 25.6673H9.18369C9.97578 25.6673 10.6195 25.0329 10.6253 24.2466L10.6566 24.2362Z"
                    fill="#686868"
                  />
                </svg>
                <span className="text-[12px] font-medium transition-colors text-[#686868]">
                  Home
                </span>
              </button>

              {/* TAB 2: Scanner Button (Figma: Label left 170px, top 829px; Icon left 187px, top 795px) */}
              <button
                onClick={() => {
                  setActiveTab("scanner");
                  dismissBottomSheet();
                }}
                className="flex flex-col items-center justify-center cursor-pointer space-y-1"
              >
                <svg
                  className="w-[26px] h-[26px] transition-colors"
                  viewBox="0 0 28 28"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M23.3333 15.1667H4.66667C4.35725 15.1667 4.0605 15.0437 3.84171 14.825C3.62292 14.6062 3.5 14.3094 3.5 14C3.5 13.6906 3.62292 13.3938 3.84171 13.175C4.0605 12.9562 4.35725 12.8333 4.66667 12.8333H23.3333C23.6428 12.8333 23.9395 12.9562 24.1583 13.175C24.3771 13.3938 24.5 13.6906 24.5 14C24.5 14.3094 24.3771 14.6062 24.1583 14.825C23.9395 15.0437 23.6428 15.1667 23.3333 15.1667ZM23.3333 10.5C23.0239 10.5 22.7272 10.3771 22.5084 10.1583C22.2896 9.9395 22.1667 9.64275 22.1667 9.33333V7C22.1667 6.69058 22.0438 6.39383 21.825 6.17504C21.6062 5.95625 21.3094 5.83333 21 5.83333H18.6667C18.3572 5.83333 18.0605 5.71042 17.8417 5.49162C17.6229 5.27283 17.5 4.97609 17.5 4.66667C17.5 4.35725 17.6229 4.0605 17.8417 3.84171C18.0605 3.62292 18.3572 3.5 18.6667 3.5H21C21.9283 3.5 22.8185 3.86875 23.4749 4.52513C24.1313 5.1815 24.5 6.07174 24.5 7V9.33333C24.5 9.64275 24.3771 9.9395 24.1583 10.1583C23.9395 10.3771 23.6428 10.5 23.3333 10.5ZM4.66667 10.5C4.35725 10.5 4.0605 10.3771 3.84171 10.1583C3.62292 9.9395 3.5 9.64275 3.5 9.33333V7C3.5 6.07174 3.86875 5.1815 4.52513 4.52513C5.1815 3.86875 6.07174 3.5 7 3.5H9.33333C9.64275 3.5 9.9395 3.62292 10.1583 3.84171C10.3771 4.0605 10.5 4.35725 10.5 4.66667C10.5 4.97609 10.3771 5.27283 10.1583 5.49162C9.9395 5.71042 9.64275 5.83333 9.33333 5.83333H7C6.69058 5.83333 6.39383 5.95625 6.17504 6.17504C5.95625 6.39383 5.83333 6.69058 5.83333 7V9.33333C5.83333 9.64275 5.71042 9.9395 5.49162 10.1583C5.27283 10.3771 4.97609 10.5 4.66667 10.5ZM9.33333 24.5H7C6.07174 24.5 5.1815 24.1313 4.52513 23.4749C3.86875 22.8185 3.5 21.9283 3.5 21V18.6667C3.5 18.3572 3.62292 18.0605 3.84171 17.8417C4.0605 17.6229 4.35725 17.5 4.66667 17.5C4.97609 17.5 5.27283 17.6229 5.49162 17.8417C5.71042 18.0605 5.83333 18.3572 5.83333 18.6667V21C5.83333 21.3094 5.95625 21.6062 6.17504 21.825C6.39383 22.0438 6.69058 22.1667 7 22.1667H9.33333C9.64275 22.1667 9.9395 22.2896 10.1583 22.5084C10.3771 22.7272 10.5 23.0239 10.5 23.3333C10.5 23.6428 10.3771 23.9395 10.1583 24.1583C9.9395 24.3771 9.64275 24.5 9.33333 24.5ZM21 24.5H18.6667C18.3572 24.5 18.0605 24.3771 17.8417 24.1583C17.6229 23.9395 17.5 23.6428 17.5 23.3333C17.5 23.0239 17.6229 22.7272 17.8417 22.5084C18.0605 22.2896 18.3572 22.1667 18.6667 22.1667H21C21.3094 22.1667 21.6062 22.0438 21.825 21.825C22.0438 21.6062 22.1667 21.3094 22.1667 21V18.6667C22.1667 18.3572 22.2896 18.0605 22.5084 17.8417C22.7272 17.6229 23.0239 17.5 23.3333 17.5C23.6428 17.5 23.9395 17.6229 24.1583 17.8417C24.3771 18.0605 24.5 18.3572 24.5 18.6667V21C24.5 21.9283 24.1313 22.8185 23.4749 23.4749C22.8185 24.1313 21.9283 24.5 21 24.5Z"
                    fill={activeTab === "scanner" ? "#5331EA" : "#686868"}
                  />
                </svg>
                <span className={`text-[12px] font-medium transition-colors ${activeTab === "scanner" ? "text-[#5331EA]" : "text-[#686868]"
                  }`}>
                  Scanner
                </span>
              </button>

              {/* TAB 3: Verifiers Button (Admin Only) */}
              {userRole === "admin" && (
                <button
                  onClick={() => setActiveTab("verifiers")}
                  className="flex flex-col items-center justify-center cursor-pointer space-y-1"
                >
                  <UserCheck
                    className="w-[26px] h-[26px] transition-colors"
                    stroke={activeTab === "verifiers" ? "#5331EA" : "#686868"}
                    strokeWidth={2}
                  />
                  <span className={`text-[12px] font-medium transition-colors ${activeTab === "verifiers" ? "text-[#5331EA]" : "text-[#686868]"
                    }`}>
                    Verifiers
                  </span>
                </button>
              )}

              {/* TAB 4: Profile Button (Figma: Label left 321px, top 829px; Group top 795px) */}
              <button
                onClick={() => router.push("/profile")}
                className="flex flex-col items-center justify-center cursor-pointer space-y-1"
              >
                <svg
                  className="w-[26px] h-[26px] transition-colors"
                  viewBox="0 0 18 22"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M8.75537 10.7074C11.5424 10.7074 13.8018 8.4784 13.8018 5.72872C13.8018 2.97905 11.5424 0.75 8.75537 0.75C5.96833 0.75 3.70898 2.97905 3.70898 5.72872C3.70898 8.4784 5.96833 10.7074 8.75537 10.7074Z"
                    stroke="#686868"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M0.750017 17.631C0.748678 17.281 0.828018 16.9353 0.982053 16.62C1.46543 15.6662 2.82854 15.1607 3.95963 14.9318C4.77538 14.76 5.60239 14.6453 6.4345 14.5884C7.97511 14.4549 9.52462 14.4549 11.0652 14.5884C11.8973 14.6459 12.7242 14.7607 13.5401 14.9318C14.6712 15.1607 16.0343 15.6185 16.5177 16.62C16.8274 17.2627 16.8274 18.0088 16.5177 18.6515C16.0343 19.653 14.6712 20.1108 13.5401 20.3302C12.7253 20.5091 11.898 20.627 11.0652 20.6831C9.81129 20.788 8.55151 20.8071 7.29491 20.7403C7.00489 20.7403 6.72453 20.7403 6.4345 20.6831C5.60484 20.6277 4.7807 20.5097 3.9693 20.3302C2.82854 20.1108 1.47509 19.653 0.982053 18.6515C0.828805 18.3326 0.749544 17.984 0.750017 17.631Z"
                    stroke="#686868"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-[12px] font-medium transition-colors text-[#686868]">
                  Profile
                </span>
              </button>
            </footer>
          </>
        )}

        {/* Custom Delete Confirmation Modal */}
        {deleteConfirmPhone && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-6">
            <div className="bg-white w-full rounded-[28px] p-6 shadow-2xl border border-gray-100 flex flex-col space-y-5 transform scale-100 transition-all select-none">
              <div className="flex flex-col items-center text-center space-y-3">
                <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center text-red-500 animate-pulse">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-extrabold text-lg text-black">Remove Verifier?</h3>
                  <p className="text-xs text-gray-500 font-medium">
                    Are you sure you want to delete <span className="font-bold text-gray-800">{deleteConfirmPhone}</span> from the entry scanner permissions?
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmPhone(null)}
                  className="h-11 border border-gray-200 text-gray-600 hover:bg-gray-50 font-bold rounded-xl text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => executeDeleteVerifier(deleteConfirmPhone)}
                  className="h-11 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer animate-none"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        )}

        {/* New Verifier Created Success Modal */}
        {createdVerifier && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-6 animate-none">
            <div className="bg-white w-full rounded-[28px] p-6 shadow-2xl border border-gray-100 flex flex-col space-y-5 transform scale-100 transition-all select-none text-center">
              <div className="mx-auto w-12 h-12 bg-green-50 rounded-full flex items-center justify-center text-green-500">
                <CheckCircle className="w-7 h-7" />
              </div>
              <div className="space-y-1 animate-none">
                <h3 className="font-extrabold text-lg text-black">Verifier Created!</h3>
                <p className="text-xs text-gray-400 font-medium">A unique access key has been generated for this verifier.</p>
              </div>

              <div className="bg-[#F5F5F7] rounded-2xl p-4 space-y-3.5 text-left border border-gray-100">
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-bold text-gray-400 uppercase">Phone</span>
                  <span className="text-sm font-bold text-black">{createdVerifier.phone}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[11px] font-bold text-gray-400 uppercase">Assigned Gate</span>
                  <span className="text-sm font-bold text-[#5331EA]">{createdVerifier.gate || "Main Gate"}</span>
                </div>
                <div className="h-px bg-gray-200/60 w-full" />
                <div className="flex justify-between items-center bg-indigo-50/50 p-2.5 rounded-xl border border-indigo-100/40">
                  <span className="text-[11px] font-bold text-[#5331EA] uppercase">Password Key</span>
                  <span className="text-lg font-black tracking-widest text-[#5331EA] select-all">{createdVerifier.password || "123456"}</span>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    if (createdVerifier.password) {
                      navigator.clipboard.writeText(
                        `Phone: ${createdVerifier.phone}\nGate: ${createdVerifier.gate || "Main Gate"}\nKey: ${createdVerifier.password}`
                      );
                    }
                  }}
                  className="w-full h-11 border border-indigo-200 text-[#5331EA] hover:bg-indigo-50 font-bold rounded-xl text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-4 h-4" />
                  Copy Details
                </button>
                <button
                  type="button"
                  onClick={() => setCreatedVerifier(null)}
                  className="w-full h-11 bg-black text-white hover:bg-zinc-800 font-bold rounded-xl text-sm transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Custom Edit Verifier Modal */}
        {editingVerifier && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-6">
            <div className="bg-white w-full rounded-[28px] p-6 shadow-2xl border border-gray-100 flex flex-col space-y-4 transform scale-100 transition-all select-none">
              <div>
                <h3 className="font-extrabold text-lg text-black">Edit Verifier</h3>
                <p className="text-xs text-gray-400 font-medium">Modify assigned gate or phone credentials</p>
              </div>

              {editError && (
                <div className="p-3 bg-red-50 text-red-600 rounded-xl text-xs font-semibold">
                  {editError}
                </div>
              )}

              <div className="space-y-3">
                {/* Name Input */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase px-1">Verifier Name</label>
                  <input
                    type="text"
                    required
                    placeholder="Full Name"
                    value={editingVerifier.name}
                    onChange={(e) => {
                      setEditingVerifier(prev => prev ? { ...prev, name: e.target.value } : null);
                    }}
                    className="w-full h-11 px-4 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black font-semibold"
                  />
                </div>

                {/* Phone Input */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase px-1">Phone Number</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-gray-400 font-bold">
                      +91
                    </span>
                    <input
                      type="tel"
                      placeholder="XXXXX XXXXX"
                      value={editingVerifier.phone.startsWith("+91") ? editingVerifier.phone.slice(3) : editingVerifier.phone}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "");
                        setEditingVerifier(prev => prev ? { ...prev, phone: "+91" + val } : null);
                      }}
                      className="w-full h-11 pl-12 pr-4 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black font-semibold"
                    />
                  </div>
                </div>

                {/* Gate Select Dropdown */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase px-1">Assign Gate</label>
                  <select
                    value={editingVerifier.gate}
                    onChange={(e) => {
                      setEditingVerifier(prev => prev ? { ...prev, gate: e.target.value } : null);
                    }}
                    className="w-full h-11 px-3 bg-[#F5F5F7] border border-gray-100 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black font-semibold cursor-pointer"
                  >
                    {gatesList.map((gate, idx) => (
                      <option key={idx} value={gate}>
                        {gate}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingVerifier(null);
                    setEditError("");
                  }}
                  className="h-11 border border-gray-200 text-gray-600 hover:bg-gray-50 font-bold rounded-xl text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={editLoading}
                  onClick={() => handleUpdateVerifier(editingVerifier.originalPhone, editingVerifier.phone, editingVerifier.gate, editingVerifier.name)}
                  className="h-11 bg-[#5331EA] hover:bg-[#4323CB] text-white font-bold rounded-xl text-sm transition-colors flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  {editLoading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    "Save Changes"
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Permission Denied / Error Action Modal */}
        {showPermissionErrorPopup && (
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl w-[85%] max-w-[280px] p-5 shadow-2xl border border-gray-100 flex flex-col items-center text-center animate-scaleIn">
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center mb-3 shrink-0">
                <Camera size={20} />
              </div>

              <h3 className="text-sm font-bold text-gray-900 mb-1.5">Camera Permission Error</h3>
              <p className="text-[11px] text-gray-500 mb-4 leading-relaxed">
                Camera access is denied. Please allow camera permissions to scan tickets, or enter the Booking ID manually.
              </p>

              <div className="flex flex-col gap-2 w-full">
                <button
                  onClick={() => {
                    setShowPermissionErrorPopup(false);
                    startCamera();
                  }}
                  className="w-full h-9 bg-[#5331EA] hover:bg-[#4223ca] text-white text-[11px] font-bold rounded-lg transition-all cursor-pointer"
                >
                  Try Scanning Again
                </button>

                <button
                  onClick={() => {
                    setShowPermissionErrorPopup(false);
                    setManualEntryOpen(true);
                    setCameraDisabledManually(true);
                  }}
                  className="w-full h-9 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg transition-all cursor-pointer"
                >
                  Enter Booking ID Manually
                </button>

                <button
                  onClick={() => {
                    setShowPermissionErrorPopup(false);
                  }}
                  className="w-full h-9 border border-gray-200 hover:bg-gray-50 text-gray-500 text-[11px] font-bold rounded-lg transition-all cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tailwind Scan Laser keyframe configurations and desktop phone bezel scaling */}
      <style jsx global>{`
        @keyframes scan-laser {
          0%, 100% {
            top: 4%;
          }
          50% {
            top: 96%;
          }
        }
        .animate-scan-laser {
          animation: scan-laser 2.2s infinite ease-in-out;
        }

        @media (max-height: 740px) {
          .after-scan-container {
            padding-top: 0.5rem !important;
            padding-bottom: 0.5rem !important;
            padding-left: 1rem !important;
            padding-right: 1rem !important;
          }
          .success-badge-wrapper {
            margin-bottom: 0.25rem !important;
          }
          .success-check-circle {
            width: 48px !important;
            height: 48px !important;
          }
          .success-check-circle svg {
            width: 24px !important;
            height: 24px !important;
          }
          .success-title {
            font-size: 18px !important;
            margin-top: 0.25rem !important;
          }
          .success-subtitle {
            font-size: 11px !important;
            margin-top: 0.1rem !important;
          }
          .ticket-details-card {
            height: auto !important;
            padding: 0.75rem 1rem !important;
            margin-top: 0.5rem !important;
            margin-bottom: 0.5rem !important;
          }
          .ticket-details-card .avatar-circle {
            width: 48px !important;
            height: 48px !important;
          }
          .ticket-details-card .details-rows {
            padding-top: 0.5rem !important;
          }
          .ticket-details-card .details-rows > div > div {
            padding-top: 0.25rem !important;
            padding-bottom: 0.25rem !important;
          }
          .entry-recorded-banner {
            height: 56px !important;
            padding-left: 0.75rem !important;
            padding-right: 0.75rem !important;
            margin-bottom: 0.5rem !important;
            margin-top: 0 !important;
          }
          .entry-recorded-banner .secure-icon {
            width: 32px !important;
            height: 32px !important;
          }
          .entry-recorded-banner .secure-icon svg {
            width: 18px !important;
            height: 18px !important;
          }
          .entry-recorded-banner h4 {
            font-size: 13px !important;
          }
          .entry-recorded-banner p {
            font-size: 11px !important;
          }
          .after-scan-buttons {
            gap: 0.5rem !important;
          }
          .after-scan-buttons button {
            height: 38px !important;
            font-size: 16px !important;
          }
        }

        @media (max-width: 380px) {
          .after-scan-container {
            padding-left: 1rem !important;
            padding-right: 1rem !important;
          }
          .ticket-details-card {
            padding: 0.75rem 1rem !important;
          }
          .entry-recorded-banner {
            padding-left: 0.75rem !important;
            padding-right: 0.75rem !important;
          }
        }

        @media (min-width: 768px) and (max-height: 900px) {
          .scanner-phone-card {
            width: 360px !important;
            height: 760px !important;
            border-radius: 36px !important;
            border-width: 6px !important;
          }
        }
        @media (min-width: 768px) and (max-height: 800px) {
          .scanner-phone-card {
            width: 330px !important;
            height: 700px !important;
            border-radius: 32px !important;
            border-width: 6px !important;
          }
        }
        @media (min-width: 768px) and (max-height: 700px) {
          .scanner-phone-card {
            width: 290px !important;
            height: 600px !important;
            border-radius: 28px !important;
            border-width: 5px !important;
          }
        }
        @media (min-width: 768px) and (max-height: 600px) {
          .scanner-phone-card {
            width: 260px !important;
            height: 520px !important;
            border-radius: 24px !important;
            border-width: 4px !important;
          }
        }
      `}</style>
    </div>
  );
}
