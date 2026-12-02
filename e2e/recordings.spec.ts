import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "AfyaPulse-dev-2026";

async function loginOk(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** A tiny valid WAV file (0.1 s of silence). */
function silentWav(): Buffer {
  const samples = 800;
  const b = Buffer.alloc(44 + samples * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + samples * 2, 4); b.write("WAVE", 8);
  b.write("fmt ", 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(samples * 2, 40);
  return b;
}

test.describe.serial("call questions and recordings", () => {
  test("Kinyarwanda is not ready until questions are recorded", async ({ page }) => {
    await loginOk(page, "super@afyapulse.test");
    await page.getByRole("link", { name: "Recordings" }).click();
    await expect(page.getByTestId("ready-en")).toContainText("Ready for live calls");
    await expect(page.getByTestId("ready-rw")).toContainText("0 of 10 recorded");
    await expect(page.getByTestId("ready-rw")).toContainText("Not ready for live calls");
    await expect(page.getByTestId("q-rw-appointment")).toContainText('Say "your next appointment"');
  });

  test("super admin uploads a recording and it is served to the phone system", async ({ page, request }) => {
    await loginOk(page, "super@afyapulse.test");
    await page.goto("/admin/recordings");
    const intro = page.getByTestId("q-rw-intro");
    await intro.getByLabel("Recording file: Kinyarwanda: Agreed to continue").setInputFiles({
      name: "intro.wav", mimeType: "audio/wav", buffer: silentWav(),
    });
    await intro.getByRole("button", { name: "Upload" }).click();
    await expect(intro.getByText("Recording saved.")).toBeVisible();
    await expect(intro.getByTestId("recording-player")).toBeVisible();
    await expect(page.getByTestId("ready-rw")).toContainText("1 of 10 recorded");

    const audio = await request.get("/api/audio/rw/intro");
    expect(audio.status()).toBe(200);
    expect(audio.headers()["content-type"]).toBe("audio/wav");
    expect((await audio.body()).subarray(0, 4).toString()).toBe("RIFF");
    expect((await request.get("/api/audio/rw/med_supply")).status()).toBe(404);
  });

  test("wrong file types are refused", async ({ page }) => {
    await loginOk(page, "super@afyapulse.test");
    await page.goto("/admin/recordings");
    const q = page.getByTestId("q-rw-callback");
    await q.getByLabel("Recording file: Kinyarwanda: Wants a call back").setInputFiles({
      name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello"),
    });
    await q.getByRole("button", { name: "Upload" }).click();
    await expect(q.getByText("Use an .mp3 or .wav file.")).toBeVisible();
  });

  test("super admin fixes the wording and marks it checked", async ({ page }) => {
    await loginOk(page, "super@afyapulse.test");
    await page.goto("/admin/recordings");
    const q = page.getByTestId("q-rw-callback");
    await expect(q).toContainText("wording not checked yet");
    await q.getByLabel("Wording checked: Kinyarwanda: Wants a call back").check();
    await q.getByRole("button", { name: "Save wording" }).click();
    await expect(q.getByText("Saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("q-rw-callback")).not.toContainText("wording not checked yet");
  });

  test("other roles cannot open the recordings page", async ({ page }) => {
    await loginOk(page, "admin1@afyapulse.test");
    await expect(page.getByRole("link", { name: "Recordings" })).toHaveCount(0);
    await page.goto("/admin/recordings");
    await expect(page).toHaveURL(/\/unauthorized$/);
  });
});
