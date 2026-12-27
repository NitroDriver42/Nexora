export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      ai_feedback: {
        Row: {
          answer: string;
          created_at: string;
          id: string;
          org_id: string;
          question: string;
          rating: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          answer: string;
          created_at?: string;
          id?: string;
          org_id: string;
          question: string;
          rating: number;
          user_id?: string;
        };
        Update: {
          answer?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          question?: string;
          rating?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_feedback_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_feedback_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_usage: {
        Row: {
          org_id: string;
          requests: number;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          org_id: string;
          requests?: number;
          window_start: string;
        };
        Update: {
          org_id?: string;
          requests?: number;
          window_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_usage_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      alert_activity: {
        Row: {
          action: string;
          actor_id: string | null;
          alert_id: string;
          created_at: string;
          id: number;
          note: string | null;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          alert_id: string;
          created_at?: string;
          id?: never;
          note?: string | null;
          org_id: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          alert_id?: string;
          created_at?: string;
          id?: never;
          note?: string | null;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alert_activity_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alert_activity_alert_id_org_id_fkey";
            columns: ["alert_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "alerts";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "alert_activity_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      alert_rules: {
        Row: {
          created_at: string;
          created_by: string | null;
          default_key: string | null;
          duration_minutes: number;
          enabled: boolean;
          id: string;
          name: string;
          org_id: string;
          rule_type: string;
          scope_component_type:
            Database["public"]["Enums"]["component_type"] | null;
          scope_location_id: string | null;
          scope_type: string;
          severity: string;
          threshold: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          default_key?: string | null;
          duration_minutes?: number;
          enabled?: boolean;
          id?: string;
          name: string;
          org_id: string;
          rule_type: string;
          scope_component_type?:
            Database["public"]["Enums"]["component_type"] | null;
          scope_location_id?: string | null;
          scope_type?: string;
          severity?: string;
          threshold?: number | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          default_key?: string | null;
          duration_minutes?: number;
          enabled?: boolean;
          id?: string;
          name?: string;
          org_id?: string;
          rule_type?: string;
          scope_component_type?:
            Database["public"]["Enums"]["component_type"] | null;
          scope_location_id?: string | null;
          scope_type?: string;
          severity?: string;
          threshold?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "alert_rules_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alert_rules_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alert_rules_scope_location_id_org_id_fkey";
            columns: ["scope_location_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      alerts: {
        Row: {
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          component_id: string;
          detail: string | null;
          id: string;
          notified_at: string | null;
          occurrences: number;
          opened_at: string;
          org_id: string;
          resolution: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          rule_id: string | null;
          rule_type: string;
          severity: string;
          snoozed_until: string | null;
          status: string;
          suppressed_by: string | null;
          suppressed_reason: string | null;
          title: string;
          updated_at: string;
          value: number | null;
        };
        ComputedFields: never;
        Insert: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          component_id: string;
          detail?: string | null;
          id?: string;
          notified_at?: string | null;
          occurrences?: number;
          opened_at?: string;
          org_id: string;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          rule_id?: string | null;
          rule_type: string;
          severity: string;
          snoozed_until?: string | null;
          status?: string;
          suppressed_by?: string | null;
          suppressed_reason?: string | null;
          title: string;
          updated_at?: string;
          value?: number | null;
        };
        Update: {
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          component_id?: string;
          detail?: string | null;
          id?: string;
          notified_at?: string | null;
          occurrences?: number;
          opened_at?: string;
          org_id?: string;
          resolution?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          rule_id?: string | null;
          rule_type?: string;
          severity?: string;
          snoozed_until?: string | null;
          status?: string;
          suppressed_by?: string | null;
          suppressed_reason?: string | null;
          title?: string;
          updated_at?: string;
          value?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "alerts_acknowledged_by_fkey";
            columns: ["acknowledged_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerts_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "alerts_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "alerts_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerts_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerts_rule_id_org_id_fkey";
            columns: ["rule_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "alert_rules";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          created_at: string;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          org_id: string;
          record_id: string | null;
          table_name: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          created_at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          org_id: string;
          record_id?: string | null;
          table_name: string;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          org_id?: string;
          record_id?: string | null;
          table_name?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      automation_rules: {
        Row: {
          action_key: string;
          created_at: string;
          enabled: boolean;
          id: string;
          name: string;
          org_id: string;
          params: NonNullable<Json>;
          requires_approval: boolean;
          trigger_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          action_key: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          name: string;
          org_id: string;
          params?: NonNullable<Json>;
          requires_approval?: boolean;
          trigger_key: string;
          updated_at?: string;
        };
        Update: {
          action_key?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          name?: string;
          org_id?: string;
          params?: NonNullable<Json>;
          requires_approval?: boolean;
          trigger_key?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automation_rules_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      automation_tasks: {
        Row: {
          action_key: string;
          component_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          detail: string;
          id: string;
          org_id: string;
          payload: NonNullable<Json>;
          rule_id: string;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          action_key: string;
          component_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          detail: string;
          id?: string;
          org_id: string;
          payload?: NonNullable<Json>;
          rule_id: string;
          status?: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          action_key?: string;
          component_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          detail?: string;
          id?: string;
          org_id?: string;
          payload?: NonNullable<Json>;
          rule_id?: string;
          status?: Database["public"]["Enums"]["task_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automation_tasks_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "automation_tasks_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "automation_tasks_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automation_tasks_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automation_tasks_rule_id_org_id_fkey";
            columns: ["rule_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "automation_rules";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      collectors: {
        Row: {
          component_id: string;
          created_at: string;
          enabled: boolean;
          id: string;
          last_contact_at: string | null;
          local_subnets: unknown[] | null;
          org_id: string;
          snmp_subnets: unknown[] | null;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          last_contact_at?: string | null;
          local_subnets?: unknown[] | null;
          org_id: string;
          snmp_subnets?: unknown[] | null;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          last_contact_at?: string | null;
          local_subnets?: unknown[] | null;
          org_id?: string;
          snmp_subnets?: unknown[] | null;
        };
        Relationships: [
          {
            foreignKeyName: "collectors_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "collectors_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "collectors_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      component_workloads: {
        Row: {
          component_id: string;
          created_at: string;
          description: string | null;
          id: string;
          kind: string;
          last_verified_at: string | null;
          name: string;
          org_id: string;
          source: string;
          status: string;
          updated_at: string;
          version: string | null;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          kind: string;
          last_verified_at?: string | null;
          name: string;
          org_id: string;
          source?: string;
          status?: string;
          updated_at?: string;
          version?: string | null;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          kind?: string;
          last_verified_at?: string | null;
          name?: string;
          org_id?: string;
          source?: string;
          status?: string;
          updated_at?: string;
          version?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "component_workloads_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "component_workloads_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "component_workloads_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      components: {
        Row: {
          cert_expires_on: string | null;
          collector_monitoring: boolean;
          created_at: string;
          created_by: string | null;
          criticality: Database["public"]["Enums"]["criticality"];
          department: string | null;
          description: string | null;
          discovered: boolean;
          documentation_url: string | null;
          hostname: string | null;
          id: string;
          ip_address: unknown;
          is_demo: boolean;
          is_outdated: boolean;
          last_seen_at: string | null;
          location: string | null;
          location_id: string | null;
          mac_address: string | null;
          model: string | null;
          monitoring_source: string;
          name: string;
          network_id: string | null;
          org_id: string;
          os_or_version: string | null;
          owner_name: string | null;
          owner_user_id: string | null;
          pos_x: number | null;
          pos_y: number | null;
          purchased_on: string | null;
          status: Database["public"]["Enums"]["component_status"];
          type: Database["public"]["Enums"]["component_type"];
          updated_at: string;
          vendor: string | null;
          warranty_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          cert_expires_on?: string | null;
          collector_monitoring?: boolean;
          created_at?: string;
          created_by?: string | null;
          criticality?: Database["public"]["Enums"]["criticality"];
          department?: string | null;
          description?: string | null;
          discovered?: boolean;
          documentation_url?: string | null;
          hostname?: string | null;
          id?: string;
          ip_address?: unknown;
          is_demo?: boolean;
          is_outdated?: boolean;
          last_seen_at?: string | null;
          location?: string | null;
          location_id?: string | null;
          mac_address?: string | null;
          model?: string | null;
          monitoring_source?: string;
          name: string;
          network_id?: string | null;
          org_id: string;
          os_or_version?: string | null;
          owner_name?: string | null;
          owner_user_id?: string | null;
          pos_x?: number | null;
          pos_y?: number | null;
          purchased_on?: string | null;
          status?: Database["public"]["Enums"]["component_status"];
          type: Database["public"]["Enums"]["component_type"];
          updated_at?: string;
          vendor?: string | null;
          warranty_until?: string | null;
        };
        Update: {
          cert_expires_on?: string | null;
          collector_monitoring?: boolean;
          created_at?: string;
          created_by?: string | null;
          criticality?: Database["public"]["Enums"]["criticality"];
          department?: string | null;
          description?: string | null;
          discovered?: boolean;
          documentation_url?: string | null;
          hostname?: string | null;
          id?: string;
          ip_address?: unknown;
          is_demo?: boolean;
          is_outdated?: boolean;
          last_seen_at?: string | null;
          location?: string | null;
          location_id?: string | null;
          mac_address?: string | null;
          model?: string | null;
          monitoring_source?: string;
          name?: string;
          network_id?: string | null;
          org_id?: string;
          os_or_version?: string | null;
          owner_name?: string | null;
          owner_user_id?: string | null;
          pos_x?: number | null;
          pos_y?: number | null;
          purchased_on?: string | null;
          status?: Database["public"]["Enums"]["component_status"];
          type?: Database["public"]["Enums"]["component_type"];
          updated_at?: string;
          vendor?: string | null;
          warranty_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "components_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "components_location_id_org_id_fkey";
            columns: ["location_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "components_network_id_org_id_fkey";
            columns: ["network_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "networks";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "components_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "components_owner_user_id_fkey";
            columns: ["owner_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      demo_scenarios: {
        Row: {
          component_id: string | null;
          created_at: string;
          created_by: string | null;
          duration_minutes: number;
          ends_at: string;
          finished_at: string | null;
          id: string;
          intensity: number;
          kind: string;
          org_id: string;
          previous_status:
            Database["public"]["Enums"]["component_status"] | null;
          recovery: string;
          starts_at: string;
          status: string;
          stopped_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          component_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          duration_minutes: number;
          ends_at: string;
          finished_at?: string | null;
          id?: string;
          intensity: number;
          kind: string;
          org_id: string;
          previous_status?:
            Database["public"]["Enums"]["component_status"] | null;
          recovery?: string;
          starts_at: string;
          status?: string;
          stopped_at?: string | null;
        };
        Update: {
          component_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          duration_minutes?: number;
          ends_at?: string;
          finished_at?: string | null;
          id?: string;
          intensity?: number;
          kind?: string;
          org_id?: string;
          previous_status?:
            Database["public"]["Enums"]["component_status"] | null;
          recovery?: string;
          starts_at?: string;
          status?: string;
          stopped_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "demo_scenarios_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "demo_scenarios_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "demo_scenarios_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      demo_simulations: {
        Row: {
          auto_paused: boolean;
          history_anchor: string | null;
          history_complete: boolean;
          last_action_at: string;
          last_tick_at: string | null;
          last_viewed_at: string | null;
          org_id: string;
          speed: string;
          started_at: string;
          status: string;
          ticks: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto_paused?: boolean;
          history_anchor?: string | null;
          history_complete?: boolean;
          last_action_at?: string;
          last_tick_at?: string | null;
          last_viewed_at?: string | null;
          org_id: string;
          speed?: string;
          started_at?: string;
          status?: string;
          ticks?: number;
          updated_at?: string;
        };
        Update: {
          auto_paused?: boolean;
          history_anchor?: string | null;
          history_complete?: boolean;
          last_action_at?: string;
          last_tick_at?: string | null;
          last_viewed_at?: string | null;
          org_id?: string;
          speed?: string;
          started_at?: string;
          status?: string;
          ticks?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "demo_simulations_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      dependencies: {
        Row: {
          component_id: string;
          created_at: string;
          depends_on_id: string;
          id: string;
          note: string | null;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          depends_on_id: string;
          id?: string;
          note?: string | null;
          org_id: string;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          depends_on_id?: string;
          id?: string;
          note?: string | null;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dependencies_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "dependencies_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "dependencies_depends_on_id_org_id_fkey";
            columns: ["depends_on_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "dependencies_depends_on_id_org_id_fkey";
            columns: ["depends_on_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "dependencies_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      device_credentials: {
        Row: {
          agent_version: string | null;
          component_id: string;
          created_at: string;
          enrollment_id: string | null;
          id: string;
          last_used_at: string | null;
          org_id: string;
          prefix: string;
          revoked_at: string | null;
          revoked_reason: string | null;
          secret_hash: string;
        };
        ComputedFields: never;
        Insert: {
          agent_version?: string | null;
          component_id: string;
          created_at?: string;
          enrollment_id?: string | null;
          id?: string;
          last_used_at?: string | null;
          org_id: string;
          prefix: string;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          secret_hash: string;
        };
        Update: {
          agent_version?: string | null;
          component_id?: string;
          created_at?: string;
          enrollment_id?: string | null;
          id?: string;
          last_used_at?: string | null;
          org_id?: string;
          prefix?: string;
          revoked_at?: string | null;
          revoked_reason?: string | null;
          secret_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "device_credentials_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "device_credentials_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "device_credentials_enrollment_id_fkey";
            columns: ["enrollment_id"];
            isOneToOne: false;
            referencedRelation: "enrollment_tokens";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "device_credentials_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      discovery_candidates: {
        Row: {
          category: string | null;
          collector_id: string | null;
          component_id: string | null;
          decided_at: string | null;
          decided_by: string | null;
          first_seen_at: string;
          hostname: string | null;
          id: string;
          ip_address: unknown;
          last_seen_at: string;
          mac_address: string | null;
          methods: string[];
          model: string | null;
          org_id: string;
          scope_id: string | null;
          serial: string | null;
          status: string;
          sys_descr: string | null;
          sys_name: string | null;
          vendor: string | null;
        };
        ComputedFields: never;
        Insert: {
          category?: string | null;
          collector_id?: string | null;
          component_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          first_seen_at?: string;
          hostname?: string | null;
          id?: string;
          ip_address: unknown;
          last_seen_at?: string;
          mac_address?: string | null;
          methods?: string[];
          model?: string | null;
          org_id: string;
          scope_id?: string | null;
          serial?: string | null;
          status?: string;
          sys_descr?: string | null;
          sys_name?: string | null;
          vendor?: string | null;
        };
        Update: {
          category?: string | null;
          collector_id?: string | null;
          component_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          first_seen_at?: string;
          hostname?: string | null;
          id?: string;
          ip_address?: unknown;
          last_seen_at?: string;
          mac_address?: string | null;
          methods?: string[];
          model?: string | null;
          org_id?: string;
          scope_id?: string | null;
          serial?: string | null;
          status?: string;
          sys_descr?: string | null;
          sys_name?: string | null;
          vendor?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "discovery_candidates_collector_id_org_id_fkey";
            columns: ["collector_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "collectors";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "discovery_candidates_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "discovery_candidates_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "discovery_candidates_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "discovery_candidates_scope_id_org_id_fkey";
            columns: ["scope_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "discovery_scopes";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      discovery_scans: {
        Row: {
          cidr: unknown;
          client_id: string;
          collector_id: string;
          error: string | null;
          finished_at: string | null;
          hosts_probed: number;
          hosts_total: number;
          id: string;
          last_report_at: string;
          new_candidates: number;
          org_id: string;
          responders: number;
          scope_id: string | null;
          scope_name: string;
          started_at: string;
          status: string;
          trigger: string;
        };
        ComputedFields: never;
        Insert: {
          cidr: unknown;
          client_id: string;
          collector_id: string;
          error?: string | null;
          finished_at?: string | null;
          hosts_probed?: number;
          hosts_total?: number;
          id?: string;
          last_report_at?: string;
          new_candidates?: number;
          org_id: string;
          responders?: number;
          scope_id?: string | null;
          scope_name: string;
          started_at?: string;
          status?: string;
          trigger: string;
        };
        Update: {
          cidr?: unknown;
          client_id?: string;
          collector_id?: string;
          error?: string | null;
          finished_at?: string | null;
          hosts_probed?: number;
          hosts_total?: number;
          id?: string;
          last_report_at?: string;
          new_candidates?: number;
          org_id?: string;
          responders?: number;
          scope_id?: string | null;
          scope_name?: string;
          started_at?: string;
          status?: string;
          trigger?: string;
        };
        Relationships: [
          {
            foreignKeyName: "discovery_scans_collector_id_org_id_fkey";
            columns: ["collector_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "collectors";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "discovery_scans_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "discovery_scans_scope_id_org_id_fkey";
            columns: ["scope_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "discovery_scopes";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      discovery_scopes: {
        Row: {
          cidr: unknown;
          collector_id: string;
          created_at: string;
          enabled: boolean;
          id: string;
          interval_minutes: number;
          name: string;
          org_id: string;
          rate_per_second: number;
          scan_requested_at: string | null;
          updated_at: string;
          use_snmp: boolean;
          window_end: string | null;
          window_start: string | null;
        };
        ComputedFields: never;
        Insert: {
          cidr: unknown;
          collector_id: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          interval_minutes?: number;
          name: string;
          org_id: string;
          rate_per_second?: number;
          scan_requested_at?: string | null;
          updated_at?: string;
          use_snmp?: boolean;
          window_end?: string | null;
          window_start?: string | null;
        };
        Update: {
          cidr?: unknown;
          collector_id?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          interval_minutes?: number;
          name?: string;
          org_id?: string;
          rate_per_second?: number;
          scan_requested_at?: string | null;
          updated_at?: string;
          use_snmp?: boolean;
          window_end?: string | null;
          window_start?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "discovery_scopes_collector_id_org_id_fkey";
            columns: ["collector_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "collectors";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "discovery_scopes_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      enrollment_tokens: {
        Row: {
          component_id: string;
          created_at: string;
          created_by: string | null;
          credential_id: string | null;
          expires_at: string;
          id: string;
          org_id: string;
          prefix: string;
          revoked_at: string | null;
          secret_hash: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          created_by?: string | null;
          credential_id?: string | null;
          expires_at: string;
          id?: string;
          org_id: string;
          prefix: string;
          revoked_at?: string | null;
          secret_hash: string;
          used_at?: string | null;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          created_by?: string | null;
          credential_id?: string | null;
          expires_at?: string;
          id?: string;
          org_id?: string;
          prefix?: string;
          revoked_at?: string | null;
          secret_hash?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "enrollment_tokens_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "enrollment_tokens_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "enrollment_tokens_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enrollment_tokens_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      hardware_agents: {
        Row: {
          agent_uid: string;
          component_id: string;
          created_at: string;
          enabled: boolean;
          id: string;
          last_seen_at: string;
          org_id: string;
          registered_by: string | null;
          updated_at: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          agent_uid: string;
          component_id: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          last_seen_at?: string;
          org_id: string;
          registered_by?: string | null;
          updated_at?: string;
          version: string;
        };
        Update: {
          agent_uid?: string;
          component_id?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          last_seen_at?: string;
          org_id?: string;
          registered_by?: string | null;
          updated_at?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hardware_agents_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "hardware_agents_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "hardware_agents_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "hardware_agents_registered_by_fkey";
            columns: ["registered_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      hardware_inventory: {
        Row: {
          agent_id: string | null;
          category: string;
          component_id: string;
          created_at: string;
          id: string;
          inventory: NonNullable<Json>;
          last_scanned_at: string | null;
          org_id: string;
          source: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          category: string;
          component_id: string;
          created_at?: string;
          id?: string;
          inventory?: NonNullable<Json>;
          last_scanned_at?: string | null;
          org_id: string;
          source: string;
          updated_at?: string;
        };
        Update: {
          agent_id?: string | null;
          category?: string;
          component_id?: string;
          created_at?: string;
          id?: string;
          inventory?: NonNullable<Json>;
          last_scanned_at?: string | null;
          org_id?: string;
          source?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hardware_inventory_agent_id_org_id_fkey";
            columns: ["agent_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "hardware_agents";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "hardware_inventory_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "hardware_inventory_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "hardware_inventory_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      infrastructure_events: {
        Row: {
          component_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          message: string;
          org_id: string;
          severity: string;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          component_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          message: string;
          org_id: string;
          severity?: string;
          source?: string;
        };
        Update: {
          component_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          message?: string;
          org_id?: string;
          severity?: string;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "infrastructure_events_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "infrastructure_events_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "infrastructure_events_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      integration_keys: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          last_used_at: string | null;
          name: string;
          org_id: string;
          prefix: string;
          revoked_at: string | null;
          scopes: string[];
          secret_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          last_used_at?: string | null;
          name: string;
          org_id: string;
          prefix: string;
          revoked_at?: string | null;
          scopes?: string[];
          secret_hash: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          last_used_at?: string | null;
          name?: string;
          org_id?: string;
          prefix?: string;
          revoked_at?: string | null;
          scopes?: string[];
          secret_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_keys_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "integration_keys_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_scans: {
        Row: {
          agent_id: string | null;
          component_id: string;
          id: string;
          org_id: string;
          scanned_at: string;
          software_count: number;
          source: string;
          warnings: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          agent_id?: string | null;
          component_id: string;
          id?: string;
          org_id: string;
          scanned_at?: string;
          software_count?: number;
          source: string;
          warnings?: NonNullable<Json>;
        };
        Update: {
          agent_id?: string | null;
          component_id?: string;
          id?: string;
          org_id?: string;
          scanned_at?: string;
          software_count?: number;
          source?: string;
          warnings?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_scans_agent_id_org_id_fkey";
            columns: ["agent_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "hardware_agents";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "inventory_scans_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "inventory_scans_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "inventory_scans_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      locations: {
        Row: {
          address: string | null;
          city: string | null;
          created_at: string;
          id: string;
          name: string;
          org_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          city?: string | null;
          created_at?: string;
          id?: string;
          name: string;
          org_id: string;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          city?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "locations_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      maintenance_windows: {
        Row: {
          component_id: string | null;
          component_type: Database["public"]["Enums"]["component_type"] | null;
          created_at: string;
          created_by: string | null;
          duration_minutes: number | null;
          ends_at: string | null;
          id: string;
          location_id: string | null;
          name: string;
          note: string | null;
          org_id: string;
          recurrence: string;
          scope_type: string;
          start_time: string | null;
          starts_at: string;
          timezone: string;
          updated_at: string;
          weekdays: number[] | null;
        };
        ComputedFields: never;
        Insert: {
          component_id?: string | null;
          component_type?: Database["public"]["Enums"]["component_type"] | null;
          created_at?: string;
          created_by?: string | null;
          duration_minutes?: number | null;
          ends_at?: string | null;
          id?: string;
          location_id?: string | null;
          name: string;
          note?: string | null;
          org_id: string;
          recurrence: string;
          scope_type: string;
          start_time?: string | null;
          starts_at: string;
          timezone?: string;
          updated_at?: string;
          weekdays?: number[] | null;
        };
        Update: {
          component_id?: string | null;
          component_type?: Database["public"]["Enums"]["component_type"] | null;
          created_at?: string;
          created_by?: string | null;
          duration_minutes?: number | null;
          ends_at?: string | null;
          id?: string;
          location_id?: string | null;
          name?: string;
          note?: string | null;
          org_id?: string;
          recurrence?: string;
          scope_type?: string;
          start_time?: string | null;
          starts_at?: string;
          timezone?: string;
          updated_at?: string;
          weekdays?: number[] | null;
        };
        Relationships: [
          {
            foreignKeyName: "maintenance_windows_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "maintenance_windows_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "maintenance_windows_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "maintenance_windows_location_id_org_id_fkey";
            columns: ["location_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "maintenance_windows_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      memberships: {
        Row: {
          created_at: string;
          org_id: string;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          org_id: string;
          role?: Database["public"]["Enums"]["member_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          org_id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "memberships_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      metric_samples: {
        Row: {
          component_id: string;
          id: string;
          metric: string;
          org_id: string;
          recorded_at: string;
          source: string;
          unit: string | null;
          value: number;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          id?: string;
          metric: string;
          org_id: string;
          recorded_at?: string;
          source: string;
          unit?: string | null;
          value: number;
        };
        Update: {
          component_id?: string;
          id?: string;
          metric?: string;
          org_id?: string;
          recorded_at?: string;
          source?: string;
          unit?: string | null;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "metric_samples_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "metric_samples_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "metric_samples_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      monitoring_state_history: {
        Row: {
          component_id: string;
          ended_at: string | null;
          id: number;
          org_id: string;
          started_at: string;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          ended_at?: string | null;
          id?: never;
          org_id: string;
          started_at: string;
          state: string;
        };
        Update: {
          component_id?: string;
          ended_at?: string | null;
          id?: never;
          org_id?: string;
          started_at?: string;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "monitoring_state_history_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "monitoring_state_history_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "monitoring_state_history_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      monitoring_states: {
        Row: {
          candidate_count: number;
          candidate_state: string | null;
          collector_checked_at: string | null;
          collector_problem: string | null;
          component_id: string;
          evaluated_at: string | null;
          interval_s: number;
          last_seen_at: string;
          org_id: string;
          state: string;
          state_since: string;
          uptime_s: number | null;
        };
        ComputedFields: never;
        Insert: {
          candidate_count?: number;
          candidate_state?: string | null;
          collector_checked_at?: string | null;
          collector_problem?: string | null;
          component_id: string;
          evaluated_at?: string | null;
          interval_s?: number;
          last_seen_at: string;
          org_id: string;
          state?: string;
          state_since?: string;
          uptime_s?: number | null;
        };
        Update: {
          candidate_count?: number;
          candidate_state?: string | null;
          collector_checked_at?: string | null;
          collector_problem?: string | null;
          component_id?: string;
          evaluated_at?: string | null;
          interval_s?: number;
          last_seen_at?: string;
          org_id?: string;
          state?: string;
          state_since?: string;
          uptime_s?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "monitoring_states_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "monitoring_states_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "monitoring_states_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      network_neighbours: {
        Row: {
          component_id: string;
          connection_id: string | null;
          decided_at: string | null;
          decided_by: string | null;
          first_seen_at: string;
          id: string;
          last_seen_at: string;
          local_port: string;
          org_id: string;
          protocol: string;
          remote_key: string;
          remote_mac: string | null;
          remote_name: string | null;
          remote_port: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          connection_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          first_seen_at?: string;
          id?: string;
          last_seen_at?: string;
          local_port: string;
          org_id: string;
          protocol: string;
          remote_key: string;
          remote_mac?: string | null;
          remote_name?: string | null;
          remote_port?: string | null;
          status?: string;
        };
        Update: {
          component_id?: string;
          connection_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          first_seen_at?: string;
          id?: string;
          last_seen_at?: string;
          local_port?: string;
          org_id?: string;
          protocol?: string;
          remote_key?: string;
          remote_mac?: string | null;
          remote_name?: string | null;
          remote_port?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "network_neighbours_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "network_neighbours_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "network_neighbours_connection_id_org_id_fkey";
            columns: ["connection_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "topology_connections";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "network_neighbours_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      network_ports: {
        Row: {
          alias: string | null;
          component_id: string;
          in_mbps: number | null;
          measured_at: string;
          name: string;
          org_id: string;
          out_mbps: number | null;
          speed_mbps: number | null;
          status: string;
          status_since: string;
        };
        ComputedFields: never;
        Insert: {
          alias?: string | null;
          component_id: string;
          in_mbps?: number | null;
          measured_at?: string;
          name: string;
          org_id: string;
          out_mbps?: number | null;
          speed_mbps?: number | null;
          status: string;
          status_since?: string;
        };
        Update: {
          alias?: string | null;
          component_id?: string;
          in_mbps?: number | null;
          measured_at?: string;
          name?: string;
          org_id?: string;
          out_mbps?: number | null;
          speed_mbps?: number | null;
          status?: string;
          status_since?: string;
        };
        Relationships: [
          {
            foreignKeyName: "network_ports_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "network_ports_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "network_ports_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      networks: {
        Row: {
          cidr: unknown;
          created_at: string;
          dns_servers: unknown[];
          gateway: unknown;
          id: string;
          location_id: string | null;
          name: string;
          org_id: string;
          purpose: string | null;
          updated_at: string;
          vlan_id: number | null;
        };
        ComputedFields: never;
        Insert: {
          cidr: unknown;
          created_at?: string;
          dns_servers?: unknown[];
          gateway?: unknown;
          id?: string;
          location_id?: string | null;
          name: string;
          org_id: string;
          purpose?: string | null;
          updated_at?: string;
          vlan_id?: number | null;
        };
        Update: {
          cidr?: unknown;
          created_at?: string;
          dns_servers?: unknown[];
          gateway?: unknown;
          id?: string;
          location_id?: string | null;
          name?: string;
          org_id?: string;
          purpose?: string | null;
          updated_at?: string;
          vlan_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "networks_location_id_org_id_fkey";
            columns: ["location_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "networks_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_outbox: {
        Row: {
          alert_id: string;
          attempts: number;
          channel: string;
          created_at: string;
          event: string;
          id: string;
          idempotency_key: string;
          last_error: string | null;
          locked_at: string | null;
          max_attempts: number;
          not_before: string;
          org_id: string;
          payload: NonNullable<Json>;
          sent_at: string | null;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          alert_id: string;
          attempts?: number;
          channel: string;
          created_at?: string;
          event: string;
          id?: string;
          idempotency_key: string;
          last_error?: string | null;
          locked_at?: string | null;
          max_attempts?: number;
          not_before?: string;
          org_id: string;
          payload: NonNullable<Json>;
          sent_at?: string | null;
          status?: string;
          user_id: string;
        };
        Update: {
          alert_id?: string;
          attempts?: number;
          channel?: string;
          created_at?: string;
          event?: string;
          id?: string;
          idempotency_key?: string;
          last_error?: string | null;
          locked_at?: string | null;
          max_attempts?: number;
          not_before?: string;
          org_id?: string;
          payload?: NonNullable<Json>;
          sent_at?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_outbox_alert_id_org_id_fkey";
            columns: ["alert_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "alerts";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "notification_outbox_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notification_outbox_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_policies: {
        Row: {
          enabled: boolean;
          min_severity: string;
          org_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          min_severity?: string;
          org_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          enabled?: boolean;
          min_severity?: string;
          org_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "notification_policies_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notification_policies_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          channel: string;
          enabled: boolean;
          min_severity: string;
          org_id: string;
          quiet_end: string | null;
          quiet_start: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          channel?: string;
          enabled?: boolean;
          min_severity?: string;
          org_id: string;
          quiet_end?: string | null;
          quiet_start?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          channel?: string;
          enabled?: boolean;
          min_severity?: string;
          org_id?: string;
          quiet_end?: string | null;
          quiet_start?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notification_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          name: string;
          parent_id: string | null;
          settings: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind?: string;
          name: string;
          parent_id?: string | null;
          settings?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          parent_id?: string | null;
          settings?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organizations_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string | null;
          id: string;
          locale: string;
          theme_mode: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name?: string | null;
          id: string;
          locale?: string;
          theme_mode?: string;
        };
        Update: {
          created_at?: string;
          full_name?: string | null;
          id?: string;
          locale?: string;
          theme_mode?: string;
        };
        Relationships: [];
      };
      risks: {
        Row: {
          component_id: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          id: string;
          org_id: string;
          priority: Database["public"]["Enums"]["risk_priority"];
          recommendation: string | null;
          rule_key: string | null;
          source: Database["public"]["Enums"]["risk_source"];
          status: Database["public"]["Enums"]["risk_status"];
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          component_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          org_id: string;
          priority?: Database["public"]["Enums"]["risk_priority"];
          recommendation?: string | null;
          rule_key?: string | null;
          source?: Database["public"]["Enums"]["risk_source"];
          status?: Database["public"]["Enums"]["risk_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          component_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          id?: string;
          org_id?: string;
          priority?: Database["public"]["Enums"]["risk_priority"];
          recommendation?: string | null;
          rule_key?: string | null;
          source?: Database["public"]["Enums"]["risk_source"];
          status?: Database["public"]["Enums"]["risk_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "risks_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "risks_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "risks_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "risks_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      software_inventory: {
        Row: {
          category: string | null;
          component_id: string;
          id: string;
          install_date: string | null;
          install_location: string | null;
          inventoried_at: string;
          name: string;
          org_id: string;
          publisher: string | null;
          version: string | null;
        };
        ComputedFields: never;
        Insert: {
          category?: string | null;
          component_id: string;
          id?: string;
          install_date?: string | null;
          install_location?: string | null;
          inventoried_at?: string;
          name: string;
          org_id: string;
          publisher?: string | null;
          version?: string | null;
        };
        Update: {
          category?: string | null;
          component_id?: string;
          id?: string;
          install_date?: string | null;
          install_location?: string | null;
          inventoried_at?: string;
          name?: string;
          org_id?: string;
          publisher?: string | null;
          version?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "software_inventory_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "software_inventory_component_id_org_id_fkey";
            columns: ["component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "software_inventory_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      topology_connections: {
        Row: {
          connection_type: string;
          created_at: string;
          id: string;
          kind: string;
          label: string | null;
          org_id: string;
          source_component_id: string;
          source_interface: string | null;
          status: string;
          subnet: unknown;
          target_component_id: string;
          target_interface: string | null;
          updated_at: string;
          vlan: string | null;
        };
        ComputedFields: never;
        Insert: {
          connection_type?: string;
          created_at?: string;
          id?: string;
          kind: string;
          label?: string | null;
          org_id: string;
          source_component_id: string;
          source_interface?: string | null;
          status?: string;
          subnet?: unknown;
          target_component_id: string;
          target_interface?: string | null;
          updated_at?: string;
          vlan?: string | null;
        };
        Update: {
          connection_type?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          label?: string | null;
          org_id?: string;
          source_component_id?: string;
          source_interface?: string | null;
          status?: string;
          subnet?: unknown;
          target_component_id?: string;
          target_interface?: string | null;
          updated_at?: string;
          vlan?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "topology_connections_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "topology_connections_source_component_id_org_id_fkey";
            columns: ["source_component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "topology_connections_source_component_id_org_id_fkey";
            columns: ["source_component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "topology_connections_target_component_id_org_id_fkey";
            columns: ["target_component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "topology_connections_target_component_id_org_id_fkey";
            columns: ["target_component_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "device_overview";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
    };
    Views: {
      device_overview: {
        Row: {
          cert_expires_on: string | null;
          collector_monitoring: boolean;
          created_at: string;
          created_by: string | null;
          criticality: Database["public"]["Enums"]["criticality"];
          department: string | null;
          description: string | null;
          discovered: boolean;
          documentation_url: string | null;
          health: string | null;
          health_rank: number | null;
          heartbeat_at: string | null;
          hostname: string | null;
          id: string;
          ip_address: unknown;
          is_demo: boolean;
          is_outdated: boolean;
          last_seen_at: string | null;
          location: string | null;
          location_id: string | null;
          mac_address: string | null;
          model: string | null;
          monitoring_source: string;
          name: string;
          network_id: string | null;
          org_id: string;
          os_or_version: string | null;
          owner_name: string | null;
          owner_user_id: string | null;
          pos_x: number | null;
          pos_y: number | null;
          purchased_on: string | null;
          status: Database["public"]["Enums"]["component_status"];
          type: Database["public"]["Enums"]["component_type"];
          updated_at: string;
          vendor: string | null;
          warranty_until: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "components_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "components_location_id_org_id_fkey";
            columns: ["location_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "components_network_id_org_id_fkey";
            columns: ["network_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "networks";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "components_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "components_owner_user_id_fkey";
            columns: ["owner_user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      risk_findings: {
        Row: {
          component_id: string | null;
          description: string | null;
          org_id: string | null;
          priority: Database["public"]["Enums"]["risk_priority"] | null;
          recommendation: string | null;
          rule_key: string | null;
          title: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      accept_candidate: {
        Args: {
          p_candidate: string;
          p_category: string;
          p_name: string;
          p_org: string;
        };
        Returns: string;
      };
      accept_neighbour: {
        Args: { p_component: string; p_neighbour: string; p_org: string };
        Returns: string;
      };
      acknowledge_alert: {
        Args: { p_alert: string; p_note?: string; p_org: string };
        Returns: undefined;
      };
      activate_hardware_agent: {
        Args: { p_agent_id: string; p_org_id: string };
        Returns: string;
      };
      add_member_by_email: {
        Args: {
          p_email: string;
          p_org: string;
          p_role: Database["public"]["Enums"]["member_role"];
        };
        Returns: undefined;
      };
      agent_overview: {
        Args: { p_org: string };
        Returns: {
          agent_version: string;
          component_id: string;
          component_name: string;
          component_status: string;
          connected_at: string;
          last_inventory_at: string;
          last_used_at: string;
          monitoring_state: string;
        }[];
      };
      approve_all_tasks: { Args: { p_org: string }; Returns: number };
      approve_task: { Args: { p_task: string }; Returns: undefined };
      availability: {
        Args: { p_from: string; p_org: string; p_to: string };
        Returns: {
          availability: number;
          component_id: string;
          maintenance_s: number;
          measured_from: string;
          offline_s: number;
          online_s: number;
          unknown_s: number;
        }[];
      };
      candidate_counts: {
        Args: { p_org: string };
        Returns: {
          bucket: string;
          total: number;
        }[];
      };
      candidate_list: {
        Args: {
          p_candidate?: string;
          p_filter: string;
          p_limit: number;
          p_offset: number;
          p_org: string;
        };
        Returns: {
          bucket: string;
          category: string;
          collector_name: string;
          component_id: string;
          component_name: string;
          first_seen_at: string;
          hostname: string;
          id: string;
          ip: string;
          last_seen_at: string;
          mac_address: string;
          match_kind: string;
          methods: string[];
          model: string;
          scope_name: string;
          serial: string;
          sys_descr: string;
          sys_name: string;
          total: number;
          vendor: string;
        }[];
      };
      candidate_matches: {
        Args: { p_org: string };
        Returns: {
          candidate_id: string;
          component_id: string;
          component_name: string;
          kind: string;
        }[];
      };
      check_auth_rate_limit: {
        Args: { p_account_key: string; p_action: string; p_ip_key: string };
        Returns: number;
      };
      collector_config: {
        Args: { p_info: Json; p_ip_key: string; p_token: string };
        Returns: Json;
      };
      collector_measure: {
        Args: { p_ip_key: string; p_payload: Json; p_token: string };
        Returns: Json;
      };
      collector_report: {
        Args: { p_ip_key: string; p_payload: Json; p_token: string };
        Returns: Json;
      };
      consume_ai_quota: { Args: { p_org_id: string }; Returns: boolean };
      create_demo_organization: { Args: { p_org: string }; Returns: string };
      create_enrollment_token: {
        Args: { p_component: string; p_org: string; p_valid_minutes?: number };
        Returns: Json;
      };
      create_integration_key: {
        Args: { p_name: string; p_org: string; p_valid_days?: number };
        Returns: Json;
      };
      create_manual_hardware: {
        Args: {
          p_category: string;
          p_inventory: Json;
          p_name: string;
          p_org_id: string;
        };
        Returns: string;
      };
      create_organization: { Args: { p_name: string }; Returns: string };
      create_topology_component: { Args: { p_payload: Json }; Returns: string };
      deactivate_hardware_agent: {
        Args: { p_agent_id: string; p_org_id: string };
        Returns: string;
      };
      demo_control: {
        Args: { p_action: string; p_org: string; p_speed?: string };
        Returns: Json;
      };
      demo_reset: {
        Args: { p_org: string; p_scope: string };
        Returns: undefined;
      };
      demo_start_scenario: {
        Args: {
          p_component: string;
          p_duration_minutes: number;
          p_intensity: number;
          p_kind: string;
          p_org: string;
          p_recovery?: string;
          p_start_in_minutes?: number;
        };
        Returns: string;
      };
      demo_stop_scenario: {
        Args: { p_org: string; p_rollback?: boolean; p_scenario: string };
        Returns: undefined;
      };
      demo_tick: { Args: { p_org: string }; Returns: Json };
      device_identity_signals: {
        Args: { p_org: string };
        Returns: {
          component_ids: string[];
          component_names: string[];
          kind: string;
          value: string;
        }[];
      };
      enroll_device: {
        Args: { p_info: Json; p_ip_key: string; p_token: string };
        Returns: Json;
      };
      health_check: { Args: Record<PropertyKey, never>; Returns: Json };
      impact_of: {
        Args: { p_component: string };
        Returns: {
          component_id: string;
          depth: number;
        }[];
      };
      import_components: {
        Args: { p_org: string; p_rows: Json };
        Returns: Json;
      };
      infrastructure_history: {
        Args: {
          p_before?: string;
          p_before_key?: string;
          p_component?: string;
          p_from?: string;
          p_kind?: string;
          p_limit?: number;
          p_org: string;
          p_q?: string;
          p_to?: string;
        };
        Returns: {
          action: string;
          actor: string;
          actor_id: string;
          at: string;
          changes: Json;
          component_id: string;
          component_name: string;
          key: string;
          kind: string;
          severity: string;
          source: string;
          subject: string;
          title: string;
        }[];
      };
      ingest: {
        Args: { p_ip_key: string; p_payload: Json; p_token: string };
        Returns: Json;
      };
      link_candidate: {
        Args: { p_candidate: string; p_component: string; p_org: string };
        Returns: undefined;
      };
      live_state: {
        Args: { p_org: string };
        Returns: {
          alerts: number;
          critical: number;
          stamp: string;
        }[];
      };
      maintenance_schedule: {
        Args: { p_org: string };
        Returns: {
          active_until: string;
          id: string;
          next_start: string;
        }[];
      };
      matching_connection: {
        Args: {
          p_a: string;
          p_b: string;
          p_org: string;
          p_port_a: string;
          p_port_b: string;
        };
        Returns: string;
      };
      metric_series: {
        Args: {
          p_bucket: string;
          p_component?: string;
          p_from: string;
          p_metrics: string[];
          p_org: string;
        };
        Returns: {
          avg_value: number;
          bucket: string;
          metric: string;
          samples: number;
          total_value: number;
        }[];
      };
      monitored_devices: {
        Args: { p_org: string };
        Returns: {
          collector_id: string;
          collector_name: string;
          component_id: string;
        }[];
      };
      neighbour_list: {
        Args: { p_org: string; p_status: string };
        Returns: {
          component_id: string;
          component_name: string;
          existing: boolean;
          id: string;
          last_seen_at: string;
          local_port: string;
          match_kind: string;
          port_status: string;
          protocol: string;
          remote_component_name: string;
          remote_id: string;
          remote_mac: string;
          remote_name: string;
          remote_port: string;
        }[];
      };
      neighbour_matches: {
        Args: { p_org: string };
        Returns: {
          component_id: string;
          kind: string;
          neighbour_id: string;
        }[];
      };
      neighbour_mirrors: {
        Args: { p_org: string };
        Returns: {
          mirror_id: string;
          neighbour_id: string;
        }[];
      };
      org_member_accounts: {
        Args: { p_org: string };
        Returns: {
          email: string;
          full_name: string;
          invited_at: string;
          last_sign_in_at: string;
          member_since: string;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        }[];
      };
      reject_task: { Args: { p_task: string }; Returns: undefined };
      resolve_alert: {
        Args: { p_alert: string; p_note?: string; p_org: string };
        Returns: undefined;
      };
      revoke_device_credential: {
        Args: { p_id: string; p_org: string };
        Returns: undefined;
      };
      revoke_enrollment_token: {
        Args: { p_id: string; p_org: string };
        Returns: undefined;
      };
      revoke_integration_key: {
        Args: { p_id: string; p_org: string };
        Returns: undefined;
      };
      run_automations: { Args: { p_org: string }; Returns: undefined };
      save_agent_hardware: {
        Args: {
          p_agent_uid: string;
          p_agent_version: string;
          p_category: string;
          p_inventory: Json;
          p_org_id: string;
          p_software: Json;
        };
        Returns: string;
      };
      search_all: {
        Args: { p_org: string; p_q: string };
        Returns: {
          hit: string;
          id: string;
          kind: string;
          subtitle: string;
          title: string;
        }[];
      };
      seed_demo_environment: { Args: { p_org: string }; Returns: undefined };
      seed_demo_telemetry: { Args: { p_org: string }; Returns: undefined };
      set_candidate_status: {
        Args: { p_candidate: string; p_org: string; p_status: string };
        Returns: undefined;
      };
      set_neighbour_status: {
        Args: { p_neighbour: string; p_org: string; p_status: string };
        Returns: undefined;
      };
      simulate_discovery: { Args: { p_org: string }; Returns: undefined };
      snooze_alert: {
        Args: { p_alert: string; p_minutes: number; p_org: string };
        Returns: undefined;
      };
      storage_daily: {
        Args: { p_component?: string; p_org: string };
        Returns: {
          avg_value: number;
          bucket: string;
          component_id: string;
        }[];
      };
      topology_metric_latest: {
        Args: { p_org: string; p_since: string };
        Returns: {
          component_id: string;
          metric: string;
          recorded_at: string;
          source: string;
          unit: string;
          value: number;
        }[];
      };
      topology_metric_series: {
        Args: {
          p_bucket: string;
          p_components?: string[];
          p_from: string;
          p_metrics: string[];
          p_org: string;
          p_to: string;
        };
        Returns: {
          avg_value: number;
          bucket: string;
          component_id: string;
          max_value: number;
          metric: string;
          min_value: number;
          samples: number;
          total_value: number;
        }[];
      };
      topology_metric_stats: {
        Args: {
          p_by_component?: boolean;
          p_from: string;
          p_metrics: string[];
          p_org: string;
          p_to: string;
        };
        Returns: {
          avg_value: number;
          component_id: string;
          max_value: number;
          metric: string;
          min_value: number;
          p50: number;
          p90: number;
          p95: number;
          p99: number;
          samples: number;
        }[];
      };
      unenroll_device: {
        Args: { p_ip_key: string; p_token: string };
        Returns: Json;
      };
      update_manual_hardware: {
        Args: {
          p_category: string;
          p_component_id: string;
          p_inventory: Json;
          p_name: string;
          p_org_id: string;
        };
        Returns: string;
      };
    };
    Enums: {
      component_status: "active" | "maintenance" | "retired" | "offline";
      component_type:
        | "application"
        | "server"
        | "database"
        | "cloud_service"
        | "firewall"
        | "network"
        | "workstation"
        | "other"
        | "router"
        | "switch"
        | "access_point"
        | "storage"
        | "virtual_machine"
        | "container"
        | "kubernetes"
        | "load_balancer"
        | "api_gateway";
      criticality: "normal" | "high" | "critical";
      member_role: "admin" | "engineer" | "viewer";
      risk_priority: "normal" | "high" | "critical";
      risk_source: "manual" | "rule" | "ai";
      risk_status: "open" | "in_progress" | "resolved" | "accepted";
      task_status: "pending" | "applied" | "rejected";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      component_status: ["active", "maintenance", "retired", "offline"],
      component_type: [
        "application",
        "server",
        "database",
        "cloud_service",
        "firewall",
        "network",
        "workstation",
        "other",
        "router",
        "switch",
        "access_point",
        "storage",
        "virtual_machine",
        "container",
        "kubernetes",
        "load_balancer",
        "api_gateway",
      ],
      criticality: ["normal", "high", "critical"],
      member_role: ["admin", "engineer", "viewer"],
      risk_priority: ["normal", "high", "critical"],
      risk_source: ["manual", "rule", "ai"],
      risk_status: ["open", "in_progress", "resolved", "accepted"],
      task_status: ["pending", "applied", "rejected"],
    },
  },
} as const;
