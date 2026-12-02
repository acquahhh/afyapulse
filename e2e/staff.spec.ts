import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "AfyaPulse-dev-2026";
let ericTemp = "";
const ERIC_NEW = "Eric-new-password-2026";

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function loginOk(page: Page, email: string, password = PASSWORD) {
  await login(page, email, password);
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test.describe.serial("staff management", () => {
  test("hospital admin adds a healthcare worker and gets a one-time password", async ({ page }) => {
    await loginOk(page, "admin1@afyapulse.test");
    await page.getByRole("link", { name: "Staff" }).click();
    await expect(page.getByTestId("staff-table")).toContainText("Grace Uwase");
    await expect(page.getByTestId("staff-table")).not.toContainText("Diane Ingabire"); // other hospital

    await page.getByLabel("Full name").fill("Eric Niyonzima");
    await page.getByLabel("Email (used to sign in)").fill("Eric@AfyaPulse.test");
    await page.getByRole("button", { name: "Add staff member" }).click();
    const box = page.getByTestId("temp-password");
    await expect(box).toContainText("eric@afyapulse.test");
    ericTemp = (await box.locator("code").textContent())!.trim();
    expect(ericTemp).toMatch(/^[\w]{4}-[\w]{4}-[\w]{4}-[\w]{4}$/);
    await expect(page.getByTestId("staff-table")).toContainText("Eric Niyonzima");
  });

  test("the new worker signs in and changes their password", async ({ page }) => {
    await loginOk(page, "eric@afyapulse.test", ericTemp);
    await expect(page).toHaveURL(/\/worker$/);
    await expect(page.getByText("No patients yet.")).toBeVisible();

    await page.getByRole("link", { name: "Account" }).click();
    await page.getByLabel("Current password").fill(ericTemp);
    await page.getByLabel("New password (at least 10 characters)").fill(ERIC_NEW);
    await page.getByLabel("New password again").fill(ERIC_NEW);
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed.")).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).click();
    await loginOk(page, "eric@afyapulse.test", ERIC_NEW);
    await expect(page).toHaveURL(/\/worker$/);
  });

  test("a worker with patients can't be deactivated", async ({ page }) => {
    await loginOk(page, "admin1@afyapulse.test");
    await page.goto("/hospital/staff");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("row", { name: /Grace Uwase/ }).getByRole("button", { name: "Deactivate" }).click();
    await expect(page.getByText(/Reassign their \d+ patient\(s\)/)).toBeVisible();
  });

  test("a deactivated worker can no longer sign in", async ({ page }) => {
    await loginOk(page, "admin1@afyapulse.test");
    await page.goto("/hospital/staff");
    page.once("dialog", (d) => d.accept());
    const row = page.getByRole("row", { name: /Eric Niyonzima/ });
    await row.getByRole("button", { name: "Deactivate" }).click();
    await expect(row).toContainText("Deactivated");

    await page.getByRole("button", { name: "Sign out" }).click();
    await login(page, "eric@afyapulse.test", ERIC_NEW);
    await expect(page.getByText("Your account has been deactivated")).toBeVisible();
  });

  test("workers have no staff page", async ({ page }) => {
    await loginOk(page, "worker1a@afyapulse.test");
    await expect(page.getByRole("link", { name: "Staff" })).toHaveCount(0);
    await page.goto("/hospital/staff");
    await expect(page).toHaveURL(/\/unauthorized$/);
  });

  test("super admin adds a hospital and its first admin", async ({ page }) => {
    await loginOk(page, "super@afyapulse.test");
    await page.getByLabel("Hospital name").fill("Huye Hospital");
    await page.getByLabel("District (optional)").fill("Huye");
    await page.getByRole("button", { name: "Add hospital" }).click();
    await expect(page.getByText("Huye Hospital added.")).toBeVisible();

    await page.getByRole("link", { name: "Staff" }).click();
    await page.getByLabel("Full name").fill("Hope Uwamahoro");
    await page.getByLabel("Email (used to sign in)").fill("hope@afyapulse.test");
    await page.getByLabel("Role").selectOption("hospital_admin");
    await page.getByLabel("Hospital").selectOption({ label: "Huye Hospital" });
    await page.getByRole("button", { name: "Add staff member" }).click();
    const temp = (await page.getByTestId("temp-password").locator("code").textContent())!.trim();

    await page.getByRole("button", { name: "Sign out" }).click();
    await loginOk(page, "hope@afyapulse.test", temp);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Huye Hospital");
    await expect(page.getByText("No patients yet.")).toBeVisible();
  });
});
