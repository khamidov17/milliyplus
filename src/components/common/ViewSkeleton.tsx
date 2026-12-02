/**
 * Shown while a lazily-loaded view's chunk arrives. A skeleton rather than a
 * spinner: it reserves roughly the shape the real content will occupy, so the
 * page does not jump when it lands. `animate-pulse` is the only motion, and it
 * is decorative — hidden from assistive tech, which gets the live region below.
 */
export default function ViewSkeleton() {
  return (
    <div className="animate-pulse" aria-hidden="true">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="neu-raised rounded-[24px] p-5 dark:border dark:border-gray-800 dark:bg-white/[0.03]"
          >
            <div className="h-3 w-24 rounded-full neu-inset-sm dark:bg-gray-800" />
            <div className="mt-3 h-7 w-16 rounded-full neu-inset-sm dark:bg-gray-800" />
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="neu-raised rounded-[24px] p-5 dark:border dark:border-gray-800 dark:bg-white/[0.03]"
          >
            <div className="h-4 w-40 rounded-full neu-inset-sm dark:bg-gray-800" />
            <div className="mt-2 h-3 w-56 rounded-full neu-inset-sm dark:bg-gray-800" />
            <div className="mt-5 h-[260px] rounded-[18px] neu-inset dark:bg-gray-800/60" />
          </div>
        ))}
      </div>
      <span className="sr-only" aria-hidden="false" role="status">
        Loading…
      </span>
    </div>
  );
}
