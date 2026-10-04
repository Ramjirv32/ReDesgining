"use client";
import { formatTime12Hr } from "@/utils/timeFormat";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Home,
  QrCode,
  UserCheck,
  User,
  ArrowRight,
  HelpCircle,
  LogOut,
  Copy,
  Check
} from "lucide-react";

interface ActiveEvent {
  id: string;
  name: string;
  venueName: string;
  date: string;
  time: string;
  gate?: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState<"admin" | "verifier" | null>(null);
  const [userIdentifier, setUserIdentifier] = useState("");
  const [verifierGate, setVerifierGate] = useState("");
  const [activeEvent, setActiveEvent] = useState<ActiveEvent | null>(null);
  const [assignedEvents, setAssignedEvents] = useState<ActiveEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const [slideAnimClass, setSlideAnimClass] = useState("");

  // Auth check and tab slide direction on mount
  useEffect(() => {
    const prevStr = sessionStorage.getItem("scanner_current_tab_index");
    if (prevStr !== null) {
      const prev = Number(prevStr);
      if (3 > prev) {
        setSlideAnimClass("slide-from-right");
      } else if (3 < prev) {
        setSlideAnimClass("slide-from-left");
      }
    }
    sessionStorage.setItem("scanner_current_tab_index", "3");

    const role = localStorage.getItem("scanner_role");
    const id = localStorage.getItem("scanner_id");
    const gate = localStorage.getItem("scanner_gate");
    if (!role) {
      router.push("/");
    } else {
      setIsLoggedIn(true);
      setUserRole(role as "admin" | "verifier");
      setUserIdentifier(id || "");
      if (gate) {
        setVerifierGate(gate);
      }
      fetchAssignedEvents();
    }
  }, [router]);

  const navigateTab = (path: string) => {
    sessionStorage.setItem("scanner_current_tab_index", "3");
    router.push(path);
  };

