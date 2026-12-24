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

function getSecretKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    const keys = JSON.parse(raw);
    if (keys.default) return keys.default;
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Supabase server secret is not configured");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\\s+/i, "").trim();
  if (!token) return reply({ error: "Unauthorized" }, 401);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !anonKey) throw new Error("Supabase environment is incomplete");

    const authClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Invalid session" }, 401);
    if (authData.user.id !== ADMIN_USER_ID) return reply({ error: "Admin access required" }, 403);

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
        return reply({ error: "ID komentar tidak valid" }, 400);
      }
      const { data: comment, error: findError } = await admin
        .from("artwork_comments")
        .select("id")
        .eq("id", commentId)
        .maybeSingle();
      if (findError) throw findError;
      if (!comment) return reply({ error: "Komentar tidak ditemukan" }, 404);
      const { error: deleteError } = await admin
        .from("artwork_comments")
        .delete()
        .eq("id", commentId);
      if (deleteError) throw deleteError;
      return reply({ success: true, deleted_comment_id: commentId });
    }

    if (action === "delete") {
      const userId = String(body?.user_id || "").trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
        return reply({ error: "ID anggota tidak valid" }, 400);
      }
      if (userId === ADMIN_USER_ID) return reply({ error: "Akun admin utama tidak dapat dihapus" }, 403);
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
      return reply({ success: true, deleted_user_id: userId });
    }

    return reply({ error: "Action tidak dikenal" }, 400);
  } catch (error) {
    const details = error instanceof Error
      ? { name: error.name, message: error.message, stack: error.stack }
      : error;
    console.error("manage-rupa-members failure:", JSON.stringify(details));
    return reply({ error: "Permintaan manajemen gagal diproses" }, 500);
  }
});