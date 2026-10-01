// Sub-structure for multiple tickets within a single booking Order
export type BookingTicket = {
  category: string;
  price: number;
  quantity: number;
};

// Unified Booking structure aligned with GORM models in booking.go
export type Booking = {
  id: string; // ID
  bookingId: string; // user-friendly booking ID
  organizerId: string;
  itemId: string; // event_id / play_id / dining_id
  userName: string;
  userEmail: string;
  userPhone: string;
  userId: string;
  venue: string;
  bookingType: 'Events' | 'Play' | 'Dining';
  itemName: string; // event_name / venue_name
  tickets: BookingTicket[];
  orderAmount: number;
  bookingFee: number;
  discountAmount: number;
  couponCode?: string;
  orderId?: string;
  grandTotal: number;
  refundAmount?: number;
  paymentId?: string;
  paymentGateway?: string;
  status: 'Successful' | 'Failed' | 'Cancelled';
  date: string; // booked_at timestamp string
  qrCodeHash?: string;
  checkedIn: boolean;
  checkedInAt?: string;
  isEmailSent?: boolean;

  // Account & Tax fields
  ticketPrice: number;
  platformFee: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  totalPayable: number;
  organizerState: string;
  transactionId?: string;
  paymentStatus?: string;
  receiptVerificationStatus: string;

  // Residency/Billing Details
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  nationality?: string;

  // Cancellation details
  cancelledAt?: string;
  refundId?: string;
  donationAmount?: number;
  penaltyAmount?: number; // cancellation fee
  refundDate?: string;
  cancelReason?: string;

  // Payout details
  payoutStatus: string; // 'none' | 'pending' | 'processed' | 'approved'
  commissionRate?: number;
  netPayout?: number;
  payoutRequestedAt?: string;
  payoutReason?: string;
  payoutProcessed?: boolean;
  payoutDate?: string;
  payoutApprovedAt?: string;
  manualPayout?: boolean;
  settlementId?: string;
  utrNumber?: string;

  adminNotes?: string[];
};

// Organizers list
export const mockOrganizers = [
  { id: 'org_1', name: 'Sunburn Festival Group', email: 'ops@sunburn.in', phone: '+91 99000 11223', vertical: 'events', itemCount: 2 },
  { id: 'org_2', name: 'Swarathma Music Collective', email: 'contact@swarathma.org', phone: '+91 99111 22334', vertical: 'events', itemCount: 1 },
  { id: 'org_3', name: 'Elite Sports Ltd', email: 'arena@elitesports.com', phone: '+91 99222 33445', vertical: 'play', itemCount: 2 },
  { id: 'org_4', name: 'Grand Hyatt Hotels', email: 'brunch@grandhyatt.com', phone: '+91 99333 44556', vertical: 'dining', itemCount: 2 }
];

