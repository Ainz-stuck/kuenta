-- 0004_security_integrity.sql
-- Hardens cross-user FK/RLS integrity, direct API / TOCTOU transfer & transaction guards,
-- atomic transfer deletion RPC, and profile timezone validation & reporting RPC fallbacks.
-- Idempotent and safe against schema 0001-0003.

-------------------------------------------------------------------------------
-- 1. Cross-User Account Ownership FK (Finding 1)
-------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'accounts_user_id_id_unique'
      AND conrelid = 'public.accounts'::regclass
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_user_id_id_unique UNIQUE (user_id, id);
  END IF;
END
$$;

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_account_id_fkey;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'transactions_user_account_fkey'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_user_account_fkey
      FOREIGN KEY (user_id, account_id)
      REFERENCES public.accounts (user_id, id)
      ON DELETE RESTRICT;
  END IF;
END
$$;

-------------------------------------------------------------------------------
-- 2. Transaction Integrity Trigger (Finding 2)
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_transaction_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_account_archived boolean;
  v_check_account boolean;
  v_check_category boolean;
BEGIN
  IF NEW.type = 'transfer'::public.transaction_type THEN
    RAISE EXCEPTION 'Direct transfer transaction type is not allowed; use create_transfer()'
      USING ERRCODE = '22023';
  END IF;

  IF NEW.transfer_group_id IS NOT NULL AND NEW.category_id IS NOT NULL THEN
    RAISE EXCEPTION 'Transfer transactions must not have a category'
      USING ERRCODE = '22023';
  END IF;

  -- Keep TG_OP = 'INSERT' separate from OLD references because PL/pgSQL binds all
  -- variables in an IF expression before boolean short-circuiting.
  IF TG_OP = 'INSERT' THEN
    v_check_account := TRUE;
  ELSE
    v_check_account := (
      NEW.account_id IS DISTINCT FROM OLD.account_id
      OR NEW.user_id IS DISTINCT FROM OLD.user_id
    );
  END IF;

  -- Lock the target account FOR SHARE (serializes against concurrent is_archived updates,
  -- which acquire FOR NO KEY UPDATE, while allowing concurrent inserts into the same account).
  -- If (user_id, account_id) is not found/visible, let RLS WITH CHECK (42501) or the
  -- composite FK transactions_user_account_fkey (23503) raise the canonical error.
  IF v_check_account THEN
    SELECT a.is_archived
    INTO v_account_archived
    FROM public.accounts a
    WHERE a.id = NEW.account_id
      AND a.user_id = NEW.user_id
    FOR SHARE;

    IF FOUND AND v_account_archived THEN
      RAISE EXCEPTION 'Cannot record a transaction on an archived account'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  v_check_category := FALSE;
  IF NEW.category_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      v_check_category := TRUE;
    ELSE
      v_check_category := (
        NEW.category_id IS DISTINCT FROM OLD.category_id
        OR NEW.type IS DISTINCT FROM OLD.type
        OR NEW.user_id IS DISTINCT FROM OLD.user_id
      );
    END IF;
  END IF;

  IF v_check_category THEN
    PERFORM 1
    FROM public.categories c
    WHERE c.id = NEW.category_id
      AND (c.user_id IS NULL OR c.user_id = NEW.user_id)
      AND c.type::text = NEW.type::text;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Category must belong to user or system presets and match transaction type'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_transaction_integrity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_transaction_integrity ON public.transactions;
CREATE TRIGGER trg_validate_transaction_integrity
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_transaction_integrity();

-------------------------------------------------------------------------------
-- 3. Tightened RLS Policies for Transactions & Budgets (Findings 1 & 2)
-------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users manage own transactions" ON public.transactions;
DROP POLICY IF EXISTS "Users read own transactions" ON public.transactions;
DROP POLICY IF EXISTS "Users insert own non-transfer transactions" ON public.transactions;
DROP POLICY IF EXISTS "Users update own non-transfer transactions" ON public.transactions;
DROP POLICY IF EXISTS "Users delete own non-transfer transactions" ON public.transactions;

CREATE POLICY "Users read own transactions" ON public.transactions
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "Users insert own non-transfer transactions" ON public.transactions
  FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND transfer_group_id IS NULL
    AND (
      category_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.categories c
        WHERE c.id = transactions.category_id
          AND (c.user_id IS NULL OR c.user_id = (select auth.uid()))
      )
    )
  );

