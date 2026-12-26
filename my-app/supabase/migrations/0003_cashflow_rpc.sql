-- 0003_cashflow_rpc.sql
-- SECURITY INVOKER RPC functions for monthly cashflow trends and category spend breakdown

-- 1. Multi-month cashflow series ending at p_month (transfers excluded)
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

  v_tz := COALESCE(v_tz, 'Asia/Manila');
  v_end_month := (p_month || '-01')::date;
  v_start_month := (v_end_month - ((p_months - 1) * INTERVAL '1 month'))::date;
  v_window_start := v_start_month::timestamp AT TIME ZONE v_tz;
  v_window_end := (v_end_month + INTERVAL '1 month') AT TIME ZONE v_tz;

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

-- 2. Monthly expense breakdown by category (transfers excluded)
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

  v_tz := COALESCE(v_tz, 'Asia/Manila');
  v_local_start := (p_month || '-01')::date;
  v_month_start := v_local_start::timestamp AT TIME ZONE v_tz;
  v_month_end := (v_local_start + INTERVAL '1 month') AT TIME ZONE v_tz;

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
