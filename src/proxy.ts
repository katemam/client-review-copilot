import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE, issueToken, verifyToken } from "@/server/session-token";

/**
 * Gives every visitor an isolated, anonymous demo workspace. A missing or tampered cookie
 * is replaced with a fresh signed one; the new value is also passed to this request so the
 * first page render already sees it.
 */
export async function proxy(request: NextRequest) {
  const current = request.cookies.get(SESSION_COOKIE)?.value;
  if (await verifyToken(current)) return NextResponse.next();

  const { token } = await issueToken();
  request.cookies.set(SESSION_COOKIE, token);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
