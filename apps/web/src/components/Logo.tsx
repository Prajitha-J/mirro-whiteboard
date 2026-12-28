export function Logo({ width = 30, height = 26 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="0 0 30 26" aria-hidden="true">
      <path d="M1 3h12v20H7a6 6 0 0 1-6-6z" fill="#17191F" />
      <path d="M17 3h12v14a6 6 0 0 1-6 6h-6z" fill="#A84F1D" />
    </svg>
  );
}
