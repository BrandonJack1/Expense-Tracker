-- Expense tracker schema: categories, transactions, merchant_rules
-- All tables are per-user and protected by RLS.

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  color text not null default '#8884d8',
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  merchant text not null,
  description text,
  amount numeric(12, 2) not null, -- negative = spend, positive = income
  currency text not null default 'USD',
  category_id uuid references public.categories (id) on delete set null,
  confidence real,
  needs_review boolean not null default false,
  dedupe_hash text not null,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_hash)
);

create index transactions_user_date_idx on public.transactions (user_id, date desc);

create table public.merchant_rules (
  user_id uuid not null references auth.users (id) on delete cascade,
  merchant_normalized text not null,
  category_id uuid not null references public.categories (id) on delete cascade,
  times_confirmed integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, merchant_normalized)
);

-- Row level security: each user sees only their own rows.
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.merchant_rules enable row level security;

create policy "own categories" on public.categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own transactions" on public.transactions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own merchant_rules" on public.merchant_rules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Insert-or-increment a learned merchant→category rule.
-- Same category again → increment times_confirmed (more trusted).
-- Different category → reset to the new category with times_confirmed = 1.
create or replace function public.upsert_merchant_rule(
  p_merchant text,
  p_category_id uuid
) returns void
language sql
security invoker
as $$
  insert into public.merchant_rules (user_id, merchant_normalized, category_id)
  values (auth.uid(), p_merchant, p_category_id)
  on conflict (user_id, merchant_normalized) do update set
    times_confirmed = case
      when merchant_rules.category_id = excluded.category_id
        then merchant_rules.times_confirmed + 1
      else 1
    end,
    category_id = excluded.category_id,
    updated_at = now();
$$;

-- Seed default categories for every new user (including anonymous users).
create or replace function public.seed_default_categories()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.categories (user_id, name, color) values
    (new.id, 'Groceries', '#4CAF50'),
    (new.id, 'Dining', '#FF9800'),
    (new.id, 'Transport', '#2196F3'),
    (new.id, 'Shopping', '#E91E63'),
    (new.id, 'Bills & Utilities', '#9C27B0'),
    (new.id, 'Entertainment', '#00BCD4'),
    (new.id, 'Health', '#F44336'),
    (new.id, 'Travel', '#3F51B5'),
    (new.id, 'Income', '#8BC34A'),
    (new.id, 'Other', '#9E9E9E');
  return new;
end;
$$;

create trigger seed_categories_on_signup
  after insert on auth.users
  for each row execute function public.seed_default_categories();
