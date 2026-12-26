-- seed.sql
-- Idempotent preset system categories (user_id IS NULL) for Philippine personal finance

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
