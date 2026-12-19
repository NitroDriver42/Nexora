import { test, expect } from "@playwright/test";

/** Het NEXORA-logo in het tabblad: op elke pagina gekoppeld en ook zonder sessie te laden (niet doorgestuurd naar /login). */
test("logo in het tabblad", async ({ page, request }) => {
  await page.goto("/login");
  const svg = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href");
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  expect(svg).toMatch(/^\/icon\.svg/);
  expect(apple).toMatch(/^\/apple-icon/);

  const icon = await request.get(svg!, { maxRedirects: 0 });
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/svg+xml");
  expect(await icon.text()).toContain("#1f5fbf");

  const png = await request.get(apple!, { maxRedirects: 0 });
  expect(png.status()).toBe(200);
  expect(png.headers()["content-type"]).toContain("image/png");
});
