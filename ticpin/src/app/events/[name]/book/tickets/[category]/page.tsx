"use client";

import { isServerOffline } from "@/lib/server-status";
import { useParams, useRouter, notFound } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import { bookingApi } from "@/lib/api/booking";
import { getFriendlyErrorMessage } from "@/lib/api/errorMapper";
import { passApi, TicpinPass } from "@/lib/api/pass";
import { useUserSession, clearUserSession, getUserSession } from "@/lib/auth/user";
import {
  useOrganizerSession,
  clearOrganizerSession,
} from "@/lib/auth/organizer";
import dynamic from "next/dynamic";
const ProfileDrawer = dynamic(
  () => import("@/components/layout/Navbar/ProfileDrawer"),
  { ssr: false },
);
import { TicketSkeleton } from "@/components/ui/Skeleton";
import {
  Zap,
  User,
  ChevronLeft,
  ChevronRight,
  Percent,
  Info,
  Loader2,
} from "lucide-react";
import AuthModal from "@/components/modals/AuthModal";
import { useReservationStore } from "@/store/useReservationStore";
import { useRef } from "react";
import { toast } from "@/components/ui/Toast";
import { formatPrice, formatTime12hr } from "@/lib/utils";
import {
  clearEventBookingStorage,
  readEventCart,
  readScopedTempCounts,
  safeJsonParse,
  writeScopedTempCounts,
} from "@/lib/bookingFlow";
import { useCurrentTime } from "@/hooks/use-current-time";
import { isEventBookingClosed, isEventBookingNotOpenedYet } from "@/lib/event-booking";
import { trackMetaEvent } from "@/lib/metaPixel";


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
  status?: string;
  landscape_image_url?: string;
  portrait_image_url?: string;
}

