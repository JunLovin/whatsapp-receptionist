export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      appointments: {
        Row: {
          contact_id: string;
          created_at: string;
          created_by: Database['public']['Enums']['appointment_creator'];
          ends_at: string;
          id: string;
          reminder_attempts: number;
          reminder_sent_at: string | null;
          service_id: string;
          starts_at: string;
          status: Database['public']['Enums']['appointment_status'];
          tenant_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact_id: string;
          created_at?: string;
          created_by: Database['public']['Enums']['appointment_creator'];
          ends_at: string;
          id?: string;
          reminder_attempts?: number;
          reminder_sent_at?: string | null;
          service_id: string;
          starts_at: string;
          status?: Database['public']['Enums']['appointment_status'];
          tenant_id: string;
        };
        Update: {
          contact_id?: string;
          created_at?: string;
          created_by?: Database['public']['Enums']['appointment_creator'];
          ends_at?: string;
          id?: string;
          reminder_attempts?: number;
          reminder_sent_at?: string | null;
          service_id?: string;
          starts_at?: string;
          status?: Database['public']['Enums']['appointment_status'];
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'appointments_tenant_id_contact_id_fkey';
            columns: ['tenant_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'appointments_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appointments_tenant_id_service_id_fkey';
            columns: ['tenant_id', 'service_id'];
            isOneToOne: false;
            referencedRelation: 'services';
            referencedColumns: ['tenant_id', 'id'];
          },
        ];
      };
      availability_exceptions: {
        Row: {
          ends_on: string;
          id: string;
          reason: string;
          starts_on: string;
          tenant_id: string;
        };
        ComputedFields: never;
        Insert: {
          ends_on: string;
          id?: string;
          reason?: string;
          starts_on: string;
          tenant_id: string;
        };
        Update: {
          ends_on?: string;
          id?: string;
          reason?: string;
          starts_on?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'availability_exceptions_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      availability_rules: {
        Row: {
          end_time: string;
          id: string;
          start_time: string;
          tenant_id: string;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          end_time: string;
          id?: string;
          start_time: string;
          tenant_id: string;
          weekday: number;
        };
        Update: {
          end_time?: string;
          id?: string;
          start_time?: string;
          tenant_id?: string;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'availability_rules_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      contacts: {
        Row: {
          consent_given_at: string | null;
          created_at: string;
          id: string;
          name: string | null;
          phone: string;
          tenant_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent_given_at?: string | null;
          created_at?: string;
          id?: string;
          name?: string | null;
          phone: string;
          tenant_id: string;
        };
        Update: {
          consent_given_at?: string | null;
          created_at?: string;
          id?: string;
          name?: string | null;
          phone?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contacts_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      conversations: {
        Row: {
          contact_id: string;
          created_at: string;
          id: string;
          last_activity_at: string;
          status: Database['public']['Enums']['conversation_status'];
          tenant_id: string;
          window_expires_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          contact_id: string;
          created_at?: string;
          id?: string;
          last_activity_at?: string;
          status?: Database['public']['Enums']['conversation_status'];
          tenant_id: string;
          window_expires_at?: string | null;
        };
        Update: {
          contact_id?: string;
          created_at?: string;
          id?: string;
          last_activity_at?: string;
          status?: Database['public']['Enums']['conversation_status'];
          tenant_id?: string;
          window_expires_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'conversations_tenant_id_contact_id_fkey';
            columns: ['tenant_id', 'contact_id'];
            isOneToOne: false;
            referencedRelation: 'contacts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'conversations_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      handoffs: {
        Row: {
          conversation_id: string;
          created_at: string;
          id: string;
          reason: string;
          resolved_at: string | null;
          tenant_id: string;
        };
        ComputedFields: never;
        Insert: {
          conversation_id: string;
          created_at?: string;
          id?: string;
          reason: string;
          resolved_at?: string | null;
          tenant_id: string;
        };
        Update: {
          conversation_id?: string;
          created_at?: string;
          id?: string;
          reason?: string;
          resolved_at?: string | null;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'handoffs_tenant_id_conversation_id_fkey';
            columns: ['tenant_id', 'conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'handoffs_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      knowledge_items: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          search: unknown;
          tenant_id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          search?: never;
          tenant_id: string;
          title: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          search?: never;
          tenant_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'knowledge_items_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      messages: {
        Row: {
          ai_cost_usd: number | null;
          author: Database['public']['Enums']['message_author'];
          body: string;
          category: Database['public']['Enums']['message_category'] | null;
          conversation_id: string;
          cost_usd: number | null;
          created_at: string;
          delivery_failed_at: string | null;
          id: string;
          input_tokens: number | null;
          output_tokens: number | null;
          tenant_id: string;
          wa_message_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_cost_usd?: number | null;
          author: Database['public']['Enums']['message_author'];
          body: string;
          category?: Database['public']['Enums']['message_category'] | null;
          conversation_id: string;
          cost_usd?: number | null;
          created_at?: string;
          delivery_failed_at?: string | null;
          id?: string;
          input_tokens?: number | null;
          output_tokens?: number | null;
          tenant_id: string;
          wa_message_id?: string | null;
        };
        Update: {
          ai_cost_usd?: number | null;
          author?: Database['public']['Enums']['message_author'];
          body?: string;
          category?: Database['public']['Enums']['message_category'] | null;
          conversation_id?: string;
          cost_usd?: number | null;
          created_at?: string;
          delivery_failed_at?: string | null;
          id?: string;
          input_tokens?: number | null;
          output_tokens?: number | null;
          tenant_id?: string;
          wa_message_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_tenant_id_conversation_id_fkey';
            columns: ['tenant_id', 'conversation_id'];
            isOneToOne: false;
            referencedRelation: 'conversations';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'messages_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      services: {
        Row: {
          active: boolean;
          created_at: string;
          duration_minutes: number;
          id: string;
          name: string;
          price_cents: number;
          tenant_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          duration_minutes: number;
          id?: string;
          name: string;
          price_cents: number;
          tenant_id: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          duration_minutes?: number;
          id?: string;
          name?: string;
          price_cents?: number;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'services_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tenant_users: {
        Row: {
          created_at: string;
          role: Database['public']['Enums']['tenant_role'];
          tenant_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          role?: Database['public']['Enums']['tenant_role'];
          tenant_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          role?: Database['public']['Enums']['tenant_role'];
          tenant_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tenant_users_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tenants: {
        Row: {
          active: boolean;
          ai_model: string;
          created_at: string;
          id: string;
          min_notice_minutes: number;
          name: string;
          personality_prompt: string;
          time_zone: string;
          welcome_message: string;
          whatsapp_phone_number_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          ai_model?: string;
          created_at?: string;
          id?: string;
          min_notice_minutes?: number;
          name: string;
          personality_prompt?: string;
          time_zone?: string;
          welcome_message?: string;
          whatsapp_phone_number_id?: string | null;
        };
        Update: {
          active?: boolean;
          ai_model?: string;
          created_at?: string;
          id?: string;
          min_notice_minutes?: number;
          name?: string;
          personality_prompt?: string;
          time_zone?: string;
          welcome_message?: string;
          whatsapp_phone_number_id?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      panel_metrics: {
        Args: { p_month: string; p_tenant_id: string };
        Returns: {
          ai_cost_usd: number;
          avg_response_seconds: number;
          bot_appointments: number;
          conversations: number;
          messages_sent: number;
          meta_cost_usd: number;
          resolved_by_bot: number;
        }[];
      };
    };
    Enums: {
      appointment_creator: 'bot' | 'human';
      appointment_status: 'booked' | 'cancelled' | 'completed' | 'no_show';
      conversation_status: 'bot' | 'human' | 'closed';
      message_author: 'contact' | 'bot' | 'human';
      message_category: 'service' | 'utility' | 'marketing' | 'authentication';
      tenant_role: 'owner' | 'staff';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema['Enums']
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      appointment_creator: ['bot', 'human'],
      appointment_status: ['booked', 'cancelled', 'completed', 'no_show'],
      conversation_status: ['bot', 'human', 'closed'],
      message_author: ['contact', 'bot', 'human'],
      message_category: ['service', 'utility', 'marketing', 'authentication'],
      tenant_role: ['owner', 'staff'],
    },
  },
} as const;
