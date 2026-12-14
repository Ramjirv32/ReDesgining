'use client';

import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, MapPin, Clock, Calendar, X, Check, Ticket, Car, Droplets, Utensils, Activity, Wifi, Volume2, VolumeX } from 'lucide-react';
import { isServerOffline } from '@/lib/server-status';
import { useRouter, notFound } from 'next/navigation';
import { useUserSession } from '@/lib/auth/user';
import { useState, useMemo, useEffect, useRef } from 'react';
import Image from 'next/image';
import DOMPurify from 'isomorphic-dompurify';
import { toast } from '@/components/ui/Toast';
import { bookingApi } from '@/lib/api/booking';
import { getMinPrice, formatEventDateUTC, formatEventDateUTCWithDay, formatTime12hr, slugify } from '@/lib/utils';
import { isEventBookingClosed, isEventBookingNotOpenedYet } from '@/lib/event-booking';
import { useCurrentTime } from '@/hooks/use-current-time';
import AuthModal from '@/components/modals/AuthModal';

interface OfferRecord {
    id: string;
    title: string;
    description: string;
    image?: string;
    discount_type: 'percent' | 'flat';
    discount_value: number;
    valid_until?: string;
}

function formatTime(raw?: string): string {
    return formatTime12hr(raw);
}

// Parses "18:00", "6:00 PM", "6 PM", "18:00:00" into minutes since midnight.
function parseEventTimeToMinutes(raw?: string): number | null {
    if (!raw) return null;
    const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const mins = m[2] ? parseInt(m[2], 10) : 0;
    const ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return h * 60 + mins;
}

interface MobileEventDetailsProps {
    event: {
        id: string;
        name: string;
        description?: string;
        date?: string;
        time?: string;
        duration?: string;
        venue_name?: string;
        venue_address?: string;
        city?: string;
        portrait_image_url?: string;
        landscape_image_url?: string;
        gallery_urls?: string[];
        price_starts_from?: number;
        ticket_categories?: { name: string; price?: number; capacity?: number; available?: number }[];
        layout_json?: string;
        is_layout_based?: boolean;
        artist_details?: { name: string; profession?: string; image_url?: string }[];
        artists?: { name: string; image_url?: string; description?: string }[];
        event_category?: string;
        category?: string;
        age_limit?: string;
        language?: string;
        guide?: {
            languages?: string[];
            min_age?: number;
            ticket_required_above_age?: number;
            venue_type?: string;
            audience_type?: string;
            is_kid_friendly?: boolean;
            is_pet_friendly?: boolean;
            gates_open_before?: boolean;
            gates_open_before_value?: number;
            gates_open_before_unit?: string;
            facilities?: string[];
        };
        faqs?: { question: string; answer: string }[];
        terms?: string;
        event_instructions?: string;
        prohibited_items?: string[];
        google_map_link?: string;
        ticket_open_date?: string;
        ticket_close_date?: string;
        event_end_date?: string;
        timezone?: string;
        is_sales_paused?: boolean;
        is_canceled?: boolean;
        card_video_url?: string;
        status?: string;
        slug?: string;
        short_url?: string;
        short_code?: string;
    };
    offers: OfferRecord[];
    initialBookedMap?: Record<string, number>;
}

const getAmenityIcon = (name: string) => {
    const normalized = name.toLowerCase();
    const iconClass = "w-5 h-5 text-[#8E8E93] shrink-0";
    
    // Parking
    if (normalized.includes('parking')) {
        return <Car className={iconClass} />;
    }
    // Washrooms
    if (normalized.includes('washroom') || normalized.includes('restroom') || normalized.includes('toilet')) {
        return <Droplets className={iconClass} />;
    }
    // Water
    if (normalized.includes('water') || normalized.includes('drinking')) {
        return <Droplets className={iconClass} />;
    }
    // Food / Stalls / Dining
    if (normalized.includes('food') || normalized.includes('stall') || normalized.includes('eat') || normalized.includes('canteen') || normalized.includes('beverage')) {
        return <Utensils className={iconClass} />;
    }
    // Medical / First Aid
    if (normalized.includes('medical') || normalized.includes('first aid') || normalized.includes('aid') || normalized.includes('doctor')) {
        return <Activity className={iconClass} />;
    }
    // Wi-Fi
    if (normalized.includes('wifi') || normalized.includes('internet') || normalized.includes('wi-fi')) {
        return <Wifi className={iconClass} />;
    }
    // Default fallback icon
    return <Check className={iconClass} />;
};

