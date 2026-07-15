import { FunctionsHttpError } from '@supabase/supabase-js';
import * as ImagePicker from 'expo-image-picker';

import { supabase } from '@/lib/supabase';
import type {
  Category,
  MerchantRule,
  ParsedTransaction,
  ReviewItem,
} from '@/lib/types';
import {
  normalizeMerchant,
  REVIEW_CONFIDENCE_THRESHOLD,
  RULE_TRUST_THRESHOLD,
} from '@/lib/types';

export type PickedImage = { data: string; media_type: string };

/** Let the user pick one or more bank screenshots from the photo library. */
export async function pickScreenshots(): Promise<PickedImage[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 5,
    quality: 0.8,
    base64: true,
  });
  if (result.canceled) return null;
  return result.assets
    .filter((asset) => asset.base64)
    .map((asset) => ({
      data: asset.base64 as string,
      media_type: asset.mimeType ?? 'image/jpeg',
    }));
}

/** Send screenshots to the parse-screenshot edge function (Claude Sonnet 5). */
export async function parseScreenshots(
  images: PickedImage[]
): Promise<ParsedTransaction[]> {
  const { data, error } = await supabase.functions.invoke('parse-screenshot', {
    body: { images },
  });
  if (error) {
    // Surface the function's real error message instead of the generic
    // "Edge Function returned a non-2xx status code".
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null);
      throw new Error(body?.error ?? error.message);
    }
    throw error;
  }
  if (data?.error) throw new Error(data.error);
  return (data?.transactions ?? []) as ParsedTransaction[];
}

/**
 * Turn parsed transactions into review items, applying learned merchant
 * rules first (trusted rules skip both the AI's opinion and the review ask).
 */
export function buildReviewItems(
  parsed: ParsedTransaction[],
  categories: Category[],
  rules: MerchantRule[]
): ReviewItem[] {
  const categoryByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  const ruleByMerchant = new Map(rules.map((r) => [r.merchant_normalized, r]));

  return parsed.map((txn, index) => {
    const rule = ruleByMerchant.get(normalizeMerchant(txn.merchant));
    const aiCategoryId = categoryByName.get(txn.category.toLowerCase()) ?? null;

    if (rule && rule.times_confirmed >= RULE_TRUST_THRESHOLD) {
      return {
        ...txn,
        key: `${index}-${txn.merchant}-${txn.amount}`,
        categoryId: rule.category_id,
        needsReview: false,
        userConfirmed: false,
        fromRule: true,
      };
    }

    const needsReview =
      aiCategoryId === null || txn.confidence < REVIEW_CONFIDENCE_THRESHOLD;

    return {
      ...txn,
      key: `${index}-${txn.merchant}-${txn.amount}`,
      categoryId: rule?.category_id ?? aiCategoryId,
      needsReview: rule ? false : needsReview,
      userConfirmed: false,
      fromRule: !!rule,
    };
  });
}
