/** Dấu hiệu của app: hai đoạn văn đặt so le, câu trước và câu sau khi dịch. */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="mark">
      <rect width="32" height="32" rx="9" className="mark-bg" />
      <path d="M7 9.5h12M7 14.5h7" className="mark-a" />
      <path d="M18 17.5h7M13 22.5h12" className="mark-b" />
    </svg>
  );
}
