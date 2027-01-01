export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type AccountType = 'cash' | 'bank' | 'e_wallet' | 'credit_card';
export type CategoryType = 'expense' | 'income';
export type TransactionType = 'expense' | 'income' | 'transfer';
export type BudgetStatus = 'ok' | 'warning' | 'exceeded';

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          currency_code: string;
          timezone: string;
          created_at: string;
        };
        Insert: {
          id: string;
          currency_code?: string;
          timezone?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          currency_code?: string;
          timezone?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      accounts: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          type: AccountType;
          initial_balance_minor: number;
          is_archived: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          type: AccountType;
          initial_balance_minor?: number;
          is_archived?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          type?: AccountType;
          initial_balance_minor?: number;
          is_archived?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: string;
          user_id: string | null;
          name: string;
          type: CategoryType;
          icon: string;
          color: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          name: string;
          type: CategoryType;
          icon?: string;
          color?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          name?: string;
          type?: CategoryType;
          icon?: string;
          color?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      transactions: {
        Row: {
          id: string;
          user_id: string;
          account_id: string;
          category_id: string | null;
          type: TransactionType;
          amount_minor: number;
          occurred_at: string;
          transfer_group_id: string | null;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          account_id: string;
          category_id?: string | null;
          type: TransactionType;
          amount_minor: number;
          occurred_at?: string;
          transfer_group_id?: string | null;
          note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          account_id?: string;
          category_id?: string | null;
          type?: TransactionType;
          amount_minor?: number;
          occurred_at?: string;
          transfer_group_id?: string | null;
          note?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      budgets: {
        Row: {
          id: string;
          user_id: string;
          category_id: string;
          month: string;
          limit_minor: number;
          alert_threshold_pct: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          category_id: string;
          month: string;
          limit_minor: number;
          alert_threshold_pct?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          category_id?: string;
          month?: string;
          limit_minor?: number;
          alert_threshold_pct?: number;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      get_account_balances: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
          type: AccountType;
          initial_balance_minor: number;
          balance_minor: number;
          is_archived: boolean;
        }[];
      };
      get_archived_account_balances: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
          type: AccountType;
          initial_balance_minor: number;
          balance_minor: number;
          is_archived: boolean;
        }[];
      };
      create_transfer: {
        Args: {
          p_from_account: string;
          p_to_account: string;
          p_amount_minor: number;
          p_occurred_at?: string;
          p_note?: string | null;
        };
        Returns: string;
      };
      update_transfer: {
        Args: {
          p_transfer_group_id: string;
          p_from_account: string;
          p_to_account: string;
          p_amount_minor: number;
          p_occurred_at?: string | null;
          p_note?: string | null;
          p_update_note?: boolean;
        };
        Returns: string;
      };
      get_custom_category_usage: {
        Args: Record<PropertyKey, never>;
        Returns: {
          category_id: string;
          transaction_count: number;
          budget_count: number;
        }[];
      };
      delete_transfer: {
        Args: {
          p_transfer_group_id: string;
        };
        Returns: number;
      };
      get_monthly_budget_summary: {
        Args: {
          p_month: string;
        };
        Returns: {
          budget_id: string;
          category_id: string;
          category_name: string;
          category_icon: string;
          category_color: string;
          month: string;
          limit_minor: number;
          alert_threshold_pct: number;
          spent_minor: number;
          remaining_minor: number;
          percent_used: number;
        }[];
      };
      get_monthly_cashflow: {
        Args: {
          p_month: string;
          p_months?: number;
        };
        Returns: {
          month: string;
          income_minor: number;
          expense_minor: number;
        }[];
      };
      get_monthly_category_spend: {
        Args: {
          p_month: string;
        };
        Returns: {
          category_id: string | null;
          category_name: string;
          category_color: string;
          amount_minor: number;
        }[];
      };
    };
    Enums: {
      account_type: AccountType;
      category_type: CategoryType;
      transaction_type: TransactionType;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

export type AccountRow = Database['public']['Tables']['accounts']['Row'];
export type CategoryRow = Database['public']['Tables']['categories']['Row'];
export type TransactionRow = Database['public']['Tables']['transactions']['Row'];
export type BudgetRow = Database['public']['Tables']['budgets']['Row'];
export type AccountBalanceRow =
  Database['public']['Functions']['get_account_balances']['Returns'][number];
export type MonthlyBudgetSummaryRow =
  Database['public']['Functions']['get_monthly_budget_summary']['Returns'][number];
