/**
 * Route loading indicator: a thin top progress bar only. The previous
 * full-screen splash hid all content on every navigation (browser test
 * 2026-12-22); content must stay visible while the next route loads.
 */
export default function Loading() {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-white/[0.04]" role="progressbar" aria-label="جارٍ التحميل">
      <div className="h-full w-1/3 rounded-full bg-gradient-to-l from-cyan-400 via-indigo-500 to-fuchsia-500 animate-[loading-bar_1.2s_ease-in-out_infinite]" />
      <style>{`@keyframes loading-bar{0%{transform:translateX(300%)}100%{transform:translateX(-100%)}}`}</style>
    </div>
  );
}
