-- rls_audit.sql
-- Reproducible, self-cleaning two-user RLS, signup trigger, and RPC security audit.
-- Wrapped in BEGIN ... ROLLBACK so zero test data persists in the database.

BEGIN;

DO $$
DECLARE
  v_user_a uuid := gen_random_uuid();
  v_user_b uuid := gen_random_uuid();
  v_a_cash_id uuid;
  v_a_gcash_id uuid;
  v_a_archived_id uuid;
  v_a_bpi_id uuid;
  v_b_cash_id uuid;
  v_a_cat_id uuid;
  v_a_cat2_id uuid;
  v_a_income_cat_id uuid;
  v_a_expense_id uuid;
  v_a_transfer_group_id uuid;
  v_a_archived_transfer_group_id uuid;
  v_a_transfer_leg_id uuid;
  v_a_budget_id uuid;
  v_first_budget_cat_id uuid;
  v_second_budget_cat_id uuid;
  v_updated_group_id uuid;
  v_outflow_account_id uuid;
  v_inflow_account_id uuid;
  v_archived_balance bigint;
  v_count int;
  v_row_count int;
  v_deleted_count int;
  v_currency text;
  v_timezone text;
  v_cash_balance bigint;
  v_gcash_balance bigint;
  v_spent_minor bigint;
  v_remaining_minor bigint;
  v_percent_used numeric;
  v_income_minor bigint;
  v_expense_minor bigint;
  v_category_spend_minor bigint;
  v_cashflow_total numeric;
  v_usage_tx_count bigint;
  v_usage_budget_count bigint;
  v_preserved_note text;
  v_blocked boolean;
