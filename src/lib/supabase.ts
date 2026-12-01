import { createClient } from "@supabase/supabase-js";

const env = (import.meta as any).env || {};
const supabaseUrl = env.VITE_SUPABASE_URL || "https://jhpbtooefyzdndstlzva.supabase.co";
const supabasePublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_HlbyFAF2Eyck6G84vBzaZw_TjAa39_d";

if (!supabaseUrl || !supabasePublishableKey) { throw new Error("Konfigurasi Supabase belum tersedia."); }

// Publishable key aman digunakan di browser; akses data tetap dibatasi oleh RLS.
export const supabase = createClient(supabaseUrl, supabasePublishableKey);
