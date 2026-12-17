import { expect, test } from "@playwright/test";

test("create a group, add an expense and see the balance", async ({ page }) => {
  const email = `e2e.${Date.now()}@example.com`;

  await page.goto("/");
  await page.getByRole("button", { name: /create an account/i }).click();
  await page.getByLabel("Name").fill("Asha");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: "Your groups" })).toBeVisible();
  await page.getByPlaceholder(/name a new group/i).fill("Weekend trip");
  await page.getByRole("button", { name: "Create group" }).click();

  await expect(page.getByRole("heading", { name: "Weekend trip" })).toBeVisible();
  await page.getByRole("button", { name: "Add expense" }).click();
  await page.getByLabel("What was it for?").fill("Cab");
  await page.getByLabel("Amount").fill("600");
  await page.getByRole("button", { name: "Add expense" }).last().click();

  // Asha is the only member, so she paid and owes herself: nothing to settle.
  await expect(page.getByText("Cab")).toBeVisible();
  await expect(page.getByText("You're all settled up")).toBeVisible();
});
