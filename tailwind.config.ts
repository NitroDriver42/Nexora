import type { Config } from "tailwindcss";
const v = (n: string) => `var(--${n})`;
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { colors: { bg: v("bg"), sf: v("sf"), ink: v("ink"), mu: v("mu"), ln: v("ln"), ac: v("ac"), acs: v("acs"), wa: v("wa"), was: v("was"), da: v("da"), das: v("das"), ok: v("ok"), oks: v("oks") }, borderRadius: { sm: v("r-sm"), md: v("r-md"), lg: v("r-lg") }, fontFamily: { sans: ["var(--font-family)"] } } },
} satisfies Config;
