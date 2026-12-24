// Generated from the database schema. Do not edit by hand.
// Regenerate after a migration with: npm run gen:types (see README, "Local development").

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      app_heartbeat: {
        Row: {
          beat_at: string;
          beats: number;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          beat_at?: string;
          beats?: number;
          id?: number;
        };
        Update: {
          beat_at?: string;
          beats?: number;
          id?: number;
        };
        Relationships: [];
      };
      board_members: {
        Row: {
          board_id: string;
          joined_at: string | null;
          persona: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          board_id: string;
          joined_at?: string | null;
          persona?: string | null;
          user_id: string;
        };
        Update: {
          board_id?: string;
          joined_at?: string | null;
          persona?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'board_members_board_id_fkey';
            columns: ['board_id'];
            isOneToOne: false;
            referencedRelation: 'boards';
            referencedColumns: ['id'];
          },
        ];
      };
      boards: {
        Row: {
          archived_at: string | null;
          board_title: string;
          couple_code: string;
          created_at: string;
          created_by: string | null;
          dedication: string | null;
          given_by: string | null;
          id: string;
          next_started_at: string | null;
          next_started_by: string | null;
          opened_at: string | null;
          person_a: string;
          person_b: string;
          previous_board_id: string | null;
          released_at: string | null;
          up_next_at: string | null;
          up_next_square_id: string | null;
          updated_at: string;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          board_title?: string;
          couple_code: string;
          created_at?: string;
          created_by?: string | null;
          dedication?: string | null;
          given_by?: string | null;
          id?: string;
          next_started_at?: string | null;
          next_started_by?: string | null;
          opened_at?: string | null;
          person_a?: string;
          person_b?: string;
          previous_board_id?: string | null;
          released_at?: string | null;
          up_next_at?: string | null;
          up_next_square_id?: string | null;
          updated_at?: string;
          year?: number;
        };
        Update: {
          archived_at?: string | null;
          board_title?: string;
          couple_code?: string;
          created_at?: string;
          created_by?: string | null;
          dedication?: string | null;
          given_by?: string | null;
          id?: string;
          next_started_at?: string | null;
          next_started_by?: string | null;
          opened_at?: string | null;
          person_a?: string;
          person_b?: string;
          previous_board_id?: string | null;
          released_at?: string | null;
          up_next_at?: string | null;
          up_next_square_id?: string | null;
          updated_at?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'boards_previous_board_id_fkey';
            columns: ['previous_board_id'];
            isOneToOne: false;
            referencedRelation: 'boards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'boards_up_next_square_id_fkey';
            columns: ['up_next_square_id'];
            isOneToOne: false;
            referencedRelation: 'squares';
            referencedColumns: ['id'];
          },
        ];
      };
      photos: {
        Row: {
          board_id: string;
          bytes: number;
          height: number | null;
          id: string;
          mime: string;
          square_id: string;
          storage_path: string;
          thumb_path: string | null;
          uploaded_at: string;
          uploaded_by: string | null;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          board_id: string;
          bytes: number;
          height?: number | null;
          id?: string;
          mime: string;
          square_id: string;
          storage_path: string;
          thumb_path?: string | null;
          uploaded_at?: string;
          uploaded_by?: string | null;
          width?: number | null;
        };
        Update: {
          board_id?: string;
          bytes?: number;
          height?: number | null;
          id?: string;
          mime?: string;
          square_id?: string;
          storage_path?: string;
          thumb_path?: string | null;
          uploaded_at?: string;
          uploaded_by?: string | null;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'photos_board_id_fkey';
            columns: ['board_id'];
            isOneToOne: false;
            referencedRelation: 'boards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'photos_square_id_fkey';
            columns: ['square_id'];
            isOneToOne: false;
            referencedRelation: 'squares';
            referencedColumns: ['id'];
          },
        ];
      };
      prizes: {
        Row: {
          board_id: string;
          done_on: string | null;
          giver: string | null;
          opened_at: string | null;
          rung: string;
          sealed_at: string | null;
          text: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          board_id: string;
          done_on?: string | null;
          giver?: string | null;
          opened_at?: string | null;
          rung: string;
          sealed_at?: string | null;
          text?: string | null;
          updated_at?: string;
        };
        Update: {
          board_id?: string;
          done_on?: string | null;
          giver?: string | null;
          opened_at?: string | null;
          rung?: string;
          sealed_at?: string | null;
          text?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'prizes_board_id_fkey';
            columns: ['board_id'];
            isOneToOne: false;
            referencedRelation: 'boards';
            referencedColumns: ['id'];
          },
        ];
      };
      squares: {
        Row: {
          author: string | null;
          board_id: string;
          carried_from: string | null;
          completed_at: string | null;
          created_by: string | null;
          date_notes: string | null;
          description: string | null;
          id: string;
          is_free: boolean;
          is_surprise: boolean;
          line_a: string | null;
          line_b: string | null;
          planned_for: string | null;
          position: number;
          revealed_at: string | null;
          status: string;
          tags: string[];
          teaser: string | null;
          title: string | null;
          updated_at: string;
          vibe_rating: number | null;
        };
        ComputedFields: never;
        Insert: {
          author?: string | null;
          board_id: string;
          carried_from?: string | null;
          completed_at?: string | null;
          created_by?: string | null;
          date_notes?: string | null;
          description?: string | null;
          id?: string;
          is_free?: boolean;
          is_surprise?: boolean;
          line_a?: string | null;
          line_b?: string | null;
          planned_for?: string | null;
          position: number;
          revealed_at?: string | null;
          status?: string;
          tags?: string[];
          teaser?: string | null;
          title?: string | null;
          updated_at?: string;
          vibe_rating?: number | null;
        };
        Update: {
          author?: string | null;
          board_id?: string;
          carried_from?: string | null;
          completed_at?: string | null;
          created_by?: string | null;
          date_notes?: string | null;
          description?: string | null;
          id?: string;
          is_free?: boolean;
          is_surprise?: boolean;
          line_a?: string | null;
          line_b?: string | null;
          planned_for?: string | null;
          position?: number;
          revealed_at?: string | null;
          status?: string;
          tags?: string[];
          teaser?: string | null;
          title?: string | null;
          updated_at?: string;
          vibe_rating?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'squares_board_id_fkey';
            columns: ['board_id'];
            isOneToOne: false;
            referencedRelation: 'boards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'squares_carried_from_fkey';
            columns: ['carried_from'];
            isOneToOne: false;
            referencedRelation: 'squares';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      board_lineage: { Args: { p_board_id: string }; Returns: string[] };
      claim_prepared_card: { Args: { p_board_id: string }; Returns: string };
      create_board_with_squares: {
        Args: { p_board_title?: string; p_free_space?: boolean; p_person_a?: string; p_person_b?: string; p_year?: number };
        Returns: string;
      };
      deal_squares: { Args: { p_board_id: string; p_created_by: string; p_free_space: boolean }; Returns: undefined };
      generate_couple_code: { Args: Record<PropertyKey, never>; Returns: string };
      give_board: { Args: { p_board_id: string }; Returns: string };
      heartbeat: { Args: Record<PropertyKey, never>; Returns: string };
      is_board_archived: { Args: { p_board_id: string }; Returns: boolean };
      is_board_member: { Args: { board_uuid: string }; Returns: boolean };
      join_board_by_code: { Args: { p_all_years?: boolean; p_couple_code: string }; Returns: string };
      mark_board_opened: { Args: { p_board_id: string }; Returns: string };
      new_unique_couple_code: { Args: Record<PropertyKey, never>; Returns: string };
      photo_path_is_kept: { Args: { p_name: string }; Returns: boolean };
      regenerate_couple_code: { Args: { p_board_id: string }; Returns: string };
      set_my_persona: { Args: { p_board_id: string; p_persona: string | null }; Returns: undefined };
      start_next_year: { Args: { p_as_gift?: boolean; p_board_id: string; p_carry?: Json }; Returns: string };
      sync_my_cards: { Args: Record<PropertyKey, never>; Returns: string[] };
    };
    Enums: {
      [_ in never]: never;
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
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
  PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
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
  public: {
    Enums: {},
  },
} as const;
