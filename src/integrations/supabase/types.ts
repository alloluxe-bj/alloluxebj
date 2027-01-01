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
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      assistant_payouts: {
        Row: {
          assistant_id: string
          created_at: string
          deduction: number
          gain_brut: number
          gain_net: number
          id: string
          paid_at: string | null
          paid_by: string | null
          profit_total: number
          updated_at: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          assistant_id: string
          created_at?: string
          deduction?: number
          gain_brut?: number
          gain_net?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          profit_total?: number
          updated_at?: string
          week_end: string
          week_start: string
        }
        Update: {
          assistant_id?: string
          created_at?: string
          deduction?: number
          gain_brut?: number
          gain_net?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          profit_total?: number
          updated_at?: string
          week_end?: string
          week_start?: string
        }
        Relationships: []
      }
      call_participants: {
        Row: {
          call_id: string
          created_at: string
          joined_at: string | null
          left_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          call_id: string
          created_at?: string
          joined_at?: string | null
          left_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          call_id?: string
          created_at?: string
          joined_at?: string | null
          left_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_participants_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "calls"
            referencedColumns: ["id"]
          },
        ]
      }
      call_signals: {
        Row: {
          call_id: string
          created_at: string
          from_user: string
          id: string
          payload: NonNullable<Json>
          to_user: string
        }
        ComputedFields: never
        Insert: {
          call_id: string
          created_at?: string
          from_user: string
          id?: string
          payload: NonNullable<Json>
          to_user: string
        }
        Update: {
          call_id?: string
          created_at?: string
          from_user?: string
          id?: string
          payload?: NonNullable<Json>
          to_user?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_signals_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "calls"
            referencedColumns: ["id"]
          },
        ]
      }
      calls: {
        Row: {
          callee_id: string | null
          caller_id: string
          conversation_id: string
          created_at: string
          ended_at: string | null
          id: string
          is_group: boolean
          kind: Database["public"]["Enums"]["call_kind"]
          started_at: string | null
          status: Database["public"]["Enums"]["call_status"]
        }
        ComputedFields: never
        Insert: {
          callee_id?: string | null
          caller_id: string
          conversation_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          is_group?: boolean
          kind?: Database["public"]["Enums"]["call_kind"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["call_status"]
        }
        Update: {
          callee_id?: string | null
          caller_id?: string
          conversation_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          is_group?: boolean
          kind?: Database["public"]["Enums"]["call_kind"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["call_status"]
        }
        Relationships: [
          {
            foreignKeyName: "calls_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          hidden_at: string | null
          joined_at: string
          last_read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          hidden_at?: string | null
          joined_at?: string
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          hidden_at?: string | null
          joined_at?: string
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          last_message_at: string
          sale_id: string | null
          title: string | null
          type: Database["public"]["Enums"]["conversation_type"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string
          sale_id?: string | null
          title?: string | null
          type?: Database["public"]["Enums"]["conversation_type"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_message_at?: string
          sale_id?: string | null
          title?: string | null
          type?: Database["public"]["Enums"]["conversation_type"]
        }
        Relationships: [
          {
            foreignKeyName: "conversations_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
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
        ComputedFields: never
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
          is_sensitive: boolean
          note: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          date?: string
          deleted_at?: string | null
          id?: string
          is_sensitive?: boolean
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
          is_sensitive?: boolean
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
        ComputedFields: never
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
        ComputedFields: never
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
      message_status: {
        Row: {
          conversation_id: string
          created_at: string
          delivered_at: string | null
          message_id: string
          read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          delivered_at?: string | null
          message_id: string
          read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          delivered_at?: string | null
          message_id?: string
          read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_status_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_status_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          call_id: string | null
          content: string | null
          conversation_id: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          kind: Database["public"]["Enums"]["message_kind"]
          media_height: number | null
          media_mime: string | null
          media_thumb_url: string | null
          media_url: string | null
          media_width: number | null
          sender_id: string | null
          voice_duration_ms: number | null
          voice_url: string | null
        }
        ComputedFields: never
        Insert: {
          call_id?: string | null
          content?: string | null
          conversation_id: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["message_kind"]
          media_height?: number | null
          media_mime?: string | null
          media_thumb_url?: string | null
          media_url?: string | null
          media_width?: number | null
          sender_id?: string | null
          voice_duration_ms?: number | null
          voice_url?: string | null
        }
        Update: {
          call_id?: string | null
          content?: string | null
          conversation_id?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["message_kind"]
          media_height?: number | null
          media_mime?: string | null
          media_thumb_url?: string | null
          media_url?: string | null
          media_width?: number | null
          sender_id?: string | null
          voice_duration_ms?: number | null
          voice_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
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
        ComputedFields: never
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
          is_online: boolean
          last_seen_at: string | null
          status: Database["public"]["Enums"]["profile_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          email: string
          full_name?: string | null
          id: string
          is_online?: boolean
          last_seen_at?: string | null
          status?: Database["public"]["Enums"]["profile_status"]
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          is_online?: boolean
          last_seen_at?: string | null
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
        ComputedFields: never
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
          assistant_name: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          client_phone: string
          color: string
          comment: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          created_by_role: string | null
          deleted_at: string | null
          delivered_at: string | null
          delivered_by: string | null
          delivery_time: string | null
          dimension: string
          extra_items: Json | null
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
          picked_up_at: string | null
          sale_date: string
          sale_number: string | null
          scheduled_delivery_date: string | null
          second_item: Json | null
          status: Database["public"]["Enums"]["sale_status"]
          supplier_price: number
          third_item: Json | null
          total_profit: number
          tv_model: string | null
          walk_in: boolean
          week_number: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          article: string
          assigned_to?: string | null
          assistant_gain?: number
          assistant_id?: string | null
          assistant_name?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          client_phone: string
          color: string
          comment?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          created_by_role?: string | null
          deleted_at?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          delivery_time?: string | null
          dimension: string
          extra_items?: Json | null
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
          picked_up_at?: string | null
          sale_date?: string
          sale_number?: string | null
          scheduled_delivery_date?: string | null
          second_item?: Json | null
          status?: Database["public"]["Enums"]["sale_status"]
          supplier_price: number
          third_item?: Json | null
          total_profit?: number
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
          assistant_name?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          client_phone?: string
          color?: string
          comment?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          created_by_role?: string | null
          deleted_at?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          delivery_time?: string | null
          dimension?: string
          extra_items?: Json | null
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
          picked_up_at?: string | null
          sale_date?: string
          sale_number?: string | null
          scheduled_delivery_date?: string | null
          second_item?: Json | null
          status?: Database["public"]["Enums"]["sale_status"]
          supplier_price?: number
          third_item?: Json | null
          total_profit?: number
          tv_model?: string | null
          walk_in?: boolean
          week_number?: number
        }
        Relationships: []
      }
      supplier_deductions: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          date: string
          deleted_at: string | null
          id: string
          note: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          date?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          title: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          date?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          title?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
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
      auto_progress_scheduled_sales: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_conversation_member: {
        Args: { _conv: string; _user: string }
        Returns: boolean
      }
      purge_cancelled_sales: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
    }
    Enums: {
      app_role: "admin" | "delivery" | "assistant" | "supplier" | "supervisor"
      call_kind: "audio" | "video"
      call_status: "ringing" | "active" | "ended" | "missed" | "declined"
      conversation_type: "direct" | "group"
      message_kind: "text" | "voice" | "system" | "call" | "image" | "sticker"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "delivery", "assistant", "supplier", "supervisor"],
      call_kind: ["audio", "video"],
      call_status: ["ringing", "active", "ended", "missed", "declined"],
      conversation_type: ["direct", "group"],
      message_kind: ["text", "voice", "system", "call", "image", "sticker"],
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