BEGIN
  ---------------------------------------------------------------------------
  -- 1. Signup Trigger Verification (User A & User B)
  ---------------------------------------------------------------------------
  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  )
  VALUES
    (
      '00000000-0000-0000-0000-000000000000',
      v_user_a,
      'authenticated',
      'authenticated',
      'rls-audit-a-' || v_user_a::text || '@example.invalid',
      '',
      NOW(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{}'::jsonb,
      NOW(),
      NOW()
    ),
    (
      '00000000-0000-0000-0000-000000000000',
      v_user_b,
      'authenticated',
      'authenticated',
      'rls-audit-b-' || v_user_b::text || '@example.invalid',
      '',
      NOW(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{}'::jsonb,
      NOW(),
      NOW()
    );

  -- Assert User A auto-provisioned profile (PHP, Asia/Manila)
  SELECT trim(currency_code), timezone
  INTO v_currency, v_timezone
  FROM public.profiles
  WHERE id = v_user_a;

  IF NOT FOUND OR v_currency <> 'PHP' OR v_timezone <> 'Asia/Manila' THEN
    RAISE EXCEPTION 'FAIL [1a]: User A profile not auto-provisioned with PHP/Asia/Manila (got %, %)', v_currency, v_timezone;
  END IF;

  -- Assert User B auto-provisioned profile (PHP, Asia/Manila)
  SELECT trim(currency_code), timezone
  INTO v_currency, v_timezone
  FROM public.profiles
  WHERE id = v_user_b;

  IF NOT FOUND OR v_currency <> 'PHP' OR v_timezone <> 'Asia/Manila' THEN
    RAISE EXCEPTION 'FAIL [1b]: User B profile not auto-provisioned with PHP/Asia/Manila (got %, %)', v_currency, v_timezone;
  END IF;

  -- Assert default "Cash" wallet created for both users
  SELECT id
  INTO v_a_cash_id
  FROM public.accounts
  WHERE user_id = v_user_a
    AND name = 'Cash'
    AND type = 'cash'::public.account_type
    AND initial_balance_minor = 0
    AND is_archived = FALSE;

  IF v_a_cash_id IS NULL THEN
    RAISE EXCEPTION 'FAIL [1c]: User A default Cash wallet was not auto-provisioned';
  END IF;

  SELECT id
  INTO v_b_cash_id
  FROM public.accounts
  WHERE user_id = v_user_b
    AND name = 'Cash'
    AND type = 'cash'::public.account_type
    AND initial_balance_minor = 0
    AND is_archived = FALSE;

  IF v_b_cash_id IS NULL THEN
    RAISE EXCEPTION 'FAIL [1d]: User B default Cash wallet was not auto-provisioned';
  END IF;

  ---------------------------------------------------------------------------
  -- 2. Impersonate User A: Create Wallet, Category, Expense, Transfer, Budget
  ---------------------------------------------------------------------------
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text,
    true
  );

  IF auth.uid() IS DISTINCT FROM v_user_a THEN
    RAISE EXCEPTION 'FAIL [2a]: Impersonation of User A failed (auth.uid() = %)', auth.uid();
  END IF;

  -- Create GCash wallet with PHP 5,000.00 (500000 minor) opening balance
  INSERT INTO public.accounts (user_id, name, type, initial_balance_minor)
  VALUES (v_user_a, 'GCash', 'e_wallet'::public.account_type, 500000)
  RETURNING id INTO v_a_gcash_id;

  -- Create custom expense category
  INSERT INTO public.categories (user_id, name, type, icon, color)
  VALUES (v_user_a, 'Audit Coffee', 'expense'::public.category_type, 'tag', '#059669')
  RETURNING id INTO v_a_cat_id;

  -- Create PHP 1,250.00 (125000 minor) expense in 2026-04 (Asia/Manila)
  INSERT INTO public.transactions (
    user_id, account_id, category_id, type, amount_minor, occurred_at, note
  )
  VALUES (
    v_user_a,
    v_a_gcash_id,
    v_a_cat_id,
    'expense'::public.transaction_type,
    125000,
    TIMESTAMPTZ '2026-04-15 04:00:00+00',
    'Audit expense'
  )
  RETURNING id INTO v_a_expense_id;

  -- Create atomic PHP 1,000.00 (100000 minor) transfer GCash -> Cash in 2026-04
  v_a_transfer_group_id := public.create_transfer(
    v_a_gcash_id,
    v_a_cash_id,
    100000,
    TIMESTAMPTZ '2026-04-15 05:00:00+00',
    'Audit transfer'
  );

  IF v_a_transfer_group_id IS NULL THEN
    RAISE EXCEPTION 'FAIL [2b]: create_transfer returned NULL transfer_group_id';
  END IF;

  SELECT COUNT(*)
  INTO v_count
  FROM public.transactions
  WHERE transfer_group_id = v_a_transfer_group_id;

  IF v_count <> 2 THEN
    RAISE EXCEPTION 'FAIL [2c]: Expected 2 transfer legs, found %', v_count;
  END IF;

  -- Create PHP 2,000.00 (200000 minor) budget for custom category in 2026-04
  INSERT INTO public.budgets (user_id, category_id, month, limit_minor, alert_threshold_pct)
  VALUES (v_user_a, v_a_cat_id, '2026-04', 200000, 80)
  RETURNING id INTO v_a_budget_id;

  -- Verify get_account_balances() for User A
  SELECT COUNT(*) INTO v_count FROM public.get_account_balances();
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'FAIL [2d]: Expected 2 wallets in User A balances, found %', v_count;
  END IF;

  SELECT balance_minor INTO v_cash_balance
  FROM public.get_account_balances()
  WHERE id = v_a_cash_id;

  SELECT balance_minor INTO v_gcash_balance
  FROM public.get_account_balances()
  WHERE id = v_a_gcash_id;

  IF v_cash_balance <> 100000 OR v_gcash_balance <> 275000 THEN
    RAISE EXCEPTION 'FAIL [2e]: Unexpected balances (Cash=%, GCash=%; expected 100000, 275000)', v_cash_balance, v_gcash_balance;
  END IF;

  -- Verify get_monthly_budget_summary('2026-04') excludes transfer outflow
  SELECT COUNT(*) INTO v_count FROM public.get_monthly_budget_summary('2026-04');
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [2f]: Expected 1 budget summary row for User A, found %', v_count;
  END IF;

  SELECT spent_minor, remaining_minor, percent_used
  INTO v_spent_minor, v_remaining_minor, v_percent_used
  FROM public.get_monthly_budget_summary('2026-04')
  WHERE budget_id = v_a_budget_id;

  IF v_spent_minor <> 125000 OR v_remaining_minor <> 75000 OR v_percent_used <> 62.50 THEN
    RAISE EXCEPTION 'FAIL [2g]: Unexpected budget summary (spent=%, remaining=%, pct=%; expected 125000, 75000, 62.50)',
      v_spent_minor, v_remaining_minor, v_percent_used;
  END IF;

  -- Verify get_monthly_cashflow('2026-04', 6) returns 6 rows and excludes the 100000 transfer
  SELECT COUNT(*) INTO v_count FROM public.get_monthly_cashflow('2026-04', 6);
  IF v_count <> 6 THEN
    RAISE EXCEPTION 'FAIL [2h]: Expected 6 cashflow rows for User A, found %', v_count;
  END IF;

  SELECT income_minor, expense_minor
  INTO v_income_minor, v_expense_minor
  FROM public.get_monthly_cashflow('2026-04', 6)
  WHERE month = '2026-04';

  IF NOT FOUND OR v_income_minor <> 0 OR v_expense_minor <> 125000 THEN
    RAISE EXCEPTION 'FAIL [2i]: Unexpected 2026-04 cashflow (income=%, expense=%; expected 0, 125000)',
      v_income_minor, v_expense_minor;
  END IF;

  -- Verify get_monthly_category_spend('2026-04') returns exact spend for User A's category (excluding transfer)
  SELECT COUNT(*) INTO v_count FROM public.get_monthly_category_spend('2026-04');
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [2j]: Expected 1 category spend row for User A, found %', v_count;
  END IF;

  SELECT amount_minor
  INTO v_category_spend_minor
  FROM public.get_monthly_category_spend('2026-04')
  WHERE category_id = v_a_cat_id;

  IF NOT FOUND OR v_category_spend_minor <> 125000 THEN
    RAISE EXCEPTION 'FAIL [2k]: Unexpected category spend for Audit Coffee (got %, expected 125000)',
      v_category_spend_minor;
  END IF;

  -- Insert Asia/Manila month-boundary expense: 2026-03-31 16:30+00 = 2026-04-01 00:30 Asia/Manila
  INSERT INTO public.transactions (
    user_id, account_id, category_id, type, amount_minor, occurred_at, note
  )
  VALUES (
    v_user_a,
    v_a_gcash_id,
    NULL,
    'expense'::public.transaction_type,
    25000,
    TIMESTAMPTZ '2026-03-31 16:30:00+00',
    'Manila boundary expense'
  );

  SELECT income_minor, expense_minor
  INTO v_income_minor, v_expense_minor
  FROM public.get_monthly_cashflow('2026-04', 6)
  WHERE month = '2026-03';

  IF NOT FOUND OR v_income_minor <> 0 OR v_expense_minor <> 0 THEN
    RAISE EXCEPTION 'FAIL [2l]: Manila-boundary expense leaked into 2026-03 (income=%, expense=%)',
      v_income_minor, v_expense_minor;
  END IF;

  SELECT income_minor, expense_minor
  INTO v_income_minor, v_expense_minor
  FROM public.get_monthly_cashflow('2026-04', 6)
  WHERE month = '2026-04';

  IF NOT FOUND OR v_income_minor <> 0 OR v_expense_minor <> 150000 THEN
    RAISE EXCEPTION 'FAIL [2m]: Manila-boundary expense missing from 2026-04 (income=%, expense=%; expected 0, 150000)',
      v_income_minor, v_expense_minor;
  END IF;

  SELECT amount_minor
  INTO v_category_spend_minor
  FROM public.get_monthly_category_spend('2026-04')
  WHERE category_id IS NULL;

  IF NOT FOUND OR v_category_spend_minor <> 25000 THEN
    RAISE EXCEPTION 'FAIL [2n]: Manila-boundary uncategorized spend missing from 2026-04 (got %, expected 25000)',
      v_category_spend_minor;
  END IF;

  -- Capture a transfer leg ID and create fixtures for integrity checks
  SELECT id
  INTO v_a_transfer_leg_id
  FROM public.transactions
  WHERE transfer_group_id = v_a_transfer_group_id
  LIMIT 1;

  IF v_a_transfer_leg_id IS NULL THEN
    RAISE EXCEPTION 'FAIL [2o]: Expected transfer leg id for User A';
  END IF;

  INSERT INTO public.categories (user_id, name, type, icon, color)
  VALUES (v_user_a, 'Audit Bonus', 'income'::public.category_type, 'tag', '#059669')
  RETURNING id INTO v_a_income_cat_id;

  INSERT INTO public.accounts (user_id, name, type, initial_balance_minor, is_archived)
  VALUES (v_user_a, 'Audit Archived', 'bank'::public.account_type, 75000, TRUE)
  RETURNING id INTO v_a_archived_id;

  -- Verify get_archived_account_balances() returns User A's archived wallet with exact balance
  SELECT COUNT(*) INTO v_count FROM public.get_archived_account_balances();
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [2p]: Expected 1 archived wallet for User A, found %', v_count;
  END IF;

  SELECT balance_minor
  INTO v_archived_balance
  FROM public.get_archived_account_balances()
  WHERE id = v_a_archived_id AND is_archived = TRUE;

  IF NOT FOUND OR v_archived_balance <> 75000 THEN
    RAISE EXCEPTION 'FAIL [2q]: Unexpected archived balance for User A (got %, expected 75000)', v_archived_balance;
  END IF;

  ---------------------------------------------------------------------------
  -- 3. Impersonate User B: Strict Cross-User Isolation & Preset Protection
  ---------------------------------------------------------------------------
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text,
    true
  );

  IF auth.uid() IS DISTINCT FROM v_user_b THEN
    RAISE EXCEPTION 'FAIL [3a]: Impersonation of User B failed (auth.uid() = %)', auth.uid();
  END IF;

  -- 3.1 SELECT isolation: User B must see 0 of User A's rows everywhere
  SELECT COUNT(*) INTO v_count FROM public.profiles WHERE id = v_user_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3b]: User B saw % of User A profiles', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.accounts WHERE user_id = v_user_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3c]: User B saw % of User A accounts', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.categories WHERE user_id = v_user_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3d]: User B saw % of User A custom categories', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.transactions WHERE user_id = v_user_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3e]: User B saw % of User A transactions', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.budgets WHERE user_id = v_user_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3f]: User B saw % of User A budgets', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.get_account_balances()
  WHERE id IN (v_a_cash_id, v_a_gcash_id);
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3g]: User B saw % of User A rows via get_account_balances()', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.get_archived_account_balances();
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3g1]: User B saw % rows via get_archived_account_balances()', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.get_monthly_budget_summary('2026-04');
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3h]: User B saw % rows via get_monthly_budget_summary()', v_count;
  END IF;

  SELECT COALESCE(SUM(income_minor + expense_minor), 0)
  INTO v_cashflow_total
  FROM public.get_monthly_cashflow('2026-04', 6);
  IF v_cashflow_total <> 0 THEN
    RAISE EXCEPTION 'FAIL [3h1]: User B saw non-zero cashflow total (%) via get_monthly_cashflow()', v_cashflow_total;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.get_monthly_category_spend('2026-04');
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3h2]: User B saw % rows via get_monthly_category_spend()', v_count;
  END IF;

  -- 3.2 INSERT isolation: forging User A's user_id must raise 42501 (insufficient_privilege)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.accounts (user_id, name, type, initial_balance_minor)
    VALUES (v_user_a, 'Forged Wallet', 'cash'::public.account_type, 0);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3i]: User B inserted an account for User A without 42501';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.categories (user_id, name, type)
    VALUES (v_user_a, 'Forged Category', 'expense'::public.category_type);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3j]: User B inserted a category for User A without 42501';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, type, amount_minor)
    VALUES (v_user_a, v_a_gcash_id, 'expense'::public.transaction_type, 1000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3k]: User B inserted a transaction for User A without 42501';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.budgets (user_id, category_id, month, limit_minor)
    VALUES (v_user_a, v_a_cat_id, '2026-05', 100000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3l]: User B inserted a budget for User A without 42501';
  END IF;

  -- 3.3 UPDATE & DELETE isolation: targeting User A's rows must affect 0 rows
  UPDATE public.profiles SET currency_code = 'USD' WHERE id = v_user_a;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3m]: User B updated % of User A profiles', v_row_count;
  END IF;

  UPDATE public.accounts SET name = 'Hijacked' WHERE id = v_a_gcash_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3n]: User B updated % of User A accounts', v_row_count;
  END IF;

  DELETE FROM public.accounts WHERE id = v_a_gcash_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3o]: User B deleted % of User A accounts', v_row_count;
  END IF;

  UPDATE public.categories SET name = 'Hijacked' WHERE id = v_a_cat_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3p]: User B updated % of User A categories', v_row_count;
  END IF;

  DELETE FROM public.categories WHERE id = v_a_cat_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3q]: User B deleted % of User A categories', v_row_count;
  END IF;

  UPDATE public.transactions SET note = 'Hijacked' WHERE id = v_a_expense_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3r]: User B updated % of User A transactions', v_row_count;
  END IF;

  DELETE FROM public.transactions WHERE id = v_a_expense_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3s]: User B deleted % of User A transactions', v_row_count;
  END IF;

  UPDATE public.budgets SET limit_minor = 1 WHERE id = v_a_budget_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3t]: User B updated % of User A budgets', v_row_count;
  END IF;

  DELETE FROM public.budgets WHERE id = v_a_budget_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3u]: User B deleted % of User A budgets', v_row_count;
  END IF;

  -- 3.4 RPC cross-user transfer protection (SQLSTATE 22023)
  v_blocked := FALSE;
  BEGIN
    PERFORM public.create_transfer(v_a_gcash_id, v_a_cash_id, 5000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3v]: User B invoked create_transfer on User A wallets without 22023';
  END IF;

  v_blocked := FALSE;
  BEGIN
    PERFORM public.create_transfer(v_a_gcash_id, v_b_cash_id, 5000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3w]: User B invoked cross-user create_transfer (A -> B) without 22023';
  END IF;

  -- 3.5 System preset categories: readable (15 rows), immutable to authenticated users
  SELECT COUNT(*) INTO v_count FROM public.categories WHERE user_id IS NULL;
  IF v_count <> 15 THEN
    RAISE EXCEPTION 'FAIL [3x]: Expected 15 readable preset categories, found %', v_count;
  END IF;

  UPDATE public.categories SET name = 'Tampered Preset' WHERE user_id IS NULL;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3y]: User B updated % preset categories', v_row_count;
  END IF;

  DELETE FROM public.categories WHERE user_id IS NULL;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3z]: User B deleted % preset categories', v_row_count;
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.categories (user_id, name, type)
    VALUES (NULL, 'Forged Preset', 'expense'::public.category_type);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3aa]: User B inserted a NULL-owner preset category without 42501';
  END IF;

  -- 3.6 Cross-user FK & category ownership guarantees
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, type, amount_minor)
    VALUES (v_user_b, v_a_gcash_id, 'expense'::public.transaction_type, 1000);
  EXCEPTION WHEN foreign_key_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3ab]: User B inserted a transaction referencing User A account_id without 23503';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, category_id, type, amount_minor)
    VALUES (v_user_b, v_b_cash_id, v_a_cat_id, 'expense'::public.transaction_type, 1000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3ac]: User B inserted a transaction referencing User A category_id without 22023';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.budgets (user_id, category_id, month, limit_minor)
    VALUES (v_user_b, v_a_cat_id, '2026-05', 100000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3ad]: User B inserted a budget referencing User A category_id without 42501';
  END IF;

  -- 3.7 Cross-user update_transfer & delete_transfer protection
  v_blocked := FALSE;
  BEGIN
    PERFORM public.update_transfer(
      v_a_transfer_group_id,
      v_b_cash_id,
      v_a_gcash_id,
      50000,
      TIMESTAMPTZ '2026-04-16 05:00:00+00',
      'Hijacked transfer'
    );
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [3ad1]: User B invoked update_transfer on User A transfer without 22023';
  END IF;

  v_deleted_count := public.delete_transfer(v_a_transfer_group_id);
  IF v_deleted_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [3ae]: User B delete_transfer on User A group returned % (expected 0)', v_deleted_count;
  END IF;

  ---------------------------------------------------------------------------
  -- 4. Re-impersonate User A: Integrity Triggers, Transfer Guards & Timezone
  ---------------------------------------------------------------------------
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text,
    true
  );

  -- 4.1 Archived wallet transaction blocked (22023)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, type, amount_minor)
    VALUES (v_user_a, v_a_archived_id, 'expense'::public.transaction_type, 1000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4a]: User A inserted a transaction into an archived wallet without 22023';
  END IF;

  -- 4.2 Mismatched category type blocked (22023)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, category_id, type, amount_minor)
    VALUES (v_user_a, v_a_gcash_id, v_a_income_cat_id, 'expense'::public.transaction_type, 1000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4b]: User A inserted an expense with an income category without 22023';
  END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, category_id, type, amount_minor)
    VALUES (v_user_a, v_a_gcash_id, v_a_cat_id, 'income'::public.transaction_type, 1000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4c]: User A inserted an income with an expense category without 22023';
  END IF;

  -- 4.3 Direct type='transfer' blocked (22023)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, type, amount_minor)
    VALUES (v_user_a, v_a_gcash_id, 'transfer'::public.transaction_type, 1000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4d]: User A inserted a direct type=transfer row without 22023';
  END IF;

  -- 4.4 Forged transfer_group_id blocked by RLS (42501)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.transactions (user_id, account_id, type, amount_minor, transfer_group_id)
    VALUES (v_user_a, v_a_gcash_id, 'expense'::public.transaction_type, 1000, gen_random_uuid());
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4e]: User A inserted a forged transfer_group_id row without 42501';
  END IF;

  -- 4.5 Budget on income category blocked (42501)
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.budgets (user_id, category_id, month, limit_minor)
    VALUES (v_user_a, v_a_income_cat_id, '2026-04', 100000);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4f]: User A inserted a budget on an income category without 42501';
  END IF;

  -- 4.6 Transfer involving archived wallet blocked (22023)
  v_blocked := FALSE;
  BEGIN
    PERFORM public.create_transfer(v_a_gcash_id, v_a_archived_id, 5000);
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4g]: User A created a transfer to an archived wallet without 22023';
  END IF;

  -- 4.7 Single transfer leg cannot be directly UPDATED or DELETED (0 rows)
  UPDATE public.transactions
  SET note = 'Tampered transfer leg'
  WHERE id = v_a_transfer_leg_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [4h]: User A directly updated % transfer leg row(s) (expected 0)', v_row_count;
  END IF;

  DELETE FROM public.transactions
  WHERE id = v_a_transfer_leg_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [4i]: User A directly deleted % transfer leg row(s) (expected 0)', v_row_count;
  END IF;

  -- 4.7b Atomic update_transfer checks (owner happy path + guards + archived-leg edit)
  v_blocked := FALSE;
  BEGIN
    PERFORM public.update_transfer(
      v_a_transfer_group_id,
      v_a_gcash_id,
      v_a_gcash_id,
      50000,
      TIMESTAMPTZ '2026-04-16 05:00:00+00',
      'Same account'
    );
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4i1]: update_transfer allowed identical source and destination accounts without 22023';
  END IF;

  v_blocked := FALSE;
  BEGIN
    PERFORM public.update_transfer(
      v_a_transfer_group_id,
      v_a_gcash_id,
      v_a_archived_id,
      50000,
      TIMESTAMPTZ '2026-04-16 05:00:00+00',
      'Switch to unrelated archived wallet'
    );
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4i2]: update_transfer allowed switching to an unrelated archived wallet without 22023';
  END IF;

  v_updated_group_id := public.update_transfer(
    v_a_transfer_group_id,
    v_a_cash_id,
    v_a_gcash_id,
    50000,
    TIMESTAMPTZ '2026-04-16 05:00:00+00',
    'Audit transfer updated'
  );
  IF v_updated_group_id IS DISTINCT FROM v_a_transfer_group_id THEN
    RAISE EXCEPTION 'FAIL [4i3]: update_transfer returned unexpected group id %', v_updated_group_id;
  END IF;

  SELECT account_id INTO v_outflow_account_id
  FROM public.transactions
  WHERE transfer_group_id = v_a_transfer_group_id
    AND type = 'expense'::public.transaction_type
    AND amount_minor = 50000
    AND note = 'Audit transfer updated';

  SELECT account_id INTO v_inflow_account_id
  FROM public.transactions
  WHERE transfer_group_id = v_a_transfer_group_id
    AND type = 'income'::public.transaction_type
    AND amount_minor = 50000
    AND note = 'Audit transfer updated';

  IF v_outflow_account_id IS DISTINCT FROM v_a_cash_id OR v_inflow_account_id IS DISTINCT FROM v_a_gcash_id THEN
    RAISE EXCEPTION 'FAIL [4i4]: update_transfer did not atomically move legs (from=%, to=%)',
      v_outflow_account_id, v_inflow_account_id;
  END IF;

  -- Allow editing a transfer while keeping an already-archived leg wallet
  INSERT INTO public.accounts (user_id, name, type, initial_balance_minor)
  VALUES (v_user_a, 'Audit BPI', 'bank'::public.account_type, 100000)
  RETURNING id INTO v_a_bpi_id;

  v_a_archived_transfer_group_id := public.create_transfer(
    v_a_bpi_id,
    v_a_cash_id,
    40000,
    TIMESTAMPTZ '2026-04-17 05:00:00+00',
    'Before archive'
  );

  UPDATE public.accounts
  SET is_archived = TRUE
  WHERE id = v_a_bpi_id;

  v_updated_group_id := public.update_transfer(
    v_a_archived_transfer_group_id,
    v_a_bpi_id,
    v_a_gcash_id,
    30000,
    TIMESTAMPTZ '2026-04-17 06:00:00+00',
    'Edited while source archived'
  );
  IF v_updated_group_id IS DISTINCT FROM v_a_archived_transfer_group_id THEN
    RAISE EXCEPTION 'FAIL [4i5]: update_transfer failed when keeping already-archived source wallet';
  END IF;

  SELECT balance_minor INTO v_archived_balance
  FROM public.get_archived_account_balances()
  WHERE id = v_a_bpi_id;
  IF NOT FOUND OR v_archived_balance <> 70000 THEN
    RAISE EXCEPTION 'FAIL [4i6]: Unexpected balance for archived BPI wallet after update_transfer (got %, expected 70000)', v_archived_balance;
  END IF;

  -- Swapping an already-archived leg into the opposite slot must be rejected (22023)
  v_blocked := FALSE;
  BEGIN
    PERFORM public.update_transfer(
      v_a_archived_transfer_group_id,
      v_a_gcash_id,
      v_a_bpi_id,
      30000,
      TIMESTAMPTZ '2026-04-17 07:00:00+00',
      'Swap archived leg into destination'
    );
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4i7]: update_transfer allowed swapping an archived leg into the opposite slot without 22023';
  END IF;

  -- Preserving existing note when p_update_note := false
  PERFORM public.update_transfer(
    v_a_archived_transfer_group_id,
    v_a_bpi_id,
    v_a_gcash_id,
    35000,
    NULL,
    NULL,
    FALSE
  );

  SELECT note
  INTO v_preserved_note
  FROM public.transactions
  WHERE transfer_group_id = v_a_archived_transfer_group_id
    AND type = 'expense'::public.transaction_type;

  IF v_preserved_note IS DISTINCT FROM 'Edited while source archived' THEN
    RAISE EXCEPTION 'FAIL [4i8]: update_transfer(..., p_update_note := false) overwrote note (got %)', v_preserved_note;
  END IF;

  -- 4.8 Atomic delete_transfer deletes both legs for owner (returns 2)
  v_deleted_count := public.delete_transfer(v_a_transfer_group_id);
  IF v_deleted_count <> 2 THEN
    RAISE EXCEPTION 'FAIL [4j]: User A delete_transfer returned % (expected 2)', v_deleted_count;
  END IF;

  SELECT COUNT(*)
  INTO v_count
  FROM public.transactions
  WHERE transfer_group_id = v_a_transfer_group_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [4k]: Expected 0 remaining transfer legs after delete_transfer, found %', v_count;
  END IF;

  -- 4.9 Profile timezone validation rejects invalid & blank values (22023)
  v_blocked := FALSE;
  BEGIN
    UPDATE public.profiles
    SET timezone = 'Mars/Olympus_Mons'
    WHERE id = v_user_a;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4l]: User A set an invalid profiles.timezone without 22023';
  END IF;

  v_blocked := FALSE;
  BEGIN
    UPDATE public.profiles
    SET timezone = '   '
    WHERE id = v_user_a;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4m]: User A set a blank profiles.timezone without 22023';
  END IF;

  UPDATE public.profiles
  SET timezone = 'UTC'
  WHERE id = v_user_a;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [4n]: Valid profiles.timezone update affected % row(s) (expected 1)', v_row_count;
  END IF;

  -- 4.10 Profile currency_code constraint rejects invalid values (23514)
  v_blocked := FALSE;
  BEGIN
    UPDATE public.profiles
    SET currency_code = '123'
    WHERE id = v_user_a;
  EXCEPTION WHEN check_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4o]: User A set numeric profiles.currency_code without 23514';
  END IF;

  v_blocked := FALSE;
  BEGIN
    UPDATE public.profiles
    SET currency_code = 'ab'
    WHERE id = v_user_a;
  EXCEPTION WHEN check_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4p]: User A set short lowercase profiles.currency_code without 23514';
  END IF;

  UPDATE public.profiles
  SET currency_code = 'USD'
  WHERE id = v_user_a;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [4q]: Valid profiles.currency_code update affected % row(s) (expected 1)', v_row_count;
  END IF;

  -- 4.11 Immutable categories.type trigger rejects type changes (22023)
  v_blocked := FALSE;
  BEGIN
    UPDATE public.categories
    SET type = 'income'::public.category_type
    WHERE id = v_a_cat_id;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4r]: User A changed categories.type without 22023';
  END IF;

  UPDATE public.categories
  SET name = 'Audit Coffee Renamed', color = '#047857'
  WHERE id = v_a_cat_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [4s]: Valid category rename/recolor affected % row(s) (expected 1)', v_row_count;
  END IF;

  -- 4.12 Urgency-sorted get_monthly_budget_summary (highest percent_used first)
  INSERT INTO public.categories (user_id, name, type, icon, color)
  VALUES (v_user_a, 'Audit Groceries', 'expense'::public.category_type, 'tag', '#16a34a')
  RETURNING id INTO v_a_cat2_id;

  INSERT INTO public.transactions (
    user_id, account_id, category_id, type, amount_minor, occurred_at, note
  )
  VALUES (
    v_user_a,
    v_a_gcash_id,
    v_a_cat2_id,
    'expense'::public.transaction_type,
    180000,
    TIMESTAMPTZ '2026-04-18 04:00:00+00',
    'High utilization spend'
  );

  INSERT INTO public.budgets (user_id, category_id, month, limit_minor, alert_threshold_pct)
  VALUES (v_user_a, v_a_cat2_id, '2026-04', 200000, 80);

  SELECT category_id
  INTO v_first_budget_cat_id
  FROM public.get_monthly_budget_summary('2026-04')
  LIMIT 1;

  SELECT category_id
  INTO v_second_budget_cat_id
  FROM public.get_monthly_budget_summary('2026-04')
  OFFSET 1
  LIMIT 1;

  IF v_first_budget_cat_id IS DISTINCT FROM v_a_cat2_id OR v_second_budget_cat_id IS DISTINCT FROM v_a_cat_id THEN
    RAISE EXCEPTION 'FAIL [4t]: get_monthly_budget_summary did not order by percent_used DESC (first=%, second=%)',
      v_first_budget_cat_id, v_second_budget_cat_id;
  END IF;

  -- 4.13 Custom category usage RPC & case-insensitive / preset duplicate guards
  SELECT transaction_count, budget_count
  INTO v_usage_tx_count, v_usage_budget_count
  FROM public.get_custom_category_usage()
  WHERE category_id = v_a_cat_id;

  IF NOT FOUND OR v_usage_tx_count <> 1 OR v_usage_budget_count <> 1 THEN
    RAISE EXCEPTION 'FAIL [4u]: get_custom_category_usage returned unexpected counts for Audit Coffee Renamed (tx=%, budget=%; expected 1, 1)',
      v_usage_tx_count, v_usage_budget_count;
  END IF;

  -- Case-insensitive duplicate custom category must raise 23505
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.categories (user_id, name, type, color)
    VALUES (v_user_a, 'audit coffee renamed', 'expense'::public.category_type, '#065f46');
  EXCEPTION WHEN unique_violation THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4v]: Case-insensitive duplicate custom category was not blocked by unique index (23505)';
  END IF;

  -- Custom category conflicting with a built-in preset (case-insensitive) must raise 22023
  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.categories (user_id, name, type, color)
    VALUES (v_user_a, '  food & dining  ', 'expense'::public.category_type, '#065f46');
  EXCEPTION WHEN invalid_parameter_value THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'FAIL [4w]: Custom category conflicting with preset category was not blocked (22023)';
  END IF;

  -- Verify User B sees 0 rows in get_custom_category_usage()
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text,
    true
  );

  SELECT COUNT(*) INTO v_count FROM public.get_custom_category_usage();
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL [4x]: User B saw % rows via get_custom_category_usage() (expected 0)', v_count;
  END IF;

  RESET ROLE;
  RAISE NOTICE 'RLS audit passed: signup trigger, 15 presets, RPCs, archived balances, update_transfer, custom category usage/uniqueness, urgency budget sort, two-user isolation, currency/category/timezone guards, and preset immutability verified.';
END
$$;

ROLLBACK;
