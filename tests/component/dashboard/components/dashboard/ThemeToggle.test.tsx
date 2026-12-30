import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { ThemeToggle } from "@dashboard/components/dashboard/ThemeToggle";
import { setThemePreference, THEME_STORAGE_KEY } from "@dashboard/lib/shell/theme";

afterEach(() => {
  localStorage.removeItem(THEME_STORAGE_KEY);
  setThemePreference("dark");
});

test("switches between Night and Day in wide segmented control and narrow icon button", async () => {
  await page.viewport(1024, 700);
  setThemePreference("dark");
  const screen = await render(<ThemeToggle />);

  const day = screen.getByRole("radio", { name: "Light theme" });
  const night = screen.getByRole("radio", { name: "Dark theme" });
  await expect.element(night).toHaveAttribute("aria-checked", "true");
  await expect.element(day).toHaveAttribute("aria-checked", "false");

  await day.click();
  await expect.element(day).toHaveAttribute("aria-checked", "true");
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");

  await page.viewport(480, 700);
  const toNight = screen.getByRole("button", { name: "Switch to Night" });
  await expect.element(toNight).toBeInTheDocument();
  await toNight.click();
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  await expect.element(screen.getByRole("button", { name: "Switch to Day" })).toBeInTheDocument();
});
