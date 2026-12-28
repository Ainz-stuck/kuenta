-- 0005_mvp_completeness_and_hardening.sql
-- MVP completeness & database hardening:
-- 1. Idempotent preset category seeding
-- 2. Profile currency_code format constraint
-- 3. Immutable category type trigger
-- 4. Composite ledger sort index
-- 5. Urgency-sorted monthly budget summary RPC
-- 6. Archived account balances RPC
-- 7. Atomic transfer editing RPC
-- Idempotent and safe on top of 0001-0004.

-------------------------------------------------------------------------------
-- 1. Seed 15 preset system categories (idempotent)
-------------------------------------------------------------------------------
INSERT INTO public.categories (user_id, name, type, icon, color)
VALUES
  -- Expense categories
  (NULL, 'Food & Dining', 'expense', 'utensils', '#f97316'),
  (NULL, 'Groceries', 'expense', 'shopping-cart', '#22c55e'),
  (NULL, 'Transport', 'expense', 'car', '#3b82f6'),
  (NULL, 'Bills & Utilities', 'expense', 'zap', '#eab308'),
  (NULL, 'Rent & Housing', 'expense', 'home', '#8b5cf6'),
  (NULL, 'Health', 'expense', 'heart-pulse', '#ef4444'),
  (NULL, 'Shopping', 'expense', 'shopping-bag', '#ec4899'),
  (NULL, 'Entertainment', 'expense', 'film', '#06b6d4'),
  (NULL, 'Subscriptions', 'expense', 'repeat', '#6366f1'),
  (NULL, 'Other Expense', 'expense', 'tag', '#64748b'),
  -- Income categories
  (NULL, 'Salary', 'income', 'briefcase', '#10b981'),
  (NULL, 'Freelance', 'income', 'laptop', '#14b8a6'),
  (NULL, 'Business', 'income', 'store', '#0ea5e9'),
  (NULL, 'Interest & Dividends', 'income', 'trending-up', '#84cc16'),
  (NULL, 'Other Income', 'income', 'wallet', '#64748b')
ON CONFLICT (name, type) WHERE user_id IS NULL DO NOTHING;

-------------------------------------------------------------------------------
-- 2. Profile currency_code format constraint
-------------------------------------------------------------------------------
UPDATE public.profiles
SET currency_code = CASE
  WHEN upper(btrim(currency_code)) ~ '^[A-Z]{3}$' THEN upper(btrim(currency_code))
  ELSE 'PHP'
END
WHERE currency_code !~ '^[A-Z]{3}$';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_currency_code_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_currency_code_check
      CHECK (currency_code ~ '^[A-Z]{3}$');
  END IF;
END
$$;

-------------------------------------------------------------------------------
-- 3. Immutable category type trigger
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_category_type_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.type IS DISTINCT FROM OLD.type THEN
    RAISE EXCEPTION 'Category type cannot be changed after creation'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_category_type_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_category_type_change ON public.categories;
CREATE TRIGGER trg_prevent_category_type_change
  BEFORE UPDATE OF type ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_category_type_change();

-------------------------------------------------------------------------------
-- 4. Composite ledger sort index
-------------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_transactions_user_occurred;
CREATE INDEX IF NOT EXISTS idx_transactions_user_occurred_sort
  ON public.transactions (user_id, occurred_at DESC, created_at DESC, id DESC);

