import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import * as route from "@/app/api/auth/logout/route";

/**
 * The client (contexts/AuthContext.tsx) marks a signed-in browser with a
 * `kal_session` cookie. This endpoint is what clears it, so the cookie must be
 * in the response's Set-Cookie list — otherwise logout looks successful while
 * the app still appears signed in.
 */
function setCookies(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") return h.getSetCookie();
  const raw = h.get("set-cookie");
  return raw ? [raw] : [];
}

const req = (origin = "http://x") =>
  new NextRequest("http://x/api/auth/logout", {
    method: "POST",
    headers: { origin, host: "x" },
  });

describe("/api/auth/logout", () => {
  it("clears the kal_session marker along with the other session cookies", async () => {
    const res = await route.POST(req());
    expect(res.status).toBe(204);
    const cookies = setCookies(res).join("\n");
    for (const name of ["kal_session", "__session", "session", "firebase-auth-token"]) {
      expect(cookies).toContain(`${name}=;`);
    }
    expect(cookies.toLowerCase()).toContain("max-age=0");
  });

  it("refuses a logout posted from another origin", async () => {
    const res = await route.POST(req("https://evil.example"));
    expect(res.status).toBe(403);
  });

  it("no longer answers GET, so a third-party image cannot end the session", () => {
    expect((route as Record<string, unknown>).GET).toBeUndefined();
  });
});
