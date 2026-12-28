/**
 * Sign-in cookies travel only over HTTPS on the live site. They can't also be hidden from page scripts, because
 * Supabase's browser client reads them; the content security policy is what keeps foreign scripts out.
 */
export const COOKIE_OPTIONS = { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" } as const;
