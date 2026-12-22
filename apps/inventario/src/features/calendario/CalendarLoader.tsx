/** Precarga del panel (ALAS Motion Kit, nivel 4): esqueletos con la forma de
 *  las tarjetas de tareas, así al llegar los datos nada salta de lugar. */
export function CalendarLoader() {
  return (
    <div role="status" aria-live="polite" aria-label="Cargando tareas" className="space-y-2.5">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="flex gap-3 rounded-2xl border border-border bg-surface p-3.5 pl-4"
          style={{ ['--alas-skel-delay' as string]: `${i * 0.14}s`, opacity: 1 - i * 0.22 }}
        >
          <span className="alas-skel mt-0.5 h-6 w-6 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="alas-skel h-3.5" style={{ width: ['68%', '52%', '60%'][i] }} />
            <span className="alas-skel h-2.5 w-2/5" />
            <div className="mt-1 flex gap-2">
              <span className="alas-skel h-7 w-20 rounded-full" />
              <span className="alas-skel h-7 w-24 rounded-full" />
            </div>
          </div>
        </div>
      ))}
      <span className="sr-only">Cargando tareas</span>
    </div>
  );
}
