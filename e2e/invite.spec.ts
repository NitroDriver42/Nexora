import { test, expect, type Browser, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { adminClient, anonKey, createTestUser, hasSupabaseEnv, MISSING_ENV, supabaseUrl } from "./users";

/**
 * Accounts uitnodigen zonder openbare registratie (ADR 0023): een beheerder nodigt uit, de persoon activeert het
 * account met de link en een eigen wachtwoord, krijgt de gekozen rol, en een gebruikte link werkt niet nog een keer.
 */

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await page.waitForURL(/\/dashboard/);
}

async function expectNoAxeViolations(page: Page, what: string) {
  const result = await new AxeBuilder({ page }).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.length}`), what).toEqual([]);
}

/** Vult het uitnodigingsformulier in Toegang in en wacht op het resultaat. */
async function invite(page: Page, email: string, role: string, name = "") {
  const form = page.locator(".invite-form");
  await form.getByLabel("E-mailadres").fill(email);
  if (name) await form.getByLabel("Naam (optioneel)").fill(name);
  await form.getByLabel("Rol").selectOption({ label: role });
  await form.getByRole("button", { name: "Uitnodigen" }).click();
}

async function readLink(page: Page): Promise<string> {
  const field = page.locator(".invite-link").getByLabel("Uitnodigingslink");
  await expect(field).toBeVisible();
  return field.inputValue();
}

/** Opent de link in een nieuwe browser en kiest een wachtwoord; geeft de pagina na het versturen terug. */
async function activate(browser: Browser, link: string, password: string, repeat = password) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Account activeren" })).toBeVisible();
  await page.getByLabel("Nieuw wachtwoord").fill(password);
  await page.getByLabel("Herhaal het wachtwoord").fill(repeat);
  await page.getByRole("button", { name: "Account activeren" }).click();
  return page;
}

function memberRow(page: Page, email: string) {
  return page.getByRole("row").filter({ hasText: email });
}

/** Opent de kaart van een lid (Redesign 3.0): acties op een lid staan daar, niet meer in de rij. */
async function openMember(page: Page, email: string) {
  await memberRow(page, email).getByRole("link").first().click();
  const sheet = page.locator(".identity-sheet");
  await expect(sheet).toContainText(email);
  return sheet;
}

test.describe("accounts uitnodigen", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(240_000);

  test("openbare registratie is dicht", async ({ page, request }) => {
    // Elke manier waarop een onbekende bezoeker een account zou kunnen maken, weigert Supabase zelf.
    const anon = createClient(supabaseUrl!, anonKey!, { auth: { persistSession: false } });
    const stranger = `zelf-${Date.now()}@example.test`;
    const attempt = await anon.auth.signUp({ email: stranger, password: "Zelf-wachtwoord-1" });
    expect(attempt.error?.code).toBe("signup_disabled");
    expect(attempt.data.user).toBeNull();
    expect((await anon.auth.signInWithOtp({ email: stranger, options: { shouldCreateUser: true } })).error?.code).toBe("signup_disabled");
    expect((await anon.auth.signInAnonymously()).error?.code).toBe("anonymous_provider_disabled");
    expect((await request.post(`${supabaseUrl}/auth/v1/invite`, { headers: { apikey: anonKey!, Authorization: `Bearer ${anonKey}` }, data: { email: stranger } })).status()).toBe(403);
    expect((await request.get(`${supabaseUrl}/auth/v1/authorize?provider=github`, { maxRedirects: 0 })).status()).toBe(400);
    expect((await adminClient().auth.admin.listUsers({ perPage: 1000 })).data.users.some((u) => u.email === stranger)).toBe(false);

    // Zonder account kan niemand leden toevoegen of een lidmaatschap maken.
    expect((await anon.rpc("add_member_by_email", { p_org: "00000000-0000-4000-8000-000000000000", p_email: stranger, p_role: "admin" })).error?.code).toBe("42501");
    expect((await anon.from("memberships").insert({ org_id: "00000000-0000-4000-8000-000000000000", user_id: "00000000-0000-4000-8000-000000000001", role: "admin" })).error?.code).toBe("42501");

    await page.goto("/login");
    await expect(page.getByText("Registreren")).toHaveCount(0);
    await expect(page.getByText("Nog geen account? Een beheerder van je organisatie nodigt je uit.")).toBeVisible();

    // Een registratie-URL bestaat niet: zonder sessie eindigt elke poging op het inlogscherm.
    for (const path of ["/register", "/registreren", "/signup", "/aanmelden", "/onboarding", "/access", "/settings", "/dashboard"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login(\?|$)/);
    }
    // API's zonder sessie of token: 401.
    for (const path of ["/api/live", "/api/search?q=a", "/api/assistant"]) {
      expect((await request.get(path)).status(), path).toBe(401);
    }
    for (const path of ["/api/v1/ingest", "/api/v1/unenroll", "/api/v1/collector/config"]) {
      expect((await request.post(path, { data: {} })).status(), path).toBe(401);
    }

    // Zonder token is /welkom alleen een verwijzing naar inloggen.
    await page.goto("/welkom");
    await expect(page.getByText("Deze pagina werkt alleen met een uitnodigingslink.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Account activeren" })).toHaveCount(0);
    await expectNoAxeViolations(page, "/welkom zonder token");
  });

  test("uitnodigen, activeren, rol, dubbel en intrekken", async ({ browser }) => {
    const stamp = Date.now();
    const adminEmail = `beheer-${stamp}@example.test`;
    const adminPassword = "Beheer-wachtwoord-1";
    const supabase = await createTestUser(adminEmail, adminPassword);
    const org = await supabase.rpc("create_organization", { p_name: "Uitnodig BV" });
    if (org.error) throw org.error;
    const orgId = org.data as string;
    const service = adminClient();

    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page, adminEmail, adminPassword);
    await page.goto("/access");
    await expect(page.getByRole("heading", { name: "Iemand uitnodigen" })).toBeVisible();
    await expectNoAxeViolations(page, "/access met uitnodigingsformulier");

    // Ongeldig e-mailadres: de server weigert, ook als de browser het formulier doorlaat.
    await invite(page, "geen-adres", "Alleen lezen");
    await expect(page.locator(".invite-form input[name=email]")).toHaveJSProperty("validity.valid", false);

    // 1. Nieuw account: een link, één keer zichtbaar, naar /welkom op dit adres.
    const newEmail = `Nieuw-${stamp}@Example.test`;
    await invite(page, newEmail, "Engineer", "Nieuw Lid");
    await expect(page.getByText(`Uitnodigingslink voor nieuw-${stamp}@example.test`)).toBeVisible();
    const link = await readLink(page);
    expect(new URL(link).origin).toBe(new URL(page.url()).origin);
    expect(new URL(link).pathname).toBe("/welkom");
    await expectNoAxeViolations(page, "/access met uitnodigingslink");
    await page.getByRole("button", { name: "Gekopieerd, sluiten" }).click();
    await expect(memberRow(page, `nieuw-${stamp}@example.test`).getByText("Uitgenodigd")).toBeVisible();
    await expect(page.getByText("1 uitnodiging staat nog open", { exact: false })).toBeVisible();

    // Het account bestaat al in Auth, met de naam, maar heeft nog nooit ingelogd.
    const users = await service.auth.admin.listUsers({ perPage: 1000 });
    const invited = users.data.users.find((u) => u.email === `nieuw-${stamp}@example.test`);
    expect(invited?.last_sign_in_at ?? null).toBeNull();

    // 2. Activeren: eerst twee verschillende wachtwoorden, dan goed. Het token blijft tot dan bruikbaar.
    const mismatch = await activate(browser, link, "Nieuw-wachtwoord-1", "Nieuw-wachtwoord-2");
    await expect(mismatch.locator("p[role=alert]")).toHaveText("De twee wachtwoorden zijn niet gelijk.");
    await expectNoAxeViolations(mismatch, "/welkom met melding");
    await mismatch.getByLabel("Nieuw wachtwoord").fill("Nieuw-wachtwoord-1");
    await mismatch.getByLabel("Herhaal het wachtwoord").fill("Nieuw-wachtwoord-1");
    await mismatch.getByRole("button", { name: "Account activeren" }).click();
    await mismatch.waitForURL(/\/dashboard/);
    await mismatch.context().close();

    // Inloggen met het gekozen wachtwoord werkt, de rol is Engineer en beheren kan niet.
    const member = await browser.newContext();
    const memberPage = await member.newPage();
    await login(memberPage, `nieuw-${stamp}@example.test`, "Nieuw-wachtwoord-1");
    await memberPage.goto("/access");
    await expect(memberPage.getByRole("heading", { name: "Iemand uitnodigen" })).toHaveCount(0);
    await member.close();
    const role = await service.from("memberships").select("role").eq("org_id", orgId).eq("user_id", invited!.id).single();
    expect(role.data?.role).toBe("engineer");

    // Een gebruikte link werkt niet nog een keer.
    const reused = await activate(browser, link, "Ander-wachtwoord-1");
    await reused.waitForURL(/\/login\?error=/);
    await expect(reused.locator("p[role=alert]")).toContainText("De uitnodigingslink is ongeldig, al gebruikt of verlopen.");
    await reused.context().close();

    await page.reload();
    await expect(memberRow(page, `nieuw-${stamp}@example.test`).getByText("Actief")).toBeVisible();
    await expect(memberRow(page, `nieuw-${stamp}@example.test`)).toContainText("Nieuw Lid");

    // 3. Nog een keer uitnodigen: geen tweede account, wel een duidelijke melding.
    await invite(page, `nieuw-${stamp}@example.test`, "Alleen lezen");
    await expect(page.locator(".invite-error")).toHaveText("Dit account is al lid van de organisatie. Wijzig de rol in de ledenlijst.");
    const again = await service.auth.admin.listUsers({ perPage: 1000 });
    expect(again.data.users.filter((u) => u.email === `nieuw-${stamp}@example.test`)).toHaveLength(1);
    expect((await service.from("memberships").select("role").eq("org_id", orgId).eq("user_id", invited!.id).single()).data?.role).toBe("engineer");

    // 4. Een bestaand account dat nog geen lid is: meteen lid, zonder link.
    const existingEmail = `bestaand-${stamp}@example.test`;
    await createTestUser(existingEmail, "Bestaand-wachtwoord-1");
    await page.reload();
    await invite(page, existingEmail, "Alleen lezen");
    await expect(page.getByText(`${existingEmail} is toegevoegd.`)).toBeVisible();
    await expect(page.locator(".invite-link").getByLabel("Uitnodigingslink")).toHaveCount(0);
    await page.getByRole("button", { name: "Sluiten" }).click();
    await expect(memberRow(page, existingEmail).getByText("Actief")).toBeVisible();

    // 5. Nieuwe link: de oude vervalt, de nieuwe werkt.
    const laterEmail = `later-${stamp}@example.test`;
    await invite(page, laterEmail, "Alleen lezen");
    const oldLink = await readLink(page);
    await page.getByRole("button", { name: "Gekopieerd, sluiten" }).click();
    await (await openMember(page, laterEmail)).getByRole("button", { name: "Nieuwe link" }).click();
    const dialog = page.getByRole("dialog", { name: "Nieuwe uitnodigingslink" });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page, "/access met venster voor een nieuwe link");
    const freshLink = await dialog.getByLabel("Uitnodigingslink").inputValue();
    expect(freshLink).not.toBe(oldLink);
    await dialog.getByRole("button", { name: "Gekopieerd, sluiten" }).click();
    const stale = await activate(browser, oldLink, "Later-wachtwoord-1");
    await stale.waitForURL(/\/login\?error=/);
    await stale.context().close();
    const fresh = await activate(browser, freshLink, "Later-wachtwoord-1");
    await fresh.waitForURL(/\/dashboard/);
    await fresh.context().close();

    // 6. Een uitnodiging intrekken die nooit is gebruikt: lidmaatschap én account weg.
    const unusedEmail = `ongebruikt-${stamp}@example.test`;
    // Terug naar de lijst: met een geopend lid toont het paneel de kaart in plaats van het uitnodigingsformulier.
    await page.goto("/access");
    await invite(page, unusedEmail, "Alleen lezen");
    await readLink(page);
    await page.getByRole("button", { name: "Gekopieerd, sluiten" }).click();
    const unusedId = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === unusedEmail)!.id;
    page.once("dialog", (question) => question.accept());
    await (await openMember(page, unusedEmail)).getByRole("button", { name: "Uitnodiging intrekken" }).click();
    await expect(memberRow(page, unusedEmail)).toHaveCount(0);
    expect((await service.auth.admin.getUserById(unusedId)).data.user).toBeNull();

    // Een gebruikt account blijft bestaan na het intrekken van de toegang.
    page.once("dialog", (question) => question.accept());
    await (await openMember(page, existingEmail)).getByRole("button", { name: "Toegang intrekken" }).click();
    await expect(memberRow(page, existingEmail)).toHaveCount(0);
    const kept = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === existingEmail);
    expect(kept).toBeTruthy();
    await context.close();
  });
});
