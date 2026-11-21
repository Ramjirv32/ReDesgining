"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  UserCheck,
  UserX,
  Ticket,
  ShieldCheck,
  ExternalLink,
  RotateCcw,
  Copy,
  Check,
  PhoneCall,
  QrCode,
  FileText,
  Clock,
  ArrowRight,
  Mail,
  MessageCircle,
  Phone,
  Edit3,
  SendHorizonal,
  CheckCircle2,
  Menu,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface EmailDraftState {
  subject: string;
  body: string;
  isEditing: boolean;
  isSending: boolean;
  sentResult?: {
    ticketId: string;
    sentTo: string;
  };
}

interface Message {
  id: string;
  sender: "user" | "bot";
  text: string;
  timestamp: string;
  inlineButtons?: {
    label: string;
    action: string;
    variant?: "primary" | "secondary" | "whatsapp" | "call";
    payload?: string;
  }[];
  emailDraft?: EmailDraftState;
  ticketCard?: {
    bookingId: string;
    eventTitle: string;
    tier: string;
    url: string;
  };
}

interface WebSpeechRecognitionEvent {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
}

export default function Home() {
  // Authentication State
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(true);
  const currentUser = {
    name: "Rahul Sharma",
    phone: "+91 6383667872",
    email: "rahul.sharma@gmail.com",
    activeBookingId: "TP-9821",
  };

  // Bot Messages
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "bot_init",
      sender: "bot",
      text: "👋 Hi Rahul! Welcome to **Tickpin Concierge Bot**.\n\nI can help you search concerts, claim squad discounts, manage passes, or connect you with our organizer desk.",
      timestamp: "Just now",
      inlineButtons: [
        { label: "🎵 Events & Vibes", action: "events" },
        { label: "🎫 My Ticket (TP-9821)", action: "ticket" },
        { label: "✉️ Email Support Desk", action: "email" },
        { label: "💬 WhatsApp Bot", action: "whatsapp" },
        { label: "📞 Call Organizer", action: "phone" },
      ],
    },
  ]);

  const [inputValue, setInputValue] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [sessionId, setSessionId] = useState("session_init");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showQuickMenu, setShowQuickMenu] = useState(false);

  useEffect(() => {
    setSessionId(`session_${Date.now()}`);
  }, []);

  // Voice State
  const [isRecording, setIsRecording] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<unknown>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll inside bot window
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  // TTS
  const speakText = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        const clean = text
          .replace(/[*#_~`\[\]()]/g, "")
          .replace(/https?:\/\/\S+/g, "link provided below")
          .trim();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        console.warn("TTS error:", e);
      }
    },
    [voiceEnabled]
  );

  // Send message to Next.js API -> n8n Bedrock Qwen Agent
  const sendMessage = useCallback(
    async (overrideText?: string) => {
      const textToSend = (overrideText || inputValue).trim();
      if (!textToSend || isTyping) return;

      const userMsg: Message = {
        id: `usr_${Date.now()}`,
        sender: "user",
        text: textToSend,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) => [...prev, userMsg]);
      setInputValue("");
      setIsTyping(true);

      // Check if user is asking for contact/email/support
      const isEmailQuery = /email|mail|gmail|support desk|contact desk/i.test(textToSend);
      const isWhatsAppQuery = /whatsapp|wa|chat on whatsapp/i.test(textToSend);
      const isPhoneQuery = /call|phone|hotline|callback|emergency/i.test(textToSend);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: textToSend,
            sessionId: sessionId,
            userState: {
              isLoggedIn,
              name: currentUser.name,
              phone: currentUser.phone,
              email: currentUser.email,
            },
          }),
        });

        const data = await res.json();
        const replyText =
          data.reply || "I've received your request. Let me know how else I can assist!";

        // Check if ticket pass link is present in response
        const ticketUrlMatch = replyText.match(/https:\/\/ticpin\.in\/ticket\/view\/[^\s\)]+/);

        const botMsg: Message = {
          id: `bot_${Date.now()}`,
          sender: "bot",
          text: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          ticketCard: ticketUrlMatch
            ? {
                bookingId: "TP-9821",
                eventTitle: "Sunburn Arena EDM Night ft. Alan Walker",
                tier: "Phase 1 GA",
                url: ticketUrlMatch[0],
              }
            : undefined,
          inlineButtons: isEmailQuery
            ? [
                { label: "✉️ Open Email Drafter", action: "email", variant: "primary" },
                { label: "💬 WhatsApp Bot", action: "whatsapp" },
                { label: "📞 Call Hotline", action: "phone" },
              ]
            : isWhatsAppQuery
            ? [
                { label: "💬 Open WhatsApp Chat", action: "open_whatsapp", variant: "whatsapp" },
                { label: "✉️ Email Support", action: "email" },
              ]
            : isPhoneQuery
            ? [
                { label: "📞 Call +91 6383667872", action: "call_now", variant: "call" },
                { label: "⏱️ Request 5-Min Callback", action: "request_callback" },
              ]
            : undefined,
        };

        setMessages((prev) => [...prev, botMsg]);
        speakText(replyText);

        // If user explicitly asked for email, spawn the in-bot email drafter directly!
        if (isEmailQuery) {
          triggerInBotEmailDrafter(textToSend);
        }
      } catch (err) {
        console.error("Bot API error:", err);
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            sender: "bot",
            text: "⚠️ Connection interrupted to Tickpin Concierge. Please retry.",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
        ]);
      } finally {
        setIsTyping(false);
      }
    },
    [inputValue, isTyping, sessionId, isLoggedIn, currentUser, speakText]
  );

  // Trigger interactive Email Drafter inside chat
  const triggerInBotEmailDrafter = (contextQuery?: string) => {
    const draftSubject = contextQuery
      ? `[Tickpin Support] Inquiry: ${contextQuery.slice(0, 40)}`
      : `[Tickpin Support] Help with Booking ${currentUser.activeBookingId}`;

    const draftBody = `Hi Tickpin Support Team,\n\nI need assistance regarding my event booking.\n\nDetails:\n- Attendee: ${currentUser.name}\n- Registered Phone: ${currentUser.phone}\n- Booking ID: ${currentUser.activeBookingId}\n- Issue: ${contextQuery || "Entry gate / scanner inquiry"}\n\nPlease help resolve this.\n\nThank you,\n${currentUser.name}`;

    const draftMsgId = `draft_${Date.now()}`;
    const draftMessage: Message = {
      id: draftMsgId,
      sender: "bot",
      text: "📝 **I have auto-drafted your support email** to our organizer desk (`ramjib2311@gmail.com`).\n\nPlease review it below — you can edit the text or click **Confirm & Send** to dispatch it immediately:",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      emailDraft: {
        subject: draftSubject,
        body: draftBody,
        isEditing: false,
        isSending: false,
      },
    };

    setMessages((prev) => [...prev, draftMessage]);
  };

  // Handle Action Button Clicks (Telegram-style inline keyboards)
  const handleInlineAction = async (action: string, msgId?: string) => {
    if (action === "events") {
      sendMessage("What music concerts and EDM events are happening in Bangalore? Tell me prices.");
    } else if (action === "ticket") {
      sendMessage("Can you check my booking details and show my QR code for booking TP-9821?");
    } else if (action === "email") {
      triggerInBotEmailDrafter();
    } else if (action === "whatsapp") {
      const waMsg: Message = {
        id: `wa_card_${Date.now()}`,
        sender: "bot",
        text: `📲 **Tickpin WhatsApp Official Bot**\n\nConnected Number: **${currentUser.phone}** (${currentUser.name})\n\nClick below to open our WhatsApp concierge chat with verified QR delivery:`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        inlineButtons: [
          {
            label: "💬 Open WhatsApp Chat (+91 6383667872)",
            action: "open_whatsapp",
            variant: "whatsapp",
          },
        ],
      };
      setMessages((prev) => [...prev, waMsg]);
    } else if (action === "open_whatsapp") {
      window.open(
        `https://wa.me/916383667872?text=${encodeURIComponent(
          `Hi Tickpin Concierge! I am logged in as ${currentUser.name} (${currentUser.phone}). Please assist me with booking TP-9821.`
        )}`,
        "_blank"
      );
    } else if (action === "phone") {
      const callMsg: Message = {
        id: `call_card_${Date.now()}`,
        sender: "bot",
        text: `📞 **Tickpin On-Ground Emergency Desk**\n\nHotline: **+91 6383667872**\nOur coordinator is on-site at Manpho Convention Centre for fast scanner & gate clearance.`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        inlineButtons: [
          { label: "📞 Call +91 6383667872 Now", action: "call_now", variant: "call" },
          { label: "⏱️ Request 5-Min Callback", action: "request_callback", variant: "primary" },
        ],
      };
      setMessages((prev) => [...prev, callMsg]);
    } else if (action === "call_now") {
      window.location.href = "tel:+916383667872";
    } else if (action === "request_callback") {
      sendMessage("I am at the entry gate right now and having scanner issues. Please have someone call me on 6383667872 urgently!");
    }
  };

  // Confirm and Send Email from In-Bot Draft
  const handleConfirmSendEmailDraft = async (msgId: string) => {
    // Find target message
    const msg = messages.find((m) => m.id === msgId);
    if (!msg || !msg.emailDraft) return;

    // Set sending state
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.emailDraft
          ? { ...m, emailDraft: { ...m.emailDraft, isSending: true } }
          : m
      )
    );

    try {
      const res = await fetch("/api/support/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "admin@ticpin.in",
          to: "ramjib2311@gmail.com",
          subject: msg.emailDraft.subject,
          message: msg.emailDraft.body,
          customerName: currentUser.name,
          customerPhone: currentUser.phone,
          bookingId: currentUser.activeBookingId,
        }),
      });

      const data = await res.json();
      const ticketId = data.ticketId || `TKT-${Math.floor(100000 + Math.random() * 900000)}`;

      // Update draft card with sent state
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.emailDraft
            ? {
                ...m,
                emailDraft: {
                  ...m.emailDraft,
                  isSending: false,
                  sentResult: {
                    ticketId,
                    sentTo: "ramjib2311@gmail.com",
                  },
                },
              }
            : m
        )
      );

      // Append confirmation reply bubble
      const confirmReply: Message = {
        id: `email_sent_${Date.now()}`,
        sender: "bot",
        text: `✅ **Support Email Sent Successfully!**\n\n• **From:** \`admin@ticpin.in\`\n• **To:** \`ramjib2311@gmail.com\`\n• **Ticket ID:** \`${ticketId}\`\n\nOur on-ground organizer team has received your inquiry and will respond within 15 minutes. 📨`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        inlineButtons: [
          { label: "💬 Track on WhatsApp", action: "whatsapp", variant: "whatsapp" },
          { label: "📞 Need Urgent Call", action: "phone" },
        ],
      };
      setMessages((prev) => [...prev, confirmReply]);
      speakText(`Your support email was sent to ramjib2311@gmail.com with Ticket ID ${ticketId}.`);
    } catch (err) {
      console.error("Failed to send email:", err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.emailDraft
            ? { ...m, emailDraft: { ...m.emailDraft, isSending: false } }
            : m
        )
      );
    }
  };

  // Speech Recognition
  useEffect(() => {
    if (typeof window === "undefined") return;

    const SpeechRecognitionClass =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (SpeechRecognitionClass) {
      type SpeechConstructor = new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (e: WebSpeechRecognitionEvent) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      const recog = new (SpeechRecognitionClass as unknown as SpeechConstructor)();
      recog.continuous = false;
      recog.interimResults = false;
      recog.lang = "en-IN";

      recog.onresult = (event: WebSpeechRecognitionEvent) => {
        const transcript = event.results[0][0].transcript;
        setInputValue(transcript);
        setIsRecording(false);
        sendMessage(transcript);
      };

      recog.onerror = () => setIsRecording(false);
      recog.onend = () => setIsRecording(false);

      recognitionRef.current = recog;
      const timer = setTimeout(() => setSpeechSupported(true), 0);
      return () => clearTimeout(timer);
    }
  }, [sendMessage]);

  const toggleRecording = () => {
    const recog = recognitionRef.current as { start?: () => void; stop?: () => void } | null;
    if (!recog) return;

    if (isRecording) {
      recog.stop?.();
      setIsRecording(false);
    } else {
      window.speechSynthesis?.cancel();
      recog.start?.();
      setIsRecording(true);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleResetSession = () => {
    window.speechSynthesis?.cancel();
    setSessionId(`session_${Date.now()}`);
    setMessages([
      {
        id: `welcome_${Date.now()}`,
        sender: "bot",
        text: "👋 Hi Rahul! I've refreshed our conversation. How can I assist you with Tickpin events, passes, or organizer contact today?",
        timestamp: "Just now",
        inlineButtons: [
          { label: "🎵 Events & Vibes", action: "events" },
          { label: "🎫 Check Passes", action: "ticket" },
          { label: "✉️ Email Support", action: "email" },
          { label: "💬 WhatsApp Bot", action: "whatsapp" },
        ],
      },
    ]);
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Format message text with bold and links
  const renderFormattedText = (text: string, isUser: boolean) => {
    const lines = text.split("\n");
    return (
      <div className="space-y-1 text-[13.5px] leading-relaxed">
        {lines.map((line, lIdx) => {
          const parts = line.split(/(\*\*.*?\*\*)/g);
          return (
            <p key={lIdx} className={line.trim() === "" ? "h-1.5" : "min-h-[1.1em]"}>
              {parts.map((part, pIdx) => {
                if (part.startsWith("**") && part.endsWith("**")) {
                  return (
                    <strong
                      key={pIdx}
                      className={isUser ? "font-bold text-white" : "font-semibold text-zinc-950"}
                    >
                      {part.slice(2, -2)}
                    </strong>
                  );
                }

                const linkMatch = part.match(/\[(.*?)\]\((.*?)\)/);
                if (linkMatch) {
                  const [full, linkText, url] = linkMatch;
                  const subParts = part.split(full);
                  return (
                    <span key={pIdx}>
                      {subParts[0]}
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1 font-semibold underline underline-offset-2 ${
                          isUser ? "text-white" : "text-[#866BFF] hover:text-[#704df7]"
                        }`}
                      >
                        <span>{linkText}</span>
                        <ExternalLink className="w-3 h-3 inline" />
                      </a>
                      {subParts[1]}
                    </span>
                  );
                }

                return <span key={pIdx}>{part}</span>;
              })}
            </p>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] flex items-center justify-center p-0 sm:p-4 font-[family-name:var(--font-inter)] selection:bg-[#866BFF]/20">
      {/* AUTHENTIC BOT CONTAINER (App / Messenger Viewport) */}
      <div className="w-full max-w-[500px] h-screen sm:h-[92vh] sm:max-h-[820px] bg-white sm:rounded-[28px] border sm:border-zinc-300/80 shadow-[0_12px_40px_rgba(0,0,0,0.08)] flex flex-col overflow-hidden relative">
        
        {/* 1. BOT HEADER - Authentic Telegram/WhatsApp Bot Topbar */}
        <header className="bg-white border-b border-zinc-200/90 px-4 py-3 flex items-center justify-between sticky top-0 z-30 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          {/* Bot Profile Info */}
          <div className="flex items-center space-x-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-full bg-[#866BFF] flex items-center justify-center text-white shadow-sm shadow-[#866BFF]/30 font-bold text-sm">
                <Ticket className="w-5 h-5 text-white" />
              </div>
              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"></span>
            </div>
            <div>
              <div className="flex items-center space-x-1.5">
                <span className="font-extrabold text-[16px] text-zinc-950 font-[family-name:var(--font-anek-latin)] tracking-tight">
                  Tickpin Bot
                </span>
                <span className="bg-[#866BFF]/10 text-[#866BFF] text-[10px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider">
                  Verified
                </span>
              </div>
              <div className="flex items-center space-x-1.5 text-[11px] text-zinc-500">
                <span className="text-emerald-600 font-medium">bot • online</span>
                <span className="text-zinc-300">•</span>
                <span className="text-zinc-400">Bedrock Qwen3</span>
              </div>
            </div>
          </div>

          {/* Top Actions: Voice Toggle, Session Reset, User Role */}
          <div className="flex items-center space-x-1">
            {/* Audio Toggle */}
            <button
              onClick={() => {
                setVoiceEnabled(!voiceEnabled);
                if (voiceEnabled) window.speechSynthesis?.cancel();
              }}
              title={voiceEnabled ? "Mute Bot Speech" : "Unmute Bot Speech"}
              className={`p-2 rounded-full transition-all ${
                voiceEnabled ? "text-[#866BFF] hover:bg-purple-50" : "text-zinc-400 hover:bg-zinc-100"
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Reset Chat */}
            <button
              onClick={handleResetSession}
              title="Restart Bot Session"
              className="p-2 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-all"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            {/* Active User Pill */}
            <button
              onClick={() => setIsLoggedIn(!isLoggedIn)}
              title="Click to toggle Guest / Logged In"
              className={`text-[11px] font-semibold px-2 py-1 rounded-full border transition-all flex items-center gap-1 ${
                isLoggedIn
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {isLoggedIn ? (
                <>
                  <UserCheck className="w-3 h-3 text-emerald-600" />
                  <span>Rahul (6383667872)</span>
                </>
              ) : (
                <>
                  <UserX className="w-3 h-3 text-amber-600" />
                  <span>Guest</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* 2. CHAT STREAM (Real Bot Message Area) */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[#FAFBFD] no-scrollbar">
          {/* Bot Trust Stamp */}
          <div className="text-center my-1">
            <span className="text-[10px] text-zinc-400 bg-white/80 border border-zinc-200/80 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 font-medium">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              <span>Tickpin Official AI Bot Desk • Read-Only Sandbox</span>
            </span>
          </div>

          {/* Messages */}
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"} animate-message-enter`}
            >
              {/* Bubble */}
              <div
                className={`group relative max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-2xs transition-all ${
                  msg.sender === "user"
                    ? "bg-[#866BFF] text-white rounded-tr-xs shadow-[0_2px_8px_rgba(134,107,255,0.22)]"
                    : "bg-white text-zinc-900 border border-zinc-200/90 rounded-tl-xs shadow-[0_1px_4px_rgba(0,0,0,0.03)]"
                }`}
              >
                {/* Formatted Text */}
                {renderFormattedText(msg.text, msg.sender === "user")}

                {/* Digital Ticket Pass Card inside Bot Bubble */}
                {msg.ticketCard && msg.sender === "bot" && (
                  <div className="mt-2.5 p-3 bg-gradient-to-r from-purple-50 via-white to-purple-50/50 rounded-xl border border-purple-200/90 shadow-2xs">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-950">
                        <QrCode className="w-4 h-4 text-[#866BFF]" />
                        <span>Tickpin Digital Pass</span>
                      </div>
                      <span className="bg-emerald-100 text-emerald-800 text-[9px] font-bold px-1.5 py-0.2 rounded">
                        CONFIRMED
                      </span>
                    </div>
                    <div className="text-[12px] font-medium text-zinc-800">{msg.ticketCard.eventTitle}</div>
                    <div className="text-[11px] text-zinc-500 font-mono mb-2">
                      Booking: {msg.ticketCard.bookingId} • {msg.ticketCard.tier}
                    </div>
                    <a
                      href={msg.ticketCard.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 text-[11px] font-bold w-full py-1.5 rounded-lg bg-[#866BFF] hover:bg-[#7452f8] text-white transition-all shadow-xs"
                    >
                      <span>Open Live Dynamic QR Pass</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

                {/* INLINE EMAIL DRAFTER CARD (Directly inside Bot message) */}
                {msg.emailDraft && (
                  <div className="mt-3 p-3 bg-purple-50/50 rounded-xl border border-purple-200/80 space-y-2.5 text-xs text-zinc-900">
                    <div className="flex items-center justify-between border-b border-purple-200/60 pb-1.5">
                      <span className="font-bold text-[#866BFF] text-[11px] uppercase tracking-wider flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" />
                        <span>Support Email Draft</span>
                      </span>
                      <span className="text-[10px] text-zinc-400 font-mono">Ready to Send</span>
                    </div>

                    <div className="space-y-1 text-[11px]">
                      <div>
                        <span className="text-zinc-500 font-semibold">From: </span>
                        <span className="font-mono text-zinc-800">admin@ticpin.in</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 font-semibold">To: </span>
                        <span className="font-mono font-bold text-purple-900">ramjib2311@gmail.com</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 font-semibold">Customer: </span>
                        <span>{currentUser.name} ({currentUser.phone})</span>
                      </div>
                    </div>

                    {/* Subject */}
                    <div>
                      <span className="text-[10px] text-zinc-500 font-semibold uppercase block">Subject:</span>
                      {msg.emailDraft.isEditing ? (
                        <input
                          type="text"
                          value={msg.emailDraft.subject}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMessages((prev) =>
                              prev.map((m) =>
                                m.id === msg.id && m.emailDraft
                                  ? { ...m, emailDraft: { ...m.emailDraft, subject: val } }
                                  : m
                              )
                            );
                          }}
                          className="w-full text-xs font-semibold px-2 py-1 rounded-lg border border-purple-300 bg-white focus:outline-none"
                        />
                      ) : (
                        <div className="font-semibold text-zinc-900 bg-white/80 p-1.5 rounded-lg border border-zinc-200/60">
                          {msg.emailDraft.subject}
                        </div>
                      )}
                    </div>

                    {/* Body */}
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[10px] text-zinc-500 font-semibold uppercase">Message:</span>
                        <button
                          onClick={() => {
                            setMessages((prev) =>
                              prev.map((m) =>
                                m.id === msg.id && m.emailDraft
                                  ? {
                                      ...m,
                                      emailDraft: {
                                        ...m.emailDraft,
                                        isEditing: !m.emailDraft.isEditing,
                                      },
                                    }
                                  : m
                              )
                            );
                          }}
                          className="text-[10px] text-[#866BFF] hover:underline font-bold flex items-center gap-0.5"
                        >
                          <Edit3 className="w-2.5 h-2.5" />
                          <span>{msg.emailDraft.isEditing ? "Done" : "Edit Text"}</span>
                        </button>
                      </div>

                      {msg.emailDraft.isEditing ? (
                        <textarea
                          rows={4}
                          value={msg.emailDraft.body}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMessages((prev) =>
                              prev.map((m) =>
                                m.id === msg.id && m.emailDraft
                                  ? { ...m, emailDraft: { ...m.emailDraft, body: val } }
                                  : m
                              )
                            );
                          }}
                          className="w-full text-[11px] leading-relaxed p-2 rounded-lg border border-purple-300 bg-white focus:outline-none"
                        />
                      ) : (
                        <div className="text-[11.5px] leading-relaxed p-2 rounded-lg bg-white/80 border border-zinc-200/60 whitespace-pre-wrap text-zinc-800">
                          {msg.emailDraft.body}
                        </div>
                      )}
                    </div>

                    {/* Sent Confirmation Status */}
                    {msg.emailDraft.sentResult ? (
                      <div className="p-2 bg-emerald-100/80 rounded-lg text-emerald-900 text-[11px] font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          Delivered to {msg.emailDraft.sentResult.sentTo}! (Ticket ID: {msg.emailDraft.sentResult.ticketId})
                        </span>
                      </div>
                    ) : (
                      /* Confirm & Send Button inside Draft */
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <button
                          onClick={() => handleConfirmSendEmailDraft(msg.id)}
                          disabled={msg.emailDraft.isSending}
                          className="w-full py-2 rounded-xl bg-[#866BFF] hover:bg-[#7452f8] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-[#866BFF]/30 disabled:opacity-50 cursor-pointer"
                        >
                          {msg.emailDraft.isSending ? (
                            <>
                              <div className="w-3 h-3 rounded-full border-2 border-white border-t-transparent animate-spin"></div>
                              <span>Sending to ramjib2311@gmail.com...</span>
                            </>
                          ) : (
                            <>
                              <SendHorizonal className="w-3.5 h-3.5" />
                              <span>Confirm & Send to ramjib2311@gmail.com</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* INLINE BUTTONS KEYBOARD (Telegram-style action buttons) */}
                {msg.inlineButtons && msg.inlineButtons.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-zinc-100 flex flex-wrap gap-1.5">
                    {msg.inlineButtons.map((btn, bIdx) => {
                      const isWhatsapp = btn.variant === "whatsapp";
                      const isCall = btn.variant === "call";
                      const isPrimary = btn.variant === "primary";

                      return (
                        <button
                          key={bIdx}
                          onClick={() => handleInlineAction(btn.action, msg.id)}
                          className={`text-[11.5px] font-bold px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1 ${
                            isWhatsapp
                              ? "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                              : isCall
                              ? "bg-blue-50 text-blue-800 border-blue-300 hover:bg-blue-100"
                              : isPrimary
                              ? "bg-[#866BFF] text-white border-[#866BFF] hover:bg-[#7452f8] shadow-xs"
                              : "bg-white text-zinc-800 border-zinc-200/90 hover:bg-zinc-50 hover:border-zinc-300"
                          }`}
                        >
                          <span>{btn.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Timestamp & Micro Actions */}
                <div className="flex items-center justify-between gap-2 mt-1.5 text-[9.5px] opacity-75 font-mono">
                  <span>{msg.timestamp}</span>
                  {msg.sender === "bot" && (
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => speakText(msg.text)}
                        title="Read aloud"
                        className="p-0.5 hover:bg-zinc-100 rounded text-zinc-500"
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleCopyText(msg.id, msg.text)}
                        title="Copy text"
                        className="p-0.5 hover:bg-zinc-100 rounded text-zinc-500"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}

          {/* Typing Indicator */}
          {isTyping && (
            <div className="flex items-center space-x-2 animate-message-enter">
              <div className="w-6 h-6 rounded-full bg-[#866BFF] flex items-center justify-center text-white text-[10px] font-bold">
                TP
              </div>
              <div className="bg-white px-3 py-2 rounded-2xl rounded-tl-xs border border-zinc-200/80 shadow-2xs flex items-center space-x-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-[#866BFF] animate-bounce"></div>
                <div className="w-1.5 h-1.5 rounded-full bg-[#866BFF] animate-bounce [animation-delay:0.18s]"></div>
                <div className="w-1.5 h-1.5 rounded-full bg-[#866BFF] animate-bounce [animation-delay:0.36s]"></div>
                <span className="text-[11px] text-zinc-400 font-mono ml-1">typing...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* 3. BOT COMMAND BAR & VOICE BANNER */}
        <div className="bg-white border-t border-zinc-200/80 p-2 sm:p-3 relative z-20">
          {/* Quick Menu Popover (like Telegram /menu) */}
          {showQuickMenu && (
            <div className="mb-2 p-2 bg-white rounded-2xl border border-zinc-200 shadow-[0_4px_16px_rgba(0,0,0,0.08)] grid grid-cols-2 gap-1.5 text-xs animate-message-enter">
              <button
                onClick={() => {
                  setShowQuickMenu(false);
                  handleInlineAction("events");
                }}
                className="p-2 rounded-xl hover:bg-purple-50 text-left font-semibold text-zinc-800 flex items-center gap-1.5"
              >
                <span>🎵 EDM & Concerts</span>
              </button>
              <button
                onClick={() => {
                  setShowQuickMenu(false);
                  handleInlineAction("ticket");
                }}
                className="p-2 rounded-xl hover:bg-purple-50 text-left font-semibold text-zinc-800 flex items-center gap-1.5"
              >
                <span>🎫 My Passes (TP-9821)</span>
              </button>
              <button
                onClick={() => {
                  setShowQuickMenu(false);
                  handleInlineAction("email");
                }}
                className="p-2 rounded-xl hover:bg-purple-50 text-left font-semibold text-zinc-800 flex items-center gap-1.5"
              >
                <span>✉️ Email Support Desk</span>
              </button>
              <button
                onClick={() => {
                  setShowQuickMenu(false);
                  handleInlineAction("whatsapp");
                }}
                className="p-2 rounded-xl hover:bg-emerald-50 text-left font-semibold text-emerald-800 flex items-center gap-1.5"
              >
                <span>💬 WhatsApp Bot</span>
              </button>
            </div>
          )}

          {/* Active Voice Wave Banner */}
          {isRecording && (
            <div className="bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl mb-2 flex items-center justify-between text-xs animate-message-enter">
              <div className="flex items-center space-x-2">
                <div className="w-2 h-2 rounded-full bg-rose-600 animate-ping"></div>
                <span className="font-semibold text-rose-900">Listening to voice note...</span>
                <div className="flex items-center space-x-1 h-3">
                  <span className="w-0.5 bg-rose-500 rounded-full voice-bar-1 h-full"></span>
                  <span className="w-0.5 bg-rose-500 rounded-full voice-bar-2 h-full"></span>
                  <span className="w-0.5 bg-rose-500 rounded-full voice-bar-3 h-full"></span>
                  <span className="w-0.5 bg-rose-500 rounded-full voice-bar-4 h-full"></span>
                </div>
              </div>
              <button
                onClick={toggleRecording}
                className="text-[11px] font-bold px-2 py-0.5 rounded bg-rose-600 text-white"
              >
                Stop
              </button>
            </div>
          )}

          {/* Bot Input Field Pill */}
          <div className="flex items-center gap-1.5 bg-[#F4F4F6] rounded-full p-1 border border-zinc-200/90 focus-within:border-[#866BFF] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#866BFF]/20 transition-all">
            {/* Menu Command Button */}
            <button
              onClick={() => setShowQuickMenu(!showQuickMenu)}
              title="Open Bot Commands"
              className={`p-2 rounded-full transition-all text-xs font-mono font-bold flex items-center gap-0.5 ${
                showQuickMenu ? "bg-[#866BFF] text-white" : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200"
              }`}
            >
              <Menu className="w-4 h-4" />
            </button>

            {/* Input */}
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyPress}
              placeholder="Ask anything or type /help..."
              disabled={isTyping}
              className="flex-1 bg-transparent border-0 text-[13.5px] px-2 text-zinc-900 placeholder-zinc-400 focus:outline-none"
            />

            {/* Voice Mic Button */}
            {speechSupported && (
              <button
                onClick={toggleRecording}
                disabled={isTyping}
                title={isRecording ? "Stop voice" : "Speak voice note"}
                className={`p-2 rounded-full transition-all cursor-pointer ${
                  isRecording ? "bg-rose-600 text-white animate-pulse" : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            {/* Send Button */}
            <button
              onClick={() => sendMessage()}
              disabled={isTyping || !inputValue.trim()}
              className="p-2 rounded-full bg-[#866BFF] hover:bg-[#7251f7] text-white disabled:opacity-30 transition-all shadow-sm shadow-[#866BFF]/30 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
