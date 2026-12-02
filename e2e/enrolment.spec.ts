import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "AfyaPulse-dev-2026";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test.describe.serial("patient enrolment", () => {
  test("form errors keep what was typed", async ({ page }) => {
    await login(page, "admin1@afyapulse.test");
    await page.getByRole("link", { name: "Enrol patient" }).click();
    await page.getByLabel("Full name").fill("Aline Uwera");
    await page.getByLabel("Phone number").fill("12345");
    await page.getByRole("button", { name: "Enrol patient" }).click();
    await expect(page.getByText("Enter a valid phone number")).toBeVisible();
    await expect(page.getByText("Choose at least one condition")).toBeVisible();
    await expect(page.getByText("The patient must agree to the weekly calls")).toBeVisible();
    await expect(page.getByLabel("Full name")).toHaveValue("Aline Uwera");
  });

  test("hospital admin enrols a patient", async ({ page }) => {
    await login(page, "admin1@afyapulse.test");
    await page.goto("/hospital/patients/new");
    await page.getByLabel("Full name").fill("Aline Uwera");
    await page.getByLabel("Phone number").fill("0788 555 001");
    await page.getByLabel("Call language").selectOption("rw");
    await page.getByLabel("Hypertension").check();
    await page.getByLabel("Diabetes").check();
    await page.getByLabel("Healthcare worker").selectOption({ label: "Jean Mugisha" });
    await page.getByLabel("Weekly call day").selectOption({ label: "Thursday" });
    await page.getByLabel("Call time (hospital time)").fill("15:30");
    await page.getByLabel(/agreed to weekly automated check-in calls/).check();
    await page.getByRole("button", { name: "Enrol patient" }).click();

    await expect(page.getByRole("heading", { name: "Aline Uwera" })).toBeVisible();
    await expect(page.getByText("+250788555001")).toBeVisible();
    await expect(page.getByTestId("assigned-worker")).toHaveText("Jean Mugisha");
    await expect(page.getByTestId("call-slot")).toHaveText("Thursdays at 15:30");
    await expect(page.getByTestId("consents")).toContainText("Weekly automated calls");
    await expect(page.getByTestId("consents")).not.toContainText("Call recording");
  });

  test("only the assigned worker sees the new patient", async ({ page }) => {
    await login(page, "worker1b@afyapulse.test");
    await expect(page.getByTestId("patient-list").getByText("Aline Uwera")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await login(page, "worker1a@afyapulse.test");
    await expect(page.getByText("Aline Uwera")).toHaveCount(0);
  });

  test("admin reassigns the patient", async ({ page }) => {
    await login(page, "admin1@afyapulse.test");
    await page.getByTestId("patient-list").getByText("Aline Uwera").click();
    await page.getByLabel("Assign to worker").selectOption({ label: "Grace Uwase" });
    await page.getByRole("button", { name: "Reassign" }).click();
    await expect(page.getByTestId("assigned-worker")).toHaveText("Grace Uwase");
  });

  test("worker records that the patient stopped the calls", async ({ page }) => {
    await login(page, "worker1a@afyapulse.test");
    await page.getByTestId("patient-list").getByText("Aline Uwera").click();
    await expect(page.getByLabel("Assign to worker")).toHaveCount(0); // workers can't reassign
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("consents").getByRole("button", { name: "Withdraw" }).click();
    await expect(page.getByTestId("call-slot")).toHaveText("Stopped (no consent)");
    await expect(page.getByTestId("consents")).toContainText("withdrawn");
  });

  test("workers cannot open the enrolment page", async ({ page }) => {
    await login(page, "worker1a@afyapulse.test");
    await page.goto("/hospital/patients/new");
    await expect(page).toHaveURL(/\/unauthorized$/);
  });
});