export default function TicketSelectionPage() {
  const router = useRouter();
  const params = useParams();
  const name = params?.name as string;
  const isAllRoute = useMemo(() => {
    const cat = params?.category;
    return !cat || (typeof cat === "string" ? cat : cat[0]).toLowerCase() === "all";
  }, [params]);

  const [event, setEvent] = useState<EventData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [bookedMap, setBookedMap] = useState<Record<string, number>>({});
  const [coupons, setCoupons] = useState<any[]>([]);
  const [pass, setPass] = useState<TicpinPass | null>(null);
  const [usePass, setUsePass] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isCreatingReservation, setIsCreatingReservation] = useState(false);
  const [selectedCategoryIndex, setSelectedCategoryIndex] = useState<
    number | null
  >(null);
  const nowMs = useCurrentTime();
  const nowMsRef = useRef(nowMs);
  nowMsRef.current = nowMs;
  const isReservingRef = useRef(false);
  const session = useUserSession();
  const reservationStore = useReservationStore();
  const organizerSession = useOrganizerSession();
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [rawInputValues, setRawInputValues] = useState<Record<number, string>>({});
  const [editingIndex, setEditingIndex] = useState<number | null>(null);


  // Enforce logged-in session: redirect to login if not authenticated
  useEffect(() => {
    const activeSession = getUserSession();
    if (!activeSession?.id) {
      toast.error("Please login to book tickets");
      router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    }
  }, [name, router]);
  const initialCountsRef = useRef<Record<number, number>>({});
  const hasChanges = useMemo(() => {
    const keys = new Set([...Object.keys(counts), ...Object.keys(initialCountsRef.current)]);
    for (const key of keys) {
      const idx = Number(key);
      const currentVal = counts[idx] ?? 0;
      const initialVal = initialCountsRef.current[idx] ?? 0;
      if (currentVal !== initialVal) return true;
    }
    return false;
  }, [counts]);

  const handleOrganizerLogout = () => {
    clearOrganizerSession();
    setShowAuthModal(true);
  };

  const handleUserLogout = () => {
    clearUserSession();
    setIsProfileDrawerOpen(false);
    router.push("/");
  };

  // Handle edit mode when user returns from review page
  useEffect(() => {
    if (typeof window !== "undefined") {
      const prevStep = sessionStorage.getItem("ticpin_booking_step");
      sessionStorage.removeItem("ticpin_booking_step");
      if (prevStep === "success") {
        // Previous booking in this tab already completed. Its persisted
        // reservation may link to an attended (checked-in) booking — reusing
        // it makes the backend fail with a "checked_in" error that surfaces
        // as the misleading "Attended tickets cannot be cancelled" toast.
        // Always start a fresh booking with a fresh reservation.
        reservationStore.clearReservation();
      }
    }
    if (!event) return;
    const isEditingFlag = sessionStorage.getItem("ticpin_edit_selection") === "1";
    const hasCart = !!sessionStorage.getItem("ticpin_cart");
    const hasActiveRes = reservationStore.hasActiveReservation() && reservationStore.eventId === event?.id;

    if (isEditingFlag || (hasCart && hasActiveRes)) {
      setIsEditing(true);
    } else {
      setIsEditing(false);
      if (hasCart && !hasActiveRes) {
        sessionStorage.removeItem("ticpin_cart");
        sessionStorage.removeItem("ticpin_restore_counts");
        sessionStorage.removeItem("ticpin_temp_counts");
        sessionStorage.removeItem("ticpin_edit_selection");
      }
    }

    if (isEditingFlag) {
      // User is editing existing selection - clear the flag
      sessionStorage.removeItem("ticpin_edit_selection");

      // Restore existing cart into counts
      const cartData = sessionStorage.getItem("ticpin_cart");
      if (cartData) {
        const cart = event?.id ? readEventCart(event.id) : null;
        if (cart) {
            // We'll update counts when event loads
            // Store temporarily to apply after event fetch
            sessionStorage.setItem(
              "ticpin_restore_counts",
              JSON.stringify(cart.tickets),
            );
        }
      }

      // Don't perform any auto-redirect - user intentionally came back to edit
      return;
    }
  }, [event, reservationStore]);



  useEffect(() => {
    if (!name) return;
    if (isNotFound) {
        notFound();
        return;
    }
    setLoading(true);
    setCounts({});
    setSelectedCategoryIndex(null);
    setUsePass(false);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    let fetchFailed = false;

    fetch(`/backend/api/events/${encodeURIComponent(name)}`, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => { fetchFailed = true; return null; })
      .then(async (eventData) => {
        clearTimeout(timeoutId);
        if (fetchFailed) {
          setLoadError(true);
          setLoading(false);
          return;
        }
        if (!eventData || eventData.error || !eventData.status || eventData.status.toLowerCase() !== "approved") {
          setIsNotFound(true);
          setLoading(false);
          return;
        }

        // Check if event booking is closed or not opened yet
        const isClosed = isEventBookingClosed(eventData, nowMsRef.current, true);
        const notOpenedYet = isEventBookingNotOpenedYet(eventData, nowMsRef.current);

        if (isClosed || notOpenedYet) {
          setIsNotFound(true);
          setLoading(false);
          return;
        }

        setEvent(eventData);
        const availabilityPromise = bookingApi.getEventAvailability(eventData.id);

        // Reconstruct categories from layout_json if layout-based
        let activeCategories = eventData.ticket_categories || [];
        if (eventData.is_layout_based && eventData.layout_json) {
          const layout = safeJsonParse<any>(eventData.layout_json);
          if (layout && Array.isArray(layout.elements)) {
              const classSections = layout.elements.filter(
                (el: any) => el.type === "section" && el.sectionType === "class"
              );
              if (classSections.length > 0) {
                activeCategories = classSections.map((el: any) => ({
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

        // Restore counts if user is editing (returning from review)
        let restoreCounts = sessionStorage.getItem("ticpin_restore_counts");
        const hasActiveRes = reservationStore.hasActiveReservation() && reservationStore.eventId === eventData.id;
        const isEditingFlag = (sessionStorage.getItem("ticpin_edit_selection") === "1") && hasActiveRes;
        const currentCart = readEventCart(eventData.id);
        const rawCart = sessionStorage.getItem("ticpin_cart");

        if (rawCart && !currentCart) {
          clearEventBookingStorage();
          reservationStore.clearReservation();
        }

        let canRestore = hasActiveRes || isEditingFlag;
        let sessionIssue = false;
        if (!canRestore && currentCart && session?.id) {
          try {
            const activeRes = await bookingApi.checkActiveReservation(eventData.id, session.id);
            if (activeRes.active) {
              reservationStore.setReservation(
                activeRes.reservation_id,
                activeRes.event_id,
                currentCart.tickets,
                activeRes.expires_at,
              );
              canRestore = true;
            }
          } catch (e) {
            console.error("Failed to verify current event reservation:", e);
            const friendlyMsg = getFriendlyErrorMessage(e, "");
            const rawMsg = e instanceof Error ? e.message.toLowerCase() : "";
            if (
              friendlyMsg.toLowerCase().includes("session has expired") ||
              friendlyMsg.toLowerCase().includes("session looks out of sync") ||
              rawMsg.includes("session has expired") ||
              rawMsg.includes("forbidden")
            ) {
              // Session expired mid-checkout: preserve cart/reservation and
              // reopen AuthModal instead of clearing booking state below.
              sessionIssue = true;
              setShowAuthModal(true);
            }
          }
        }

        if (canRestore) {
          if (!restoreCounts) {
            if (currentCart?.tickets) {
              restoreCounts = JSON.stringify(currentCart.tickets);
            }
          }
        } else if (!sessionIssue) {
          clearEventBookingStorage();
          reservationStore.clearReservation();
        }

        let isTemp = false;
        if (!restoreCounts) {
          const temp = readScopedTempCounts(eventData.id);
          if (temp) {
            restoreCounts = JSON.stringify(temp);
            isTemp = true;
          }
        }

        if (restoreCounts && activeCategories.length > 0) {
          const tickets = safeJsonParse<any[]>(restoreCounts);
          if (Array.isArray(tickets)) {
            const initialCounts: Record<number, number> = {};

            tickets.forEach((ticket: any) => {
              const index = activeCategories.findIndex(
                (cat: any) => cat.name === ticket.name,
              );
              if (index !== -1) {
                initialCounts[index] = ticket.quantity;
              }
            });

            setCounts(initialCounts);
            if (!isTemp) {
              initialCountsRef.current = initialCounts;
            }
            sessionStorage.removeItem("ticpin_restore_counts");
          }
        }

        // Auto-select category if set from visual map click or URL category parameter
        let autoSelectIndex = -1;
        const autoSelectIndexStr = sessionStorage.getItem(
          "ticpin_auto_select_category_index",
        );
        if (autoSelectIndexStr) {
          autoSelectIndex = parseInt(autoSelectIndexStr, 10);
          sessionStorage.removeItem("ticpin_auto_select_category_index");
        }

        // If no index in sessionStorage, try to match from URL category param
        if (
          (autoSelectIndex === -1 || isNaN(autoSelectIndex)) &&
          params?.category &&
          typeof params.category === "string" &&
          params.category.toLowerCase() !== "all" &&
          activeCategories.length > 0
        ) {
          const norm = (s: string) => s.toUpperCase().replace(/[-\s]/g, "");
          const rcNorm = norm(decodeURIComponent(params.category));
          // Exact match first so /tickets/class never opens CLASS-A when it
          // happens to precede CLASS in the category list.
          autoSelectIndex = activeCategories.findIndex((tc: any) => norm(tc.name) === rcNorm);
          if (autoSelectIndex === -1) {
            autoSelectIndex = activeCategories.findIndex((tc: any) => {
              const tcNorm = norm(tc.name);
              return tcNorm.includes(rcNorm) || rcNorm.includes(tcNorm);
            });
          }
        }

        if (
          autoSelectIndex !== -1 &&
          !isNaN(autoSelectIndex) &&
          activeCategories &&
          activeCategories[autoSelectIndex]
        ) {
          setSelectedCategoryIndex(autoSelectIndex);
        }

        try {
          const availability = await availabilityPromise;
          setBookedMap(availability.booked ?? {});
        } catch (e) {
          console.error(e);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));

    if (session?.id) {
      passApi
        .getActivePass(session.id)
        .then(setPass)
        .catch(() => setPass(null));
    }
  }, [name, session?.id]);

  useEffect(() => {
    fetch(`/backend/api/coupons/event`)
      .then((r) => r.json())
      .then((data) => setCoupons(Array.isArray(data) ? data : []))
      .catch(() => setCoupons([]));
  }, []);

  const categories: TicketCategory[] = useMemo(() => {
    if (!event) return [];
    if (event.is_layout_based && event.layout_json) {
      const layout = safeJsonParse<any>(event.layout_json);
      if (layout && Array.isArray(layout.elements)) {
          const classSections = layout.elements.filter(
            (el: any) => el.type === "section" && el.sectionType === "class"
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

  // Real-time stock polling & automatic clamping
  useEffect(() => {
    if (!event?.id) return;
    const pollAvailability = async () => {
      try {
        const availability = await bookingApi.getEventAvailability(event.id);
        const newBooked = availability.booked ?? {};
        setBookedMap(newBooked);

        const toastsToTrigger: string[] = [];

        const clampedIndices: number[] = [];
        setCounts((prevCounts) => {
          let changed = false;
          const updated = { ...prevCounts };
          categories.forEach((cat, i) => {
            const currentVal = prevCounts[i] ?? 0;
            if (currentVal > 0) {
              // Same math as getAvailable (incl. own-reservation add-back);
              // unlimited tiers stay Infinity instead of clamping to 0.
              const ownQty = initialCountsRef.current[i] ?? 0;
              const booked = newBooked[cat.name] ?? 0;
              let avail: number;
              if (cat.available !== undefined && cat.available >= 999999) {
                avail = Infinity;
              } else if (cat.capacity && cat.capacity > 0) {
                avail = Math.max(0, cat.capacity - booked + ownQty);
              } else if (cat.available !== undefined) {
                avail = Math.max(0, cat.available + ownQty);
              } else {
                avail = Infinity;
              }
              if (currentVal > avail) {
                updated[i] = avail;
                changed = true;
                clampedIndices.push(i);
                if (avail > 0) {
                  toastsToTrigger.push(`Stock updated: max ${avail} ticket${avail === 1 ? '' : 's'} available for ${cat.name}`);
                } else {
                  toastsToTrigger.push(`${cat.name} is now SOLD OUT`);
                }
              }
            }
          });
          return changed ? updated : prevCounts;
        });

        if (clampedIndices.length > 0) {
          // Keep manual-input display in sync with clamped counts.
          setRawInputValues((prev) => {
            const copy = { ...prev };
            clampedIndices.forEach((i) => { delete copy[i]; });
            return copy;
          });
        }

        if (toastsToTrigger.length > 0) {
          setTimeout(() => {
            toastsToTrigger.forEach((msg) => toast.error(msg));
          }, 0);
        }
      } catch (e) {
        console.error("Availability poll error:", e);
      }
    };

    const interval = setInterval(pollAvailability, 4000);
    return () => clearInterval(interval);
  }, [event?.id, categories]);

  useEffect(() => {
    if (Object.keys(counts).length > 0) {
      const countsList = categories
        .map((cat, i) => ({
          name: cat.name,
          quantity: counts[i] ?? 0,
          price: cat.price,
        }))
        .filter((c) => c.quantity > 0);
      if (countsList.length > 0) {
        sessionStorage.setItem(
          "ticpin_restore_counts",
          JSON.stringify(countsList),
        );
      }
    }
  }, [counts, categories]);

  const getAvailable = (cat: TicketCategory) => {
    // Unlimited sentinel from the backend wins over any finite capacity.
    if (cat.available !== undefined && cat.available !== null && cat.available >= 999999) return Infinity;
    // Add back seats from the user's own restored reservation: bookedMap
    // includes their active lock (matching CreateReservation semantics,
    // which replaces the user's own hold instead of stacking on it).
    const ownIdx = categories.findIndex((c) => c.name === cat.name);
    const ownQty = ownIdx >= 0 ? (initialCountsRef.current[ownIdx] ?? 0) : 0;
    const booked = bookedMap[cat.name] ?? 0;
    if (cat.capacity && cat.capacity > 0) {
      return Math.max(0, cat.capacity - booked + ownQty);
    }
    // Layout sections: backend already sends remaining availability in `available` — do not subtract booked again.
    if (cat.available !== undefined) return Math.max(0, cat.available + ownQty);
    // capacity <= 0 with no availability info = unlimited (backend semantics)
    return Infinity;
  };

  const add = (i: number) => {
    const cat = categories[i];
    const avail = getAvailable(cat);
    const current = counts[i] ?? 0;
    if (current >= avail) {
      toast.error(`Only ${avail} ticket${avail === 1 ? '' : 's'} available`);
      return;
    }

    const nextVal = current + 1;
    setCounts((c) => ({ ...c, [i]: nextVal }));
    setRawInputValues((prev) => ({ ...prev, [i]: String(nextVal) }));
    setEditingIndex(i);
    trackMetaEvent("AddToCart", { content_name: cat.name, value: cat.price ?? 0, currency: "INR" });
    if (!isAllRoute && selectedCategoryIndex === null) {
      setSelectedCategoryIndex(i);
    }
  };

  const remove = (i: number) => {
    const current = counts[i] ?? 0;
    if (current === 0) return;
    const nextVal = current - 1;
    setCounts((c) => ({ ...c, [i]: nextVal }));
    if (nextVal === 0) {
      setRawInputValues((prev) => {
        const copy = { ...prev };
        delete copy[i];
        return copy;
      });
      if (editingIndex === i) setEditingIndex(null);
    } else {
      setRawInputValues((prev) => ({ ...prev, [i]: String(nextVal) }));
    }
  };

  const handleQuantityInputChange = (i: number, valStr: string) => {
    const cat = categories[i];
    const avail = getAvailable(cat);

    setRawInputValues((prev) => ({ ...prev, [i]: valStr }));
    setEditingIndex(i);

    if (valStr.trim() === "") {
      setCounts((c) => ({ ...c, [i]: 0 }));
      return;
    }

    let parsed = parseInt(valStr, 10);
    if (isNaN(parsed) || parsed < 0) {
      parsed = 0;
    }

    if (parsed > avail) {
      parsed = avail;
      setRawInputValues((prev) => ({ ...prev, [i]: String(avail) }));
      toast.error(`Only ${avail} ticket${avail === 1 ? '' : 's'} available`);
    }

    setCounts((c) => ({ ...c, [i]: parsed }));
    if (parsed > 0 && !isAllRoute && selectedCategoryIndex === null) {
      setSelectedCategoryIndex(i);
    }
  };

  const handleQuantityInputBlur = (i: number) => {
    setEditingIndex(null);
    const cat = categories[i];
    const avail = getAvailable(cat);
    const raw = rawInputValues[i];

    if (raw === undefined || raw.trim() === "" || parseInt(raw, 10) === 0) {
      setCounts((c) => ({ ...c, [i]: 0 }));
      setRawInputValues((prev) => {
        const copy = { ...prev };
        delete copy[i];
        return copy;
      });
    } else {
      let parsed = parseInt(raw, 10);
      if (isNaN(parsed) || parsed < 0) parsed = 0;
      if (parsed > avail) parsed = avail;
      setCounts((c) => ({ ...c, [i]: parsed }));
      setRawInputValues((prev) => ({ ...prev, [i]: String(parsed) }));
    }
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

  const handleCheckout = async () => {
    if (!session?.id) {
      setShowAuthModal(true);
      return;
    }

    if (isReservingRef.current) return;
    isReservingRef.current = true;
    setIsCreatingReservation(true);
    const resetReservationUi = () => {
      isReservingRef.current = false;
      setIsCreatingReservation(false);
    };

    if (isServerOffline()) {
      toast.error("Server is currently offline. We will be back in a few minutes!");
      resetReservationUi();
      return;
    }

    const ticketReqs = categories
      .map((cat, i) => ({
        category: cat.name,
        quantity: counts[i] ?? 0,
      }))
      .filter((t) => t.quantity > 0);

    // Double check event date validity before proceeding to review
    if (event?.date) {
      const eventDate = new Date(event.date);
      const endDateRaw = (event as any).event_end_date || (event as any).eventEndDate || (event as any).ticket_close_date || (event as any).ticketCloseDate;
      const endDate = endDateRaw ? new Date(endDateRaw) : null;
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // If event has a future end date or close date, allow bookings; otherwise check start date
      const isPast = endDate && !Number.isNaN(endDate.getTime()) ? endDate < today : eventDate < today;
      if (isPast) {
        toast.error("Event date has passed. Bookings are closed.");
        resetReservationUi();
        router.push(`/events/${name}`);
        return;
      }
    }

    if (!event?.id || ticketReqs.length === 0) {
      toast.error("Please select at least one ticket.");
      resetReservationUi();
      return;
    }

    const cart = {
      eventId: event?.id,
      eventName: event?.name,
      city: event?.city,
      date: event?.date,
      timeSlot: event?.time,
      landscape_image_url: event?.landscape_image_url,
      portrait_image_url: event?.portrait_image_url,
      tickets: categories
        .map((cat, i) => ({
          name: cat.name,
          price: cat.price ?? 0,
          quantity: counts[i] ?? 0,
        }))
        .filter((t) => t.quantity > 0),
      totalPrice,
      use_pass: usePass,
      pass_id: pass?.id,
      type: "event" as const,
    };
    sessionStorage.setItem("ticpin_cart", JSON.stringify(cart));
    trackMetaEvent("InitiateCheckout", {
      content_name: event?.name,
      value: totalPrice,
      currency: "INR",
      num_items: totalTickets,
    });

    // Validate event state before creating reservation
    try {
      const latestEventRes = await fetch(`/backend/api/events/${encodeURIComponent(name)}`, {
        credentials: "include",
        cache: "no-store",
      });
      const latestEvent = await latestEventRes.json();
      
      if (!latestEvent || latestEvent.error || 
          (latestEvent.status && latestEvent.status.toLowerCase() !== "approved") ||
          latestEvent.is_sales_paused || 
          latestEvent.is_canceled ||
          isEventBookingClosed(latestEvent, nowMs) ||
          isEventBookingNotOpenedYet(latestEvent, nowMs)) {
        
        // Clear cart and reservation
        clearEventBookingStorage();
        reservationStore.clearReservation();
        
        const errorMsg = latestEvent?.is_sales_paused ? "Sales are paused for this event" :
                         latestEvent?.is_canceled ? "This event has been cancelled" :
                         isEventBookingClosed(latestEvent, nowMs) ? "Booking for this event is closed" :
                         isEventBookingNotOpenedYet(latestEvent, nowMs) ? "Tickets for this event have not opened yet" :
                         "This event is not available for booking";
        
        toast.error(errorMsg);
        resetReservationUi();
        router.replace(`/events/${name}`);
        return;
      }
    } catch (err) {
      console.error("Failed to validate event state before reservation:", err);
      toast.error("Unable to validate event status. Please try again.");
      resetReservationUi();
      return;
    }

    // Create reservation and await it before navigation
    const reservationPromise = bookingApi
      .createReservation(
        event!.id,
        session.id,
        ticketReqs,
        reservationStore.reservationId || undefined,
      )
      .then((res) => {
        if (res.success) {
          reservationStore.setReservation(
            res.reservation_id,
            event!.id,
            categories
              .map((cat, i) => ({
                name: cat.name,
                price: cat.price ?? 0,
                quantity: counts[i] ?? 0,
              }))
              .filter((t) => t.quantity > 0),
            res.expires_at,
          );
        } else {
          throw new Error("Reservation failed on backend");
        }
        return res;
      })
      .catch((err) => {
        console.error("Reservation creation failed:", err);
        const friendlyMsg = getFriendlyErrorMessage(err, "Failed to create reservation. Please try again.");
        toast.error(friendlyMsg);
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const friendlyLower = friendlyMsg.toLowerCase();
        if (friendlyLower.includes('session looks out of sync') || friendlyLower.includes('session has expired') || msg.includes('session has expired') || msg.includes('another user') || msg.includes('forbidden')) {
          // Session cookies disagree (stale readable session vs token), or
          // the session expired mid-checkout (fetchWithAuth now rejects
          // with 'Your session has expired...' on 401): let the user sign
          // in again so both cookies reset together.
          setShowAuthModal(true);
        }
        throw err;
      })
      .finally(() => {
        setIsCreatingReservation(false);
        isReservingRef.current = false;
      });

    if (typeof window !== "undefined") {
      (window as any).__pendingReservationPromise = reservationPromise;
    }

    // Wait for reservation to complete before navigation
    try {
      await reservationPromise;
    } catch (err) {
      // Reservation failed, don't navigate
      return;
    }

    if (isEditing) {
      sessionStorage.setItem("ticpin_edit_selection", "1");
    }

    // Fresh booking: never let a previous completed booking's "success"
    // step leak into the new flow (review page restores saved step on mount).
    sessionStorage.removeItem("ticpin_booking_step");
    localStorage.removeItem("ticpin_completed_booking");

    // Instantly transition to the review page
    router.push(`/events/${name}/book/review`);
  };

  if (loadError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <h2 className="text-xl font-bold mb-2">Unable to load event</h2>
        <p className="text-zinc-500 mb-6">Please check your connection and try again.</p>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-3 bg-black text-white rounded-full font-bold"
        >
          Retry
        </button>
      </div>
    );
  }

  if (isNotFound) {
    notFound();
  }

  if (loading)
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
      </div>
    );

  return (

    <div className="min-h-screen overflow-x-hidden flex flex-col font-[family-name:var(--font-anek-latin)] bg-white select-none">
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
      />

      {/* ====== MOBILE VIEW (md:hidden) ====== */}
      <div
        className="md:hidden min-h-screen bg-white flex flex-col pb-[120px]"
        style={{ fontFamily: "'Anek Latin', sans-serif" }}
      >
        {/* Header Section - Figma Exact Design Match */}
        <div className="w-full h-[68px] bg-white border-b border-[#AEAEAE] flex items-center justify-between px-[16px] relative shrink-0">
          {/* Spacer on the left */}
          <div className="w-[30px] h-[30px] shrink-0" />

          {/* Center Event Name & Date */}
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-[60px]">
            <h1
              className="text-[14px] font-semibold text-black uppercase leading-tight text-center truncate w-full pointer-events-auto"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
            >
              {event?.name || "{EVENT NAME}"}
            </h1>
            <p
              className="text-[10px] font-medium text-[#686868] mt-[1px] uppercase leading-none text-center pointer-events-auto"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
            >
              {formattedDateVenue}
            </p>
          </div>

          {/* Spacer on the right */}
          <div className="w-[30px] h-[30px] shrink-0" />
        </div>

        {/* Choose Tickets Title */}
        <div className="px-[16px] mt-[12px] mb-[12px]">
          <span
            className="text-[25px] md:text-[27px] font-medium text-[#000000] uppercase tracking-normal"
            style={{ fontFamily: "'Anek Tamil Medium', sans-serif", display: 'inline-block', transform: 'scaleY(1.1)' }}
          >
            CHOOSE TICKETS
          </span>
        </div>

        {/* Content Area - Scrollable */}
        <div className="flex-1 overflow-y-auto px-[16px]">
          {/* Normal Tickets List - EXACT DESIGN MATCH */}
            <div className="w-full px-[16px] space-y-[12px]">
              {categories.map((cat, i) => {
                if (!isAllRoute) {
                  const isUrlMatch = selectedCategoryIndex !== null && i === selectedCategoryIndex;
                  const hasQty = (counts[i] ?? 0) > 0;
                  if (!isUrlMatch && !hasQty) return null;
                }
                const available = getAvailable(cat);
                const isSoldOut = available === 0;
                const current = counts[i] ?? 0;
                const isEditingThis = editingIndex === i || rawInputValues[i] !== undefined;
                const showCounter = isEditingThis || current > 0;

                return (
                  <div
                    key={i}
                    className="w-full border border-[#E1E1E1] rounded-[15px] overflow-hidden flex flex-col bg-white"
                  >
                    <div className="p-[15px] pb-3">
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center">
                          <span className="text-[15px] font-medium text-black">Phase 1</span>
                          <div className="w-[1px] h-[15px] bg-black mx-2" />
                          <span className="text-[15px] font-medium text-black">{cat.name}</span>
                        </div>
                        {isSoldOut ? (
                          <div className="w-[61px] h-[23px] bg-red-100 border border-red-500 rounded-[5px] text-[10px] font-medium text-red-600 flex items-center justify-center">
                            SOLD OUT
                          </div>
                        ) : !showCounter ? (
                          <button
                            onClick={() => add(i)}
                            className="w-[61px] h-[23px] bg-[#EFEFEF] border border-[#686868] rounded-[5px] text-[12px] font-medium text-black flex items-center justify-center active:scale-95 transition-transform"
                          >
                            Add
                          </button>
                        ) : (
                          <div className="flex items-center border border-[#686868] rounded-[5px] bg-[#EFEFEF] h-[26px] overflow-hidden px-1">
                            <button
                              onClick={() => remove(i)}
                              className="px-1.5 text-[14px] font-bold text-black active:bg-zinc-200 transition-colors"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={available}
                              value={rawInputValues[i] !== undefined ? rawInputValues[i] : (current === 0 ? "" : current)}
                              placeholder="0"
                              onFocus={() => {
                                setEditingIndex(i);
                                setRawInputValues((prev) => ({ ...prev, [i]: rawInputValues[i] !== undefined ? rawInputValues[i] : (current === 0 ? "" : String(current)) }));
                              }}
                              onChange={(e) => handleQuantityInputChange(i, e.target.value)}
                              onBlur={() => handleQuantityInputBlur(i)}
                              className="w-8 text-center bg-transparent text-[12px] font-bold text-black focus:outline-none focus:bg-black/10 rounded [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <button
                              onClick={() => add(i)}
                              disabled={current >= available}
                              className="px-1.5 text-[14px] font-bold text-black active:bg-zinc-200 transition-colors disabled:opacity-40"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>

                      <span className="text-[12px] font-normal text-black block mb-4">
                        ₹{formatPrice(cat.price ?? 0)}
                      </span>

                      <div className="w-full h-[0.5px] bg-[#E1E1E1] mb-4" />

                      <ul className="space-y-2 mb-4">
                        <li className="flex gap-2">
                          <span className="text-[#686868] text-[10px] leading-tight">
                            • Each ticket grants entry to one person in the {cat.name} area.
                          </span>
                        </li>
                        <li className="flex gap-2">
                          <span className="text-[#686868] text-[10px] leading-tight">
                            • Access to food stalls, bars and washrooms in the {cat.name} area.
                          </span>
                        </li>
                      </ul>
                    </div>

                    {coupons.length > 0 && (
                      <div className="w-full h-[26px] bg-[#5331EA] flex items-center justify-between px-[10px]">
                        <div className="flex items-center gap-1.5">
                          <Percent size={10} className="text-white" strokeWidth={3} />
                          <span className="text-[10px] font-normal text-white uppercase tracking-tight">
                            Flat 10% discount on purchase of 3+ tickets
                          </span>
                        </div>
                        <Info size={11} className="text-white" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
        </div>

        {/* Sticky Footer */}
        <footer
          className="fixed bottom-0 left-0 right-0 w-full shrink-0 flex items-center justify-between px-[25px] z-50 bg-[#EFEFEF] border-t border-zinc-200"
          style={{ height: "88px", paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="flex flex-col">
            <span className="text-[12px] font-normal text-black">
              {totalTickets} {totalTickets === 1 ? "ticket" : "tickets"}
            </span>
            <span className="text-[20px] font-medium text-black leading-tight">
              ₹{formatPrice(totalPrice)}
            </span>
          </div>

          <button
            disabled={totalTickets === 0 || isCreatingReservation}
            onClick={handleCheckout}
            className={`w-[148px] h-[44px] text-white rounded-[14px] font-semibold text-[15px] flex items-center justify-center transition-all ${
              totalTickets > 0 && !isCreatingReservation
                ? "bg-black active:scale-95 cursor-pointer"
                : "bg-zinc-400 cursor-not-allowed opacity-60"
            }`}
          >
            {isCreatingReservation ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-label="Adding to cart" />
            ) : (
              isEditing && hasChanges ? "UPDATE CART" : "ADD TO CART"
            )}
          </button>
        </footer>
      </div>

      {/* ====== DESKTOP VIEW (hidden md:flex) ====== */}
      <div className="hidden md:flex flex-col min-h-screen">
        {/* Header Section - Figma Exact Design Match */}
        <header className="w-full h-[80px] bg-white border-b border-[#AEAEAE] flex items-center justify-between px-[37px] relative z-10 shrink-0">
          {/* WORDMARK logo */}
          <div className="flex items-center gap-4">
            <div className="flex items-center">
              <img
                src="/ticpin-logo-black.png"
                alt="TICPIN"
                className="h-[25px] w-auto cursor-pointer"
                onClick={() => router.push('/')}
              />
            </div>
          </div>

          {/* Center Event Name & Date */}
          <div className="flex flex-col items-center justify-center">
            <h1
              className="text-[22px] font-semibold text-black uppercase leading-[26px] text-center"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
            >
              {event?.name || "{EVENT NAME}"}
            </h1>
            <p
              className="text-[14px] font-medium text-[#686868] mt-[2px] uppercase leading-[18px] text-center"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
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
        <main className="w-full max-w-[1000px] mx-auto px-6 md:px-12 pt-8 pb-[120px] space-y-4 flex-grow overflow-y-auto">
          <span
            className="text-[25px] md:text-[27px] font-medium text-[#000000] uppercase tracking-normal"
            style={{ fontFamily: "'Anek Tamil Medium', sans-serif", display: 'inline-block', transform: 'scaleY(1.1)' }}
          >
            CHOOSE TICKETS
          </span>

            <div className="flex flex-col gap-2 mt-1 w-full">
              {categories.map((cat, i) => {
                if (!isAllRoute) {
                  const isUrlMatch = selectedCategoryIndex !== null && i === selectedCategoryIndex;
                  const hasQty = (counts[i] ?? 0) > 0;
                  if (!isUrlMatch && !hasQty) return null;
                }
                const available = getAvailable(cat);
                const isSoldOut = available === 0;
                const current = counts[i] ?? 0;
                const isEditingThis = editingIndex === i || rawInputValues[i] !== undefined;
                const showCounter = isEditingThis || current > 0;

                return (
                  <div
                    key={i}
                    className="w-full bg-white border-[0.5px] border-[#AEAEAE] rounded-[15px] pt-[16px] px-[24px] pb-[10px] flex flex-col justify-between relative transition-all duration-200"
                    style={{
                      boxSizing: "border-box",
                      width: "100%",
                      maxWidth: "1366px",
                      height: "160px",
                      margin: "0 auto 10px auto",
                    }}
                  >
                    {/* Content Section: Title & Price vs Action Buttons */}
                    <div className="flex justify-between w-full items-stretch">
                      {/* Left Column: Title & Price */}
                      <div className="flex flex-col justify-between py-[1px]">
                        <div className="flex items-center">
                          <span
                            className="text-[20px] font-semibold text-black uppercase leading-[24px]"
                            style={{ fontFamily: "'Anek Latin', sans-serif" }}
                          >
                            Phase 1
                          </span>
                          {/* Vertical Separator */}
                          <div className="w-[1.5px] h-[22px] bg-black mx-4 shrink-0" />
                          <span
                            className="text-[20px] font-semibold text-black uppercase leading-[24px]"
                            style={{ fontFamily: "'Anek Latin', sans-serif" }}
                          >
                            {cat.name}
                          </span>
                        </div>
                         <div
                          className="text-[20px] font-semibold text-black leading-[24px]"
                          style={{ fontFamily: "'Anek Latin', sans-serif" }}
                        >
                          ₹{formatPrice(cat.price ?? 0)}
                        </div>
                      </div>

                      {/* Right Column: Action Buttons stacked with 1px gap */}
                      <div className="shrink-0 flex flex-col gap-[1px] items-end justify-between">
                        {isSoldOut ? (
                          <span
                            className="text-[15px] font-bold text-red-500 uppercase tracking-widest"
                            style={{
                              fontFamily: "'Anek Tamil Medium', sans-serif",
                            }}
                          >
                            SOLD OUT
                          </span>
                        ) : (
                          <>
                            {!showCounter ? (
                              <button
                                onClick={() => add(i)}
                                className="w-[80px] h-[34px] bg-[#D9D9D9] hover:bg-[#c9c9c9] text-black rounded-[7px] flex items-center justify-center active:scale-95 transition-all"
                                style={{
                                  fontFamily: "'Anek Tamil Medium', sans-serif",
                                  fontWeight: 500,
                                  fontSize: "22px",
                                  lineHeight: "1",
                                }}
                              >
                                ADD
                              </button>
                            ) : (
                              <div
                                className="w-[100px] h-[34px] bg-black text-white rounded-[7px] flex items-center justify-between px-2"
                                style={{
                                  fontFamily: "'Anek Tamil Medium', sans-serif",
                                  fontWeight: 500,
                                  fontSize: "18px",
                                  lineHeight: "1",
                                }}
                              >
                                <button
                                  onClick={() => remove(i)}
                                  className="hover:text-zinc-300 transition-colors w-5 h-5 flex items-center justify-center select-none"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min={0}
                                  max={available}
                                  value={rawInputValues[i] !== undefined ? rawInputValues[i] : (current === 0 ? "" : current)}
                                  placeholder="0"
                                  onFocus={() => {
                                    setEditingIndex(i);
                                    setRawInputValues((prev) => ({ ...prev, [i]: rawInputValues[i] !== undefined ? rawInputValues[i] : (current === 0 ? "" : String(current)) }));
                                  }}
                                  onChange={(e) => handleQuantityInputChange(i, e.target.value)}
                                  onBlur={() => handleQuantityInputBlur(i)}
                                  className="w-10 text-center bg-transparent font-medium text-[18px] text-white focus:outline-none focus:bg-white/20 rounded [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                />
                                <button
                                  onClick={() => add(i)}
                                  disabled={current >= available}
                                  className="hover:text-zinc-300 transition-colors w-5 h-5 flex items-center justify-center disabled:opacity-30 select-none"
                                >
                                  +
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Bottom Row: Divider & Bullet Points */}
                    <div className="w-full">
                      {/* Horizontal Separator with 1px top and bottom margin */}
                      <div className="w-full h-0 border-t border-[#686868]/40 mt-[1px] mb-[1px]" />

                      <div
                        className="text-[13px] font-medium text-[#686868] space-y-1 leading-[15px]"
                        style={{ fontFamily: "'Anek Latin', sans-serif" }}
                      >
                        <p>• This ticket grants entry to one individual only.</p>
                        <p>
                          • Access to food stalls, bars and washrooms in the{" "}
                          {cat.name} area.
                        </p>
                        <p>• This is a standing section.</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

          {/* Ticpass Apply */}
          {pass && pass.benefits.events_discount_active && (
            <div className="w-full bg-[#F5F3FF] border border-[#DDD6FE] rounded-[15px] p-4 flex items-center justify-between shadow-sm mt-4">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 bg-[#7C3AED] rounded-xl flex items-center justify-center text-white">
                  <Zap size={20} fill="currentColor" />
                </div>
                <div>
                  <h3 className="font-bold text-[#5B21B6]">
                    Ticpin Pass Member
                  </h3>
                  <p className="text-sm text-[#7C3AED]">
                    Apply your 10% premium discount on this event
                  </p>
                </div>
              </div>
              <button
                onClick={() => setUsePass(!usePass)}
                className={`px-6 h-10 rounded-xl font-bold transition-all ${usePass
                  ? "bg-[#7C3AED] text-white"
                  : "bg-white text-[#7C3AED] border border-[#C4B5FD] hover:bg-[#F5F3FF]"
                  }`}
              >
                {usePass ? "Discount Applied" : "Apply Discount"}
              </button>
            </div>
          )}
        </main>

        {/* Sticky Footer - Figma Exact Design Match */}
        <footer
          className="w-full shrink-0 flex items-center justify-between px-[37px] z-50 mt-auto bg-[#2A2A2A]"
          style={{
            height: "100px",
          }}
        >
          <div className="flex flex-col justify-center gap-1">
            <span
              className="text-[26px] font-medium text-white leading-[30px]"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
            >
              ₹{formatPrice(totalPrice)}
            </span>
            <span
              className="text-[16px] font-medium text-white leading-[20px]"
              style={{ fontFamily: "'Anek Latin', sans-serif" }}
            >
              {totalTickets} {totalTickets === 1 ? "Ticket" : "Tickets"}
            </span>
          </div>

          <button
            disabled={totalTickets === 0 || isCreatingReservation}
            onClick={handleCheckout}
            className={`bg-white text-black font-medium rounded-[7px] flex items-center justify-center transition-all whitespace-nowrap ${totalTickets === 0 || isCreatingReservation ? "opacity-40 cursor-not-allowed" : "active:scale-[0.97]"}`}
            style={{
              width: "180px",
              height: "52px",
              fontFamily: "'Anek Tamil Medium', sans-serif",
              fontSize: "24px",
              lineHeight: "1",
            }}
          >
            {isCreatingReservation ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-label="Adding to cart" />
            ) : (
              isEditing && hasChanges ? "UPDATE CART" : "ADD TO CART"
            )}
          </button>
        </footer>
      </div>
      {isProfileDrawerOpen && (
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
      )}

      <style>{`
        @font-face {
            font-family: 'Anek Tamil Bold';
            src: url('/AnekTamil_Condensed-Bold.ttf') format('truetype');
            font-weight: bold;
            font-style: normal;
        }

        @font-face {
            font-family: 'Anek Tamil Medium';
            src: url('/AnekTamil_Condensed-Medium.ttf') format('truetype');
            font-weight: 500;
            font-style: normal;
        }
      `}</style>
    </div>
  );
}
