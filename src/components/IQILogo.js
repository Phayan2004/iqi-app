"use client";

export default function IQILogo({ size = 40, className = "" }) {
  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-black/10 ${className}`}
    >
      <img
        src="/iqi-logo.svg"
        alt="IQI Thailand Logo"
        width={size}
        height={size}
        className="h-full w-full object-contain"
      />
    </div>
  );
}
