import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "AfyaPulse-dev-2026";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test.describe.serial("automated check-in calls (mock)", () => {
  test("the scheduler route refuses requests without the secret", async ({ request }) => {
    expect((await request.post("/api/cron/calls")).status()).toBe(401);
    expect((await request.get("/api/cron/calls", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  });

  test("the scheduler runs this week's calls", async ({ request }) => {
    const res = await request.post("/api/cron/calls", {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
      data: { ignoreSchedule: true },
    });
    expect(res.status()).toBe(200);
    // Second run in the same week must not call anyone again.
    const again = await request.post("/api/cron/calls", {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
      data: { ignoreSchedule: true },
    });
    expect((await again.json()).enqueued).toBe(0);
  });

  test("worker sees alerts only for their own patients", async ({ page }) => {
    await login(page, "worker1a@afyapulse.test");
    const alerts = page.getByTestId("alert-list");
    await expect(alerts.getByText("Emmanuel Habimana")).toBeVisible();
    await expect(alerts.getByText("Claudine Mukamana")).toBeVisible();
    await expect(alerts.getByText("Can't get medicine")).toBeVisible();
    await expect(alerts.getByText("May miss appointment")).toBeVisible();
    await expect(page.getByText("Peter Okello")).toHaveCount(0);
  });

  test("worker opens a patient and sees the call answers", async ({ page }) => {
    await login(page, "worker1a@afyapulse.test");
    await page.getByTestId("alert-list").getByText("Emmanuel Habimana").click();
    await expect(page.getByRole("heading", { name: "Emmanuel Habimana" })).toBeVisible();
    const call = page.getByTestId("call-card").first();
    await expect(call.getByText("Urgent", { exact: true })).toBeVisible();
    await expect(call.getByText("Run out", { exact: true })).toBeVisible();
    await expect(call.getByText("Cost / money", { exact: true })).toBeVisible();
    await expect(call.getByText("could not buy my medicine")).toBeVisible();
  });

  test("the other worker sees the emergency for their patient", async ({ page }) => {
    await login(page, "worker1b@afyapulse.test");
    const alerts = page.getByTestId("alert-list");
    await expect(alerts.getByText("Emergency", { exact: true })).toBeVisible();
    await expect(alerts.getByText("Peter Okello")).toBeVisible();
  });

  test("a worker cannot open another worker's patient by URL", async ({ page }) => {
    await login(page, "worker1a@afyapulse.test");
    const res = await page.goto("/worker/patients/d0000000-0000-0000-0000-000000000003");
    expect(res?.status()).toBe(404);
    await expect(page.getByText("Peter Okello")).toHaveCount(0);
  });

  test("hospital admin sees all alerts in their hospital only", async ({ page }) => {
    await login(page, "admin1@afyapulse.test");
    const alerts = page.getByTestId("alert-list");
    await expect(alerts.getByText("Peter Okello")).toBeVisible();
    await expect(alerts.getByText("Emmanuel Habimana")).toBeVisible();
    await expect(page.getByText("Josiane Uwimana")).toHaveCount(0);
  });
});
