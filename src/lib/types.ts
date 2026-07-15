export type Category = {
  id: string;
  name: string;
  color: string;
};

export type Transaction = {
  id: string;
  date: string; // ISO date (YYYY-MM-DD)
  merchant: string;
  description: string | null;
  amount: number; // negative = spend, positive = income
  currency: string;
  category_id: string | null;
  confidence: number | null;
  needs_review: boolean;
  dedupe_hash: string;
  created_at: string;
};

export type MerchantRule = {
  merchant_normalized: string;
  category_id: string;
  times_confirmed: number;
};

/** A transaction as returned by the parse-screenshot edge function. */
export type ParsedTransaction = {
  date: string;
  merchant: string;
  description: string;
  amount: number; // always positive; use direction for sign
  direction: 'debit' | 'credit';
  category: string; // category name (from the user's list) or "Other"
  confidence: number; // 0..1
};

/** A parsed transaction annotated for the review sheet. */
export type ReviewItem = ParsedTransaction & {
  key: string;
  categoryId: string | null;
  needsReview: boolean;
  /** true when the user explicitly picked/confirmed the category */
  userConfirmed: boolean;
  /** true when the category came from a learned merchant rule */
  fromRule: boolean;
};

export function normalizeMerchant(merchant: string): string {
  return merchant.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Confidence below this asks the user to confirm the category. */
export const REVIEW_CONFIDENCE_THRESHOLD = 0.75;

/** Rules confirmed at least this many times skip review entirely. */
export const RULE_TRUST_THRESHOLD = 2;