export const mockItems = [
  { 
    id: 'item_ev_1', 
    organizerId: 'org_1', 
    name: 'Sunburn Arena - Alan Walker Tour', 
    venue: 'Elite Sports Arena', 
    dateTime: '2026-06-20 18:00', 
    priceRange: '₹1,500 - ₹5,000', 
    bookingCount: 1,
    location: 'Bangalore, Karnataka',
    imageUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=800&q=80',
    description: 'Experience the electric atmosphere of the global EDM star Alan Walker, live at the Elite Sports Arena. An audio-visual spectacle featuring hits like Faded, Alone, and Spectre.'
  },
  { 
    id: 'item_ev_2', 
    organizerId: 'org_1', 
    name: 'Sunburn Arena Guide', 
    venue: 'Sunburn Arena Gate 4', 
    dateTime: '2026-06-19 12:00', 
    priceRange: '₹3,000 - ₹8,500', 
    bookingCount: 4,
    location: 'Bangalore, Karnataka',
    imageUrl: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=800&q=80',
    description: 'Official venue guide and VIP fast-track entry access tickets for the Sunburn Arena Bangalore show.'
  },
  { 
    id: 'item_ev_3', 
    organizerId: 'org_2', 
    name: 'A.R. Rahman Live in Concert', 
    venue: 'Grand Hyatt Convention', 
    dateTime: '2026-06-20 19:30', 
    priceRange: '₹4,000 - ₹12,000', 
    bookingCount: 2,
    location: 'Mumbai, Maharashtra',
    imageUrl: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&w=800&q=80',
    description: 'Witness the legendary maestro A.R. Rahman perform his greatest hits live accompanied by a full symphony orchestra.'
  },
  { 
    id: 'item_pl_1', 
    organizerId: 'org_3', 
    name: 'PlayOn Turf A (Football)', 
    venue: 'PlayOn Football Turf', 
    dateTime: 'Daily Slots', 
    priceRange: '₹1,200/hr', 
    bookingCount: 1,
    location: 'Mumbai, Maharashtra',
    imageUrl: 'https://images.unsplash.com/photo-1431324155629-1a6edd1def2d?auto=format&fit=crop&w=800&q=80',
    description: 'Premium FIFA-grade 5-a-side AstroTurf booking slot with professional floodlights and changing rooms.'
  },
  { 
    id: 'item_pl_2', 
    organizerId: 'org_3', 
    name: 'PlayOn Turf B (Cricket)', 
    venue: 'PlayOn Football Turf', 
    dateTime: 'Daily Slots', 
    priceRange: '₹1,500/hr', 
    bookingCount: 0,
    location: 'Mumbai, Maharashtra',
    imageUrl: 'https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=800&q=80',
    description: 'Box-cricket turf facility with bowling machines and tournament-grade netting.'
  },
  { 
    id: 'item_dn_1', 
    organizerId: 'org_4', 
    name: 'Sunday Brunch & Buffet', 
    venue: 'Grand Hyatt Dining', 
    dateTime: 'Sundays 12:00 - 16:00', 
    priceRange: '₹3,500/guest', 
    bookingCount: 1,
    location: 'Bangalore, Karnataka',
    imageUrl: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=800&q=80',
    description: 'An exquisite multi-cuisine Sunday brunch spread featuring live cooking stations, seafood grills, and custom desserts.'
  },
  { 
    id: 'item_dn_2', 
    organizerId: 'org_4', 
    name: 'Chinese Gourmet Buffet', 
    venue: 'Grand Hyatt Dining', 
    dateTime: 'Saturdays 19:00 - 22:30', 
    priceRange: '₹4,000/guest', 
    bookingCount: 0,
    location: 'Bangalore, Karnataka',
    imageUrl: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=800&q=80',
    description: 'Authentic Cantonese and Sichuan fine-dining dinner buffet prepared by guest masterchefs.'
  }
];

