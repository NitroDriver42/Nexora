import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { adminClient, anonKey, hasSupabaseEnv, MISSING_ENV, supabaseUrl } from "./users";

/**
 * Wachtwoordherstel via de e-mail van Supabase (ADR 0024 §5). De mail komt in Mailpit van de lokale Supabase; het
 * sjabloon in supabase/templates/recovery.html moet naar /welkom linken, niet naar de Auth-server.
 * E2E_MAILPIT_URL: het adres van Mailpit als de stack andere poorten gebruikt.
 */
const mailpit = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:54324";

async function recoveryLink(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const found = (await search.json()) as { messages?: { ID: string; Subject: string }[] };
    const message = found.messages?.[0];
    if (message) {
      expect(message.Subject).toBe("Nieuw wachtwoord voor NEXORA");
      const full = (await (await fetch(`${mailpit}/api/v1/message/${message.ID}`)).json()) as { HTML: string };
      const href = full.HTML.match(/href="([^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
      if (!href) throw new Error("geen link in de herstelmail");
      return href;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("de herstelmail kwam niet aan in Mailpit");
}

test.describe("wachtwoordherstel", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(120_000);

  test("de herstelmail leidt naar /welkom en zet een nieuw wachtwoord, één keer", async ({ browser }) => {
    const email = `herstel-${Date.now()}@example.test`;
    const created = await adminClient().auth.admin.createUser({ email, password: "Oud-wachtwoord-1", email_confirm: true });
    if (created.error) throw created.error;
    try {
      const anon = createClient(supabaseUrl!, anonKey!, { auth: { persistSession: false } });
      expect((await anon.auth.resetPasswordForEmail(email)).error).toBeNull();

      const href = await recoveryLink(email);
      const link = new URL(href);
      expect(link.pathname).toBe("/welkom");
      expect(link.searchParams.get("type")).toBe("recovery");
      expect(link.searchParams.get("token_hash")).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
      const path = `${link.pathname}${link.search}`;

      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Wachtwoord kiezen" })).toBeVisible();
      await expect(page.getByLabel("Naam (optioneel)")).toHaveCount(0);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
      await page.getByLabel("Nieuw wachtwoord").fill("Nieuw-wachtwoord-2");
      await page.getByLabel("Herhaal het wachtwoord").fill("Nieuw-wachtwoord-2");
      await page.getByRole("button", { name: "Wachtwoord opslaan" }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/welkom"));
      expect(new URL(page.url()).pathname).not.toBe("/login");

      // De sessiecookie is niet leesbaar voor JavaScript (ADR 0024 §1).
      const session = (await context.cookies()).filter((cookie) => cookie.name.startsWith("sb-"));
      expect(session.length).toBeGreaterThan(0);
      for (const cookie of session) expect(cookie, cookie.name).toMatchObject({ httpOnly: true, sameSite: "Lax" });
      await context.close();

      // Dezelfde link een tweede keer: het token is gebruikt.
      const again = await browser.newContext();
      const second = await again.newPage();
      await second.goto(path);
      await second.getByLabel("Nieuw wachtwoord").fill("Derde-wachtwoord-3");
      await second.getByLabel("Herhaal het wachtwoord").fill("Derde-wachtwoord-3");
      await second.getByRole("button", { name: "Wachtwoord opslaan" }).click();
      await second.waitForURL(/\/login\?error=/);
      await again.close();

      const check = createClient(supabaseUrl!, anonKey!, { auth: { persistSession: false } });
      expect((await check.auth.signInWithPassword({ email, password: "Nieuw-wachtwoord-2" })).error).toBeNull();
      expect((await check.auth.signInWithPassword({ email, password: "Oud-wachtwoord-1" })).error).not.toBeNull();
      expect((await check.auth.signInWithPassword({ email, password: "Derde-wachtwoord-3" })).error).not.toBeNull();
    } finally {
      await adminClient().auth.admin.deleteUser(created.data.user.id);
    }
  });
});
