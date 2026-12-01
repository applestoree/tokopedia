import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-session",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPin(pin: string, saltHex: string) {
  const salt = new Uint8Array((saltHex.match(/.{2}/g) || []).map((part) => parseInt(part, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes = 32) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

async function requireSession(req: Request) {
  const token = req.headers.get("x-admin-session") || "";
  if (!token) return null;
  const tokenHash = await sha256(token);
  const { data } = await db.from("tokopedia_admin_sessions")
    .select("token_hash, expires_at, revoked_at")
    .eq("token_hash", tokenHash).maybeSingle();
  if (!data || data.revoked_at || new Date(data.expires_at).getTime() <= Date.now()) return null;
  return { tokenHash };
}

const productFields = [
  "product_id", "title", "description", "rich_description", "price",
  "images", "shop_name", "shop_city", "shop_image", "tokopedia_url",
] as const;

function productPayload(input: Record<string, unknown>) {
  const payload: Record<string, unknown> = {};
  for (const key of productFields) if (key in input) payload[key] = input[key];
  if (typeof payload.images === "string") {
    payload.images = (payload.images as string).split("\n").map((v) => v.trim()).filter(Boolean);
  }
  return payload;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "login") {
      const pin = String(body?.pin || "");
      if (!/^\d{6}$/.test(pin)) return json({ error: "PIN harus terdiri dari 6 digit." }, 400);

      const { data: config, error: configError } = await db.from("tokopedia_admin_config")
        .select("pin_salt, pin_hash, failed_attempts, locked_until").eq("id", 1).single();
      if (configError || !config) return json({ error: "Konfigurasi admin belum tersedia." }, 503);

      if (config.locked_until && new Date(config.locked_until).getTime() > Date.now()) {
        return json({ error: "Login dikunci sementara. Coba lagi setelah 15 menit." }, 429);
      }

      const candidate = await hashPin(pin, config.pin_salt);
      if (!safeEqual(candidate, config.pin_hash)) {
        const attempts = config.locked_until ? 1 : Number(config.failed_attempts || 0) + 1;
        const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
        await db.from("tokopedia_admin_config").update({
          failed_attempts: lockedUntil ? 0 : attempts,
          locked_until: lockedUntil,
          updated_at: new Date().toISOString(),
        }).eq("id", 1);
        return json({ error: lockedUntil ? "5 kali PIN salah. Login dikunci selama 15 menit." : "PIN tidak sesuai.", attemptsRemaining: lockedUntil ? 0 : 5 - attempts }, 401);
      }

      await db.from("tokopedia_admin_config").update({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }).eq("id", 1);
      const token = randomHex(32);
      const tokenHash = await sha256(token);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await db.from("tokopedia_admin_sessions").delete().lt("expires_at", new Date().toISOString());
      const { error: sessionError } = await db.from("tokopedia_admin_sessions").insert({ token_hash: tokenHash, expires_at: expiresAt });
      if (sessionError) return json({ error: "Gagal membuat sesi admin." }, 500);
      return json({ success: true, token, expiresAt });
    }

    const session = await requireSession(req);
    if (!session) return json({ error: "Sesi admin tidak valid atau telah berakhir. Silakan login kembali." }, 401);

    if (action === "verify") return json({ success: true });
    if (action === "logout") {
      await db.from("tokopedia_admin_sessions").update({ revoked_at: new Date().toISOString() }).eq("token_hash", session.tokenHash);
      return json({ success: true });
    }

    if (action === "change_pin") {
      const newPin = String(body?.newPin || "");
      if (!/^\d{6}$/.test(newPin)) return json({ error: "PIN baru harus terdiri dari 6 digit." }, 400);
      const salt = randomHex(16);
      const hash = await hashPin(newPin, salt);
      const { error } = await db.from("tokopedia_admin_config").update({
        pin_salt: salt, pin_hash: hash, failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString(),
      }).eq("id", 1);
      if (error) return json({ error: "Gagal mengubah PIN." }, 500);
      return json({ success: true });
    }

    if (action === "list_products") {
      const { data, error } = await db.from("tokopedia_products").select("*").order("created_at", { ascending: false });
      if (error) return json({ error: error.message }, 500);
      return json({ products: data || [] });
    }

    if (action === "create_product") {
      const payload = productPayload(body.product || {});
      const { data, error } = await db.from("tokopedia_products").insert(payload).select("*").single();
      if (error) return json({ error: error.message }, 400);
      return json({ product: data }, 201);
    }

    if (action === "update_product") {
      const id = String(body.id || "");
      if (!id) return json({ error: "ID produk wajib diisi." }, 400);
      const payload = productPayload(body.product || {});
      payload.updated_at = new Date().toISOString();
      const { data, error } = await db.from("tokopedia_products").update(payload).eq("id", id).select("*").single();
      if (error) return json({ error: error.message }, 400);
      return json({ product: data });
    }

    if (action === "set_product_active") {
      const id = String(body.id || "");
      if (!id) return json({ error: "ID produk wajib diisi." }, 400);
      const { data, error } = await db.from("tokopedia_products").update({
        is_active: Boolean(body.isActive), updated_at: new Date().toISOString(),
      }).eq("id", id).select("id, product_id, is_active").single();
      if (error) return json({ error: error.message }, 400);
      return json({ product: data });
    }

    return json({ error: "Action tidak dikenal." }, 400);
  } catch (error) {
    console.error("tokopedia-admin error", error);
    return json({ error: "Terjadi kesalahan pada server admin." }, 500);
  }
});