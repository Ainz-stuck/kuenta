import { NextResponse, type NextRequest } from 'next/server';
import { resolveSafeNextPath } from '@/src/lib/auth-redirect';
import { createClient } from '@/src/lib/supabase/server';

const EMAIL_OTP_TYPES = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
] as const;

type AllowedEmailOtpType = (typeof EMAIL_OTP_TYPES)[number];

function isEmailOtpType(value: string): value is AllowedEmailOtpType {
  return (EMAIL_OTP_TYPES as readonly string[]).includes(value);
}

function parseValidOrigin(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.username !== '' ||
      parsed.password !== ''
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function normalizeAllowedHost(rawHost: string | undefined): string | null {
  const trimmed = rawHost?.trim();
  if (!trimmed) {
    return null;
  }
  const withoutScheme = trimmed
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  if (!withoutScheme || /[\s/@\\]/.test(withoutScheme)) {
    return null;
  }
  try {
    const parsed = new URL(`https://${withoutScheme}`);
    if (
      parsed.username !== '' ||
      parsed.password !== '' ||
      parsed.pathname !== '/' ||
      parsed.search !== '' ||
      parsed.hash !== ''
    ) {
      return null;
    }
    return parsed.host.toLowerCase();
  } catch {
    return null;
  }
}

function getAllowedRedirectHosts(
  env: Record<string, string | undefined>
): Set<string> {
  const allowed = new Set<string>();
  const candidates = [
    env.VERCEL_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
    ...(env.ALLOWED_REDIRECT_HOSTS?.split(',') ?? []),
  ];
  for (const raw of candidates) {
    const normalized = normalizeAllowedHost(raw);
    if (normalized) {
      allowed.add(normalized);
    }
  }
  return allowed;
}

function resolveRedirectOrigin(
  requestOrigin: string,
  forwardedHostHeader: string | null,
  forwardedProtoHeader: string | null,
  env: Record<string, string | undefined> = process.env
): string {
  const configuredSiteOrigin = parseValidOrigin(env.NEXT_PUBLIC_SITE_URL);
  if (configuredSiteOrigin) {
    return configuredSiteOrigin;
  }

  if (env.NODE_ENV === 'development' || !forwardedHostHeader) {
    return requestOrigin;
  }

  const forwardedHost = forwardedHostHeader.split(',')[0]?.trim();
  if (!forwardedHost || /[\s/@\\]/.test(forwardedHost)) {
    return requestOrigin;
  }

  const rawProto = forwardedProtoHeader?.split(',')[0]?.trim().toLowerCase();
  const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';

  try {
    const candidate = new URL(`${proto}://${forwardedHost}`);
    if (
      (candidate.protocol !== 'http:' && candidate.protocol !== 'https:') ||
      candidate.username !== '' ||
      candidate.password !== '' ||
      candidate.pathname !== '/' ||
      candidate.search !== '' ||
      candidate.hash !== ''
    ) {
      return requestOrigin;
    }

    const allowedHosts = getAllowedRedirectHosts(env);
    if (!allowedHosts.has(candidate.host.toLowerCase())) {
      return requestOrigin;
    }

    return candidate.origin;
  } catch {
    return requestOrigin;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);
  const redirectOrigin = resolveRedirectOrigin(
    origin,
    request.headers.get('x-forwarded-host'),
    request.headers.get('x-forwarded-proto')
  );
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const typeParam = searchParams.get('type');
  const rawNext = searchParams.get('next');
  const nextPath = resolveSafeNextPath(
    rawNext && rawNext.trim()
      ? rawNext
      : typeParam === 'recovery'
        ? '/reset-password'
        : null
  );

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(nextPath, redirectOrigin));
    }
  } else if (tokenHash && typeParam && isEmailOtpType(typeParam)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: typeParam,
    });
    if (!error) {
      return NextResponse.redirect(new URL(nextPath, redirectOrigin));
    }
  }

  return NextResponse.redirect(
    new URL('/login?error=auth_callback_failed', redirectOrigin)
  );
}
