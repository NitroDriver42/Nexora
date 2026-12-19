import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createTestUser, hasSupabaseEnv, MISSING_ENV } from "./users";

/**
 * Meldingen in de app (ADR 0031): een alert die opengaat terwijl NEXORA open staat, geeft rechtsonder een pop-up.
 * Bestaande alerts niet; met de instelling "Uit" niets, terwijl het aantal bij Alerts wel meetelt.
 */
test.describe("pop-up bij een nieuwe alert", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(300_000);

  test("verschijnt bij een nieuwe alert en volgt de instelling", async ({ page }) => {
    const email = `popup-${Date.now()}@example.test`;
    const password = "Popup-wachtwoord-1";
    const supabase = await createTestUser(email, password);
    const org = await supabase.rpc("create_organization", { p_name: "Popup BV" });
    if (org.error) throw org.error;
    const orgId = org.data as string;
    const expires = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const addCertDevice = async (name: string) => {
      const result = await supabase.from("components").insert({ org_id: orgId, name, type: "server", cert_expires_on: expires });
      if (result.error) throw result.error;
    };

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(email);
    await page.getByLabel("Wachtwoord").fill(password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);

    // Pas na het laden ontstaat de alert (de evaluatie draait elke minuut, het scherm vraagt elke 30 seconden).
    await addCertDevice("POPUP-CERT-01");
    const stack = page.getByRole("region", { name: "Meldingen" });
    const toast = stack.locator(".toast");
    await expect(toast).toHaveCount(1, { timeout: 150_000 });
    await expect(toast).toContainText("Nieuwe alert");
    await expect(toast).toContainText("Certificaat verloopt binnenkort");
    await expect(toast).toContainText("POPUP-CERT-01");
    const axe = await new AxeBuilder({ page }).include(".toast-stack").withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    // Bekijken gaat naar de alert en sluit de melding.
    await toast.getByRole("link", { name: "Bekijken" }).click();
    await page.waitForURL(/\/alerts\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: /Certificaat verloopt binnenkort/ }).first()).toBeVisible();
    await expect(toast).toHaveCount(0);

    // Herladen: een alert die al open was, geeft geen nieuwe melding.
    await page.goto("/dashboard");
    await page.waitForTimeout(35_000);
    await expect(toast).toHaveCount(0);

    // Uit: geen melding, wel het aantal bij Alerts.
    await page.goto("/settings");
    await page.getByRole("radio", { name: /^Uit/ }).click();
    await expect(page.getByRole("radio", { name: /^Uit/ })).toHaveAttribute("aria-checked", "true");
    await addCertDevice("POPUP-CERT-02");
    const count = page.getByRole("link", { name: /^Alerts/ }).locator(".nav-count");
    await expect(count).toContainText("2", { timeout: 150_000 });
    await expect(toast).toHaveCount(0);
  });
});
