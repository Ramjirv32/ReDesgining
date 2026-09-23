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
  Clock,
  MapPin,
  Calendar,
  Ticket
} from "lucide-react";

interface ActiveEvent {
  id: string;
  name: string;
  venueName: string;
  date: string;
  time: string;
  portraitImageUrl?: string;
}

export default function HomePage() {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState<"admin" | "verifier" | null>(null);
  const [userName, setUserName] = useState("Organizer");
  const [activeEvent, setActiveEvent] = useState<ActiveEvent | null>(null);
  const [stats, setStats] = useState({
    totalCheckedIn: 0,
    totalBooked: 0,
    totalCheckedOut: 0,
    totalAttendees: 0,
    cancelledTickets: 0
  });

  const [slideAnimClass, setSlideAnimClass] = useState("");

  // Auth check and tab transition detection on mount
  useEffect(() => {
    const prevStr = sessionStorage.getItem("scanner_current_tab_index");
    if (prevStr !== null) {
      const prev = Number(prevStr);
      if (0 > prev) {
        setSlideAnimClass("slide-from-right");
      } else if (0 < prev) {
        setSlideAnimClass("slide-from-left");
      }
    }
    sessionStorage.setItem("scanner_current_tab_index", "0");

    const role = localStorage.getItem("scanner_role");
    const name = localStorage.getItem("scanner_name");
    if (!role) {
      router.push("/");
    } else {
      setIsLoggedIn(true);
      setUserRole(role as "admin" | "verifier");
      setUserName(name || (role === "admin" ? "Organizer" : "Verifier"));
      fetchActiveEvent();
    }
  }, [router]);

  const navigateTab = (path: string) => {
    sessionStorage.setItem("scanner_current_tab_index", "0");
    router.push(path);
  };

  const [liveEvents, setLiveEvents] = useState<Array<{
    id: string;
    name: string;
    venueName: string;
    date: string;
    time: string;
    portraitImageUrl?: string;
    status: string;
  }>>([]);

  const fetchActiveEvent = async () => {
    try {
      const backendUrl = "/backend";
      const token = localStorage.getItem("scanner_token");
      if (!token) return;

      // 1. Fetch assigned scanner events to get all live/approved events
      const eventsRes = await fetch(`${backendUrl}/api/scanner/events`, {
        headers: { "Authorization": `Bearer ${token}` },
        credentials: "include"
      });
      if (eventsRes.ok) {
        const eventsData = await eventsRes.json();
        const rawEvents = eventsData.events || [];
        const allMapped = rawEvents.map((entry: any) => {
          const ev = entry.event || entry;
          const eventDate = ev.date ? new Date(ev.date).toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric"
          }) : "";
          const isLive = entry.is_live || entry.lifecycle_status === "live";
          return {
            id: ev.id || entry.event_id,
            name: ev.name || "Ticpin Event",
            venueName: ev.venue_name || ev.venueName || "Main Venue",
            date: eventDate,
            time: formatTime12Hr(ev.time),
            portraitImageUrl: ev.portrait_image_url || ev.portraitImageUrl,
            status: entry.lifecycle_status || (isLive ? "live" : "upcoming")
          };
        });

        const liveList = allMapped.filter((entry: any) => entry.status === "live");
        if (liveList.length > 0) {
          setLiveEvents(liveList);
          setActiveEvent(liveList[0]);
        } else if (allMapped.length > 0) {
          setLiveEvents(allMapped);
          setActiveEvent(allMapped[0]);
        }
      }

      // 2. Fetch stats for the active live event
      const statsRes = await fetch(`${backendUrl}/api/scanner/active-event`, {
        headers: { "Authorization": `Bearer ${token}` },
        credentials: "include"
      });
      if (statsRes.ok) {
        const data = await statsRes.json();
        if (data.event && data.event.id && data.event.id !== "none") {
          const ev = data.event;
          const eventDate = ev.date ? new Date(ev.date).toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric"
          }) : "";
          const activeEvObj = {
            id: ev.id,
            name: ev.name || "Ticpin Event",
            venueName: ev.venue_name || ev.venueName || "Main Venue",
            date: eventDate,
            time: formatTime12Hr(ev.time),
            portraitImageUrl: ev.portrait_image_url || ev.portraitImageUrl,
            status: "live"
          };
          setActiveEvent(activeEvObj);
          setLiveEvents((prev) => {
            if (prev.length === 0) return [activeEvObj];
            return prev;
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
      }
    } catch (e) {
      console.warn("Failed to fetch active event details:", e);
    }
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
                e.currentTarget.style.display = 'none';
                const el = document.getElementById("logo-text-fallback");
                if (el) el.style.display = 'block';
              }}
            />
            <span id="logo-text-fallback" className="hidden font-black text-[22px] tracking-tight text-black">
              TICPIN
            </span>
          </div>
        </header>

        {/* Main Body */}
        <main className={`flex-grow relative overflow-hidden flex flex-col bg-transparent ${slideAnimClass}`}>
          <div className="w-full h-full flex flex-col px-6 py-5 overflow-y-auto no-scrollbar font-[family-name:var(--font-anek-latin)] bg-transparent">
            {/* Greetings */}
            <div className="mt-2.5 mb-5 space-y-1">
              <h2 className="text-[22px] font-semibold text-black leading-tight">Good Evening, {userName}</h2>
              <p className="text-[12px] font-medium text-[#686868] leading-tight font-semibold uppercase tracking-wider text-[#5331EA]">
                Active Portal Session
              </p>
            </div>

            {/* Premium Stat Grid */}
            <div className="grid grid-cols-2 gap-3 mb-6 shrink-0">
              <div className="bg-white rounded-2xl border border-[#EBEBEB] p-4 flex flex-col justify-between shadow-sm">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Booked</span>
                <span className="text-xl font-black text-black mt-1">{stats.totalBooked}</span>
              </div>
              <div className="bg-white rounded-2xl border border-[#EBEBEB] p-4 flex flex-col justify-between shadow-sm">
                <span className="text-[10px] font-bold text-[#009133] uppercase tracking-wider">Checked In</span>
                <span className="text-xl font-black text-[#009133] mt-1">{stats.totalCheckedIn}</span>
              </div>
              <div className="bg-white rounded-2xl border border-[#EBEBEB] p-4 flex flex-col justify-between shadow-sm">
                <span className="text-[10px] font-bold text-[#ED4D1B] uppercase tracking-wider">Checked Out</span>
                <span className="text-xl font-black text-[#ED4D1B] mt-1">{stats.totalCheckedOut}</span>
              </div>
              <div className="bg-white rounded-2xl border border-[#EBEBEB] p-4 flex flex-col justify-between shadow-sm">
                <span className="text-[10px] font-bold text-[#5331EA] uppercase tracking-wider">Attendees</span>
                <span className="text-xl font-black text-[#5331EA] mt-1">{stats.totalAttendees}</span>
              </div>
            </div>

            {/* Event Cards List */}
            <div className="flex-grow space-y-6 pb-6">
              {liveEvents.map((event, idx) => (
                <div
                  key={event.id || idx}
                  className="w-full h-[119px] bg-[#F5F5F5] rounded-[15px] flex items-center overflow-hidden border border-gray-100 relative transition-transform hover:scale-[1.01]"
                >
                  {event.portraitImageUrl ? (
                    <img
                      src={event.portraitImageUrl}
                      alt={event.name}
                      className="w-[89px] h-full object-cover rounded-l-[15px] shrink-0"
                    />
                  ) : (
                    <div className="w-[89px] h-full bg-[#BDB1F3] rounded-[15px] shrink-0" />
                  )}
                  <div className="flex-grow h-full py-3 px-3.5 flex flex-col justify-between min-w-0">
                    <div>
                      <span className="inline-block bg-[#D6FAE5] text-[#009133] text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-[5px]">
                        LIVE
                      </span>
                    </div>
                    <h3 className="font-bold text-[18px] text-black leading-tight truncate">
                      {event.name}
                    </h3>
                    <div className="text-[12px] font-medium text-[#686868] leading-none">
                      {event.date} &nbsp; {event.time} onwards
                    </div>
                    <div className="w-full border-t border-[#686868]/30 my-0.5" />
                    <div className="text-[12px] font-medium text-black leading-none flex items-center gap-1">
                      <span className="font-bold">{stats.totalAttendees}</span> attendees
                    </div>
                  </div>
                </div>
              ))}
              {liveEvents.length === 0 && (
                <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm font-semibold text-gray-500">
                  No live event is currently assigned to this scanner.
                </div>
              )}
            </div>
          </div>
        </main>

        {/* Bottom Navigation Bar */}
        <footer className={`h-[79px] w-full grid ${userRole === "admin" ? "grid-cols-4" : "grid-cols-3"} shrink-0 relative z-40 bg-transparent border-t border-[#686868]/60`}>
          {/* TAB 1: Home Button (Active) */}
          <button
            onClick={() => {}}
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
                fill="#5331EA"
              />
            </svg>
            <span className="text-[12px] font-medium transition-colors text-[#5331EA]">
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
                d="M23.3333 15.1667H4.66667C4.35725 15.1667 4.0605 15.0437 3.84171 14.825C3.62292 14.6062 3.5 14.3094 3.5 14C3.5 13.6906 3.62292 13.3938 3.84171 13.175C4.0605 12.9562 4.35725 12.8333 4.66667 12.8333H23.3333C23.6428 12.8333 23.9395 12.9562 24.1583 13.175C24.3771 13.3938 24.5 13.6906 24.5 14C24.5 14.3094 24.3771 14.6062 24.1583 14.825C23.9395 15.0437 23.6428 15.1667 23.3333 15.1667ZM23.3333 10.5C23.0239 10.5 22.7272 10.3771 22.5084 10.1583C22.2896 9.9395 22.1667 9.64275 22.1667 9.33333V7C22.1667 6.69058 22.0438 6.39383 21.825 6.17504C21.6062 5.95625 21.3094 5.83333 21 5.83333H18.6667C18.3572 5.83333 18.0605 5.71042 17.8417 5.49162C17.6229 5.27283 17.5 4.97609 17.5 4.66667C17.5 4.35725 17.6229 4.0605 17.8417 3.84171C18.0605 3.62292 18.3572 3.5 18.6667 3.5H21C21.9283 3.5 22.8185 3.86875 23.4749 4.52513C24.1313 5.1815 24.5 6.07174 24.5 7V9.33333C24.5 9.64275 24.3771 9.9395 24.1583 10.1583C23.9395 10.3771 23.6428 10.5 23.3333 10.5ZM4.66667 10.5C4.35725 10.5 4.0605 10.3771 3.84171 10.1583C3.62292 9.9395 3.5 9.64275 3.5 9.33333V7C3.5 6.07174 3.86875 5.1815 4.52513 4.52513C5.1815 3.86875 6.07174 3.5 7 3.5H9.33333C9.64275 3.5 9.9395 3.62292 10.1583 3.84171C10.3771 4.0605 10.5 4.35725 10.5 4.66667C10.5 4.97609 10.3771 5.27283 10.1583 5.49162C9.9395 5.71042 9.64275 5.83333 9.33333 5.83333H7C6.69058 5.83333 6.39383 5.95625 6.17504 6.17504C5.95625 6.39383 5.83333 6.69058 5.83333 7V9.33333C5.83333 9.64275 5.71042 9.9395 5.49162 10.1583C5.27283 10.3771 4.97609 10.5 4.66667 10.5ZM9.33333 24.5H7C6.07174 24.5 5.1815 24.1313 4.52513 23.4749C3.86875 22.8185 3.5 21.9283 3.5 21V18.6667C3.5 18.3572 3.62292 18.0605 3.84171 17.8417C4.0605 17.6229 4.35725 17.5 4.66667 17.5C4.97609 17.5 5.27283 17.6229 5.49162 17.8417C5.71042 18.0605 5.83333 18.3572 5.83333 18.6667V21C5.83333 21.3094 5.95625 21.6062 6.17504 21.825C6.39383 22.0438 6.69058 22.1667 7 22.1667H9.33333C9.64275 22.1667 9.9395 22.2896 10.1583 22.5084C10.3771 22.7272 10.5 23.0239 10.5 23.3333C10.5 23.6428 10.3771 23.9395 10.1583 24.1583C9.9395 24.3771 9.64275 24.5 9.33333 24.5ZM21 24.5H18.6667C18.3572 24.5 18.0605 24.3771 17.8417 24.1583C17.6229 23.9395 17.5 23.6428 17.5 23.3333C17.5 23.0239 17.6229 22.7272 17.8417 22.5084C18.0605 22.2896 18.3572 22.1667 18.6667 22.1667H21C21.3094 22.1667 21.6062 22.0438 21.825 21.825C22.0438 21.6062 22.1667 21.3094 22.1667 21V18.6667C22.1667 18.3572 22.2896 18.0605 22.5084 17.8417C22.7272 17.6229 23.0239 17.5 23.3333 17.5C23.6428 17.5 23.9395 17.6229 24.1583 17.8417C24.3771 18.0605 24.5 18.3572 24.5 18.6667V21C24.5 21.9283 24.1313 22.8185 23.4749 23.4749C22.8185 24.1313 21.9283 24.5 21 24.5Z"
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
                className="w-[26px] h-[26px] transition-colors"
                stroke="#686868"
                strokeWidth={2}
              />
              <span className="text-[12px] font-medium transition-colors text-[#686868]">
                Verifiers
              </span>
            </button>
          )}

          {/* TAB 4: Profile Button */}
          <button
            onClick={() => navigateTab("/profile")}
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
      </div>
    </div>
  );
}
