// Weaverside "import" function: the snap-and-paste importer.
// An admin pastes a notice or adds a poster photo; this asks Claude to turn it into a draft listing.
// Needs one secret in Supabase → Edge Functions → Secrets: ANTHROPIC_API_KEY.
// Optional secret WS_MODEL to choose the Claude model (default below).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

function anonKey(): string {
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (legacy) return legacy;
  try { const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}"); return keys.default ?? Object.values(keys)[0] ?? ""; } catch { return ""; }
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // Only signed-in admins may use this (it costs a little each time).
  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, anonKey(), { global: { headers: { Authorization: auth } } });
  const { data: isAdmin, error: adminErr } = await sb.rpc("ws_is_admin");
  if (adminErr || isAdmin !== true) return json({ error: "Admins only" }, 403);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "ANTHROPIC_API_KEY is not set" }, 500);

  let body: { prompt?: string; images?: { data: string; type: string }[] };
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const prompt = String(body.prompt ?? "").slice(0, 20000);
  if (!prompt) return json({ error: "Nothing to read" }, 400);

  const content: unknown[] = [];
  for (const img of (body.images ?? []).slice(0, 1)) {
    if (!TYPES.has(img.type) || typeof img.data !== "string" || img.data.length > 7_000_000) return json({ error: "Image not accepted" }, 400);
    content.push({ type: "image", source: { type: "base64", media_type: img.type, data: img.data } });
  }
  content.push({ type: "text", text: prompt + "\n\nReply with only the JSON object." });

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("WS_MODEL") || "claude-sonnet-5-5",
      max_tokens: 1200,
      messages: [{ role: "user", content }],
    }),
  });
  if (r.status === 429) return json({ error: "Busy, try again in a minute" }, 429);
  if (!r.ok) return json({ error: "Claude couldn't read that (" + r.status + ")" }, 502);
  const out = await r.json();
  const text = (out.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
  return json({ text, truncated: out.stop_reason === "max_tokens" });
});
