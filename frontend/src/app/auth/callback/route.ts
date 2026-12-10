import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_REDIRECT_PREFIXES = ["/app", "/onboarding", "/admin"];

function sanitizeRedirectPath(rawNext: string | null): string {
  if (!rawNext) return "/app";
  if (/[\r\n\t\x00-\x1f\\]/.test(rawNext) || rawNext.startsWith("//")) {
    return "/app";
  }
  if (rawNext === "/") return "/";
  if (
    ALLOWED_REDIRECT_PREFIXES.some(
      (prefix) => rawNext === prefix || rawNext.startsWith(`${prefix}/`) || rawNext.startsWith(`${prefix}?`)
    )
  ) {
    return rawNext;
  }
  return "/app";
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const safeNext = sanitizeRedirectPath(searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/login?error=supabase_not_configured`);
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  return NextResponse.redirect(`${origin}${safeNext}`);
}
