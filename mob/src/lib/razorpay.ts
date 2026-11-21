import { Platform } from 'react-native';

/**
 * Thin wrapper around `react-native-razorpay`.
 *
 * The native module is required lazily: importing it at module scope constructs
 * a `NativeEventEmitter`, which throws in Expo Go and on web where the native
 * module is not linked. Callers get a friendly error instead of a crash.
 */

export interface RazorpayOptions {
  key: string;
  /** Amount in paise. */
  amount: number;
  currency?: string;
  orderId?: string;
  name?: string;
  description?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  notes?: Record<string, string>;
}

export interface RazorpayPaymentResult {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

/** Thrown when the user dismisses the checkout sheet. */
export class PaymentCancelledError extends Error {
  constructor() {
    super('Payment cancelled');
    this.name = 'PaymentCancelledError';
  }
}

const NOT_LINKED =
  'Card payments need the Ticpin development build (Expo Go does not include the ' +
  'Razorpay native module). Run `npx expo prebuild` and `npx expo run:android` / `run:ios`.';

export function isNativeCheckoutAvailable(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

interface RazorpayNativeModule {
  open(options: Record<string, unknown>): Promise<RazorpayPaymentResult>;
}

function loadCheckout(): RazorpayNativeModule {
  if (!isNativeCheckoutAvailable()) {
    throw new Error('Card payments are only available in the Ticpin mobile app.');
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- native module must stay out of the module graph
    const module = require('react-native-razorpay');
    const checkout = (module?.default ?? module) as RazorpayNativeModule | undefined;
    if (!checkout?.open) throw new Error('missing open()');
    return checkout;
  } catch {
    throw new Error(NOT_LINKED);
  }
}

export async function openCheckout(options: RazorpayOptions): Promise<RazorpayPaymentResult> {
  const checkout = loadCheckout();

  let result: RazorpayPaymentResult;
  try {
    result = await checkout.open({
      key: options.key,
      amount: Math.round(options.amount),
      currency: options.currency ?? 'INR',
      order_id: options.orderId,
      name: options.name ?? 'Ticpin',
      description: options.description ?? 'Ticpin booking',
      prefill: options.prefill,
      theme: options.theme ?? { color: '#111111' },
      notes: options.notes,
    });
  } catch (error) {
    const detail = error as { code?: number; description?: string; message?: string };
    // Razorpay reports a user dismissal as code 2.
    if (detail?.code === 2) throw new PaymentCancelledError();
    if (detail?.description) throw new Error(detail.description);
    if (detail?.message) throw new Error(detail.message);
    throw new Error('The payment could not be completed. Please try again.');
  }

  if (!result?.razorpay_payment_id) {
    throw new Error('The payment did not return a reference. Please try again.');
  }
  return result;
}
