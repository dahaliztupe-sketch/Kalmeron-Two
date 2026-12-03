import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/auth/logout/route";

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

const req = () => new NextRequest("http://x/api/auth/logout", { method: "POST" });

describe("/api/auth/logout", () => {
  it("clears the kal_session marker along with the other session cookies", async () => {
    const res = await POST(req());
    expect(res.status).toBe(204);
    const cookies = setCookies(res).join("\n");
    for (const name of ["kal_session", "__session", "session", "firebase-auth-token"]) {
      expect(cookies).toContain(`${name}=;`);
    }
    expect(cookies.toLowerCase()).toContain("max-age=0");
  });

  it("also answers GET, for link-based sign-out", async () => {
    const res = await GET(req());
    expect(res.status).toBe(204);
    expect(setCookies(res).join("\n")).toContain("kal_session=;");
  });
});
