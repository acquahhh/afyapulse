import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "AfyaPulse-dev-2026";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("signed-out users are sent to login", async ({ page }) => {
  await page.goto("/worker");
  await expect(page).toHaveURL(/\/login\?next=%2Fworker$/);
});

test("wrong password shows a generic error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("worker1a@afyapulse.test");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password")).toBeVisible();
});

test("super admin sees the whole platform and can't open other areas", async ({ page }) => {
  await login(page, "super@afyapulse.test");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId("stat-hospitals")).toHaveText("2");
  await expect(page.getByTestId("stat-patients")).toHaveText("4");
  await page.goto("/worker");
  await expect(page).toHaveURL(/\/unauthorized$/);
});

test("hospital admin sees only their hospital", async ({ page }) => {
  await login(page, "admin1@afyapulse.test");
  await expect(page).toHaveURL(/\/hospital$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kigali Central Hospital");
  await expect(page.getByTestId("patient-list").locator("li")).toHaveCount(3);
  await expect(page.getByText("Josiane Uwimana")).toHaveCount(0); // Musanze patient
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/unauthorized$/);
});

test("healthcare worker sees only assigned patients", async ({ page }) => {
  await login(page, "worker1a@afyapulse.test");
  await expect(page).toHaveURL(/\/worker$/);
  const list = page.getByTestId("patient-list").locator("li");
  await expect(list).toHaveCount(2);
  await expect(page.getByText("Peter Okello")).toHaveCount(0); // colleague's patient
  await page.goto("/hospital");
  await expect(page).toHaveURL(/\/unauthorized$/);
});

test("login ignores an off-site next parameter", async ({ page }) => {
  await page.goto("/login?next=//evil.example");
  await page.getByLabel("Email").fill("worker2@afyapulse.test");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/localhost:3000\/worker$/);
});

test("sign out ends the session", async ({ page }) => {
  await login(page, "worker2@afyapulse.test");
  await expect(page).toHaveURL(/\/worker$/);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/worker");
  await expect(page).toHaveURL(/\/login/);
});
