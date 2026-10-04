"use client";

import { FormEvent, useEffect, useState, useMemo } from "react";
import Image from "next/image";

type EventItem = { id: string; name: string; slug: string };
type ShortLink = {
  id: string;
  event_name: string;
  short_code: string;
  short_url?: string;
  destination_url: string;
  click_count: number;
};

const ITEMS_PER_PAGE = 6;

const apiBase = (
  process.env.NEXT_PUBLIC_BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.BACKEND_URL ||
  "https://consolebackendserver.ticpin.in"
).replace(/\/$/, "");

const shortBase = (
  process.env.NEXT_PUBLIC_SHORT_LINK_BASE_URL || "https://link.ticpin.in"
).replace(/\/$/, "");

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data as T;
}

export default function AdminPage() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [eventID, setEventID] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const loadDashboard = async () => {
    const [eventResponse, linkResponse] = await Promise.all([
      api<{ data: EventItem[] }>("/api/admin/newadmin/short-links/events"),
      api<{ data: ShortLink[] }>("/api/admin/newadmin/short-links"),
    ]);
    setEvents(eventResponse.data || []);
    setLinks(linkResponse.data || []);
    setAuthenticated(true);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDashboard().catch(() => setAuthenticated(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const sendOTP = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/admin/newadmin/auth/send-otp", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setOtpSent(true);
      setMessage("OTP sent to your admin email.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP");
    } finally {
      setBusy(false);
    }
  };

  const verifyOTP = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("/api/admin/newadmin/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({ email, otp }),
      });
      await loadDashboard();
      setMessage("Logged in successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid OTP");
    } finally {
      setBusy(false);
    }
  };

  const createLink = async (event: FormEvent) => {
    event.preventDefault();
    if (!eventID) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api<{ data: ShortLink }>(
        "/api/admin/newadmin/short-links",
        {
          method: "POST",
          body: JSON.stringify({ event_id: eventID }),
        }
      );
      setLinks((current) => [result.data, ...current]);
      setMessage(`Created short link: ${result.data.short_url || `${shortBase}/TCPN/${result.data.short_code}`}`);
      setEventID("");
      setCurrentPage(1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create short link"
      );
    } finally {
      setBusy(false);
    }
  };

  const copyToClipboard = async (url: string, id: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  // Filter and pagination logic
  const filteredLinks = useMemo(() => {
    if (!searchQuery.trim()) return links;
    const query = searchQuery.toLowerCase();
    return links.filter(
      (l) =>
        l.event_name.toLowerCase().includes(query) ||
        l.short_code.toLowerCase().includes(query) ||
        l.destination_url.toLowerCase().includes(query)
    );
  }, [links, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLinks.length / ITEMS_PER_PAGE));

  const paginatedLinks = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredLinks.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredLinks, currentPage]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  if (!authenticated) {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center px-4 py-16">
        <div className="w-full max-w-[420px] space-y-6">
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center gap-3 mb-3">
              <Image
                src="/ticpin-logo-black.png"
                alt="Ticpin Logo"
                width={150}
                height={30}
                className="h-8 w-auto object-contain"
                priority
              />
              <span className="text-[11px] font-bold uppercase tracking-wider bg-[#FAF8FF] text-[#866BFF] border border-[#DCD0F7] px-2 py-0.5 rounded-full">
                Links
              </span>
            </div>
            <h1 className="text-2xl font-bold text-black">Admin Login</h1>
            <p className="text-sm font-medium text-[#686868]">
              Use your approved Ticpin admin email.
            </p>
          </div>

          <form
            onSubmit={otpSent ? verifyOTP : sendOTP}
            className="space-y-4 pt-4"
          >
            <div>
              <label className="block text-[15px] font-medium text-black mb-1.5">
                Admin Email
              </label>
              <input
                required
                type="email"
                value={email}
                disabled={otpSent}
                placeholder="admin@ticpin.in"
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-[52px] px-4 rounded-[10px] border border-[#AEAEAE] text-black text-base placeholder-[#AEAEAE] focus:outline-none focus:border-[#866BFF] transition-colors disabled:bg-[#FAF6F6] disabled:text-[#686868]"
              />
            </div>

            {otpSent && (
              <div>
                <label className="block text-[15px] font-medium text-black mb-1.5">
                  Enter OTP
                </label>
                <input
                  required
                  inputMode="numeric"
                  value={otp}
                  placeholder="6-digit code"
                  onChange={(e) => setOtp(e.target.value)}
                  className="w-full h-[52px] px-4 rounded-[10px] border border-[#AEAEAE] text-black text-base placeholder-[#AEAEAE] focus:outline-none focus:border-[#866BFF] transition-colors tracking-widest text-center font-bold"
                />
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-[10px] bg-[#FDF2F2] border border-[#F8B4B4] text-[#D32F2F] text-sm font-medium">
                {error}
              </div>
            )}

            {message && (
              <div className="p-3.5 rounded-[10px] bg-[#E8F8EE] border border-[#B7E5C6] text-[#1B873F] text-sm font-medium">
                {message}
              </div>
            )}

            <button
              disabled={busy}
              type="submit"
              className="w-full h-[52px] rounded-[10px] bg-[#866BFF] hover:bg-[#7455f7] active:bg-[#6242ea] font-bold text-white text-base transition-colors disabled:opacity-50 flex items-center justify-center cursor-pointer shadow-sm"
            >
              {busy ? "Please wait…" : otpSent ? "Verify OTP" : "Send OTP"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-white flex flex-col">
      {/* Top Header */}
      <header className="border-b border-[#E5E5EA] bg-white sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 md:px-8 h-18 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Image
              src="/ticpin-logo-black.png"
              alt="Ticpin Logo"
              width={140}
              height={26}
              className="h-6 md:h-7 w-auto object-contain"
              priority
            />
            <span className="text-[11px] font-bold uppercase tracking-wider bg-[#FAF8FF] text-[#866BFF] border border-[#DCD0F7] px-2 py-0.5 rounded-full">
              Links
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-[#686868]">
              Admin Portal
            </span>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="max-w-5xl w-full mx-auto px-4 md:px-8 py-10 space-y-10 flex-1">
        {/* Create Link Section */}
        <section className="space-y-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-black">
              Event Short Links
            </h1>
            <p className="text-base font-medium text-[#686868] mt-1">
              Generate and track short URL links for approved Ticpin events.
            </p>
          </div>

          <form onSubmit={createLink} className="space-y-4 pt-2">
            <div>
              <label className="block text-[15px] font-semibold text-black mb-2">
                Select Approved Event
              </label>
              <select
                required
                value={eventID}
                onChange={(e) => setEventID(e.target.value)}
                className="w-full h-[54px] px-4 rounded-[10px] border border-[#AEAEAE] text-black text-base bg-white focus:outline-none focus:border-[#866BFF] transition-colors cursor-pointer"
              >
                <option value="">Choose an event</option>
                {events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.name}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="p-3.5 rounded-[10px] bg-[#FDF2F2] border border-[#F8B4B4] text-[#D32F2F] text-sm font-medium">
                {error}
              </div>
            )}

            {message && (
              <div className="p-3.5 rounded-[10px] bg-[#E8F8EE] border border-[#B7E5C6] text-[#1B873F] text-sm font-medium break-all">
                {message}
              </div>
            )}

            <button
              disabled={busy || !eventID}
              type="submit"
              className="h-[50px] px-6 rounded-[10px] bg-[#866BFF] hover:bg-[#7455f7] active:bg-[#6242ea] font-bold text-white text-base transition-colors disabled:opacity-50 cursor-pointer shadow-sm flex items-center justify-center gap-2"
            >
              {busy ? "Creating…" : "Create Short Link"}
            </button>
          </form>
        </section>

        <div className="w-full h-[1px] bg-[#E5E5EA]" />

        {/* Saved Links Section */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl md:text-2xl font-semibold text-black">
                Saved Links
              </h2>
              <p className="text-sm font-medium text-[#686868] mt-0.5">
                {filteredLinks.length} {filteredLinks.length === 1 ? "link" : "links"} total
              </p>
            </div>

            {links.length > 3 && (
              <div className="w-full sm:w-64">
                <input
                  type="text"
                  placeholder="Search links..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full h-[40px] px-3.5 rounded-[8px] border border-[#AEAEAE] text-sm text-black placeholder-[#AEAEAE] focus:outline-none focus:border-[#866BFF] transition-colors"
                />
              </div>
            )}
          </div>

          <div className="divide-y divide-[#E5E5EA]">
            {filteredLinks.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-base font-medium text-[#8E8E93]">
                  {searchQuery ? "No short links match your search." : "No short links created yet."}
                </p>
              </div>
            ) : (
              paginatedLinks.map((link) => {
                const fullShortUrl = link.short_url || `${shortBase}/TCPN/${link.short_code}`;
                const isCopied = copiedId === link.id;

                return (
                  <div
                    key={link.id}
                    className="py-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-lg font-bold text-black">
                          {link.event_name}
                        </h3>
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#FAF6F6] text-[#686868] border border-[#E5E5EA]">
                          {link.click_count} {link.click_count === 1 ? "click" : "clicks"}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={fullShortUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#866BFF] font-semibold text-base hover:underline break-all"
                        >
                          {fullShortUrl}
                        </a>
                      </div>

                      <p className="text-xs text-[#8E8E93] truncate max-w-2xl">
                        Target: {link.destination_url}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 self-start md:self-center shrink-0">
                      <button
                        onClick={() => copyToClipboard(fullShortUrl, link.id)}
                        className={`px-4 py-2 text-sm font-bold rounded-[8px] border transition-colors cursor-pointer ${
                          isCopied
                            ? "bg-[#E8F8EE] border-[#B7E5C6] text-[#1B873F]"
                            : "bg-white border-[#AEAEAE] text-black hover:border-[#866BFF] hover:text-[#866BFF]"
                        }`}
                      >
                        {isCopied ? "Copied!" : "Copy Link"}
                      </button>

                      <a
                        href={fullShortUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2 text-sm font-bold rounded-[8px] bg-[#FAF8FF] border border-[#DCD0F7] text-[#866BFF] hover:bg-[#866BFF] hover:text-white transition-colors"
                      >
                        Visit
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="pt-6 border-t border-[#E5E5EA] flex flex-col sm:flex-row items-center justify-between gap-4">
              <span className="text-sm font-medium text-[#686868]">
                Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} to{" "}
                {Math.min(currentPage * ITEMS_PER_PAGE, filteredLinks.length)} of{" "}
                {filteredLinks.length} links
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-2 text-sm font-semibold rounded-[8px] border border-[#AEAEAE] text-black bg-white hover:bg-[#FAF6F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  Previous
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                  const isActive = page === currentPage;
                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`w-9 h-9 text-sm font-bold rounded-[8px] transition-colors cursor-pointer flex items-center justify-center ${
                        isActive
                          ? "bg-[#866BFF] text-white shadow-sm"
                          : "border border-[#AEAEAE] text-black bg-white hover:bg-[#FAF6F6]"
                      }`}
                    >
                      {page}
                    </button>
                  );
                })}

                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3.5 py-2 text-sm font-semibold rounded-[8px] border border-[#AEAEAE] text-black bg-white hover:bg-[#FAF6F6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
