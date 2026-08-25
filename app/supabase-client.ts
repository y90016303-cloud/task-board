export type SupabaseConfig = { url: string; publishableKey: string };

declare global {
  interface Window { __NEBULA_SUPABASE__?: Partial<SupabaseConfig> }
}

function config(): SupabaseConfig | null {
  const runtime = typeof window !== "undefined" ? window.__NEBULA_SUPABASE__ : undefined;
  const url = runtime?.url || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = runtime?.publishableKey || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && publishableKey ? { url: url.replace(/\/$/, ""), publishableKey } : null;
}

async function request(path: string, body: unknown) {
  const active = config();
  if (!active) throw new Error("Supabase 尚未配置。请设置 NEXT_PUBLIC_SUPABASE_URL 和 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY。");
  const response = await fetch(`${active.url}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: active.publishableKey, Authorization: `Bearer ${active.publishableKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || "请求失败，请稍后重试。");
  return data;
}

export const supabaseAuth = {
  configured: () => Boolean(config()),
  passwordSignIn: (email: string, password: string) => request("token?grant_type=password", { email, password }),
  passwordSignUp: (email: string, password: string) => request("signup", { email, password }),
  magicLink: (email: string) => request("otp", { email, create_user: true, gotrue_meta_security: {} }),
  githubSignIn: () => {
    const active = config();
    if (!active) throw new Error("Supabase 尚未配置。");
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    window.location.assign(`${active.url}/auth/v1/authorize?provider=github&redirect_to=${encodeURIComponent(redirectTo)}`);
  },
};