  const fetchAssignedEvents = async () => {
    try {
      const backendUrl = "/backend";
      const token = localStorage.getItem("scanner_token");
      if (!token) return;

      const response = await fetch(`${backendUrl}/api/scanner/events`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        credentials: "include",
      });

      if (response.ok) {
        const data = await response.json();
        const events: ActiveEvent[] = (data.events || []).map((entry: any) => {
          const event = entry.event || entry;
          const eventDate = event.date
            ? new Date(event.date).toLocaleDateString("en-US", {
                timeZone: "Asia/Kolkata",
                weekday: "short",
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : "";
          return {
            id: event.id || entry.event_id,
            name: event.name || "Ticpin Event",
            venueName: event.venue_name || event.venueName || "Main Venue",
            date: eventDate,
            time: formatTime12Hr(event.time),
            gate: entry.gate || event.gate,
          };
        });

        setAssignedEvents(events);

        if (events.length > 0) {
          const savedEventId = localStorage.getItem("scanner_selected_event_id");
          const target = events.find((e) => e.id === savedEventId) || events[0];
          setSelectedEventId(target.id);
          setActiveEvent(target);
          if (target.gate) {
            setVerifierGate(target.gate);
            localStorage.setItem("scanner_gate", target.gate);
          }
          localStorage.setItem("scanner_selected_event_id", target.id);

          fetchActiveEvent(target.id);
        } else {
          fetchActiveEvent();
        }
      } else {
        fetchActiveEvent();
      }
    } catch (e) {
      console.warn("Failed to fetch assigned events:", e);
      fetchActiveEvent();
    }
  };

  const fetchActiveEvent = async (eventId?: string) => {
    try {
      const backendUrl = "/backend";
      const token = localStorage.getItem("scanner_token");
      if (!token) return;
      const eventQuery = eventId ? `?event_id=${encodeURIComponent(eventId)}` : "";
      const response = await fetch(`${backendUrl}/api/scanner/active-event${eventQuery}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        if (data.event && data.event.id && data.event.id !== "none") {
          const eventDate = data.event.date
            ? new Date(data.event.date).toLocaleDateString(
                "en-US",
                {
                  timeZone: "Asia/Kolkata",
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                },
              )
            : "";
          setActiveEvent((prev) => ({
            id: data.event.id,
            name: data.event.name,
            venueName:
              data.event.venue_name || data.event.venueName || "Main Venue",
            date: eventDate,
            time: formatTime12Hr(data.event.time),
            gate: data.verifier_gate || prev?.gate,
          }));
        }
        if (data.verifier_gate) {
          setVerifierGate(data.verifier_gate);
          localStorage.setItem("scanner_gate", data.verifier_gate);
        }
      }
    } catch (e) {
      console.warn("Failed to fetch active event details:", e);
    }
  };

  const handleEventChange = (eventId: string) => {
    setSelectedEventId(eventId);
    localStorage.setItem("scanner_selected_event_id", eventId);
    const target = assignedEvents.find((e) => e.id === eventId);
    if (target) {
      setActiveEvent(target);
      if (target.gate) {
        setVerifierGate(target.gate);
        localStorage.setItem("scanner_gate", target.gate);
      }
    }
    fetchActiveEvent(eventId);
  };

  const handleLogout = async () => {
    const backendUrl = "/backend";
    try {
      await fetch(`${backendUrl}/api/scanner/logout`, {
        method: "POST",
        credentials: "include",
      });
    } catch (err) {
      console.warn("Backend logout failed:", err);
    }

    localStorage.removeItem("scanner_token");
    localStorage.removeItem("scanner_role");
    localStorage.removeItem("scanner_id");
    localStorage.removeItem("scanner_gate");
    localStorage.removeItem("scanner_selected_event_id");

    // Hard redirect to fully reset all React state
    window.location.href = "/";
  };

  if (!isLoggedIn) {
    return (
      <div className="fixed inset-0 bg-[#0E0B1F] flex items-center justify-center">
        <div className="text-white">Loading...</div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-[#0E0B1F] flex items-center justify-center p-0 md:p-4 select-none">
      {/* Device wrapper mockup */}
      <div className="w-full h-full md:w-[412px] md:h-[892px] md:max-h-[95vh] md:rounded-[48px] bg-white shadow-2xl relative overflow-hidden flex flex-col border-[6px] border-gray-900/10">
        {/* Notch / Speaker representation on Desktop */}
        <div className="hidden md:block absolute top-0 left-1/2 -translate-x-1/2 w-[120px] h-[24px] bg-[#201D30] rounded-b-[16px] z-50">
          <div className="w-10 h-1 bg-[#49455B] rounded-full mx-auto mt-1" />
        </div>

        {/* Top Header Section */}
        <header className="h-[77px] w-full bg-white border-b border-[#686868] flex items-center justify-between px-6 shrink-0 relative z-40">
          <div className="flex items-center gap-1.5 mt-2">
            <img
              src="/ticpin-logo-black.png"
              alt="TICPIN"
              className="h-5 w-auto"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                const el = document.getElementById("logo-text-fallback");
                if (el) el.style.display = "block";
              }}
            />
            <span
              id="logo-text-fallback"
              className="hidden font-black text-[22px] tracking-tight text-black"
            >
              TICPIN
            </span>
          </div>
        </header>

        {/* Main Body */}
        <main className="flex-grow relative overflow-hidden flex flex-col bg-[#F5F7FB]">
          <div className="w-full h-full flex flex-col p-5 justify-between overflow-y-auto no-scrollbar">
            <div className="space-y-5">
              {/* Profile Heading */}
              <div>
                <h2 className="text-[22px] font-black text-black leading-none">
                  Organizer Settings
                </h2>
                <p className="text-gray-400 text-xs mt-1 font-medium">
                  Configure credentials and gate profile
                </p>
              </div>

              {/* Organizer Agent Identity Card */}
              <div className="bg-white rounded-[24px] border border-[#EBEBEB] p-5 shadow-sm flex items-center gap-4">
                <div className="w-14 h-14 bg-gradient-to-br from-[#AC9BF7] to-[#5331EA] rounded-full flex items-center justify-center text-white font-extrabold text-lg shadow-sm shrink-0">
                  {userIdentifier && userIdentifier.includes("@")
                    ? userIdentifier.split("@")[0].slice(0, 2).toUpperCase()
                    : "V"}
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-[16px] text-black leading-tight truncate">
                    {userIdentifier || "Aakash Mehta"}
                  </h3>
                  <p className="text-xs text-[#5331EA] font-semibold mt-0.5">
                    {userRole === "admin"
                      ? "Gate Entry Administrator"
                      : "Scanner Verifier"}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-1">
                    TICPIN Organizers Portal
                  </p>
                </div>
              </div>

              {/* Settings Grid list */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider px-1">
                  Gate Config
                </h3>

                <div className="bg-white rounded-[20px] border border-[#EBEBEB] divide-y divide-[#F2F2F2] overflow-hidden shadow-sm text-sm">
                  <div className="flex justify-between items-center p-4 gap-3">
                    <span className="text-[#686868] font-medium shrink-0">
                      Assigned Event
                    </span>
                    {assignedEvents.length > 1 ? (
                      <div className="relative max-w-[200px]">
                        <select
                          value={selectedEventId}
                          onChange={(e) => handleEventChange(e.target.value)}
                          className="font-bold text-black text-right bg-transparent border border-gray-200 rounded-lg px-2 py-1 text-xs outline-none cursor-pointer truncate max-w-[190px] focus:border-[#5331EA]"
                        >
                          {assignedEvents.map((ev) => (
                            <option key={ev.id} value={ev.id} className="text-black bg-white">
                              {ev.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <span
                        className="font-bold text-black text-right max-w-[180px] truncate"
                        title={activeEvent?.name || assignedEvents[0]?.name}
                      >
                        {activeEvent?.name || (assignedEvents.length > 0 ? assignedEvents[0].name : "No Assigned Event")}
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between items-center p-4">
                    <span className="text-[#686868] font-medium">
                      Assigned Gate
                    </span>
                    <span className="font-bold text-black max-w-[180px] truncate">
                      {userRole === "admin"
                        ? "All Access (Admin)"
                        : verifierGate || activeEvent?.gate || "Main Gate"}
                    </span>
                  </div>
                  <div className="flex justify-between items-center p-4">
                    <span className="text-[#686868] font-medium">
                      Device Role
                    </span>
                    <span className="font-bold text-black uppercase text-xs bg-gray-100 px-2 py-0.5 rounded">
                      {userRole === "admin" ? "Admin Master" : "Gate Officer"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider px-1">
                  Utility Actions
                </h3>

                 <div className="bg-white rounded-[20px] border border-[#EBEBEB] divide-y divide-[#F2F2F2] overflow-hidden shadow-sm text-sm">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText("support@ticpin.com");
                      setCopiedEmail(true);
                      setTimeout(() => setCopiedEmail(false), 2000);
                    }}
                    className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors text-left cursor-pointer"
                  >
                    <span className="text-[#686868] font-medium flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-[#5331EA]" />
                      Contact Support (support@ticpin.com)
                    </span>
                    {copiedEmail ? (
                      <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                        Copied!
                        <Check className="w-4 h-4 text-emerald-600" />
                      </span>
                    ) : (
                      <Copy className="w-4 h-4 text-gray-400 hover:text-gray-600 transition-colors" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Version & Logout bottom area */}
            <div className="pt-8 text-center space-y-4">
              {showLogoutConfirm ? (
                <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-3">
                  <p className="text-sm font-semibold text-red-600">
                    Log out from scanner console?
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setShowLogoutConfirm(false)}
                      className="flex-1 h-10 border border-gray-200 text-gray-500 font-semibold rounded-lg text-sm cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleLogout}
                      className="flex-1 h-10 bg-red-500 text-white font-bold rounded-lg text-sm cursor-pointer"
                    >
                      Log Out
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setShowLogoutConfirm(true)}
                  className="w-full h-11 border border-red-200 text-red-500 hover:bg-red-50 font-bold rounded-xl transition-all cursor-pointer text-sm"
                >
                  Log Out from Scanner console
                </button>
              )}
              <div className="text-[10px] text-gray-400 font-bold tracking-widest uppercase">
                TICPIN Mobile Scanner Console • v2.0.4
              </div>
            </div>
          </div>
        </main>

        {/* Bottom Navigation Bar */}
        <footer className={`h-[79px] w-full grid ${userRole === "admin" ? "grid-cols-4" : "grid-cols-3"} shrink-0 relative z-40 bg-white border-t border-[#F0F0F0]`}>
          {/* TAB 1: Home Button */}
          <button
            onClick={() => navigateTab("/home")}
            className="flex flex-col items-center justify-center cursor-pointer space-y-1"
          >
            <Home
              className="w-[26px] h-[26px] transition-colors text-[#686868]"
              strokeWidth={2}
            />
            <span className="text-[12px] font-medium transition-colors text-[#686868]">
              Home
            </span>
          </button>

          {/* TAB 2: Scanner Button */}
          <button
            onClick={() => navigateTab("/")}
            className="flex flex-col items-center justify-center cursor-pointer space-y-1"
          >
            <svg
              className="w-[26px] h-[26px] transition-colors"
              viewBox="0 0 28 28"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M23.3333 15.1667H4.66667C4.35725 15.1667 4.0605 15.0437 3.84171 14.825C3.62292 14.6062 3.5 14.3094 3.5 14C3.5 14.3094 3.62292 14.6062 3.84171 14.825C4.0605 15.0437 4.35725 15.1667 23.3333 15.1667ZM23.3333 10.5C23.0239 10.5 22.7272 10.3771 22.5084 10.1583C22.2896 9.9395 22.1667 9.64275 22.1667 9.33333V7C22.1667 6.69058 22.0438 6.39383 21.825 6.17504C21.6062 5.95625 21.3094 5.83333 21 5.83333H18.6667C18.3572 5.83333 18.0605 5.71042 17.8417 5.49162C17.6229 5.27283 17.5 4.97609 17.5 4.66667C17.5 4.35725 17.6229 4.0605 17.8417 3.84171C18.0605 3.62292 18.3572 3.5 18.6667 3.5H21C21.9283 3.5 22.8185 3.86875 23.4749 4.52513C24.1313 5.1815 24.5 6.07174 24.5 7V9.33333C24.5 9.64275 24.3771 9.9395 24.1583 10.1583C23.9395 10.3771 23.6428 10.5 23.3333 10.5ZM4.66667 10.5C4.35725 10.5 4.0605 10.3771 3.84171 10.1583C3.62292 9.9395 3.5 9.64275 3.5 9.33333V7C3.5 6.07174 3.86875 5.1815 4.52513 4.52513C5.1815 3.86875 6.07174 3.5 7 3.5H9.33333C9.64275 3.5 9.9395 3.62292 10.1583 3.84171C10.3771 4.0605 10.5 4.35725 10.5 4.66667C10.5 4.97609 10.3771 5.27283 10.1583 5.49162C9.9395 5.71042 9.64275 5.83333 9.33333 5.83333H7C6.69058 5.83333 6.39383 5.95625 6.17504 6.17504C5.95625 6.39383 5.83333 6.69058 5.83333 7V9.33333C5.83333 9.64275 5.71042 9.9395 5.49162 10.1583C5.27283 10.3771 4.97609 10.5 4.66667 10.5ZM9.33333 24.5H7C6.07174 24.5 5.1815 24.1313 4.52513 23.4749C3.86875 22.8185 3.5 21.9283 3.5 21V18.6667C3.5 18.3572 3.62292 18.0605 3.84171 17.8417C4.0605 17.6229 4.35725 17.5 4.66667 17.5C4.97609 17.5 5.27283 17.6229 5.49162 17.8417C5.71042 18.0605 5.83333 18.3572 5.83333 18.6667V21C5.83333 21.3094 5.95625 21.6062 6.17504 21.825C6.39383 22.0438 6.69058 22.1667 7 22.1667H9.33333C9.64275 22.1667 9.9395 22.2896 10.1583 22.5084C10.3771 22.7272 10.5 23.0239 10.5 23.3333C10.5 23.6428 10.3771 23.9395 10.1583 24.1583C9.9395 24.3771 9.64275 24.5 9.33333 24.5ZM21 24.5H18.6667C18.3572 24.5 18.0605 24.3771 17.8417 24.1583C17.6229 23.9395 17.5 23.6428 17.5 23.3333C17.5 23.0239 17.6229 22.7272 17.8417 22.5084C18.0605 22.2896 18.3572 22.1667 18.6667 22.1667H21C21.3094 22.1667 21.6062 22.0438 21.825 21.825C22.0438 21.6062 22.1667 21.3094 22.1667 21V18.6667C22.1667 18.3572 22.2896 18.0605 22.5084 17.8417C22.7272 17.6229 23.0239 17.5 23.3333 17.5C23.6428 17.5 23.9395 17.6229 24.1583 17.8417C24.3771 18.0605 24.5 18.3572 24.5 18.6667V21C24.5 21.9283 24.1313 22.8185 23.4749 23.4749C22.8185 24.1313 21.9283 24.5 21 24.5Z"
                fill="#686868"
              />
            </svg>
            <span className="text-[12px] font-medium transition-colors text-[#686868]">
              Scanner
            </span>
          </button>

          {/* TAB 3: Verifiers Button (Admin Only) */}
          {userRole === "admin" && (
            <button
              onClick={() => navigateTab("/?tab=verifiers")}
              className="flex flex-col items-center justify-center cursor-pointer space-y-1"
            >
              <UserCheck
                className="w-[26px] h-[26px] transition-colors text-[#686868]"
                strokeWidth={2}
              />
              <span className="text-[12px] font-medium transition-colors text-[#686868]">
                Verifiers
              </span>
            </button>
          )}

          {/* TAB 4: Profile Button (Active) */}
          <button
            onClick={() => {}}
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
                stroke="#5331EA"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M0.750017 17.631C0.748678 17.281 0.828018 16.9353 0.982053 16.62C1.46543 15.6662 2.82854 15.1607 3.95963 14.9318C4.77538 14.76 5.60239 14.6453 6.4345 14.5884C7.97511 14.4549 9.52462 14.4549 11.0652 14.5884C11.8973 14.6459 12.7242 14.7607 13.5401 14.9318C14.6712 15.1607 16.0343 15.6185 16.5177 16.62C16.8274 17.2627 16.8274 18.0088 16.5177 18.6515C16.0343 19.653 14.6712 20.1108 13.5401 20.3302C12.7253 20.5091 11.898 20.627 11.0652 20.6831C9.81129 20.788 8.55151 20.8071 7.29491 20.7403C7.00489 20.7403 6.72453 20.7403 6.4345 20.6831C5.60484 20.6277 4.7807 20.5097 3.9693 20.3302C2.82854 20.1108 1.47509 19.653 0.982053 18.6515C0.828805 18.3326 0.749544 17.984 0.750017 17.631Z"
                stroke="#5331EA"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-[12px] font-medium transition-colors text-[#5331EA]">
              Profile
            </span>
          </button>
        </footer>
      </div>
    </div>
  );
}