-------------------------------------------------------------------------------
-- 5. Urgency-sorted monthly budget summary RPC
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_monthly_budget_summary(p_month text)
RETURNS TABLE (
  budget_id uuid,
  category_id uuid,
  category_name text,
  category_icon text,
  category_color text,
  month text,
  limit_minor bigint,
  alert_threshold_pct integer,
  spent_minor bigint,
  remaining_minor bigint,
  percent_used numeric
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_tz text;
  v_local_start date;
  v_month_start timestamptz;
  v_month_end timestamptz;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_month IS NULL OR p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Invalid month format %, expected YYYY-MM', p_month USING ERRCODE = '22023';
  END IF;

  SELECT p.timezone
  INTO v_tz
  FROM public.profiles p
  WHERE p.id = v_user_id;

  v_tz := COALESCE(NULLIF(btrim(v_tz), ''), 'Asia/Manila');
  v_local_start := (p_month || '-01')::date;

  BEGIN
    v_month_start := v_local_start::timestamp AT TIME ZONE v_tz;
    v_month_end := (v_local_start + INTERVAL '1 month') AT TIME ZONE v_tz;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_tz := 'Asia/Manila';
    v_month_start := v_local_start::timestamp AT TIME ZONE v_tz;
    v_month_end := (v_local_start + INTERVAL '1 month') AT TIME ZONE v_tz;
  END;

  RETURN QUERY
  WITH monthly_spend AS (
    SELECT
      t.category_id,
      COALESCE(SUM(t.amount_minor), 0)::bigint AS spent_minor
    FROM public.transactions t
    WHERE t.user_id = v_user_id
      AND t.type = 'expense'::public.transaction_type
      AND t.transfer_group_id IS NULL
      AND t.category_id IS NOT NULL
      AND t.occurred_at >= v_month_start
      AND t.occurred_at < v_month_end
    GROUP BY t.category_id
  ),
  budget_summary AS (
    SELECT
      b.id AS budget_id,
      b.category_id,
      c.name AS category_name,
      c.icon AS category_icon,
      c.color AS category_color,
      b.month::text AS month,
      b.limit_minor,
      b.alert_threshold_pct,
      COALESCE(ms.spent_minor, 0)::bigint AS spent_minor,
      (b.limit_minor - COALESCE(ms.spent_minor, 0))::bigint AS remaining_minor,
      ROUND((COALESCE(ms.spent_minor, 0)::numeric / b.limit_minor::numeric) * 100, 2) AS percent_used
    FROM public.budgets b
    INNER JOIN public.categories c ON c.id = b.category_id
    LEFT JOIN monthly_spend ms ON ms.category_id = b.category_id
    WHERE b.user_id = v_user_id
      AND b.month = p_month
  )
  SELECT
    bs.budget_id,
    bs.category_id,
    bs.category_name,
    bs.category_icon,
    bs.category_color,
    bs.month,
    bs.limit_minor,
    bs.alert_threshold_pct,
    bs.spent_minor,
    bs.remaining_minor,
    bs.percent_used
  FROM budget_summary bs
  ORDER BY bs.percent_used DESC, bs.category_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_budget_summary(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_monthly_budget_summary(text) TO authenticated;

-------------------------------------------------------------------------------
-- 6. Archived account balances RPC
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_archived_account_balances()
RETURNS TABLE (
  id uuid,
  name text,
  type public.account_type,
  initial_balance_minor bigint,
  balance_minor bigint,
  is_archived boolean
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    a.id,
    a.name,
    a.type,
    a.initial_balance_minor,
    (
      a.initial_balance_minor
      + COALESCE(
          SUM(
            CASE
              WHEN t.type = 'income'::public.transaction_type THEN t.amount_minor
              WHEN t.type = 'expense'::public.transaction_type THEN -t.amount_minor
              ELSE 0
            END
          ),
          0
        )
    )::bigint AS balance_minor,
    a.is_archived
  FROM public.accounts a
  LEFT JOIN public.transactions t
    ON t.account_id = a.id
   AND t.user_id = a.user_id
  WHERE a.user_id = (select auth.uid())
    AND a.is_archived = TRUE
  GROUP BY a.id, a.name, a.type, a.initial_balance_minor, a.is_archived, a.created_at
  ORDER BY a.created_at ASC, a.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_archived_account_balances() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_archived_account_balances() TO authenticated;

-------------------------------------------------------------------------------
-- 7. Atomic transfer editing RPC (SECURITY DEFINER)
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_transfer(
  p_transfer_group_id uuid,
  p_from_account uuid,
  p_to_account uuid,
  p_amount_minor bigint,
  p_occurred_at timestamptz,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_leg record;
  v_leg_count int := 0;
  v_old_from uuid := NULL;
  v_old_to uuid := NULL;
  v_valid_accounts int := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_transfer_group_id IS NULL THEN
    RAISE EXCEPTION 'Transfer group ID is required' USING ERRCODE = '22023';
  END IF;

  IF p_from_account IS NULL OR p_to_account IS NULL THEN
    RAISE EXCEPTION 'Source and destination accounts are required' USING ERRCODE = '22023';
  END IF;

  IF p_from_account = p_to_account THEN
    RAISE EXCEPTION 'Source and destination accounts must differ' USING ERRCODE = '22023';
  END IF;

  IF p_amount_minor IS NULL OR p_amount_minor <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be positive' USING ERRCODE = '22023';
  END IF;

  -- Lock existing transfer legs FOR UPDATE in deterministic order
  FOR v_leg IN
    SELECT t.id, t.account_id, t.type
    FROM public.transactions t
    WHERE t.transfer_group_id = p_transfer_group_id
      AND t.user_id = v_user_id
    ORDER BY t.id
    FOR UPDATE
  LOOP
    v_leg_count := v_leg_count + 1;
    IF v_leg.type = 'expense'::public.transaction_type THEN
      v_old_from := v_leg.account_id;
    ELSIF v_leg.type = 'income'::public.transaction_type THEN
      v_old_to := v_leg.account_id;
    END IF;
  END LOOP;

  IF v_leg_count <> 2 OR v_old_from IS NULL OR v_old_to IS NULL THEN
    RAISE EXCEPTION 'Transfer not found or incomplete' USING ERRCODE = '22023';
  END IF;

  -- Lock target accounts in deterministic ID order FOR SHARE;
  -- allow keeping an already-archived leg wallet in its existing slot while blocking
  -- switching to a different archived wallet or swapping an archived leg into the opposite slot.
  PERFORM a.id
  FROM public.accounts a
  WHERE a.id IN (p_from_account, p_to_account)
    AND a.user_id = v_user_id
    AND (
      a.is_archived = FALSE
      OR (a.id = p_from_account AND a.id = v_old_from)
      OR (a.id = p_to_account AND a.id = v_old_to)
    )
  ORDER BY a.id
  FOR SHARE;

  GET DIAGNOSTICS v_valid_accounts = ROW_COUNT;

  IF v_valid_accounts <> 2 THEN
    RAISE EXCEPTION 'Both accounts must exist, belong to caller, and be active' USING ERRCODE = '22023';
  END IF;

  UPDATE public.transactions
  SET
    account_id = CASE
      WHEN type = 'expense'::public.transaction_type THEN p_from_account
      WHEN type = 'income'::public.transaction_type THEN p_to_account
      ELSE account_id
    END,
    amount_minor = p_amount_minor,
    occurred_at = COALESCE(p_occurred_at, occurred_at),
    note = p_note
  WHERE transfer_group_id = p_transfer_group_id
    AND user_id = v_user_id;

  RETURN p_transfer_group_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_transfer(uuid, uuid, uuid, bigint, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_transfer(uuid, uuid, uuid, bigint, timestamptz, text) TO authenticated;
