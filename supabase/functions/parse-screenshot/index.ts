// Supabase Edge Function: parse-screenshot
//
// Receives base64 bank-account screenshots, reads the calling user's
// categories and learned merchant rules (under RLS via their JWT), and asks
// Claude Sonnet 5 to extract + categorize every transaction. Returns
// structured JSON guaranteed by the API's json_schema output format.
//
// Secrets required: ANTHROPIC_API_KEY (supabase secrets set ANTHROPIC_API_KEY=...)

import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

type PickedImage = { data: string; media_type: string };

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    transactions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description: 'Transaction date in YYYY-MM-DD format',
          },
          merchant: {
            type: 'string',
            description: 'Merchant/payee name, cleaned up (no store numbers or card suffixes)',
          },
          description: {
            type: 'string',
            description: 'The raw transaction line text as shown on screen',
          },
          amount: {
            type: 'number',
            description: 'Absolute transaction amount (always positive)',
          },
          direction: {
            type: 'string',
            enum: ['debit', 'credit'],
            description: 'debit = money out (a purchase/spend), credit = money in',
          },
          category: {
            type: 'string',
            description: "One of the user's category names, or 'Other' if unsure",
          },
          confidence: {
            type: 'number',
            description: 'Confidence in the category assignment, 0 to 1',
          },
        },
        required: [
          'date',
          'merchant',
          'description',
          'amount',
          'direction',
          'category',
          'confidence',
        ],
        additionalProperties: false,
      },
    },
  },
  required: ['transactions'],
  additionalProperties: false,
} as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  try {
    const { images } = (await req.json()) as { images: PickedImage[] };
    if (!images?.length) {
      return json({ error: 'No images provided' }, 400);
    }
    if (images.length > 5) {
      return json({ error: 'At most 5 images per request' }, 400);
    }

    // User-scoped client: RLS limits reads to the calling user's rows.
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    );

    const [{ data: categories, error: catError }, { data: rules, error: ruleError }] =
      await Promise.all([
        supabase.from('categories').select('name'),
        supabase
          .from('merchant_rules')
          .select('merchant_normalized, categories(name)')
          .order('times_confirmed', { ascending: false })
          .limit(200),
      ]);
    if (catError) return json({ error: catError.message }, 500);
    if (ruleError) return json({ error: ruleError.message }, 500);

    const categoryNames = (categories ?? []).map((c) => c.name);
    if (categoryNames.length === 0) {
      return json({ error: 'No categories found for this user' }, 400);
    }

    const learnedRules = (rules ?? [])
      .map((r) => {
        const category = (r.categories as unknown as { name: string } | null)?.name;
        return category ? `- "${r.merchant_normalized}" → ${category}` : null;
      })
      .filter(Boolean)
      .join('\n');

    const today = new Date().toISOString().slice(0, 10);

    const instructions = `Extract every bank transaction visible in the screenshot(s).

Rules:
- Today's date is ${today}. If a screenshot shows relative or partial dates (e.g. "Yesterday", "Jul 12" with no year), resolve them to full YYYY-MM-DD dates using today as the reference.
- Only extract actual transaction line items. Ignore account balances, headers, ads, buttons, pending-total banners, and any other UI chrome.
- "merchant" should be the cleaned-up payee name (drop store numbers, city codes, and card suffixes). "description" keeps the raw line text.
- Categorize each transaction using EXACTLY one of the user's categories listed below. If genuinely unsure, use "Other" and set confidence low.
- confidence reflects how sure you are of the CATEGORY (not the extraction). Use values below 0.75 whenever a reasonable person might file it differently.
- Deposits, refunds, and incoming transfers are direction "credit"; purchases and payments are "debit".

The user's categories:
${categoryNames.map((n) => `- ${n}`).join('\n')}
${
  learnedRules
    ? `\nThe user has previously categorized these merchants — always follow these mappings (set confidence 0.95+ when applied, including for close variants of these names):\n${learnedRules}`
    : ''
}`;

    const anthropic = new Anthropic({
      apiKey: Deno.env.get('ANTHROPIC_API_KEY')!,
    });

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 16000,
      output_config: { format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
      messages: [
        {
          role: 'user',
          content: [
            ...images.map((img) => ({
              type: 'image' as const,
              source: {
                type: 'base64' as const,
                media_type: img.media_type as
                  | 'image/jpeg'
                  | 'image/png'
                  | 'image/gif'
                  | 'image/webp',
                data: img.data,
              },
            })),
            { type: 'text', text: instructions },
          ],
        },
      ],
    });

    if (response.stop_reason === 'refusal') {
      return json({ error: 'The AI declined to process this image.' }, 422);
    }
    if (response.stop_reason === 'max_tokens') {
      return json(
        { error: 'Too many transactions in one batch — try fewer screenshots.' },
        422
      );
    }

    const text = response.content.find((block) => block.type === 'text')?.text;
    if (!text) {
      return json({ error: 'Empty response from the model' }, 500);
    }

    return json(JSON.parse(text));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
});
