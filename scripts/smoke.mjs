#!/usr/bin/env node
// Post-deploy smoke test. Run it right after a production deploy:
//   node scripts/smoke.mjs https://kalmeron-two.vercel.app
// Exits 1 on any failure so the caller can roll back.
// Why it exists: a dependency bump (firebase-admin 14) passed CI and then
// returned 500 on every route that loads firebase-admin at runtime. CI never
// loads those modules on the real platform; this does.
const base = (process.argv[2] || "https://kalmeron-two.vercel.app").replace(/\/$/, "");

// path -> acceptable status codes. Auth routes must answer 401, never 500.
const checks = [
  ["/", [200]],
  ["/validate", [200]],
  ["/privacy", [200]],
  ["/api/version", [200]],
  ["/api/health", [200]],
  ["/api/company/smoke-test", [401]],
  ["/api/account/export", [401]],
  ["/api/plans", [401]],
];

let failed = 0;
for (const [path, ok] of checks) {
  let status = 0;
  try {
    const res = await fetch(`${base}${path}?smoke=${Date.now()}`, { redirect: "manual" });
    status = res.status;
  } catch (e) {
    status = -1;
  }
  const pass = ok.includes(status);
  if (!pass) failed++;
  console.log(`${pass ? "ok  " : "FAIL"} ${status} ${path} (expected ${ok.join("/")})`);
}
if (failed) {
  console.error(`${failed} check(s) failed. Roll back: Vercel > Deployments > previous > Instant Rollback.`);
  process.exit(1);
}
console.log("smoke ok");