export default function MobileEventDetails({ event, offers, initialBookedMap }: MobileEventDetailsProps) {
    if (!event || !event.status || event.status.toLowerCase() !== 'approved') {
        notFound();
    }
    const router = useRouter();
    const session = useUserSession();
    const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
    const [isMuted, setIsMuted] = useState(true);

    const handleBack = () => {
        if (typeof window !== 'undefined' && document.referrer && document.referrer.includes('/login')) {
            router.push('/events');
        } else if (typeof window !== 'undefined' && window.history.length <= 2) {
            router.push('/events');
        } else {
            router.back();
        }
    };

    const nowMs = useCurrentTime();
    const [bookedMap, setBookedMap] = useState<Record<string, number>>(initialBookedMap ?? {});

    useEffect(() => {
        // Record one all-time page view per browser session (organizer dashboard metric).
        if (event?.id) {
            try {
                const viewKey = `ticpin_viewed_${event.id}`;
                if (!sessionStorage.getItem(viewKey)) {
                    sessionStorage.setItem(viewKey, '1');
                    fetch(`/backend/api/events/${event.id}/view`, { method: 'POST' }).catch(() => { });
                }
            } catch { /* ignore */ }
        }
        const fetchAvailability = async () => {
            try {
                const avail = await bookingApi.getEventAvailability(event.id);
                if (avail && avail.booked) {
                    setBookedMap(avail.booked);
                }
            } catch (err) {
                console.error('Failed to fetch availability:', err);
            }
        };
        if (event?.id) {
            fetchAvailability();
        }
    }, [event?.id]);

    const isSoldOut = useMemo(() => {
        let categories = event.ticket_categories || [];
        if (event.is_layout_based && event.layout_json) {
            try {
                const layout = JSON.parse(event.layout_json);
                if (layout && Array.isArray(layout.elements)) {
                    const classSections = layout.elements.filter(
                        (el: any) => el.type === "section" && el.sectionType === "class"
                    );
                    if (classSections.length > 0) {
                        categories = classSections.map((el: any) => ({
                            name: el.name || "Unnamed Section",
                            price: el.price !== undefined ? Number(el.price) : 0,
                            capacity: el.capacity !== undefined ? Number(el.capacity) : 100,
                            available: el.available !== undefined ? Number(el.available) : undefined,
                        }));
                    }
                }
            } catch { }
        }
        if (categories.length === 0) return false;
        for (const cat of categories) {
            const limit = cat.available !== undefined ? cat.available : (cat.capacity ?? 0);
            // Backend semantics: capacity <= 0 with no explicit availability means unlimited, not sold out.
            if (cat.available === undefined && (cat.capacity ?? 0) <= 0) {
                return false;
            }
            if (limit >= 999999) {
                return false;
            }
            // Layout sections carry backend-computed remaining availability; do not subtract booked again.
            const booked = (event.is_layout_based && cat.available !== undefined) ? 0 : (bookedMap[cat.name] ?? 0);
            if (Math.max(0, limit - booked) > 0) {
                return false;
            }
        }
        return true;
    }, [event, bookedMap]);

    const bookingStatus = useMemo(() => {
        if (!event) return { isClosed: false, notOpenedYet: false, isSoldOut: false, text: 'Book tickets' };

        if (isEventBookingClosed(event, nowMs)) {
            return { isClosed: true, notOpenedYet: false, isSoldOut: false, text: 'Tickets closed' };
        }

        if (isEventBookingNotOpenedYet(event, nowMs)) {
            const openDate = new Date(event.ticket_open_date!);
            const tz = event.timezone || 'Asia/Kolkata';
            const datePart = openDate.toLocaleDateString('en-IN', {
                timeZone: tz,
                day: 'numeric',
                month: 'short'
            });
            const timePart = openDate.toLocaleTimeString('en-IN', {
                timeZone: tz,
                hour: '2-digit',
                minute: '2-digit',
                hour12: true
            });
            const formatted = `${datePart} at ${timePart}`;
            return { isClosed: false, notOpenedYet: true, isSoldOut: false, text: `Opens on ${formatted}` };
        }

        if (isSoldOut) {
            return { isClosed: true, notOpenedYet: false, isSoldOut: true, text: 'SOLD OUT' };
        }

        return { isClosed: false, notOpenedYet: false, isSoldOut: false, text: 'Book tickets' };
    }, [event, nowMs, isSoldOut]);

    const closedBooking = bookingStatus.isClosed || bookingStatus.notOpenedYet || bookingStatus.isSoldOut;
    const [openAccordion, setOpenAccordion] = useState<string | null>(null);
    const [showFullDesc, setShowFullDesc] = useState(false);
    const [isTimelineOpen, setIsTimelineOpen] = useState(false);
    const [isThingsToKnowOpen, setIsThingsToKnowOpen] = useState(false);
    const [isFaqOpen, setIsFaqOpen] = useState(false);
    const [isTermsOpen, setIsTermsOpen] = useState(false);
    const [isAiChatOpen, setIsAiChatOpen] = useState(false);
    const [isLiked, setIsLiked] = useState(false);
    const [animateLike, setAnimateLike] = useState(false);
    const [activeSlide, setActiveSlide] = useState(0);
    const topCarouselRef = useRef<HTMLDivElement>(null);

    const aiChatSheetRef = useRef<HTMLDivElement>(null);
    const aiChatListRef = useRef<HTMLDivElement>(null);
    const [aiChatTouchStart, setAiChatTouchStart] = useState<number | null>(null);
    const [aiChatTouchTranslation, setAiChatTouchTranslation] = useState<number>(0);

    const [messages, setMessages] = useState<{ id: string; sender: 'user' | 'assistant'; text: string }[]>([
        {
            id: 'welcome',
            sender: 'assistant',
            text: `Hi! I'm your AI assistant for ${event.name}. Ask me anything about tickets, venue, timing, amenities, or guidelines!`
        }
    ]);
    const [inputText, setInputText] = useState('');
    const [isSending, setIsSending] = useState(false);

    const defaultQuestions = useMemo(() => {
        const questions = [
            "What are the ticket prices?",
            "Where is the venue?",
            "What time do gates open?"
        ];
        if (event.guide?.is_kid_friendly !== undefined) {
            questions.push("Is this event kid friendly?");
        } else {
            questions.push("Are there age limits?");
        }
        return questions;
    }, [event]);

    const handleAiChatTouchStart = (e: React.TouchEvent) => {
        const isAtTop = aiChatListRef.current ? aiChatListRef.current.scrollTop === 0 : true;
        if (isAtTop) {
            setAiChatTouchStart(e.targetTouches[0].clientY);
        }
    };

    const handleAiChatTouchMove = (e: React.TouchEvent) => {
        if (aiChatTouchStart === null) return;
        const currentY = e.targetTouches[0].clientY;
        const diff = currentY - aiChatTouchStart;
        if (diff > 0) {
            setAiChatTouchTranslation(diff);
            if (e.cancelable) {
                e.preventDefault();
            }
        } else {
            setAiChatTouchTranslation(0);
        }
    };

    const handleAiChatTouchEnd = () => {
        if (aiChatTouchTranslation > 100) {
            setIsAiChatOpen(false);
        }
        setAiChatTouchStart(null);
        setAiChatTouchTranslation(0);
    };

    const handleSendMessage = async (textToSend: string) => {
        if (!textToSend.trim() || isSending) return;

        const userMsg = {
            id: Math.random().toString(),
            sender: 'user' as const,
            text: textToSend
        };

        setMessages(prev => [...prev, userMsg]);
        setInputText('');
        setIsSending(true);

        const eventContext = `
You are the Event Information Assistant for the event "${event.name}".
Your task is to answer user queries using the following event details:
- Event Name: ${event.name}
- Category: ${event.category || event.event_category || 'TBA'}
- Description: ${event.description || 'None'}
- Date: ${event.date || 'TBA'}
- Time: ${displayTime}
- Duration: ${event.duration || 'TBA'} (Event ends around ${displayEndTime})
- Venue: ${event.venue_name || 'TBA'} (${event.venue_address || 'TBA'}, ${event.city || ''})
- Artists Performing: ${event.artists ? event.artists.map(a => a.name).join(', ') : event.artist_details ? event.artist_details.map(a => a.name).join(', ') : 'TBA'}
- Ticket Categories & Prices: ${event.ticket_categories ? event.ticket_categories.map(c => `${c.name}: ₹${c.price || 'TBA'}`).join(', ') : 'TBA'}
- Ticket Sales Open: ${event.ticket_open_date || 'TBA'}
- Ticket Sales Close: ${event.ticket_close_date || 'TBA'}
- Language: ${event.language || 'TBA'}
- Age Limit: ${event.age_limit || 'TBA'}
- Guide details:
  * Kid Friendly: ${event.guide?.is_kid_friendly ? 'Yes' : 'No'}
  * Pet Friendly: ${event.guide?.is_pet_friendly ? 'Yes' : 'No'}
  * Minimum Age: ${event.guide?.min_age || 'TBA'}
  * Ticket required above age: ${event.guide?.ticket_required_above_age || 'TBA'}
  * Gates Open: ${displayGatesOpenTime}
  * Facilities/Amenities: ${event.guide?.facilities ? event.guide.facilities.join(', ') : 'None specified'}
- FAQs: ${event.faqs ? event.faqs.map(f => `Q: ${f.question} A: ${f.answer}`).join(' | ') : 'None'}
- Terms & Conditions: ${event.terms || event.event_instructions || 'Standard terms apply.'}

Rules:
1. ONLY answer questions related to this specific event.
2. If the user asks about anything else, politely decline and say you can only help with information about this event.
3. Be concise, polite, and helpful.
4. CRITICAL: Never say "based on the provided details", "not specified", "TBA", or "the details do not mention". Answer directly, elegantly, and professionally.
`;

        const lastMsgs = messages.filter(m => m.id !== 'welcome').slice(-3);
        const historyForApi = [
            { sender: 'user' as const, text: eventContext },
            { sender: 'assistant' as const, text: 'Understood. I will answer queries specifically about this event based on the details provided.' },
            ...lastMsgs.map(m => ({
                sender: m.sender,
                text: m.text
            }))
        ];

        try {
            const response = await fetch('/api/chat/groq', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    message: textToSend,
                    conversationHistory: historyForApi,
                    isEventQuery: true
                })
            });

            if (!response.ok) {
                throw new Error('Failed to get response');
            }

            const reader = response.body?.getReader();
            const decoder = new TextDecoder();
            
            const assistantMsgId = Math.random().toString();
            setMessages(prev => [...prev, { id: assistantMsgId, sender: 'assistant' as const, text: '' }]);

            let targetText = '';
            let displayedText = '';
            let streamFinished = false;

            const typeInterval = setInterval(() => {
                if (displayedText.length < targetText.length) {
                    const step = Math.min(3, targetText.length - displayedText.length);
                    displayedText += targetText.slice(displayedText.length, displayedText.length + step);
                    setMessages(prev => prev.map(m => 
                        m.id === assistantMsgId ? { ...m, text: displayedText } : m
                    ));
                } else if (streamFinished) {
                    clearInterval(typeInterval);
                }
            }, 16);

            if (reader) {
                try {
                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) {
                            streamFinished = true;
                            break;
                        }

                        const chunk = decoder.decode(value, { stream: true });
                        const lines = chunk.split('\n');
                        for (const line of lines) {
                            if (line.startsWith('data: ')) {
                                const data = line.slice(6);
                                if (data === '[DONE]') continue;
                                try {
                                    const parsed = JSON.parse(data);
                                    const content = parsed.choices?.[0]?.delta?.content || '';
                                    targetText += content;
                                } catch (e) {}
                            }
                        }
                    }
                } catch (readErr) {
                    streamFinished = true;
                    clearInterval(typeInterval);
                    throw readErr;
                }
            } else {
                clearInterval(typeInterval);
                throw new Error('No reader available');
            }

        } catch (err) {
            console.error('AI Chat Error:', err);
            setMessages(prev => [
                ...prev,
                { id: Math.random().toString(), sender: 'assistant' as const, text: 'Sorry, I encountered an error while processing your request. Please try again.' }
            ]);
        } finally {
            setIsSending(false);
        }
    };

    useEffect(() => {
        if (aiChatListRef.current) {
            aiChatListRef.current.scrollTop = aiChatListRef.current.scrollHeight;
        }
    }, [messages, messages[messages.length - 1]?.text]);

    const handleCarouselScroll = () => {
        if (topCarouselRef.current) {
            const { scrollLeft, clientWidth } = topCarouselRef.current;
            if (clientWidth > 0) {
                const slideIndex = Math.round(scrollLeft / clientWidth);
                setActiveSlide(slideIndex);
            }
        }
    };

    const thingsSheetRef = useRef<HTMLDivElement>(null);
    const [thingsTouchStart, setThingsTouchStart] = useState<number | null>(null);
    const [thingsTouchTranslation, setThingsTouchTranslation] = useState<number>(0);

    const handleThingsTouchStart = (e: React.TouchEvent) => {
        const isAtTop = thingsSheetRef.current ? thingsSheetRef.current.scrollTop === 0 : true;
        if (isAtTop) {
            setThingsTouchStart(e.targetTouches[0].clientY);
        }
    };

    const handleThingsTouchMove = (e: React.TouchEvent) => {
        if (thingsTouchStart === null) return;
        const currentY = e.targetTouches[0].clientY;
        const diff = currentY - thingsTouchStart;
        if (diff > 0) {
            setThingsTouchTranslation(diff);
            if (e.cancelable) {
                e.preventDefault();
            }
        } else {
            setThingsTouchTranslation(0);
        }
    };

    const handleThingsTouchEnd = () => {
        if (thingsTouchTranslation > 100) {
            setIsThingsToKnowOpen(false);
        }
        setThingsTouchStart(null);
        setThingsTouchTranslation(0);
    };

    const timelineSheetRef = useRef<HTMLDivElement>(null);
    const [timelineTouchStart, setTimelineTouchStart] = useState<number | null>(null);
    const [timelineTouchTranslation, setTimelineTouchTranslation] = useState<number>(0);

    const handleTimelineTouchStart = (e: React.TouchEvent) => {
        const isAtTop = timelineSheetRef.current ? timelineSheetRef.current.scrollTop === 0 : true;
        if (isAtTop) {
            setTimelineTouchStart(e.targetTouches[0].clientY);
        }
    };

    const handleTimelineTouchMove = (e: React.TouchEvent) => {
        if (timelineTouchStart === null) return;
        const currentY = e.targetTouches[0].clientY;
        const diff = currentY - timelineTouchStart;
        if (diff > 0) {
            setTimelineTouchTranslation(diff);
            if (e.cancelable) {
                e.preventDefault();
            }
        } else {
            setTimelineTouchTranslation(0);
        }
    };

    const handleTimelineTouchEnd = () => {
        if (timelineTouchTranslation > 100) {
            setIsTimelineOpen(false);
        }
        setTimelineTouchStart(null);
        setTimelineTouchTranslation(0);
    };

    const faqSheetRef = useRef<HTMLDivElement>(null);
    const faqListRef = useRef<HTMLDivElement>(null);
    const [faqTouchStart, setFaqTouchStart] = useState<number | null>(null);
    const [faqTouchTranslation, setFaqTouchTranslation] = useState<number>(0);

    const handleFaqTouchStart = (e: React.TouchEvent) => {
        const isAtTop = faqListRef.current ? faqListRef.current.scrollTop === 0 : true;
        if (isAtTop) {
            setFaqTouchStart(e.targetTouches[0].clientY);
        }
    };

    const handleFaqTouchMove = (e: React.TouchEvent) => {
        if (faqTouchStart === null) return;
        const currentY = e.targetTouches[0].clientY;
        const diff = currentY - faqTouchStart;
        if (diff > 0) {
            setFaqTouchTranslation(diff);
            if (e.cancelable) {
                e.preventDefault();
            }
        } else {
            setFaqTouchTranslation(0);
        }
    };

    const handleFaqTouchEnd = () => {
        if (faqTouchTranslation > 100) {
            setIsFaqOpen(false);
        }
        setFaqTouchStart(null);
        setFaqTouchTranslation(0);
    };

    const termsSheetRef = useRef<HTMLDivElement>(null);
    const termsListRef = useRef<HTMLDivElement>(null);
    const [termsTouchStart, setTermsTouchStart] = useState<number | null>(null);
    const [termsTouchTranslation, setTermsTouchTranslation] = useState<number>(0);

    const handleTermsTouchStart = (e: React.TouchEvent) => {
        const isAtTop = termsListRef.current ? termsListRef.current.scrollTop === 0 : true;
        if (isAtTop) {
            setTermsTouchStart(e.targetTouches[0].clientY);
        }
    };

    const handleTermsTouchMove = (e: React.TouchEvent) => {
        if (termsTouchStart === null) return;
        const currentY = e.targetTouches[0].clientY;
        const diff = currentY - termsTouchStart;
        if (diff > 0) {
            setTermsTouchTranslation(diff);
            if (e.cancelable) {
                e.preventDefault();
            }
        } else {
            setTermsTouchTranslation(0);
        }
    };

    const handleTermsTouchEnd = () => {
        if (termsTouchTranslation > 100) {
            setIsTermsOpen(false);
        }
        setTermsTouchStart(null);
        setTermsTouchTranslation(0);
    };

    // Prevent background scrolling when bottom sheets are open
    useEffect(() => {
        if (isTimelineOpen || isThingsToKnowOpen || isFaqOpen || isTermsOpen) {
            document.body.style.overflow = 'hidden';
            document.body.style.height = '100vh';
        } else {
            document.body.style.overflow = '';
            document.body.style.height = '';
        }
        return () => {
            document.body.style.overflow = '';
            document.body.style.height = '';
        };
    }, [isTimelineOpen, isThingsToKnowOpen, isFaqOpen, isTermsOpen]);

    // Check if liked on mount, and handle pending like if exists
    useEffect(() => {
        if (session?.id) {
            const pendingLikeId = localStorage.getItem('pending_like_event_id');
            if (pendingLikeId === String(event.id)) {
                localStorage.removeItem('pending_like_event_id');
                fetch(`/backend/api/user/likes/${event.id}`, {
                    method: 'POST',
                    credentials: 'include'
                })
                    .then(res => res.ok ? res.json() : Promise.reject())
                    .then(data => {
                        setIsLiked(data.liked);
                        if (data.liked) {
                            // toast.success('Saved to liked events');
                            setAnimateLike(true);
                            setTimeout(() => setAnimateLike(false), 400);
                        }
                    })
                    .catch(() => { });
            } else {
                fetch(`/backend/api/user/likes/${event.id}`, { credentials: 'include' })
                    .then(res => res.ok ? res.json() : Promise.reject())
                    .then(data => setIsLiked(data.liked))
                    .catch(() => { });
            }
        } else {
            setIsLiked(false);
        }
    }, [event.id, session?.id]);

    const handleLikeToggle = async () => {
        if (!session?.id) {
            localStorage.setItem('pending_like_event_id', String(event.id));
            setIsAuthModalOpen(true);
            return;
        }

        try {
            const res = await fetch(`/backend/api/user/likes/${event.id}`, {
                method: 'POST',
                credentials: 'include'
            });
            if (res.ok) {
                const data = await res.json();
                setIsLiked(data.liked);
                if (data.liked) {
                    // toast.success('Saved to liked events');
                    setAnimateLike(true);
                    setTimeout(() => setAnimateLike(false), 400);
                } else {
                    // toast.success('Removed from saved events');
                }
            } else {
                toast.error('Failed to update saved events.');
            }
        } catch (err) {
            console.error('Failed to toggle like on backend:', err);
            toast.error('Failed to update saved events.');
        }
    };

    const getShortShareUrl = async (): Promise<string> => {
        if (event.short_url) {
            return event.short_url;
        }
        try {
            const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'https://consolebackendserver.ticpin.in').replace(/\/$/, '');
            const target = event.slug || event.id;
            if (target) {
                const res = await fetch(`${apiBase}/api/short-links/events/${encodeURIComponent(target)}`);
                if (res.ok) {
                    const data = await res.json();
                    if (data?.short_url) {
                        return data.short_url;
                    }
                }
            }
        } catch (e) {
            console.error('Failed to fetch short link:', e);
        }
        return window.location.href;
    };

    const handleShare = async () => {
        const shareUrl = await getShortShareUrl();
        const location = (event.city || event.venue_name || '').trim();
        const displayTitle = location ? `${event.name} | ${location}` : event.name;
        const shareText = `Check out ${displayTitle} on Ticpin!`;
        if (navigator.share) {
            try {
                await navigator.share({
                    title: displayTitle,
                    text: shareText,
                    url: shareUrl
                });
            } catch (err: any) {
                if (err.name !== 'AbortError') {
                    copyToClipboard(shareUrl);
                }
            }
        } else {
            copyToClipboard(shareUrl);
        }
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text)
            .then(() => {
                toast.success('Link copied to clipboard!');
            })
            .catch(() => {
                toast.error('Failed to copy link.');
            });
    };

    const handleBook = () => {
        if (isServerOffline()) {
            toast.error('Server is currently offline. We will be back in a few minutes!');
            return;
        }
        if (closedBooking) {
            if (isSoldOut) {
                toast.error('These tickets are currently sold out. Please select another event or category.');
            } else if (bookingStatus.notOpenedYet) {
                toast.error('Ticket sales for this event have not opened yet.');
            } else {
                toast.error('Booking for this event is closed!');
            }
            return;
        }
        if (!session) {
            setIsAuthModalOpen(true);
            return;
        }
        const targetSlug = event.slug || slugify(event.name);
        if (event.is_layout_based) {
            router.push(`/events/${targetSlug}/book`);
        } else {
            router.push(`/events/${targetSlug}/book/tickets/all`);
        }
    };

    const toggleAccordion = (section: string) => {
        setOpenAccordion(openAccordion === section ? null : section);
    };

    // Format date nicely
    const formattedDate = useMemo(() => {
        if (!event.date) return 'Date TBA';
        return formatEventDateUTC(event.date);
    }, [event.date]);

    // Format date nicely with day of week
    const fullFormattedDate = useMemo(() => {
        if (!event.date) return 'Date TBA';
        return formatEventDateUTCWithDay(event.date, true, event.timezone || 'Asia/Kolkata');
    }, [event.date]);

    const minPrice = useMemo(() => getMinPrice(event, bookedMap), [event, bookedMap]);
    const displayTime = formatTime(event.time) || 'Time TBA';
    const displayPrice = minPrice > 0 ? `₹${minPrice}` : 'FREE';

    const displayGatesOpenTime = useMemo(() => {
        if (!event.time) return 'TBA';
        try {
            const startMins = parseEventTimeToMinutes(event.time);
            if (startMins === null) return formatTime(event.time) || 'TBA';
            let h = Math.floor(startMins / 60);
            let m = startMins % 60;

            let subtractMins = 0;
            if (event.guide?.gates_open_before) {
                const val = event.guide.gates_open_before_value ?? 0;
                const unit = (event.guide.gates_open_before_unit || 'Minutes').toLowerCase();
                if (unit.startsWith('hour')) {
                    subtractMins = val * 60;
                } else {
                    subtractMins = val;
                }
            }

            let totalMins = h * 60 + m - subtractMins;
            if (totalMins < 0) totalMins += 24 * 60;

            const newH = Math.floor(totalMins / 60) % 24;
            const newM = totalMins % 60;

            const ampm = newH >= 12 ? 'PM' : 'AM';
            const h12 = newH % 12 || 12;
            const mm = newM.toString().padStart(2, '0');
            return `${h12}:${mm} ${ampm}`;
        } catch {
            return formatTime(event.time) || 'TBA';
        }
    }, [event.time, event.guide?.gates_open_before, event.guide?.gates_open_before_value, event.guide?.gates_open_before_unit]);

    const displayEndTime = useMemo(() => {
        if (!event.time) return 'TBA';
        try {
            const startMins = parseEventTimeToMinutes(event.time);
            if (startMins === null) return 'TBA';
            let h = Math.floor(startMins / 60);
            let m = startMins % 60;

            let durationMins = 0;
            const dur = (event.duration || '').toLowerCase();
            const hMatch = dur.match(/([\d.]+)\s*(?:hours?|hrs?|h)(?![a-z])/);
            const mMatch = dur.match(/(\d+)\s*(?:minutes?|mins?|m)(?![a-z])/);
            if (hMatch) durationMins += parseFloat(hMatch[1]) * 60;
            if (mMatch) durationMins += parseInt(mMatch[1], 10);
            if (durationMins <= 0) {
                const plain = dur.match(/^\s*(\d+)\s*$/);
                if (plain) durationMins = parseInt(plain[1], 10);
            }

            if (durationMins <= 0) return 'TBA';

            let totalMins = h * 60 + m + durationMins;
            const newH = Math.floor(totalMins / 60) % 24;
            const newM = Math.round(totalMins % 60);

            const ampm = newH >= 12 ? 'PM' : 'AM';
            const h12 = newH % 12 || 12;
            const mm = newM.toString().padStart(2, '0');
            return `${h12}:${mm} ${ampm}`;
        } catch {
            return 'TBA';
        }
    }, [event.time, event.duration]);

    const languages = event.guide?.languages?.join(', ') || event.language || null;
    const minAge = event.guide?.min_age ?? event.age_limit ?? null;
    const ticketRequiredAboveAge = event.guide?.ticket_required_above_age ?? null;

    const processedDesc = useMemo(() => {
        if (!event.description) return { html: '', plain: '', isLong: false };
        let sanitized = DOMPurify.sanitize(event.description);
        // Strip card border styling and wrapper boxes if pasted into rich text
        sanitized = sanitized
            .replace(/<section[^>]*class="[^"]*border[^"]*"[^>]*>/gi, '<section>')
            .replace(/style="[^"]*border[^"]*"/gi, '')
            .replace(/style="[^"]*box-shadow[^"]*"/gi, '');
        const plainText = sanitized.replace(/<[^>]+>/g, '').trim();
        return {
            html: sanitized,
            plain: plainText,
            isLong: plainText.length > 200
        };
    }, [event.description]);

    const googleMapUrl = useMemo(() => {
        const raw = event.google_map_link?.trim();
        if (raw) {
            try {
                const u = new URL(raw);
                if (u.protocol === 'https:' || u.protocol === 'http:') return raw;
            } catch { /* fall through to search URL */ }
        }
        const query = event.venue_address || event.venue_name || event.city;
        return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
    }, [event.google_map_link, event.venue_address, event.venue_name, event.city]);

    const eventTags = useMemo(() => {
        const tags: string[] = [];
        if (event.category) tags.push(event.category);
        if (event.event_category && event.event_category !== event.category) tags.push(event.event_category);
        if (event.language) tags.push(event.language);
        if (event.age_limit) tags.push(event.age_limit);
        if (event.guide?.venue_type) tags.push(event.guide.venue_type);
        if (event.guide?.audience_type) tags.push(event.guide.audience_type);
        return tags.map(t => t.toUpperCase());
    }, [event.category, event.event_category, event.language, event.age_limit, event.guide?.venue_type, event.guide?.audience_type]);

    return (
        <div className="min-h-screen w-full bg-[#EAEAEA] font-sans selection:bg-[#866BFF]/20 overflow-x-hidden relative" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
            {/* 1. Top Image Section - 10.1 1 */}
            <div className="fixed top-0 left-0 w-full aspect-[3/4] bg-[#110D2C] z-0">
                {event.portrait_image_url || event.landscape_image_url ? (
                    event.card_video_url ? (
                        <div
                            ref={topCarouselRef}
                            onScroll={handleCarouselScroll}
                            className="w-full h-full flex overflow-x-auto snap-x snap-mandatory scrollbar-hide"
                        >
                            {/* Slide 1: Video */}
                            <div className="w-full h-full flex-shrink-0 snap-center relative">
                                <video
                                    src={event.card_video_url.startsWith('.') ? event.card_video_url.substring(1) : event.card_video_url}
                                    loop
                                    muted={isMuted}
                                    autoPlay
                                    playsInline
                                    className="w-full h-full object-cover"
                                />
                            </div>
                            {/* Slide 2: Image */}
                            <div className="w-full h-full flex-shrink-0 snap-center relative">
                                <img
                                    src={(event.portrait_image_url || event.landscape_image_url!).startsWith('.') ? (event.portrait_image_url || event.landscape_image_url!).substring(1) : (event.portrait_image_url || event.landscape_image_url!)}
                                    alt={event.name}
                                    className="w-full h-full object-cover"
                                />
                            </div>
                        </div>
                    ) : (
                        <img
                            src={(event.portrait_image_url || event.landscape_image_url!).startsWith('.') ? (event.portrait_image_url || event.landscape_image_url!).substring(1) : (event.portrait_image_url || event.landscape_image_url!)}
                            alt={event.name}
                            className="w-full h-full object-cover"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                        />
                    )
                ) : (
                    <div className="w-full h-full p-6 flex flex-col items-center justify-center relative bg-[#110D2C]">
                        {/* Reusing the fancy background from MobileHome */}
                        <div className="absolute inset-0 opacity-40">
                            <div className="absolute top-[-20%] left-[-20%] w-[140%] h-[140%] bg-[radial-gradient(circle_at_30%_30%,#DFFF00_0%,transparent_40%),radial-gradient(circle_at_70%_70%,#5331EA_0%,transparent_50%),radial-gradient(circle_at_90%_20%,#DFFF00_0%,transparent_30%)] blur-[80px]" />
                        </div>
                        <div className="relative z-10 flex flex-col items-center px-6">
                            <h1 className="text-[32px] font-black text-[#DFFF00] italic leading-[1] tracking-tighter uppercase text-center"
                                style={{
                                    fontFamily: "var(--font-anek-tamil-condensed), sans-serif",
                                    transform: 'skewX(-16deg) scaleY(1.3)',
                                    textShadow: '0 0 15px rgba(223, 255, 0, 0.5)'
                                }}>
                                {event.name}
                            </h1>
                            <p className="text-white/80 text-sm mt-3 font-semibold tracking-widest uppercase">Ticpin Events</p>
                        </div>
                    </div>
                )}

                {/* Overlaid Buttons */}
                <div className="absolute top-6 left-4 z-20">
                    <button
                        onClick={handleBack}
                        className="w-[31px] h-[31px] bg-white rounded-full flex items-center justify-center shadow-md active:scale-90 transition-transform"
                    >
                        <ChevronLeft size={20} className="text-black" />
                    </button>
                </div>

                <div className="absolute top-6 right-4 flex gap-3 z-20">
                    {event.card_video_url && (
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsMuted(prev => !prev);
                            }}
                            className="w-[31px] h-[31px] bg-white rounded-full flex items-center justify-center shadow-md active:scale-90 transition-transform"
                            aria-label={isMuted ? "Unmute" : "Mute"}
                        >
                            {isMuted ? <VolumeX size={16} className="text-black" /> : <Volume2 size={16} className="text-black" />}
                        </button>
                    )}
                    <button
                        onClick={handleLikeToggle}
                        className={`w-[31px] h-[31px] bg-white rounded-full flex items-center justify-center shadow-md transition-all duration-300 ${animateLike ? 'scale-125 rotate-12 bg-red-50' : 'active:scale-90'
                            }`}
                    >
                        <img
                            src="/mobile_icons/event clicking/Vector 1.svg"
                            alt="Like"
                            className={`w-4 h-4 transition-all duration-300 ${animateLike ? 'animate-bounce' : ''}`}
                            style={{ filter: isLiked ? 'invert(27%) sepia(100%) saturate(7000%) hue-rotate(0deg) brightness(95%) contrast(110%)' : 'none' }}
                        />
                    </button>
                    <button onClick={handleShare} className="w-[31px] h-[31px] bg-white rounded-full flex items-center justify-center shadow-md active:scale-90 transition-transform">
                        <img src="/mobile_icons/event clicking/share.svg" className="w-4 h-4" alt="Share" />
                    </button>
                </div>

                {/* Progress Indicators - Ellipse 32, 33 */}
                {event.card_video_url && (
                    <div className="absolute bottom-[24px] left-0 right-0 flex justify-center gap-1.5 z-20">
                        <div className={`w-1.5 h-1.5 rounded-full transition-all duration-300 ${activeSlide === 0 ? 'bg-white scale-125' : 'bg-white/50'}`} />
                        <div className={`w-1.5 h-1.5 rounded-full transition-all duration-300 ${activeSlide === 1 ? 'bg-white scale-125' : 'bg-white/50'}`} />
                    </div>
                )}
            </div>

            {/* 2. Content Section - Rectangle 320 */}
            <div className="relative z-10 w-full bg-white rounded-t-[15px] px-6 pt-6 pb-[115px] mt-[calc(100vw*4/3-11px)] min-h-[calc(100vh-100vw*4/3+11px)] shadow-sm">
                {/* Event Name & Date */}
                <div className="mb-6">
                    <h1 className="text-[20px] font-semibold text-black mb-1  tracking-tight" style={{ lineHeight: '22px' }}>
                        {event.name}
                    </h1>
                    <p className="text-[15px] font-medium text-[#5331EA]" style={{ lineHeight: '16px' }}>
                        {formattedDate} {displayTime}
                    </p>
                </div>

                {/* Venue & Gates Open */}
                <div className="space-y-4 mb-6">
                    <div
                        onClick={() => googleMapUrl && window.open(googleMapUrl, '_blank', 'noopener,noreferrer')}
                        className={`flex items-start justify-between group ${googleMapUrl ? 'cursor-pointer' : ''}`}
                    >
                        <div className="flex items-start gap-4 flex-1 min-w-0 pr-2">
                            <div className="w-10 h-10 bg-[#E4E4E4] rounded-[10px] flex items-center justify-center shrink-0">
                                <MapPin size={20} className="text-black opacity-70" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-[15px] font-medium text-black leading-tight break-words">
                                    {(() => {
                                        const firstPart = event.venue_address ? event.venue_address.split(',')[0].trim() : event.venue_name;
                                        if (firstPart && event.city) {
                                            return `${firstPart} | ${event.city}`;
                                        }
                                        return firstPart || event.city || 'Venue TBA';
                                    })()}
                                </p>
                                <p className="text-[10px] font-medium text-[#686868]  tracking-wider break-words mt-1">{event.venue_address || 'Location TBA'}</p>
                            </div>
                        </div>
                        <ChevronRight size={18} className="text-[#686868] shrink-0 mt-3" />
                    </div>

                    <div className="w-full h-[0.5px] bg-[#AEAEAE]" />
                    <div
                        onClick={() => setIsTimelineOpen(true)}
                        className="flex items-start justify-between group cursor-pointer"
                    >
                        <div className="flex items-start gap-4 flex-1 min-w-0 pr-2">
                            <div className="w-10 h-10 bg-[#E4E4E4] rounded-[10px] flex items-center justify-center shrink-0">
                                <Clock size={20} className="text-black opacity-70" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-[15px] font-medium text-black leading-tight">Gates Open: {displayGatesOpenTime}</p>
                                <p className="text-[10px] font-medium text-[#686868]  tracking-wider mt-1">View full schedule & timeline</p>
                            </div>
                        </div>
                        <ChevronRight size={18} className="text-[#686868] shrink-0 mt-3" />
                    </div>
                </div>

                {/* Active Event Offers */}
                {offers && offers.length > 0 && (
                    <div className="mb-8">
                        <div className="flex items-center justify-between mb-3">
                            <h2 className="text-[20px] font-semibold text-black" style={{ lineHeight: '22px' }}>Event Offers</h2>
                        </div>
                        <div className="space-y-3">
                            {offers.filter((offer) => !offer.valid_until || new Date(offer.valid_until).getTime() > Date.now()).map((offer) => (
                                <div
                                    key={offer.id}
                                    className="relative overflow-hidden rounded-[14px] border border-purple-200/80 p-4 shadow-sm bg-[#FAF8FF]"
                                >
                                    {offer.image && /^https?:\/\//i.test(offer.image) && (
                                        <div
                                            className="absolute inset-0 bg-cover bg-center pointer-events-none opacity-25"
                                            style={{ backgroundImage: `url(${offer.image})` }}
                                        />
                                    )}
                                    <div className="relative flex items-center gap-3.5">
                                        <div className="w-11 h-11 rounded-[10px] bg-[#866BFF] text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-sm">
                                            {offer.discount_type === 'percent' ? `${offer.discount_value}%` : `₹${offer.discount_value}`}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-[15px] font-semibold text-black truncate">{offer.title}</h3>
                                                <span className="text-[10px] bg-green-100 text-green-700 font-bold px-1.5 py-0.5 rounded">
                                                    {offer.discount_type === 'percent' ? `${offer.discount_value}% OFF` : `₹${offer.discount_value} OFF`}
                                                </span>
                                            </div>
                                            {offer.description && (
                                                <p className="text-[12px] text-[#686868] mt-0.5 line-clamp-2">{offer.description}</p>
                                            )}
                                            <p className="text-[11px] text-[#686868] mt-1">
                                                Auto-applied at checkout{offer.valid_until ? ` • Valid until ${new Date(offer.valid_until).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}` : ''}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* About the event */}
                <div className="mb-8">
                    <h2 className="text-[20px] font-semibold text-black mb-2" style={{ lineHeight: '22px' }}>About the event</h2>

                    {processedDesc.plain && (
                        <div
                            className={`text-[14px] text-zinc-600 font-medium leading-relaxed mb-2 ${!showFullDesc && processedDesc.isLong ? 'line-clamp-4' : ''}`}
                            dangerouslySetInnerHTML={{ __html: processedDesc.html }}
                        />
                    )}
                    {processedDesc.isLong && (
                        <button
                            onClick={() => setShowFullDesc(!showFullDesc)}
                            className="text-[15px] font-semibold text-black flex items-center gap-1 leading-none mt-1"
                        >
                            {showFullDesc ? 'Show less' : 'Read more'}
                            <ChevronRight size={12} className="text-black transform translate-y-[0.5px]" />
                        </button>
                    )}
                </div>

                {event.gallery_urls && event.gallery_urls.length > 0 && (
                    <div className="mb-8">
                        <h2 className="text-[20px] font-semibold text-black mb-3" style={{ lineHeight: '22px' }}>Gallery</h2>
                        <div className="flex gap-3 overflow-x-auto pb-2">
                            {event.gallery_urls.map((src, i) => (
                                <img key={i} src={src} alt={`Gallery ${i}`} className="h-28 w-40 object-cover rounded-[12px] shrink-0" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                            ))}
                        </div>
                    </div>
                )}

                {/* Things to Know */}
                {(ticketRequiredAboveAge !== null || minAge !== null || event.guide?.is_kid_friendly !== undefined || event.guide?.is_pet_friendly !== undefined || languages || (event.guide?.facilities && event.guide.facilities.length > 0) || (event.prohibited_items && event.prohibited_items.length > 0)) && (
                    <div className="mb-8">
                        <h2 className="text-[20px] font-semibold text-black mb-3" style={{ lineHeight: '22px' }}>Things to Know</h2>
                        <div className="space-y-4 mb-2">
                            {ticketRequiredAboveAge !== null && ticketRequiredAboveAge !== undefined && (
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 bg-[#E4E4E4] rounded-[10px] flex items-center justify-center shrink-0">
                                        <Ticket size={20} className="text-black opacity-70" />
                                    </div>
                                    <p className="text-[15px] font-medium text-black">
                                        {ticketRequiredAboveAge === 0 ? 'Ticket required for all' : `Ticket needed for ages ${ticketRequiredAboveAge} and above`}
                                    </p>
                                </div>
                            )}
                            {ticketRequiredAboveAge === null && minAge !== null && minAge !== undefined && (
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 bg-[#E4E4E4] rounded-[10px] flex items-center justify-center shrink-0">
                                        <svg className="w-5 h-5 text-black opacity-70" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                                        </svg>
                                    </div>
                                    <p className="text-[15px] font-medium text-black">
                                        {minAge === 0 ? 'Entry allowed for all ages' : `Entry allowed for ages ${minAge}+`}
                                    </p>
                                </div>
                            )}
                            {ticketRequiredAboveAge === null && minAge === null && event.guide?.is_kid_friendly !== undefined && (
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 bg-[#E4E4E4] rounded-[10px] flex items-center justify-center shrink-0">
                                        <svg className="w-5 h-5 text-black opacity-70" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                            <circle cx="12" cy="12" r="10" />
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
                                        </svg>
                                    </div>
                                    <p className="text-[15px] font-medium text-black">
                                        {event.guide.is_kid_friendly ? 'Kid friendly' : 'Not kid friendly'}
                                    </p>
                                </div>
                            )}
                        </div>
                        <button
                            onClick={() => setIsThingsToKnowOpen(true)}
                            className="text-[15px] font-semibold text-black flex items-center gap-1 leading-none"
                        >
                            Read more
                            <ChevronRight size={12} className="text-black transform translate-y-[0.5px]" />
                        </button>
                    </div>
                )}

                {/* More Section */}
                <div className="space-y-4 mb-6 mt-8">
                    <h2 className="text-[20px] font-semibold text-black" style={{ lineHeight: '22px' }}>More</h2>
                    <div className="space-y-4">
                        {/* FAQs Drawer Button */}
                        <div>
                            <button
                                onClick={() => setIsFaqOpen(true)}
                                className="w-full h-[61px] border border-[#686868] rounded-[15px] flex items-center justify-between px-5 active:scale-[0.99] transition-all"
                            >
                                <span className="text-[15px] font-semibold text-black">Frequently Asked Questions</span>
                                <ChevronRight size={20} className="text-[#686868]" />
                            </button>
                        </div>

                        {/* Terms Drawer Button */}
                        <div>
                            <button
                                onClick={() => setIsTermsOpen(true)}
                                className="w-full h-[61px] border border-[#686868] rounded-[15px] flex items-center justify-between px-5 active:scale-[0.99] transition-all"
                            >
                                <span className="text-[15px] font-semibold text-black">Event Terms & Conditions</span>
                                <ChevronRight size={20} className="text-[#686868]" />
                            </button>
                        </div>
                    </div>
                </div>

                {/* Ask Anything AI */}
                <div className="flex justify-center mb-6">
                    <div className="p-[1px] bg-gradient-to-r from-[#866BFF] to-[#B26BE9] rounded-full">
                        <button 
                            onClick={() => setIsAiChatOpen(true)}
                            className="flex items-center justify-center gap-2 px-6 h-[44px] w-[170px] bg-white rounded-full active:scale-95 transition-all"
                        >
                            <img src="/mobile_icons/event clicking/Vector.svg" className="w-[20px] h-[20px]" alt="AI" />
                            <span className="text-[17px] font-semibold bg-gradient-to-r from-[#866BFF] to-[#B26BE9] bg-clip-text text-transparent whitespace-nowrap">Ask anything</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Sticky Footer */}
            {!isTimelineOpen && !isThingsToKnowOpen && !isFaqOpen && !isTermsOpen && !isAiChatOpen && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-48px)] h-[83px] bg-[#F5F5F5] rounded-[40px] flex items-center justify-between px-8 z-[100]">
                    <div className="flex items-center gap-1.5">
                        {isSoldOut ? (
                            <span className="text-[18px] font-bold text-red-600 uppercase">SOLD OUT</span>
                        ) : (
                            <>
                                <span className="text-[18px] font-semibold text-black uppercase">{displayPrice}</span>
                                {displayPrice !== 'FREE' && (
                                    <span className="text-[12px] font-medium text-[#686868]">onwards</span>
                                )}
                            </>
                        )}
                    </div>
                    <button
                        onClick={handleBook}
                        disabled={closedBooking}
                        className={`h-[51px] rounded-[40px] font-medium active:scale-95 transition-all flex items-center justify-center px-4 ${closedBooking
                            ? 'bg-[#CCCCCC] text-[#666666] cursor-not-allowed text-[14px] font-bold leading-tight text-center min-w-[138px] max-w-[180px]'
                            : 'bg-black text-white text-[18px] w-[138px]'
                            }`}
                    >
                        {bookingStatus.text}
                    </button>
                </div>
            )}

            {/* 1. Schedule and Timeline Bottom Sheet */}
            {isTimelineOpen && (
                <div className="fixed inset-0 z-50 flex items-end justify-center">
                    {/* Backdrop */}
                    <div
                        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-300"
                        onClick={() => setIsTimelineOpen(false)}
                    />

                    {/* Sheet Content */}
                    <div
                        ref={timelineSheetRef}
                        onTouchStart={handleTimelineTouchStart}
                        onTouchMove={handleTimelineTouchMove}
                        onTouchEnd={handleTimelineTouchEnd}
                        style={{
                            transform: `translateY(${timelineTouchTranslation}px)`,
                            transition: timelineTouchStart === null ? 'transform 0.3s ease-out' : 'none'
                        }}
                        className="relative w-full bg-white rounded-t-[30px] p-6 pb-10 z-10 max-h-[85vh] overflow-y-auto shadow-2xl transition-all animate-in slide-in-from-bottom"
                    >
                        {/* Drag indicator / top bar */}
                        <div className="w-12 h-1.5 bg-zinc-200 rounded-full mx-auto mb-6" />

                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-[20px] font-semibold text-black tracking-tight" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                Schedule and timeline
                            </h3>
                            <button
                                onClick={() => setIsTimelineOpen(false)}
                                className="w-[30px] h-[30px] rounded-full flex items-center justify-center active:scale-90 transition-transform"
                            >
                                <X size={16} className="text-black" />
                            </button>
                        </div>

                        {/* Event Date Header */}
                        <div className="flex items-center gap-3 mb-8">
                            <div className="w-9 h-9 bg-[#E4E4E4] rounded-[10px] flex items-center justify-center shrink-0">
                                <Calendar size={18} className="text-black opacity-70" />
                            </div>
                            <span className="text-[16px] font-semibold text-black" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                {fullFormattedDate}
                            </span>
                        </div>

                        {/* Timeline List */}
                        <div className="space-y-0 pl-1">
                            {/* Gates Open */}
                            <div className="flex gap-4 items-start relative pb-8">
                                <div className="absolute top-6 bottom-0 left-[11px] w-[2px] bg-[#10B981]" />
                                <div className="w-6 h-6 rounded-full bg-[#10B981] text-white flex items-center justify-center shrink-0 z-10 shadow-sm shadow-emerald-500/30">
                                    <Check size={14} className="stroke-[3]" />
                                </div>
                                <div className="flex justify-between w-full items-center pl-2">
                                    <span className="text-[16px] font-medium text-black" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>Gates open</span>
                                    <span className="text-[16px] font-semibold text-black" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>{displayGatesOpenTime}</span>
                                </div>
                            </div>

                            {/* Event Starts */}
                            <div className="flex gap-4 items-start relative pb-8">
                                <div className="absolute top-6 bottom-0 left-[11px] w-[2px] bg-zinc-200" />
                                <div className="w-6 h-6 rounded-full border-2 border-zinc-400 bg-white flex items-center justify-center shrink-0 z-10" />
                                <div className="flex justify-between w-full items-center pl-2">
                                    <span className="text-[16px] font-medium text-zinc-500" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>Event starts</span>
                                    <span className="text-[16px] font-semibold text-zinc-500" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>{displayTime}</span>
                                </div>
                            </div>

                            {/* Event Ends */}
                            <div className="flex gap-4 items-start relative">
                                <div className="w-6 h-6 rounded-full border-2 border-zinc-400 bg-white flex items-center justify-center shrink-0 z-10" />
                                <div className="flex justify-between w-full items-center pl-2">
                                    <span className="text-[16px] font-medium text-zinc-500" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>Event ends</span>
                                    <span className="text-[16px] font-semibold text-zinc-500" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>{displayEndTime}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 2. Things to Know Bottom Sheet */}
            {isThingsToKnowOpen && (
                <div className="fixed inset-0 z-50 flex items-end justify-center">
                    {/* Backdrop */}
                    <div
                        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-300"
                        onClick={() => setIsThingsToKnowOpen(false)}
                    />

                    {/* Sheet Content */}
                    <div
                        ref={thingsSheetRef}
                        onTouchStart={handleThingsTouchStart}
                        onTouchMove={handleThingsTouchMove}
                        onTouchEnd={handleThingsTouchEnd}
                        style={{
                            transform: `translateY(${thingsTouchTranslation}px)`,
                            transition: thingsTouchStart === null ? 'transform 0.3s ease-out' : 'none'
                        }}
                        className="relative w-full bg-white rounded-t-[30px] p-6 pb-10 z-10 max-h-[85vh] overflow-y-auto shadow-2xl transition-all animate-in slide-in-from-bottom"
                    >
                        {/* Drag indicator / top bar */}
                        <div className="w-12 h-1.5 bg-zinc-200 rounded-full mx-auto mb-6" />

                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-[20px] font-semibold text-black tracking-tight" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                Things to know
                            </h3>
                            <button
                                onClick={() => setIsThingsToKnowOpen(false)}
                                className="w-[30px] h-[30px] rounded-full flex items-center justify-center active:scale-90 transition-transform"
                            >
                                <X size={16} className="text-black" />
                            </button>
                        </div>

                        <div className="space-y-6">
                            {/* EVENT INFO Section */}
                            {(ticketRequiredAboveAge !== null || minAge !== null || event.guide?.is_kid_friendly !== undefined || event.guide?.is_pet_friendly !== undefined || languages) && (
                                <div>
                                    <h4 className="text-[11px] font-bold text-zinc-400 tracking-wider uppercase mb-3" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                        EVENT INFO
                                    </h4>
                                    <div className="space-y-4">
                                        {/* Ticket Required Age */}
                                        {ticketRequiredAboveAge !== null && ticketRequiredAboveAge !== undefined && (
                                            <div className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                                <Ticket size={20} className="text-black shrink-0" />
                                                <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                    {ticketRequiredAboveAge === 0 ? 'Ticket required for all' : `Ticket needed for ages ${ticketRequiredAboveAge} and above`}
                                                </span>
                                            </div>
                                        )}

                                        {/* Min Age Entry */}
                                        {minAge !== null && minAge !== undefined && (
                                            <div className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                                <svg className="w-5 h-5 text-black shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                                                </svg>
                                                <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                    {minAge === 0 ? 'Entry allowed for all ages' : `Entry allowed for ages ${minAge}+`}
                                                </span>
                                            </div>
                                        )}

                                        {/* Kid Friendly */}
                                        {event.guide?.is_kid_friendly !== undefined && (
                                            <div className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                                <svg className="w-5 h-5 text-black shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <circle cx="12" cy="12" r="10" />
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
                                                </svg>
                                                <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                    {event.guide.is_kid_friendly ? 'Kid friendly' : 'Not kid friendly'}
                                                </span>
                                            </div>
                                        )}

                                        {/* Pet Friendly */}
                                        {event.guide?.is_pet_friendly !== undefined && (
                                            <div className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                                <svg className="w-5 h-5 text-black shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <circle cx="12" cy="12" r="10" />
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 8l8 8" />
                                                </svg>
                                                <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                    {event.guide.is_pet_friendly ? 'Pets allowed' : 'Pets not allowed'}
                                                </span>
                                            </div>
                                        )}

                                        {/* Language */}
                                        {languages && (
                                            <div className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                                <svg className="w-5 h-5 text-black shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 0c-.439 1.891-1.357 3.598-2.622 5.053M12 20a8 8 0 100-16 8 8 0 000 16z" />
                                                </svg>
                                                <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                    Language: {languages}
                                                </span>
                                            </div>
                                        )}

                                        {event.timezone && (
                                            <div className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                                <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                    Timezone: {event.timezone}
                                                </span>
                                            </div>
                                        )}

                                        {event.event_end_date && (
                                            <div className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                                <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                    Ends: {new Date(event.event_end_date).toLocaleString('en-IN', { timeZone: event.timezone || 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {event.prohibited_items && event.prohibited_items.length > 0 && (
                                <div>
                                    <h4 className="text-[11px] font-bold text-zinc-400 tracking-wider uppercase mb-3" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                        PROHIBITED ITEMS
                                    </h4>
                                    {event.prohibited_items.map((item, idx) => (
                                        <div key={idx} className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                            <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                {item}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* AMENITIES Section */}
                            {event.guide?.facilities && event.guide.facilities.length > 0 && (
                                <div>
                                    <h4 className="text-[11px] font-bold text-zinc-400 tracking-wider uppercase mb-3" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                        AMENITIES
                                    </h4>
                                    {event.guide.facilities.map((fac, idx) => (
                                        <div key={idx} className="flex items-center gap-4 py-2.5 border-b border-zinc-100 last:border-0">
                                            {getAmenityIcon(fac)}
                                            <span className="text-[15px] font-medium text-zinc-800" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                                {fac}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* 3. Frequently Asked Questions Bottom Sheet */}
            {isFaqOpen && (
                <div className="fixed inset-0 z-50 flex items-end justify-center">
                    {/* Backdrop */}
                    <div
                        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-300"
                        onClick={() => setIsFaqOpen(false)}
                    />

                    {/* Sheet Content */}
                    <div
                        ref={faqSheetRef}
                        onTouchStart={handleFaqTouchStart}
                        onTouchMove={handleFaqTouchMove}
                        onTouchEnd={handleFaqTouchEnd}
                        style={{
                            transform: `translateY(${faqTouchTranslation}px)`,
                            transition: faqTouchStart === null ? 'transform 0.3s ease-out' : 'none'
                        }}
                        className="relative w-full bg-white rounded-t-[30px] p-6 pb-10 z-10 max-h-[85vh] shadow-2xl transition-all animate-in slide-in-from-bottom"
                    >
                        {/* Drag indicator / top bar */}
                        <div className="w-12 h-1.5 bg-zinc-200 rounded-full mx-auto mb-6" />

                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-[20px] font-semibold text-black tracking-tight" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                Frequently Asked Questions
                            </h3>
                            <button
                                onClick={() => setIsFaqOpen(false)}
                                className="w-[30px] h-[30px] rounded-full flex items-center justify-center active:scale-90 transition-transform"
                            >
                                <X size={16} className="text-black" />
                            </button>
                        </div>

                        {/* Scrollable list */}
                        <div ref={faqListRef} className="space-y-4 overflow-y-auto max-h-[60vh] pr-1 pb-6">
                            {event.faqs && event.faqs.length > 0 ? (
                                event.faqs.map((faq, idx) => (
                                    <div key={idx} className="bg-[#F5F5F5] rounded-[15px] p-5">
                                        <p className="text-[15px] font-bold text-black mb-1.5" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>{faq.question}</p>
                                        <p className="text-[14px] font-medium text-zinc-600 leading-relaxed" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>{faq.answer}</p>
                                    </div>
                                ))
                            ) : (
                                <div className="bg-[#F5F5F5] rounded-[15px] p-5 text-center">
                                    <p className="text-[14px] font-medium text-zinc-500" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>No FAQ available</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* 4. Event Terms & Conditions Bottom Sheet */}
            {isTermsOpen && (
                <div className="fixed inset-0 z-50 flex items-end justify-center">
                    {/* Backdrop */}
                    <div
                        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-300"
                        onClick={() => setIsTermsOpen(false)}
                    />

                    {/* Sheet Content */}
                    <div
                        ref={termsSheetRef}
                        onTouchStart={handleTermsTouchStart}
                        onTouchMove={handleTermsTouchMove}
                        onTouchEnd={handleTermsTouchEnd}
                        style={{
                            transform: `translateY(${termsTouchTranslation}px)`,
                            transition: termsTouchStart === null ? 'transform 0.3s ease-out' : 'none'
                        }}
                        className="relative w-full bg-white rounded-t-[30px] p-6 pb-10 z-10 max-h-[85vh] shadow-2xl transition-all animate-in slide-in-from-bottom"
                    >
                        {/* Drag indicator / top bar */}
                        <div className="w-12 h-1.5 bg-zinc-200 rounded-full mx-auto mb-6" />

                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-[20px] font-semibold text-black tracking-tight" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                Event Terms & Conditions
                            </h3>
                            <button
                                onClick={() => setIsTermsOpen(false)}
                                className="w-[30px] h-[30px] rounded-full flex items-center justify-center active:scale-90 transition-transform"
                            >
                                <X size={16} className="text-black" />
                            </button>
                        </div>

                        {/* Scrollable list */}
                        <div ref={termsListRef} className="space-y-4 overflow-y-auto max-h-[60vh] pr-1 pb-6">
                            {event.terms ? (
                                <div className="bg-[#F5F5F5] rounded-[15px] p-5">
                                    <p className="text-[14px] font-medium text-zinc-600 leading-relaxed whitespace-pre-wrap" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                        {event.terms}
                                    </p>
                                </div>
                            ) : null}
                            {event.event_instructions ? (
                                <div className="bg-[#F5F5F5] rounded-[15px] p-5">
                                    <p className="text-[14px] font-bold text-black mb-2" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>Event Instructions</p>
                                    <p className="text-[14px] font-medium text-zinc-600 leading-relaxed whitespace-pre-wrap" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                        {event.event_instructions}
                                    </p>
                                </div>
                            ) : null}
                            {!event.terms && !event.event_instructions ? (
                                <div className="bg-[#F5F5F5] rounded-[15px] p-5">
                                    <p className="text-[14px] font-medium text-zinc-600" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                        Event terms and conditions apply. Please check with the organizer or venue for specific guidelines.
                                    </p>
                                </div>
                            ) : null}
                        </div>
                    </div>
                </div>
            )}

            {/* 5. Ask AI Bottom Sheet */}
            {isAiChatOpen && (
                <div className="fixed inset-0 z-[120] flex items-end justify-center">
                    {/* Backdrop */}
                    <div
                        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity duration-300"
                        onClick={() => setIsAiChatOpen(false)}
                    />

                    {/* Sheet Content */}
                    <div
                        ref={aiChatSheetRef}
                        onTouchStart={handleAiChatTouchStart}
                        onTouchMove={handleAiChatTouchMove}
                        onTouchEnd={handleAiChatTouchEnd}
                        style={{
                            transform: `translateY(${aiChatTouchTranslation}px)`,
                            transition: aiChatTouchStart === null ? 'transform 0.3s ease-out' : 'none'
                        }}
                        className="relative w-full bg-white rounded-t-[30px] p-6 pb-10 z-10 h-[85vh] flex flex-col shadow-2xl transition-all animate-in slide-in-from-bottom"
                    >
                        {/* Drag indicator / top bar */}
                        <div className="w-12 h-1.5 bg-zinc-200 rounded-full mx-auto mb-4" />

                        <div className="flex justify-between items-center mb-4">
                            <div className="flex items-center gap-2">
                                <div className="p-1 bg-gradient-to-r from-[#866BFF] to-[#B26BE9] rounded-full">
                                    <div className="bg-white p-1 rounded-full">
                                        <img src="/mobile_icons/event clicking/Vector.svg" className="w-[16px] h-[16px]" alt="AI" />
                                    </div>
                                </div>
                                <h3 className="text-[18px] font-semibold text-black tracking-tight" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>
                                    Ask AI - Event Guide
                                </h3>
                            </div>
                            <button
                                onClick={() => setIsAiChatOpen(false)}
                                className="w-[30px] h-[30px] rounded-full flex items-center justify-center active:scale-90 transition-transform"
                            >
                                <X size={16} className="text-black" />
                            </button>
                        </div>

                        {/* Scrollable message area */}
                        <div 
                            ref={aiChatListRef} 
                            className="flex-1 overflow-y-auto pr-1 pb-4 space-y-4 scrollbar-hide"
                        >
                            {messages.map((msg) => (
                                <div
                                    key={msg.id}
                                    className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                                >
                                    <div
                                        className={`max-w-[80%] rounded-[20px] px-4 py-3 text-[14px] leading-relaxed font-medium ${
                                            msg.sender === 'user'
                                                ? 'bg-gradient-to-r from-[#866BFF] to-[#B26BE9] text-white rounded-tr-none'
                                                : 'bg-[#F2F2F7] text-black rounded-tl-none'
                                        }`}
                                        style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}
                                    >
                                        {msg.text || (
                                            <div className="flex items-center gap-1 py-1">
                                                <div className="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                                <div className="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                                <div className="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Default Suggestions pills */}
                        {defaultQuestions.length > 0 && (
                            <div className="mb-4">
                                <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-2" style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}>Suggested Questions</p>
                                <div className="flex flex-wrap gap-2">
                                    {defaultQuestions.map((q, idx) => (
                                        <button
                                            key={idx}
                                            onClick={() => handleSendMessage(q)}
                                            className="px-3.5 py-2 bg-zinc-50 border border-zinc-200 text-zinc-700 rounded-full text-[13px] font-semibold active:scale-95 transition-all text-left"
                                            style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}
                                        >
                                            {q}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Input Area */}
                        <form 
                            onSubmit={(e) => {
                                e.preventDefault();
                                handleSendMessage(inputText);
                            }}
                            className="flex items-center gap-2 border border-zinc-200 rounded-full p-1 pl-4 bg-zinc-50"
                        >
                            <input
                                type="text"
                                value={inputText}
                                onChange={(e) => setInputText(e.target.value)}
                                placeholder="Ask about this event..."
                                disabled={isSending}
                                className="flex-1 bg-transparent border-0 outline-none text-[14px] font-medium text-black placeholder-zinc-400 disabled:opacity-50 py-1.5"
                                style={{ fontFamily: 'var(--font-anek-latin), sans-serif' }}
                            />
                            <button
                                type="submit"
                                disabled={isSending || !inputText.trim()}
                                className="w-8 h-8 rounded-full bg-gradient-to-r from-[#866BFF] to-[#B26BE9] flex items-center justify-center text-white active:scale-90 disabled:opacity-40 transition-all shrink-0"
                            >
                                <ChevronUp size={20} />
                            </button>
                        </form>
                    </div>
                </div>
            )}

            <AuthModal
                isOpen={isAuthModalOpen}
                onClose={() => setIsAuthModalOpen(false)}
                onSuccess={() => {
                    setIsAuthModalOpen(false);
                    const targetSlug = event.slug || slugify(event.name);
                    if (event.is_layout_based) {
                        router.push(`/events/${targetSlug}/book`);
                    } else {
                        router.push(`/events/${targetSlug}/book/tickets/all`);
                    }
                }}
            />
        </div>
    );
}
