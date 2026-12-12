export function Logo({ size = 32 }: { size?: number }) {
  return (
    <div style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
      A
    </div>
  );
}