CREATE POLICY "Users update own non-transfer transactions" ON public.transactions
  FOR UPDATE TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND transfer_group_id IS NULL
  )
  WITH CHECK (
    (select auth.uid()) = user_id
    AND transfer_group_id IS NULL
    AND (
      category_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.categories c
        WHERE c.id = transactions.category_id
          AND (c.user_id IS NULL OR c.user_id = (select auth.uid()))
      )
    )
  );

CREATE POLICY "Users delete own non-transfer transactions" ON public.transactions
  FOR DELETE TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND transfer_group_id IS NULL
  );

DROP POLICY IF EXISTS "Users manage own budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users read own budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users insert own budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users update own budgets" ON public.budgets;
DROP POLICY IF EXISTS "Users delete own budgets" ON public.budgets;

CREATE POLICY "Users read own budgets" ON public.budgets
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "Users insert own budgets" ON public.budgets
  FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = budgets.category_id
        AND c.type = 'expense'::public.category_type
        AND (c.user_id IS NULL OR c.user_id = (select auth.uid()))
    )
  );

CREATE POLICY "Users update own budgets" ON public.budgets
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = budgets.category_id
        AND c.type = 'expense'::public.category_type
        AND (c.user_id IS NULL OR c.user_id = (select auth.uid()))
    )
  );

