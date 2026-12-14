// Shared organizer auth types (previously defined in the removed dining API client).

export interface LoginResponse {
  message: string;
  organizerId: string;
}

export interface VerifyResponse {
  _id?: string;
  id?: string;
  email: string;
  categoryStatus?: Record<string, string>;
  [key: string]: unknown;
}

export interface SetupPayload {
  organizerId: string;
  orgType: string;
  phone: string;
  pan?: string;
  panName?: string;
  panCardUrl?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankName?: string;
  accountHolder?: string;
  gstNumber?: string;
  backupEmail?: string;
  backupPhone?: string;
  gstList?: string[];
  signature?: string;
  signatoryEmail?: string;
  signedAt?: string;
  signedIP?: string;
}
