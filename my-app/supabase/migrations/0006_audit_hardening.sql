-- 0006_audit_hardening.sql
-- Audit hardening:
-- 1. Single-query custom category usage summary RPC (eliminates 2*N queries on /settings)
-- 2. Case-insensitive unique index on custom categories + preset conflict trigger
-- 3. Optional note preservation (p_update_note) on atomic update_transfer() RPC
-- Idempotent and safe on top of 0001-0005.

-------------------------------------------------------------------------------
-- 1. Custom category usage RPC (transaction & budget counts per custom category)
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_custom_category_usage()
RETURNS TABLE (
  category_id uuid,
  transaction_count bigint,
  budget_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH tx_counts AS (
    SELECT
      t.category_id,
      COUNT(*)::bigint AS tx_count
    FROM public.transactions t
    WHERE t.user_id = (select auth.uid())
      AND t.category_id IS NOT NULL
    GROUP BY t.category_id
  ),
  budget_counts AS (
    SELECT
      b.category_id,
      COUNT(*)::bigint AS b_count
    FROM public.budgets b
    WHERE b.user_id = (select auth.uid())
    GROUP BY b.category_id
  )
  SELECT
    c.id AS category_id,
    COALESCE(tc.tx_count, 0)::bigint AS transaction_count,
    COALESCE(bc.b_count, 0)::bigint AS budget_count
  FROM public.categories c
  LEFT JOIN tx_counts tc ON tc.category_id = c.id
  LEFT JOIN budget_counts bc ON bc.category_id = c.id
  WHERE c.user_id = (select auth.uid())
  ORDER BY c.type ASC, c.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_custom_category_usage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_custom_category_usage() TO authenticated;

-------------------------------------------------------------------------------
-- 2. Case-insensitive custom category uniqueness & preset conflict guard
-------------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_user_lower_name_type_unique
  ON public.categories (user_id, lower(name), type)
  WHERE user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.prevent_preset_category_conflict()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    NEW.name := btrim(NEW.name);
    IF EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.user_id IS NULL
        AND c.type = NEW.type
        AND lower(btrim(c.name)) = lower(NEW.name)
    ) THEN
      RAISE EXCEPTION 'Category name conflicts with a built-in preset category'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_preset_category_conflict() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_preset_category_conflict ON public.categories;
CREATE TRIGGER trg_prevent_preset_category_conflict
  BEFORE INSERT OR UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_preset_category_conflict();

-------------------------------------------------------------------------------
-- 3. Atomic transfer editing RPC with optional note preservation
-------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_transfer(uuid, uuid, uuid, bigint, timestamptz, text);

CREATE OR REPLACE FUNCTION public.update_transfer(
  p_transfer_group_id uuid,
  p_from_account uuid,
  p_to_account uuid,
  p_amount_minor bigint,
  p_occurred_at timestamptz DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_update_note boolean DEFAULT TRUE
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
    note = CASE WHEN p_update_note THEN p_note ELSE note END
  WHERE transfer_group_id = p_transfer_group_id
    AND user_id = v_user_id;

  RETURN p_transfer_group_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_transfer(uuid, uuid, uuid, bigint, timestamptz, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_transfer(uuid, uuid, uuid, bigint, timestamptz, text, boolean) TO authenticated;
