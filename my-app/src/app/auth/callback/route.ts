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

function resolveRedirectOrigin(
  requestOrigin: string,
  forwardedHostHeader: string | null,
  forwardedProtoHeader: string | null,
  nodeEnv: string | undefined = process.env.NODE_ENV
): string {
  if (nodeEnv === 'development' || !forwardedHostHeader) {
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
  const nextPath = resolveSafeNextPath(searchParams.get('next'));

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
