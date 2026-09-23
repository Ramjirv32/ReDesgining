const BASE = "/backend/api/pass";

export interface BenefitCounter {
  total: number;
  used: number;
  remaining: number;
}

export interface DiningVoucherBenefit extends BenefitCounter {
  value_each: number;
}

export interface PassBenefits {
  turf_bookings: BenefitCounter;
  dining_vouchers: DiningVoucherBenefit;
  events_discount_active: boolean;
}

export interface TicpinPass {
  id: string;
  user_id: string;
  phone: string;
  payment_id: string;
  order_id: string;
  price: number;
  status: string;
  start_date: string;
  end_date: string;
  benefits: PassBenefits;
  createdAt: string;
  updatedAt: string;
}

function parsePassError(data: any, text: string, res: Response, fallback: string): string {
  const trimmed = (text || '').trim();
  if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
    if ([530, 502, 503, 504].includes(res.status)) {
      return 'Server offline. Please try again.';
    }
    return `Server error (${res.status}). Please try again.`;
  }
  return data?.error || data?.message || fallback;
}

export const passApi = {
  getActivePass: async (userId: string): Promise<TicpinPass | null> => {
    try {
      const res = await fetch(`${BASE}/user/${userId}`, {
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      if (res.status === 404) {
        return null;
      }
      if (!res.ok) {
        console.error(`getActivePass status: ${res.status}`);
        return null;
      }
      const text = await res.text();
      let data: any = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      return data;
    } catch (err) {
      console.error("Failed to fetch active pass:", err);
      return null;
    }
  },

  getLatestPass: async (userId: string): Promise<TicpinPass | null> => {
    try {
      const res = await fetch(`${BASE}/user/${userId}/latest`, {
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      if (!res.ok) {
        console.warn(
          `getLatestPass failed with status ${res.status}, falling back to active pass`,
        );
        return await passApi.getActivePass(userId);
      }
      const text = await res.text();
      let data: any = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      return data || await passApi.getActivePass(userId);
    } catch (err) {
      console.warn(
        "Failed to fetch latest pass, falling back to active pass:",
        err,
      );
      return await passApi.getActivePass(userId);
    }
  },

  useTurf: async (passId: string): Promise<TicpinPass> => {
    const res = await fetch(`${BASE}/${passId}/use-turf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) throw new Error(parsePassError(data, text, res, "Failed to use turf benefit"));
    return data;
  },

  useDining: async (passId: string): Promise<TicpinPass> => {
    const res = await fetch(`${BASE}/${passId}/use-dining`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) throw new Error(parsePassError(data, text, res, "Failed to use dining benefit"));
    return data;
  },

  createPassOrder: async (userId: string, phone: string): Promise<any> => {
    const res = await fetch("/backend/api/payment/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        customer_id: userId,
        customer_phone: phone,
        type: "pass",
        amount: 1,
      }),
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) throw new Error(parsePassError(data, text, res, "Failed to create order"));
    return data;
  },

  verifyPassPayment: async (verificationData: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
    user_id: string;
    email: string;
    phone: string;
  }): Promise<{ success: boolean }> => {
    const res = await fetch("/backend/api/payment/verify-pass", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(verificationData),
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) throw new Error(parsePassError(data, text, res, "Verification failed"));
    return data;
  },
};
