/** The app icon, drawn here so that it shows at once, also offline. */
export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="512" height="512" rx="112" fill="#5e6ad2" />
      <path d="M256 250V108" stroke="#fff" strokeWidth="18" strokeLinecap="round" />
      <path d="M265 112h104l-30 39 30 39H265z" fill="#c9cef7" />
      <path
        d="M242 402c-34-28-78-38-134-36a14 14 0 0 1-14-14V232a14 14 0 0 1 14-14c56-2 100 10 134 40z"
        fill="#fff"
      />
      <path
        d="M270 402c34-28 78-38 134-36a14 14 0 0 0 14-14V232a14 14 0 0 0-14-14c-56-2-100 10-134 40z"
        fill="#cfd3f4"
      />
    </svg>
  );
}
