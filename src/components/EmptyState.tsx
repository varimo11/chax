export default function EmptyState() {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
      <span className="font-serif text-[120px] font-semibold leading-none text-bone opacity-[0.08]">
        C
      </span>
      <span className="mt-5 font-mono text-[10px] uppercase tracking-[0.45em] text-bone-3">
        Awaiting Transmission
      </span>
    </div>
  )
}
