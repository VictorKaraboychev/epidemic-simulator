import { type Page, expect } from "@playwright/test";

export const isPlaying = async (page: Page) => (await page.getByRole("button", { name: "Pause", exact: true }).count()) === 1;

export const sliderHelp = async (page: Page, name: RegExp, group?: string) => {
    const scope = group ? page.getByRole("group", { name: group, exact: true }) : page;
    const trigger = scope.getByRole("button", { name }).first();
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const tooltip = page.getByRole("tooltip").last();
    await expect(tooltip).toBeVisible();
    const text = (await tooltip.textContent()) ?? "";
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    return text;
};

export const flipSwitch = (page: Page, name: string) => page.getByRole("switch", { name }).locator("xpath=ancestor::label[1]").click();

export const disabledReason = async (page: Page, name: string) => {
    const wrapper = page.getByRole("switch", { name }).locator("xpath=ancestor::span[@tabindex='0'][1]");
    await wrapper.scrollIntoViewIfNeeded();
    await wrapper.focus();
    const tooltip = page.getByRole("tooltip").last();
    await expect(tooltip).toBeVisible();
    const text = (await tooltip.textContent()) ?? "";
    await page.keyboard.press("Escape");
    return text;
};
