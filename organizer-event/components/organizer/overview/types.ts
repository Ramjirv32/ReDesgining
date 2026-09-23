export interface BookingData {
  id: string;
  booking_id: string;
  user_name: string;
  user_email: string;
  user_phone: string;
  order_amount: number;
  discount_amount: number;
  offer_discount_amount?: number;
  coupon_discount_amount?: number;
  ticpass_discount_amount?: number;
  offer_title?: string;
  coupon_code?: string;
  grand_total: number;
  status: string;
  booked_at: string;
  created_at?: string;
  booking_category: string;
  payout_status: string;
  booking_fee?: number;
  net_payout?: number;
  total_price?: number;
  settlement_id?: string;
  utr_number?: string;
  tickets?: Array<{
    category: string;
    quantity: number;
    price: number;
  }>;
}

export interface Gate {
  id: string;
  name: string;
}

export interface Verifier {
  phone: string;
  name?: string;
  gate: string;
  password?: string;
  created_at?: string;
}

export interface OverviewData {
  totalBookings: number;
  totalViews: number;
  conversionRate: number;
  netRevenue: number;
  salesVelocity: Array<{ category: string; velocity: string; rate: string }>;
  revenueByTier: Array<{ category: string; price: number; sold: number; revenue: number; revenueContribution: number }>;
}

export interface DashboardTheme {
  bg: string;
  accent: string;
  accentLight: string;
  buttonColor: string;
}
