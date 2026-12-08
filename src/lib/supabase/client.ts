import { createBrowserClient } from "@supabase/ssr";

export type AppRole = "pastor" | "tribe_leader" | "dc_leader" | "dc_assistant";
export type PersonCategory = "participant" | "guest" | "child";
export type AttendanceStatus = "present" | "absent" | "excused";
export type StageStatus = "not_started" | "in_progress" | "needs_attention" | "completed";
export type ReadinessStage =
  | "reconciliation"
  | "healing"
  | "discipleship"
  | "equipping"
  | "service_mission";

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Не заданы NEXT_PUBLIC_SUPABASE_URL или NEXT_PUBLIC_SUPABASE_ANON_KEY в .env.local");
  }

  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}

export const CHURCH_TITLES = [
  "Главный пастор",
  "Старший пастор",
  "Пастор",
  "Проповедник",
  "Пресвитер",
  "Диакон",
] as const;

export type ChurchTitle = (typeof CHURCH_TITLES)[number];
