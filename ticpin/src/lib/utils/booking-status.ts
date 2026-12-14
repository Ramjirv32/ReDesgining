/**
 * Utility function to determine booking status based on date and API status
 */

export const getBookingStatus = (booking: any) => {
  const status = (booking?.status || 'PENDING').toUpperCase();
  if (status === 'CANCELLED') return 'CANCELLED';

  if (!booking?.date) {
    // FIX BUG1: Log missing date for debugging instead of silently returning
    console.warn('Booking date is missing:', booking);
    return status;
  }

  // FIX BUG1: Try multiple date formats to handle inconsistency across booking types
  const dateFormats = [
    /^\d{4}-\d{2}-\d{2}$/, // YYYY-MM-DD
    /^\d{1,2}\s\w+,\s\d{4}$/, // DD Month, YYYY
    /^\d{1,2}\s\w+\s\d{4}$/, // DD Month YYYY
  ];

  let bookingDate: Date | null = null;
  
  // Try to parse the date string
  for (const format of dateFormats) {
    if (format.test(booking.date)) {
      bookingDate = new Date(booking.date);
      if (!isNaN(bookingDate.getTime())) {
        break;
      }
    }
  }

  // If date parsing fails, try generic Date constructor as fallback
  if (!bookingDate || isNaN(bookingDate.getTime())) {
    bookingDate = new Date(booking.date);
  }

  // FIX BUG1: Check if date parsing succeeded
  if (isNaN(bookingDate.getTime())) {
    console.error('Failed to parse booking date:', booking.date);
    return status;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  bookingDate.setHours(0, 0, 0, 0);
  
  if (bookingDate < today) {
    return 'EXPIRED';
  }
  
  return status;
};

export const getBookingStatusStyles = (status: string) => {
  switch (status.toLowerCase()) {
    case 'expired':
      return 'bg-red-100 text-red-700';
    case 'confirmed':
    case 'booked':
    case 'checked_in':
    case 'partially_checked_in':
    case 'checked_out':
    case 'completed':
      return 'bg-green-100 text-green-700';
    case 'cancelled':
    case 'refund_failed':
    case 'failed':
      return 'bg-red-100 text-red-700';
    case 'pending':
    case 'pending_refund':
      return 'bg-amber-100 text-amber-700';
    default:
      return 'bg-zinc-100 text-zinc-500';
  }
};

export const getBookingStatusLabel = (booking: any): string => {
  const derived = getBookingStatus(booking).toLowerCase();
  switch (derived) {
    case 'booked':
    case 'confirmed':
      return 'Booked';
    case 'pending':
      return 'Pending payment';
    case 'pending_refund':
      return 'Refund in progress';
    case 'refund_failed':
      return 'Refund failed';
    case 'checked_in':
      return 'Checked in';
    case 'partially_checked_in':
      return 'Partially checked in';
    case 'checked_out':
      return 'Checked out';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    case 'refunded':
      return 'Refunded';
    case 'expired':
      return 'Expired';
    case 'failed':
      return 'Failed';
    default:
      return derived ? derived.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()) : 'Booked';
  }
};

export const isBookingQrEligible = (booking: any): boolean =>
  ['booked', 'confirmed', 'checked_in', 'partially_checked_in', 'checked_out', 'completed'].includes(
    (booking?.status || '').toLowerCase()
  );

/**
 * Mirror of the backend cancel eligibility matrix: only booked/confirmed
 * bookings whose event day (Asia/Kolkata) is still in the future can be
 * cancelled from the UI. The backend remains the final authority.
 */
export const canCancelBooking = (booking: any): boolean => {
  const status = (booking?.status || '').toLowerCase();
  if (status !== 'booked' && status !== 'confirmed') return false;
  if (!booking?.date) return false;
  const d = new Date(booking.date);
  if (Number.isNaN(d.getTime())) return false;
  const dayIst = (t: Date) => new Date(t.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00+05:30');
  return dayIst(d) > dayIst(new Date());
};
