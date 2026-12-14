"use client";

import { useParams, useRouter, notFound } from "next/navigation";
import { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import { formatPrice, formatTime12hr } from "@/lib/utils";
import { bookingApi } from "@/lib/api/booking";
import { getFriendlyErrorMessage } from "@/lib/api/errorMapper";
import { passApi, TicpinPass } from "@/lib/api/pass";
import {
  useUserSession,
  getUserSession,
  clearUserSession,
} from "@/lib/auth/user";
import {
  useOrganizerSession,
  clearOrganizerSession,
} from "@/lib/auth/organizer";
import { TicketSkeleton } from "@/components/ui/Skeleton";
import { Zap, Clock, User, ChevronLeft, Percent, Info } from "lucide-react";
import { useReservationStore } from "@/store/useReservationStore";
import AuthModal from "@/components/modals/AuthModal";
import { toast } from "@/components/ui/Toast";
import ProfileDrawer from "@/components/layout/Navbar/ProfileDrawer";
import InteractiveVenueMap from "@/components/events/InteractiveVenueMap";
import { clearEventBookingStorage, readEventCart, safeJsonParse } from "@/lib/bookingFlow";
import { useCurrentTime } from "@/hooks/use-current-time";
import { isEventBookingClosed, isEventBookingNotOpenedYet } from "@/lib/event-booking";

interface TicketCategory {
  name: string;
  price?: number;
  capacity?: number;
  available?: number;
  image_url?: string;
  has_image?: boolean;
}

interface EventData {
  id: string;
  name: string;
  date?: string;
  time?: string;
  venue_name?: string;
  city?: string;
  venue_address?: string;
  ticket_categories?: TicketCategory[];
  price_starts_from?: number;
  ticket_layout_type?: string;
  ticket_open_date?: string;
  ticket_close_date?: string;
  event_end_date?: string;
  is_sales_paused?: boolean;
  is_canceled?: boolean;
  is_layout_based?: boolean;
  layout_json?: string;
}

export default function TicketSelectionPage() {
  const router = useRouter();
  const params = useParams();
  const name = params?.name as string;

  const [event, setEvent] = useState<EventData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [initialCounts, setInitialCounts] = useState<Record<number, number>>(
    {},
  );
  const [bookedMap, setBookedMap] = useState<Record<string, number>>({});
  const [coupons, setCoupons] = useState<any[]>([]);
  const [pass, setPass] = useState<TicpinPass | null>(null);
  const [usePass, setUsePass] = useState(false);
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
  const isReservingRef = useRef(false);
  const [isCreatingReservation, setIsCreatingReservation] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [showVisualMap, setShowVisualMap] = useState(false);
  const [selectedZoneName, setSelectedZoneName] = useState<string | null>(null);
  const nowMs = useCurrentTime();
  const nowMsRef = useRef(nowMs);
  nowMsRef.current = nowMs;

  const session = useUserSession();
  const organizerSession = useOrganizerSession();
  const reservationStore = useReservationStore();

  const handleOrganizerLogout = () => {
    clearOrganizerSession();
    setShowAuthModal(true);
  };

  const handleUserLogout = () => {
    clearUserSession();
    setIsProfileDrawerOpen(false);
    router.push("/");
  };

  const hasSelectionChanged = useMemo(() => {
    const allKeys = Array.from(
      new Set([
        ...Object.keys(counts).map(Number),
        ...Object.keys(initialCounts).map(Number),
      ]),
    );
    for (const key of allKeys) {
      const currentVal = counts[key] ?? 0;
      const initialVal = initialCounts[key] ?? 0;
      if (currentVal !== initialVal) {
        return true;
      }
    }
    return false;
  }, [counts, initialCounts]);

  useEffect(() => {
    if (!event) return;
    if (event.is_layout_based) {
      setShowVisualMap(true);
    } else {
      const hasImageLayout =
        event.ticket_categories?.some((cat) => cat.has_image === true) ?? false;
      if ((event as any).ticket_layout_type === "image" || hasImageLayout) {
        setShowVisualMap(true);
      } else {
        setShowVisualMap(false);
      }
    }
  }, [event]);

  // Single shared zone matcher for price, availability, quantity, and
  // click handling so the map label, sold-out state, and navigation can
  // never disagree (e.g. "CLASS" must not resolve to "CLASS-A").
  const findCategoryForZone = (zoneName: string) => {
    const norm = (s: string) => s.toUpperCase().replace(/[-\s]/g, "");
    if (!zoneName) return undefined;
    const zNorm = norm(zoneName);
    let cat = categories.find((c) => norm(c.name) === zNorm);
    if (!cat) {
      const primaryNorm = norm(zoneName.split(" ")[0] || "");
      cat = categories.find((c) => {
        const cName = c.name.toUpperCase();
        return (
          (primaryNorm === "VIP" && cName === "VIP PASS") ||
          (primaryNorm === "PLATINUM" && cName === "PLATINUM PASS") ||
          (primaryNorm === "GOLD" && cName === "GOLD PASS") ||
          (primaryNorm === "MIP" && cName === "MIP PASS")
        );
      });
    }
    if (!cat) {
      cat = categories.find((c) => {
        const cNorm = norm(c.name);
        return zNorm.includes(cNorm) || cNorm.includes(zNorm);
      });
    }
    if (!cat) {
      const primaryNorm = norm(zoneName.split(" ")[0] || "");
      if (primaryNorm && primaryNorm !== zNorm) {
        cat = categories.find((c) => {
          const cNorm = norm(c.name);
          return primaryNorm.includes(cNorm) || cNorm.includes(primaryNorm);
        });
      }
    }
    return cat;
  };

  const isZoneSoldOut = (zoneKey: string) => {
    const cat = findCategoryForZone(zoneKey);
    if (!cat) return false;
    return getAvailable(cat) === 0;
  };

  const isZoneSelected = (zoneKey: string) => {
    return selectedZoneName === zoneKey;
  };

  const handleZoneClick = (zoneKey: string) => {
    if (isZoneSoldOut(zoneKey)) {
      toast.error("These tickets are currently sold out. Please select another tier or category.");
      return;
    }

    const matchedCat = findCategoryForZone(zoneKey);
    const foundIndex = matchedCat ? categories.indexOf(matchedCat) : -1;

    let categoryRoute = "all";
    if (foundIndex !== -1) {
      sessionStorage.setItem(
        "ticpin_auto_select_category_index",
        String(foundIndex),
      );
      categoryRoute = encodeURIComponent(
        categories[foundIndex].name.toLowerCase(),
      );
    }

    router.push(`/events/${name}/book/tickets/${categoryRoute}`);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("ticpin_booking_step");
    }
  }, []);

  useEffect(() => {
    if (loading || isNotFound || !event) return;
    const activeSession = getUserSession();
    if (!activeSession) {
      setShowAuthModal(true);
    }
    setIsAuthChecking(false);
  }, [loading, isNotFound, event]);

  useEffect(() => {
    if (isAuthChecking || isNotFound || !event) return;

    const userSession = getUserSession();

    if (organizerSession && !userSession) {
      toast.error(
        "Only user accounts can book tickets. Please login as a user.",
      );
      router.push("/login");
      return;
    }
  }, [isAuthChecking, isNotFound, event, router, organizerSession]);

  const handleAuthSuccess = () => {
    setShowAuthModal(false);
  };

  const handleAuthModalClose = () => {
    setShowAuthModal(false);
    const activeSession = getUserSession();
    if (!activeSession) {
      router.push(`/events/${name}`);
    }
  };

  // Session expired/out-of-sync mid-load (fetchWithAuth now rejects with
  // 'Your session has expired...' on 401 instead of redirecting): reopen
  // AuthModal so the user can sign in again without losing their place.
  const openAuthModalForSessionError = (err: unknown) => {
    const friendlyLower = getFriendlyErrorMessage(err, "").toLowerCase();
    const rawLower = err instanceof Error ? err.message.toLowerCase() : "";
    if (
      friendlyLower.includes("session looks out of sync") ||
      friendlyLower.includes("session has expired") ||
      rawLower.includes("session has expired") ||
      rawLower.includes("forbidden") ||
      rawLower.includes("another user")
    ) {
      setShowAuthModal(true);
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!name) return;
    setLoading(true);
    setCounts({});
    setInitialCounts({});

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    fetch(`/backend/api/events/${encodeURIComponent(name)}`, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then(async (eventData) => {
        clearTimeout(timeoutId);
        if (!eventData || eventData.error || !eventData.status || eventData.status.toLowerCase() !== "approved") {
          setIsNotFound(true);
          setLoading(false);
          return;
        }
        if (isEventBookingClosed(eventData, nowMsRef.current) || isEventBookingNotOpenedYet(eventData, nowMsRef.current)) {
          setIsNotFound(true);
          setLoading(false);
          return;
        }
        if (!eventData.is_layout_based) {
          router.replace(`/events/${name}/book/tickets/all`);
          return;
        }
        setEvent(eventData);
        // Local categories for restore mapping: DTO ticket_categories is empty
        // for layout events, so derive from the layout sections instead.
        const localCats: any[] = (() => {
          if (eventData.is_layout_based && eventData.layout_json) {
            try {
              const layout = safeJsonParse<any>(eventData.layout_json);
              if (layout && Array.isArray(layout.elements)) {
                const secs = layout.elements.filter((el: any) => el.type === "section" && el.sectionType === "class");
                if (secs.length > 0) {
                  return secs.map((el: any) => ({
                    name: el.name || "Unnamed Section",
                    price: el.price !== undefined ? Number(el.price) : 0,
                    capacity: el.capacity !== undefined ? Number(el.capacity) : 0,
                    available: el.available !== undefined ? Number(el.available) : undefined,
                    image_url: el.image_url || "",
                    has_image: !!el.image_url,
                  }));
                }
              }
            } catch { /* fall through to DTO categories */ }
          }
          return eventData.ticket_categories || [];
        })();
        const availabilityPromise = bookingApi.getEventAvailability(eventData.id);

        // If user came back from review intentionally, start fresh selection.
        const forceNewSelection =
          sessionStorage.getItem("ticpin_force_new_selection") === "1";
        if (forceNewSelection) {
          sessionStorage.removeItem("ticpin_force_new_selection");
          reservationStore.clearReservation();
          clearEventBookingStorage();
          const availability = await availabilityPromise;
          setBookedMap(availability.booked ?? {});
          setLoading(false);
          return;
        }

        // 1. Check Zustand store or sessionStorage cart first
        const hasStoreRes =
          reservationStore.hasActiveReservation() &&
          reservationStore.eventId === eventData.id;
        const rawCart = sessionStorage.getItem("ticpin_cart");
        const parsedCart = readEventCart(eventData.id);

        if (rawCart && !parsedCart) {
          clearEventBookingStorage();
          reservationStore.clearReservation();
        }

        if (parsedCart) {
          let canRestoreCart = hasStoreRes;

          if (!canRestoreCart && session?.id) {
            try {
              const activeRes = await bookingApi.checkActiveReservation(
                eventData.id,
                session.id,
              );
              if (activeRes.active) {
                reservationStore.setReservation(
                  activeRes.reservation_id,
                  activeRes.event_id,
                  parsedCart.tickets,
                  activeRes.expires_at,
                );
                canRestoreCart = true;
              }
            } catch (e) {
              console.error("Error restoring cart reservation:", e);
              openAuthModalForSessionError(e);
            }
          }

          if (canRestoreCart && parsedCart.tickets) {
            const initialCountsMap: Record<number, number> = {};
            parsedCart.tickets.forEach((ticket: any) => {
              const index = localCats.findIndex(
                (c: any) =>
                  c.name.trim().toLowerCase() ===
                  ticket.name.trim().toLowerCase(),
              );
              if (index !== undefined && index !== -1) {
                initialCountsMap[index] = ticket.quantity;
              }
            });
            setCounts(initialCountsMap);
            setInitialCounts(initialCountsMap);

            // Auto-select the first zone with non-zero tickets to display in visual map panel
            const firstActiveIndex = Object.keys(initialCountsMap).find(
              (idx) => initialCountsMap[Number(idx)] > 0,
            );
            if (firstActiveIndex !== undefined) {
              const cat =
                localCats[Number(firstActiveIndex)];
              if (cat) {
                setSelectedZoneName(cat.name);
              }
            }
            const availability = await availabilityPromise;
            setBookedMap(availability.booked ?? {});
            setLoading(false);
            return;
          }

          clearEventBookingStorage();
          reservationStore.clearReservation();
        }

        // 2. Check backend for active reservation if logged in
        if (session?.id) {
          try {
            const activeRes = await bookingApi.checkActiveReservation(
              eventData.id,
              session.id,
            );
            if (activeRes.active) {
              const mappedTickets = activeRes.tickets.map((t: any) => ({
                name: t.category,
                price:
                  localCats.find(
                    (c: any) =>
                      c.name.trim().toLowerCase() ===
                      t.category.trim().toLowerCase(),
                  )?.price ??
                  eventData.price_starts_from ??
                  0,
                quantity: t.quantity,
              }));

              reservationStore.setReservation(
                activeRes.reservation_id,
                activeRes.event_id,
                mappedTickets,
                activeRes.expires_at,
              );

              const initialCountsMap: Record<number, number> = {};
              mappedTickets.forEach((ticket: any) => {
                const index = localCats.findIndex(
                  (c: any) =>
                    c.name.trim().toLowerCase() ===
                    ticket.name.trim().toLowerCase(),
                );
                if (index !== undefined && index !== -1) {
                  initialCountsMap[index] = ticket.quantity;
                }
              });
              setCounts(initialCountsMap);
              setInitialCounts(initialCountsMap);

              // Auto-select the first zone with non-zero tickets to display in visual map panel
              const firstActiveIndex = Object.keys(initialCountsMap).find(
                (idx) => initialCountsMap[Number(idx)] > 0,
              );
              if (firstActiveIndex !== undefined) {
                const cat =
                  localCats[Number(firstActiveIndex)];
                if (cat) {
                  setSelectedZoneName(cat.name);
                }
	              }
	            const availability = await availabilityPromise;
	            setBookedMap(availability.booked ?? {});
	            setLoading(false);
	            return;
	          }
	          } catch (e) {
	            console.error("Error checking active reservation:", e);
	            openAuthModalForSessionError(e);
	          }
	        }

        // 3. No active reservation, load availability
        clearEventBookingStorage();
        reservationStore.clearReservation();
        const availability = await availabilityPromise;
        setBookedMap(availability.booked ?? {});
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        openAuthModalForSessionError(err);
        setLoading(false);
      });
  }, [name, router, session?.id]);

  useEffect(() => {
    if (session?.id) {
      passApi
        .getActivePass(session.id)
        .then(setPass)
        .catch(() => setPass(null));
    }
  }, [session?.id]);

  useEffect(() => {
    fetch(`/backend/api/coupons/event`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setCoupons(Array.isArray(data) ? data : []))
      .catch(() => setCoupons([]));
  }, []);

  const categories: TicketCategory[] = useMemo(() => {
    if (!event) return [];
    if (event.is_layout_based && event.layout_json) {
      const layout = safeJsonParse<any>(event.layout_json);
      if (layout && Array.isArray(layout.elements)) {
          const classSections = layout.elements.filter(
            (el: any) => el.type === "section" && el.sectionType === "class",
          );
          if (classSections.length > 0) {
            return classSections.map((el: any) => ({
              name: el.name || "Unnamed Section",
              price: el.price !== undefined ? Number(el.price) : 0,
              capacity: el.capacity !== undefined ? Number(el.capacity) : 0,
              available: el.available !== undefined ? Number(el.available) : undefined,
              image_url: el.image_url || "",
              has_image: !!el.image_url,
            }));
          }
      }
    }
    return event.ticket_categories || [];
  }, [event]);

  const layoutPrices = useMemo(() => {
    if (!event?.layout_json) return {};
    try {
        const layout = safeJsonParse<any>(event.layout_json);
        const map: Record<string, number> = {};
        if (layout && Array.isArray(layout.elements)) {
        layout.elements.forEach((el: any) => {
          if (el.name && el.price !== undefined) {
            map[el.name.toUpperCase()] = el.price;
          }
        });
      }
      return map;
    } catch (e) {
      console.error("Failed to parse layoutPrices:", e);
      return {};
    }
  }, [event?.layout_json]);

  const getAvailable = (cat: TicketCategory) => {
    // Unlimited sentinel from the backend wins over any finite capacity.
    if (cat.available !== undefined && cat.available !== null && cat.available >= 999999) return Infinity;
    const booked = bookedMap[cat.name] ?? 0;
    // Add back seats from the user's own restored reservation: bookedMap
    // includes their active lock, which must not mark the zone SOLD OUT
    // when they return from review to edit their selection.
    const ownIdx = categories.findIndex((c) => c.name === cat.name);
    const ownQty = ownIdx >= 0 ? (initialCounts[ownIdx] ?? 0) : 0;
    if (cat.capacity && cat.capacity > 0) {
      return Math.max(0, cat.capacity - booked + ownQty);
    }
    // Layout sections: backend already sends remaining availability in `available` — do not subtract booked again.
    if (cat.available !== undefined) return Math.max(0, cat.available + ownQty);
    // capacity <= 0 with no availability info = unlimited (backend semantics)
    return Infinity;
  };

  const getZoneAvailable = (zoneName: string, el?: any) => {
    const cat = zoneName ? findCategoryForZone(zoneName) : undefined;
    if (cat) return getAvailable(cat);
    if (el && el.available !== undefined) return Number(el.available);
    return Infinity;
  };

  const add = (i: number) => {
    const cat = categories[i];
    const avail = getAvailable(cat);
    const current = counts[i] ?? 0;
    if (current >= avail) return;
    setCounts((c) => ({ ...c, [i]: current + 1 }));
  };

  const remove = (i: number) => {
    const current = counts[i] ?? 0;
    if (current === 0) return;
    setCounts((c) => ({ ...c, [i]: current - 1 }));
  };

  const totalTickets = useMemo(
    () => Object.values(counts).reduce((s, v) => s + v, 0),
    [counts],
  );
  const totalPrice = useMemo(
    () =>
      categories.reduce(
        (s, cat, i) => s + (counts[i] ?? 0) * (cat.price ?? 0),
        0,
      ),
    [categories, counts],
  );

  const formattedDateVenue = useMemo(() => {
    const venueFirstSegment = event?.venue_address
      ? event.venue_address.split(",")[0].trim()
      : "";
    const venuePart = venueFirstSegment || event?.venue_name;
    const locationPart =
      venuePart && event?.city
        ? `${venuePart} | ${event.city}`
        : venuePart || event?.city || null;

    return [
      event?.date
        ? new Date(event.date).toLocaleDateString("en-IN", {
          timeZone: (event as any)?.timezone || "Asia/Kolkata",
          weekday: "short",
          day: "numeric",
          month: "short",
        })
        : null,
      event?.time ? formatTime12hr(event.time) : null,
      locationPart,
    ]
      .filter(Boolean)
      .join(" | ");
  }, [event]);

  if (isNotFound) {
    notFound();
  }

  if (loading || isAuthChecking || (!session?.id && !getUserSession()))
    return (
      <div
        className="min-h-screen flex flex-col"
        style={{
          background: "linear-gradient(180deg, #ECE8FD 0%, #FFFFFF 100%)",
        }}
      >
        <div className="max-w-[1400px] mx-auto w-full px-6 md:px-12 py-20 space-y-6">
          <TicketSkeleton />
          <TicketSkeleton />
          <TicketSkeleton />
        </div>
        <AuthModal isOpen={showAuthModal} onClose={handleAuthModalClose} onSuccess={handleAuthSuccess} />
      </div>
    );

  const getZonePrice = (zoneName: string) => {
    // 1. Shared exact-first matcher (so "CLASS" shows its own price, not CLASS-A's)
    const cat = findCategoryForZone(zoneName);
    if (cat) return `₹${cat.price}`;

    // 2. Fallback to layout prices if not found in categories
    const norm = (s: string) => s.toUpperCase().replace(/[-\s]/g, "");
    const zNameNorm = norm(zoneName);

    // Try exact or normalized match
    const exactMatchKey = Object.keys(layoutPrices).find(
      (k) => norm(k) === zNameNorm,
    );
    if (exactMatchKey) {
      return `₹${layoutPrices[exactMatchKey]}`;
    }

    // Try partial match (e.g. "VIP FANPIT" matching "VIP-FANPIT-LEFT" or vice versa)
    const partialMatchKey = Object.keys(layoutPrices).find((k) => {
      const kNorm = norm(k);
      return kNorm.includes(zNameNorm) || zNameNorm.includes(kNorm);
    });
    if (partialMatchKey) {
      return `₹${layoutPrices[partialMatchKey]}`;
    }

    return "";
  };

  const getZoneQuantity = (zoneKey: string) => {
    // Return quantity ONLY if this specific subzone/button is selected in the UI
    if (selectedZoneName !== zoneKey) return 0;

    const cat = findCategoryForZone(zoneKey);
    if (!cat) return 0;
    const foundIndex = categories.indexOf(cat);
    return foundIndex !== -1 ? (counts[foundIndex] ?? 0) : 0;
  };

  const handleCategorySelectMobile = (index: number) => {
    sessionStorage.setItem("ticpin_auto_select_category_index", String(index));
    const catName = categories[index]?.name || "all";
    router.push(
      `/events/${name}/book/tickets/${encodeURIComponent(catName.toLowerCase())}`,
    );
  };

  return (
    <div className="min-h-screen bg-white font-[family-name:var(--font-anek-latin)]">
      <AuthModal isOpen={showAuthModal} onClose={handleAuthModalClose} onSuccess={handleAuthSuccess} />
      <ProfileDrawer
        isOpen={isProfileDrawerOpen}
        onClose={() => setIsProfileDrawerOpen(false)}
        userSession={session}
        session={organizerSession}
        onUserLogout={handleUserLogout}
        onOrganizerLogout={handleOrganizerLogout}
        router={router}
        forceRole="user"
      />

      {/* ====== DESKTOP VIEW ====== */}
      <div className="hidden md:flex h-screen overflow-hidden flex-col bg-white">
        {/* Header */}
        <header className="w-full h-[80px] bg-white flex items-center justify-between px-10 border-b border-[#FFFFFF] shadow-sm relative z-10">
          <div
            className="flex-shrink-0 cursor-pointer"
            onClick={() => router.push("/")}
          >
            <img
              src="/ticpin-logo-black.png"
              alt="TICPIN"
              className="h-[25px] w-auto"
            />
          </div>

          <div className="flex flex-col items-center justify-center absolute left-1/2 -translate-x-1/2">
            <h1
              className="text-[18px] font-semibold text-black leading-tight line-clamp-1"
              style={{ fontFamily: "var(--font-anek-latin)" }}
            >
              {event?.name ?? "—"}
            </h1>
            <p
              className="text-[13px] font-medium text-[#686868] leading-tight"
              style={{ fontFamily: "var(--font-anek-latin)" }}
            >
              {formattedDateVenue}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              className="w-[44px] h-[44px] bg-[#F3F4F6] hover:bg-[#E5E7EB] rounded-full flex items-center justify-center cursor-pointer transition-all duration-200 border border-[#E5E7EB] hover:scale-[1.05] active:scale-[0.98]"
              onClick={() => {
                if (!session?.id) {
                  setShowAuthModal(true);
                } else {
                  setIsProfileDrawerOpen(true);
                }
              }}
            >
              <User className="text-[#4B5563]" size={20} />
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main
          className="w-full max-w-[1000px] mx-auto px-12 pt-3 pb-[120px] flex-grow flex flex-col items-center justify-start overflow-y-auto"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
        >
          {event?.is_layout_based ? (
            event.layout_json ? (
              <div className="w-full max-w-[750px] mx-auto bg-white flex flex-col gap-[10px] p-4 select-none shrink-0">
                <InteractiveVenueMap
                  layoutJson={event.layout_json}
                  selectedSectionName={selectedZoneName}
                  onSelectSection={(name) => handleZoneClick(name)}
                  getZonePrice={(name) => getZonePrice(name)}
                  getZoneQuantity={(name) => getZoneQuantity(name)}
                  getZoneAvailable={(name, el) => getZoneAvailable(name, el)}
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <p className="text-[14px] text-[#686868] font-medium">
                  Interactive map not available for this event.
                </p>
              </div>
            )
          ) : (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-10 h-10 border-4 border-black border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-zinc-500 mt-4">
                Redirecting to tickets page...
              </p>
            </div>
          )}
        </main>
      </div>
      {/* ====== MOBILE VIEW (flex md:hidden) ====== */}
      <div
        className="flex md:hidden min-h-screen bg-white flex-col pb-4"
        style={{ fontFamily: "'Anek Latin', sans-serif" }}
      >
        {/* Header Section */}
        <div className="w-full h-[68px] bg-white border-b border-[#AEAEAE] flex items-center justify-between px-[16px] relative shrink-0">
          <div className="flex items-center gap-1 z-10">
            <button
              onClick={() => router.back()}
              className="text-black p-1 hover:bg-[#F3F4F6] rounded-full"
            >
              <ChevronLeft size={20} />
            </button>
          </div>

          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-[60px]">
            <h1
              className="text-[14px] font-semibold text-black uppercase leading-tight text-center truncate w-full pointer-events-auto"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
            >
              {event?.name || "—"}
            </h1>
            <p
              className="text-[10px] font-medium text-[#686868] mt-[1px] uppercase leading-none text-center truncate w-full pointer-events-auto"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
            >
              {formattedDateVenue}
            </p>
          </div>

          <div className="w-[28px] h-[28px] shrink-0 z-10" />
        </div>

        {/* Title */}
        <div className="px-[18px] mt-4 mb-2">
          <h2
            className="text-[16px] font-semibold text-black uppercase"
            style={{ fontFamily: "'Anek Tamil Condensed', sans-serif" }}
          >
            Select a section
          </h2>
        </div>

        {/* Layout Content */}
        <div className="flex-grow overflow-y-auto px-[16px] pb-6">
          {event?.is_layout_based ? (
            event.layout_json ? (
              <div className="w-full max-w-[600px] mx-auto bg-white flex flex-col gap-[8px] p-2 select-none">
                <InteractiveVenueMap
                  layoutJson={event.layout_json}
                  selectedSectionName={selectedZoneName}
                  onSelectSection={(name) => handleZoneClick(name)}
                  getZonePrice={(name) => getZonePrice(name)}
                  getZoneQuantity={(name) => getZoneQuantity(name)}
                  getZoneAvailable={(name, el) => getZoneAvailable(name, el)}
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <p className="text-[14px] text-[#686868] font-medium">
                  Interactive map not available for this event.
                </p>
              </div>
            )
          ) : (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-8 h-8 border-4 border-black border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-zinc-500 mt-4">Redirecting...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
