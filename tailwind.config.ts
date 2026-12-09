import type { Config } from "tailwindcss";
const v = (n: string) => `var(--${n})`;
// Alle kleuren en hoeken komen uit de CSS-variabelen in src/app/globals.css.
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { bg: v("bg"), sf: v("sf"), sf2: v("sf2"), ink: v("ink"), mu: v("mu"), ln: v("ln"), ln2: v("ln2"), ac: v("ac"), acs: v("acs"), wa: v("wa"), was: v("was"), da: v("da"), das: v("das"), ok: v("ok"), oks: v("oks"), unk: v("unk"), unks: v("unks"), inf: v("inf"), infs: v("infs"), demo: v("demo"), demos: v("demos") },
    borderRadius: { sm: v("r-sm"), md: v("r-md"), lg: v("r-lg") },
    fontFamily: { sans: ["var(--font-family)"], mono: ["var(--font-mono)"] },
  } },
} satisfies Config;
