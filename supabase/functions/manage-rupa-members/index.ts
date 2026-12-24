import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const ADMIN_USER_ID = "b520cf6e-be06-4338-976d-8604877fd632";

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

// Supabase gateway has already verified the JWT because verify_jwt=true.
// Read its subject only after that verification; do not verify it a second time
// with an older auth client that may reject newer signing-key tokens.
function getVerifiedUserId(req: Request): string {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "").trim();
  const parts = token.split(".");
  if (parts.length !== 3) return "";
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.sub === "string" && payload.role === "authenticated" ? payload.sub : "";
  } catch {
    return "";
  }
}

function getSecretKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.default) return String(parsed.default);
      if (Array.isArray(parsed)) {
        const item = parsed.find((entry) => entry?.name === "default" || entry?.type === "service_role");
        if (item?.value) return String(item.value);
        if (item?.api_key) return String(item.api_key);
      }
    } catch {
      // Ignore an unrecognized secret bundle and try the legacy service-role variable.
    }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Kunci server Supabase tidak ditemukan. Periksa secrets Edge Function.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const userId = getVerifiedUserId(req);
    if (!userId) return reply({ error: "Sesi login tidak valid. Silakan login ulang." }, 401);
    if (userId !== ADMIN_USER_ID) return reply({ error: "Akses hanya untuk admin utama." }, 403);

    const url = Deno.env.get("SUPABASE_URL");
    if (!url) throw new Error("SUPABASE_URL tidak tersedia.");
    const secret = getSecretKey();
    const admin = createClient(url, secret, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");

    if (action === "list") {
      const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (error) throw error;
      const users = (data.users || [])
        .filter((user) => user.id !== ADMIN_USER_ID)
        .map((user) => ({
          id: user.id,
          email: user.email || "",
          created_at: user.created_at || null,
          last_sign_in_at: user.last_sign_in_at || null,
          display_name: String(user.user_metadata?.display_name || user.user_metadata?.name || "Anggota KOMSI"),
        }));
      return reply({ users, total: users.length });
    }

    if (action === "delete_comment") {
      const commentId = Number(body?.comment_id);
      if (!Number.isSafeInteger(commentId) || commentId <= 0) {
        return reply({ error: "ID komentar tidak valid." }, 400);
      }
      const { data: comment, error: findError } = await admin
        .from("artwork_comments").select("id").eq("id", commentId).maybeSingle();
      if (findError) throw findError;
      if (!comment) return reply({ error: "Komentar tidak ditemukan." }, 404);
      const { error: deleteError } = await admin
        .from("artwork_comments").delete().eq("id", commentId);
      if (deleteError) throw deleteError;
      return reply({ success: true, deleted_comment_id: commentId });
    }

    if (action === "delete") {
      const userIdToDelete = String(body?.user_id || "").trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userIdToDelete)) {
        return reply({ error: "ID anggota tidak valid." }, 400);
      }
      if (userIdToDelete === ADMIN_USER_ID) return reply({ error: "Akun admin utama tidak dapat dihapus." }, 403);
      const { error } = await admin.auth.admin.deleteUser(userIdToDelete);
      if (error) throw error;
      return reply({ success: true, deleted_user_id: userIdToDelete });
    }

    return reply({ error: "Action tidak dikenal." }, 400);
  } catch (error) {
    const details = error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : { message: String(error) };
    console.error("manage-rupa-members failure:", JSON.stringify(details));
    return reply({ error: error instanceof Error ? error.message : "Permintaan manajemen gagal diproses." }, 500);
  }
});