CREATE POLICY "Users delete own budgets" ON public.budgets
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-------------------------------------------------------------------------------
-- 4. Atomic Transfer RPCs (SECURITY DEFINER) (Finding 2)
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_transfer(
  p_from_account uuid,
  p_to_account uuid,
  p_amount_minor bigint,
  p_occurred_at timestamptz DEFAULT NOW(),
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
  v_valid_accounts int;
  v_group_id uuid;
  v_occurred_at timestamptz;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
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

  -- Lock both active caller-owned accounts in deterministic ID order to avoid deadlocks
  -- and serialize against concurrent archive updates (FOR SHARE conflicts with FOR NO KEY UPDATE).
  PERFORM a.id
  FROM public.accounts a
  WHERE a.id IN (p_from_account, p_to_account)
    AND a.user_id = v_user_id
    AND a.is_archived = FALSE
  ORDER BY a.id
  FOR SHARE;

  GET DIAGNOSTICS v_valid_accounts = ROW_COUNT;

  IF v_valid_accounts <> 2 THEN
    RAISE EXCEPTION 'Both accounts must exist, belong to caller, and be active' USING ERRCODE = '22023';
  END IF;

  v_group_id := gen_random_uuid();
  v_occurred_at := COALESCE(p_occurred_at, NOW());

  -- Outflow uses type='expense' and inflow uses type='income' so amount_minor > 0 holds and get_account_balances() stays exact, while transfer_group_id IS NOT NULL excludes both legs from analytics and budgets.
  INSERT INTO public.transactions (
    user_id, account_id, category_id, type, amount_minor, occurred_at, transfer_group_id, note
  )
  VALUES
    (v_user_id, p_from_account, NULL, 'expense'::public.transaction_type, p_amount_minor, v_occurred_at, v_group_id, p_note),
    (v_user_id, p_to_account, NULL, 'income'::public.transaction_type, p_amount_minor, v_occurred_at, v_group_id, p_note);

  RETURN v_group_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_transfer(uuid, uuid, bigint, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_transfer(uuid, uuid, bigint, timestamptz, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_transfer(
  p_transfer_group_id uuid
)
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_deleted_count integer;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_transfer_group_id IS NULL THEN
    RETURN 0;
  END IF;

  DELETE FROM public.transactions
  WHERE transfer_group_id = p_transfer_group_id
    AND user_id = v_user_id;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_transfer(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_transfer(uuid) TO authenticated;

-------------------------------------------------------------------------------
-- 5. Profile Timezone Validation & Hardened Reporting RPCs (Finding 3)
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_profile_timezone()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.timezone IS NULL OR btrim(NEW.timezone) = '' THEN
    RAISE EXCEPTION 'Timezone must be a valid non-empty IANA timezone name'
      USING ERRCODE = '22023';
  END IF;

  NEW.timezone := btrim(NEW.timezone);

  BEGIN
    PERFORM NOW() AT TIME ZONE NEW.timezone;
  EXCEPTION WHEN invalid_parameter_value THEN
    RAISE EXCEPTION 'Invalid timezone: %', NEW.timezone
      USING ERRCODE = '22023';
  END;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_profile_timezone() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_profile_timezone ON public.profiles;
CREATE TRIGGER trg_validate_profile_timezone
  BEFORE INSERT OR UPDATE OF timezone ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_profile_timezone();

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
  )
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
  ORDER BY c.name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_budget_summary(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_monthly_budget_summary(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_monthly_cashflow(
  p_month text,
  p_months integer DEFAULT 6
)
RETURNS TABLE (
  month text,
  income_minor bigint,
  expense_minor bigint
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_tz text;
  v_end_month date;
  v_start_month date;
  v_window_start timestamptz;
  v_window_end timestamptz;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_month IS NULL OR p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Invalid month format %, expected YYYY-MM', p_month USING ERRCODE = '22023';
  END IF;

  IF p_months IS NULL OR p_months < 1 OR p_months > 24 THEN
    RAISE EXCEPTION 'Invalid months count %, expected between 1 and 24', p_months USING ERRCODE = '22023';
  END IF;

  SELECT p.timezone
  INTO v_tz
  FROM public.profiles p
  WHERE p.id = v_user_id;

  v_tz := COALESCE(NULLIF(btrim(v_tz), ''), 'Asia/Manila');
  v_end_month := (p_month || '-01')::date;
  v_start_month := (v_end_month - ((p_months - 1) * INTERVAL '1 month'))::date;

  BEGIN
    v_window_start := v_start_month::timestamp AT TIME ZONE v_tz;
    v_window_end := (v_end_month + INTERVAL '1 month') AT TIME ZONE v_tz;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_tz := 'Asia/Manila';
    v_window_start := v_start_month::timestamp AT TIME ZONE v_tz;
    v_window_end := (v_end_month + INTERVAL '1 month') AT TIME ZONE v_tz;
  END;

  RETURN QUERY
  WITH months AS (
    SELECT to_char(gs::date, 'YYYY-MM') AS month_key
    FROM generate_series(
      v_start_month::timestamp,
      v_end_month::timestamp,
      INTERVAL '1 month'
    ) AS gs
  ),
  monthly_totals AS (
    SELECT
      to_char(t.occurred_at AT TIME ZONE v_tz, 'YYYY-MM') AS month_key,
      COALESCE(
        SUM(
          CASE
            WHEN t.type = 'income'::public.transaction_type THEN t.amount_minor
            ELSE 0
          END
        ),
        0
      )::bigint AS income_total,
      COALESCE(
        SUM(
          CASE
            WHEN t.type = 'expense'::public.transaction_type THEN t.amount_minor
            ELSE 0
          END
        ),
        0
      )::bigint AS expense_total
    FROM public.transactions t
    WHERE t.user_id = v_user_id
      AND t.transfer_group_id IS NULL
      AND t.type IN (
        'income'::public.transaction_type,
        'expense'::public.transaction_type
      )
      AND t.occurred_at >= v_window_start
      AND t.occurred_at < v_window_end
    GROUP BY 1
  )
  SELECT
    m.month_key AS month,
    COALESCE(mt.income_total, 0)::bigint AS income_minor,
    COALESCE(mt.expense_total, 0)::bigint AS expense_minor
  FROM months m
  LEFT JOIN monthly_totals mt ON mt.month_key = m.month_key
  ORDER BY m.month_key ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_cashflow(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_monthly_cashflow(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_monthly_category_spend(p_month text)
RETURNS TABLE (
  category_id uuid,
  category_name text,
  category_color text,
  amount_minor bigint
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
  SELECT
    c.id AS category_id,
    COALESCE(c.name, 'Uncategorized')::text AS category_name,
    COALESCE(c.color, '#52525b')::text AS category_color,
    COALESCE(SUM(t.amount_minor), 0)::bigint AS amount_minor
  FROM public.transactions t
  LEFT JOIN public.categories c ON c.id = t.category_id
  WHERE t.user_id = v_user_id
    AND t.type = 'expense'::public.transaction_type
    AND t.transfer_group_id IS NULL
    AND t.occurred_at >= v_month_start
    AND t.occurred_at < v_month_end
  GROUP BY c.id, c.name, c.color
  ORDER BY COALESCE(SUM(t.amount_minor), 0)::bigint DESC, COALESCE(c.name, 'Uncategorized') ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_category_spend(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_monthly_category_spend(text) TO authenticated;
