export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      custom_articles: {
        Row: {
          category: string | null
          created_at: string
          created_by: string | null
          dimension: string
          id: string
          name: string
          quantity: number | null
          supplier_price: number
        }
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          dimension: string
          id?: string
          name: string
          quantity?: number | null
          supplier_price: number
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string | null
          dimension?: string
          id?: string
          name?: string
          quantity?: number | null
          supplier_price?: number
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          date: string
          deleted_at: string | null
          id: string
          note: string | null
          title: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          title: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          title?: string
        }
        Relationships: []
      }
      forecasts: {
        Row: {
          amount: number
          confirmed_at: string | null
          created_at: string
          created_by: string | null
          date: string
          deleted_at: string | null
          id: string
          label: string
          status: string
          type: string
        }
        Insert: {
          amount: number
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          id?: string
          label: string
          status?: string
          type: string
        }
        Update: {
          amount?: number
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          id?: string
          label?: string
          status?: string
          type?: string
        }
        Relationships: []
      }
      history: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string
          id: string
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      other_income: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          date: string
          deleted_at: string | null
          id: string
          note: string | null
          title: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          title: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          title?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          deleted_at: string | null
          email: string
          full_name: string | null
          id: string
          status: Database["public"]["Enums"]["profile_status"]
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          email: string
          full_name?: string | null
          id: string
          status?: Database["public"]["Enums"]["profile_status"]
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          status?: Database["public"]["Enums"]["profile_status"]
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      sales: {
        Row: {
          amount: number
          article: string
          assigned_to: string | null
          assistant_gain: number
          assistant_id: string | null
          cancellation_reason: string | null
          client_phone: string
          color: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          created_by_role: string | null
          deleted_at: string | null
          delivered_at: string | null
          delivered_by: string | null
          dimension: string
          id: string
          is_pickup: boolean
          is_unassigned: boolean
          issue_price_announced: number | null
          issue_price_client: number | null
          issue_price_final: number | null
          issue_reason: string | null
          issue_reported_at: string | null
          issue_reported_by: string | null
          items: Json | null
          scheduled_delivery_date: string | null
          second_item: Json | null
          status: Database["public"]["Enums"]["sale_status"]
          supplier_price: number
          third_item: Json | null
          tv_model: string | null
          walk_in: boolean
          week_number: number
        }
        Insert: {
          amount: number
          article: string
          assigned_to?: string | null
          assistant_gain?: number
          assistant_id?: string | null
          cancellation_reason?: string | null
          client_phone: string
          color: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          created_by_role?: string | null
          deleted_at?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          dimension: string
          id?: string
          is_pickup?: boolean
          is_unassigned?: boolean
          issue_price_announced?: number | null
          issue_price_client?: number | null
          issue_price_final?: number | null
          issue_reason?: string | null
          issue_reported_at?: string | null
          issue_reported_by?: string | null
          items?: Json | null
          scheduled_delivery_date?: string | null
          second_item?: Json | null
          status?: Database["public"]["Enums"]["sale_status"]
          supplier_price: number
          third_item?: Json | null
          tv_model?: string | null
          walk_in?: boolean
          week_number: number
        }
        Update: {
          amount?: number
          article?: string
          assigned_to?: string | null
          assistant_gain?: number
          assistant_id?: string | null
          cancellation_reason?: string | null
          client_phone?: string
          color?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          created_by_role?: string | null
          deleted_at?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          dimension?: string
          id?: string
          is_pickup?: boolean
          is_unassigned?: boolean
          issue_price_announced?: number | null
          issue_price_client?: number | null
          issue_price_final?: number | null
          issue_reason?: string | null
          issue_reported_at?: string | null
          issue_reported_by?: string | null
          items?: Json | null
          scheduled_delivery_date?: string | null
          second_item?: Json | null
          status?: Database["public"]["Enums"]["sale_status"]
          supplier_price?: number
          third_item?: Json | null
          tv_model?: string | null
          walk_in?: boolean
          week_number?: number
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      auto_progress_scheduled_sales: { Args: never; Returns: number }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "delivery" | "assistant" | "supplier"
      profile_status: "pending" | "approved" | "rejected"
      sale_status:
        | "programmee"
        | "en_cours"
        | "livre"
        | "annule"
        | "discussion_delivery"
        | "issue_reported"
        | "in_delivery"
        | "ready_for_pickup"
        | "picked_up"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "delivery", "assistant", "supplier"],
      profile_status: ["pending", "approved", "rejected"],
      sale_status: [
        "programmee",
        "en_cours",
        "livre",
        "annule",
        "discussion_delivery",
        "issue_reported",
        "in_delivery",
        "ready_for_pickup",
        "picked_up",
      ],
    },
  },
} as const
