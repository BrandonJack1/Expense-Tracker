import * as Crypto from 'expo-crypto';

import { supabase } from '@/lib/supabase';
import type { Category, MerchantRule, ReviewItem, Transaction } from '@/lib/types';
import { normalizeMerchant } from '@/lib/types';

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, color')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function addCategory(name: string, color: string): Promise<void> {
  const { data: user } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('categories')
    .insert({ name, color, user_id: user.user?.id });
  if (error) throw error;
}

export async function fetchMerchantRules(): Promise<MerchantRule[]> {
  const { data, error } = await supabase
    .from('merchant_rules')
    .select('merchant_normalized, category_id, times_confirmed');
  if (error) throw error;
  return data ?? [];
}

/**
 * Insert-or-increment a learned merchant→category rule. If the category
 * changed, the rule is reset to the new category (handled in SQL).
 */
export async function upsertMerchantRule(
  merchant: string,
  categoryId: string
): Promise<void> {
  const { error } = await supabase.rpc('upsert_merchant_rule', {
    p_merchant: normalizeMerchant(merchant),
    p_category_id: categoryId,
  });
  if (error) throw error;
}

export async function fetchTransactions(sinceIsoDate?: string): Promise<Transaction[]> {
  let query = supabase
    .from('transactions')
    .select(
      'id, date, merchant, description, amount, currency, category_id, confidence, needs_review, dedupe_hash, created_at'
    )
    .order('date', { ascending: false })
    .order('created_at', { ascending: false });
  if (sinceIsoDate) {
    query = query.gte('date', sinceIsoDate);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function updateTransactionCategory(
  id: string,
  categoryId: string
): Promise<void> {
  const { error } = await supabase
    .from('transactions')
    .update({ category_id: categoryId, needs_review: false })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteTransaction(id: string): Promise<void> {
  const { error } = await supabase.from('transactions').delete().eq('id', id);
  if (error) throw error;
}

async function dedupeHash(item: ReviewItem, signedAmount: number): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${item.date}|${signedAmount.toFixed(2)}|${normalizeMerchant(item.merchant)}`
  );
}

/**
 * Save reviewed transactions. Duplicates (same user + dedupe_hash) are
 * silently skipped. Returns how many rows were actually inserted.
 */
export async function saveTransactions(items: ReviewItem[]): Promise<number> {
  const { data: user } = await supabase.auth.getUser();
  const userId = user.user?.id;

  const rows = await Promise.all(
    items.map(async (item) => {
      const signedAmount =
        item.direction === 'debit' ? -Math.abs(item.amount) : Math.abs(item.amount);
      return {
        user_id: userId,
        date: item.date,
        merchant: item.merchant,
        description: item.description || null,
        amount: signedAmount,
        currency: 'USD',
        category_id: item.categoryId,
        confidence: item.confidence,
        needs_review: false,
        dedupe_hash: await dedupeHash(item, signedAmount),
      };
    })
  );

  const { data, error } = await supabase
    .from('transactions')
    .upsert(rows, { onConflict: 'user_id,dedupe_hash', ignoreDuplicates: true })
    .select('id');
  if (error) throw error;
  return data?.length ?? 0;
}
