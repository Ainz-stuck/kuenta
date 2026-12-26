-- 0002_rpcs.sql
-- SECURITY INVOKER RPC functions for balances, atomic transfers, and monthly budgets

-- 1. Live wallet balances for non-archived accounts
CREATE OR REPLACE FUNCTION public.get_account_balances()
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
    AND a.is_archived = FALSE
  GROUP BY a.id, a.name, a.type, a.initial_balance_minor, a.is_archived, a.created_at
  ORDER BY a.created_at ASC, a.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_account_balances() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_account_balances() TO authenticated;

-- 2. Atomic wallet-to-wallet transfer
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
SECURITY INVOKER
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

  SELECT COUNT(*)
  INTO v_valid_accounts
  FROM public.accounts a
  WHERE a.id IN (p_from_account, p_to_account)
    AND a.user_id = v_user_id
    AND a.is_archived = FALSE;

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

-- 3. Timezone-aware monthly category budget summary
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

  v_tz := COALESCE(v_tz, 'Asia/Manila');
  v_local_start := (p_month || '-01')::date;
  v_month_start := v_local_start::timestamp AT TIME ZONE v_tz;
  v_month_end := (v_local_start + INTERVAL '1 month') AT TIME ZONE v_tz;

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