// Comprehensive mock database mapped exactly to Go models/structs
export const initialMockBookings: Booking[] = [
  {
    id: 'BK-EV-9021',
    bookingId: 'TICKPIN-EV-9021-X',
    organizerId: 'org_1',
    itemId: 'item_ev_1',
    userName: 'Ramji B',
    userEmail: 'ramji@ticpin.in',
    userPhone: '+91 98765 43210',
    userId: 'usr_ramji_92',
    venue: 'Elite Sports Arena',
    bookingType: 'Events',
    itemName: 'Sunburn Arena - Alan Walker Tour',
    tickets: [
      { category: 'VIP Fan Pit', price: 3500, quantity: 2 }
    ],
    orderAmount: 7000,
    bookingFee: 250,
    discountAmount: 500,
    couponCode: 'WALKER2026',
    orderId: 'order_WALK9021',
    grandTotal: 8010,
    refundAmount: 0,
    paymentId: 'pay_OW918uHs9aJ',
    paymentGateway: 'Razorpay',
    status: 'Successful',
    date: '2026-06-20 18:22',
    qrCodeHash: 'TICKPIN_EV_AlanWalker_9021_88a',
    checkedIn: true,
    checkedInAt: '2026-06-20 19:30',
    ticketPrice: 7000,
    platformFee: 250,
    cgst: 630,
    sgst: 630,
    igst: 0,
    totalGst: 1260,
    totalPayable: 8010,
    organizerState: 'Karnataka',
    receiptVerificationStatus: 'verified',
    address: 'No 45, 3rd Cross, Indiranagar',
    city: 'Bangalore',
    state: 'Karnataka',
    pincode: '560038',
    nationality: 'Indian',
    payoutStatus: 'processed',
    commissionRate: 5.00,
    netPayout: 7609.50,
    settlementId: 'set_91823901',
    utrNumber: 'UTR9102830912',
    adminNotes: ['System: Booking processed successfully.', 'Staff: Checked in at Gate 2.']
  },
  {
    id: 'BK-EV-1102',
    bookingId: 'TICKPIN-EV-1102-Y',
    organizerId: 'org_2',
    itemId: 'item_ev_3',
    userName: 'John Doe',
    userEmail: 'john.doe@example.com',
    userPhone: '+91 91234 56789',
    userId: 'usr_john_44',
    venue: 'Grand Hyatt Convention',
    bookingType: 'Events',
    itemName: 'A.R. Rahman Live in Concert',
    tickets: [
      { category: 'Premium Balcony', price: 3500, quantity: 1 }
    ],
    orderAmount: 3500,
    bookingFee: 150,
    discountAmount: 0,
    grandTotal: 4280,
    paymentId: 'pay_OW920uHs9bB',
    paymentGateway: 'Razorpay',
    status: 'Successful',
    date: '2026-06-20 19:40',
    qrCodeHash: 'TICKPIN_EV_ARRahman_1102_12c',
    checkedIn: false,
    ticketPrice: 3500,
    platformFee: 150,
    cgst: 315,
    sgst: 315,
    igst: 0,
    totalGst: 630,
    totalPayable: 4280,
    organizerState: 'Karnataka',
    receiptVerificationStatus: 'pending',
    address: 'Flat 402, Sunset Vista',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
    nationality: 'Indian',
    payoutStatus: 'pending',
    commissionRate: 5.00,
    netPayout: 4066.00,
    adminNotes: ['System: Booking processed successfully.']
  },
  {
    id: 'BK-EV-4492',
    bookingId: 'TICKPIN-EV-4492-Z',
    organizerId: 'org_1',
    itemId: 'item_ev_2',
    userName: 'Alice Smith',
    userEmail: 'alice.smith@gmail.com',
    userPhone: '+91 88776 65544',
    userId: 'usr_alice_88',
    venue: 'Sunburn Arena Guide',
    bookingType: 'Events',
    itemName: 'Sunburn Arena Guide',
    tickets: [
      { category: 'VIP Fan Pit', price: 3500, quantity: 2 }
    ],
    orderAmount: 7000,
    bookingFee: 250,
    discountAmount: 0,
    grandTotal: 8510,
    paymentId: 'pay_OW911uHs9cK',
    paymentGateway: 'Razorpay',
    status: 'Cancelled',
    date: '2026-06-19 12:15',
    qrCodeHash: 'TICKPIN_EV_AlanWalker_4492_33f',
    checkedIn: false,
    ticketPrice: 7000,
    platformFee: 250,
    cgst: 630,
    sgst: 630,
    igst: 0,
    totalGst: 1260,
    totalPayable: 8510,
    organizerState: 'Karnataka',
    receiptVerificationStatus: 'verified',
    address: 'Park Avenue Residences, Tower C',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
    nationality: 'American',
    payoutStatus: 'none',
    cancelledAt: '2026-06-19 15:30',
    refundId: 'ref_90123019',
    refundDate: '2026-06-19 15:30',
    penaltyAmount: 1500,
    refundAmount: 7010,
    cancelReason: 'Customer requested cancellation via support due to flight delay.',
    adminNotes: ['System: Booking processed successfully.', 'Customer requested cancellation via support.', 'Staff: Cancelled & processed partial refund.']
  },
  {
    id: 'BK-EV-3382',
    bookingId: 'TICKPIN-EV-3382-A',
    organizerId: 'org_1',
    itemId: 'item_ev_2',
    userName: 'Priya Patel',
    userEmail: 'priya.patel@yahoo.com',
    userPhone: '+91 77665 54433',
    userId: 'usr_priya_11',
    venue: 'Sunburn Arena Guide',
    bookingType: 'Events',
    itemName: 'Sunburn Arena Guide',
    tickets: [
      { category: 'General Admission', price: 1500, quantity: 1 }
    ],
    orderAmount: 1500,
    bookingFee: 80,
    discountAmount: 150,
    couponCode: 'WELCOME150',
    grandTotal: 1700,
    status: 'Failed',
    date: '2026-06-20 21:05',
    checkedIn: false,
    ticketPrice: 1500,
    platformFee: 80,
    cgst: 135,
    sgst: 135,
    igst: 0,
    totalGst: 270,
    totalPayable: 1700,
    organizerState: 'Karnataka',
    receiptVerificationStatus: 'failed',
    payoutStatus: 'none',
    adminNotes: ['System: Payment initiation failed at checkout (3DS Verification Failed).']
  },
  {
    id: 'BK-PL-8842',
    bookingId: 'TICKPIN-PL-8842-B',
    organizerId: 'org_3',
    itemId: 'item_pl_1',
    userName: 'Bob Johnson',
    userEmail: 'bob.j@outlook.com',
    userPhone: '+91 99887 76655',
    userId: 'usr_bob_09',
    venue: 'PlayOn Football Turf',
    bookingType: 'Play',
    itemName: 'PlayOn Turf A (Football)',
    tickets: [
      { category: 'Football Hourly Slot', price: 1200, quantity: 1 }
    ],
    orderAmount: 1200,
    bookingFee: 50,
    discountAmount: 0,
    grandTotal: 1466,
    paymentId: 'pay_OW925uHs9eE',
    paymentGateway: 'Razorpay',
    status: 'Successful',
    date: '2026-06-20 23:10',
    qrCodeHash: 'TICKPIN_PL_PlayOn_8842_22x',
    checkedIn: true,
    checkedInAt: '2026-06-20 23:05',
    ticketPrice: 1200,
    platformFee: 50,
    cgst: 108,
    sgst: 108,
    igst: 0,
    totalGst: 216,
    totalPayable: 1466,
    organizerState: 'Maharashtra',
    receiptVerificationStatus: 'verified',
    address: 'Sports Park, Ground Floor office',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400025',
    nationality: 'Indian',
    payoutStatus: 'processed',
    commissionRate: 8.00,
    netPayout: 1348.72,
    settlementId: 'set_884201',
    utrNumber: 'UTR9988776655',
    adminNotes: ['System: Slot booked successfully.', 'Turf Staff: Checked in customer.']
  },
  {
    id: 'BK-DN-7711',
    bookingId: 'TICKPIN-DN-7711-C',
    organizerId: 'org_4',
    itemId: 'item_dn_1',
    userName: 'Vikram Singh',
    userEmail: 'vikram.s@restaurant.com',
    userPhone: '+91 95432 10987',
    userId: 'usr_vikram_82',
    venue: 'Grand Hyatt Dining',
    bookingType: 'Dining',
    itemName: 'Sunday Brunch & Buffet',
    tickets: [
      { category: 'Sunday Brunch Buffet', price: 1500, quantity: 4 }
    ],
    orderAmount: 6000,
    bookingFee: 180,
    discountAmount: 600,
    couponCode: 'BRUNCH10',
    grandTotal: 6660,
    paymentId: 'pay_OW890uHs9fF',
    paymentGateway: 'Razorpay',
    status: 'Successful',
    date: '2026-06-18 14:15',
    qrCodeHash: 'TICKPIN_DN_Hyatt_7711_99p',
    checkedIn: true,
    checkedInAt: '2026-06-18 14:00',
    ticketPrice: 6000,
    platformFee: 180,
    cgst: 540,
    sgst: 540,
    igst: 0,
    totalGst: 1080,
    totalPayable: 6660,
    organizerState: 'Karnataka',
    receiptVerificationStatus: 'verified',
    address: 'Hyatt Regency Executive Suites',
    city: 'Bangalore',
    state: 'Karnataka',
    pincode: '560001',
    nationality: 'Indian',
    payoutStatus: 'processed',
    commissionRate: 10.00,
    netPayout: 5994.00,
    settlementId: 'set_771109',
    utrNumber: 'UTR7711092831',
    adminNotes: ['System: Table booked successfully.']
  }
];
