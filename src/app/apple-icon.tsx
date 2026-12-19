import { ImageResponse } from "next/og";

/** Het NEXORA-logo als PNG voor iPhone/iPad en browsers zonder SVG-favicon; hetzelfde beeld als `icon.svg` en `Brand`. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 36 36" fill="none">
      <rect width="36" height="36" fill="#1f5fbf" />
      <path d="M11 11L18 18L25 11M18 18V25" stroke="#ffffff" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="11" cy="11" r="3" fill="#e8f0fc" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="25" cy="11" r="3" fill="#e8f0fc" stroke="#ffffff" strokeWidth="1.5" />
      <circle cx="18" cy="25" r="3" fill="#e8f0fc" stroke="#ffffff" strokeWidth="1.5" />
    </svg>,
    size,
  );
}
