# Expense Tracker

A personal iPhone expense-logging app built with **Expo (React Native)**. Take screenshots of your bank transactions, and the app extracts and categorizes them automatically using **Claude Sonnet 5**. When it isn't sure about a category it asks you — and it learns from your answers, so future scans need less and less input.

## How it works

```
iPhone app ── screenshot ──▶ Supabase Edge Function `parse-screenshot`
                               │  Claude Sonnet 5 (vision + guaranteed JSON output)
                               │  prompt includes your categories + learned merchant rules
                               ▼
                 transactions[] with {category, confidence}
                               │
        confident ones auto-fill; uncertain ones ask you
                               │
        your answer ──▶ merchant_rules table (the learning memory)
```

- Merchants you've confirmed **twice** are trusted and skip review entirely (applied client-side before the AI's opinion).
- All learned rules are also injected into the AI prompt, so close variants of known merchants ("STARBUCKS #1234" vs "Starbucks Coffee") categorize correctly too.
- Your Anthropic API key lives only in a Supabase Edge Function secret — it never ships inside the app.

## One-time setup

### 1. Supabase project

1. Create a free project at [supabase.com](https://supabase.com).
2. Enable anonymous sign-ins: **Authentication → Sign In / Up → Anonymous sign-ins → ON**.
3. Link the project (CLI config is already in `supabase/`):

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   ```

4. Apply the schema:

   ```sh
   supabase db push
   ```

   (Or paste `supabase/migrations/0001_init.sql` into the dashboard's SQL editor.)

### 2. Edge Function (the AI part)

```sh
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...   # from platform.claude.com
supabase functions deploy parse-screenshot
```

### 3. App environment

```sh
cp .env.example .env
# fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
# (dashboard → Project Settings → API)
```

## Run on your iPhone

1. Install **Expo Go** from the App Store.
2. Make sure your Mac and iPhone are on the same Wi-Fi.
3. Start the dev server and scan the QR code with the iPhone camera:

   ```sh
   npx expo start
   ```

On first launch the app signs you in anonymously and seeds default categories (Groceries, Dining, Transport, …). Head to the **Scan** tab, pick a bank screenshot, review the parsed transactions, and save.

## Verifying the learning loop

1. Scan a screenshot; correct one transaction's category in the review sheet.
2. Correct the same merchant once more (or edit it on the Transactions tab).
3. Scan another screenshot containing that merchant — it now auto-categorizes with a ✓ and no review prompt.

## Cost

Each screenshot scan costs roughly **$0.01** in Claude API usage — about $1/month at 100 scans.
