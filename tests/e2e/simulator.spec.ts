import { expect, test } from "@playwright/test";
import { disabledReason, flipSwitch, isPlaying, sliderHelp } from "./helpers";

const network = (page: import("@playwright/test").Page) => page.locator("[data-node-count]");

test.describe("epidemic simulator", () => {
    test("opens and runs, with the network built for the canvas", async ({ page }) => {
        await page.goto("/");
        await expect(page).toHaveTitle("Epidemic simulator");
        await expect(page.getByRole("heading", { level: 1, name: "Epidemic simulator" })).toBeVisible();
        await expect(page.locator("[data-ready=true] canvas")).toBeVisible();
        await expect(network(page)).toHaveAttribute("data-node-count", "1000");
        await expect.poll(() => isPlaying(page)).toBe(true);
    });

    test("fits phones without scrolling sideways, even with long counts", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "mobile", "phone widths");
        await page.goto("/?people=100000&disease=ebola&auto=0");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        // The deaths readout at its longest for this population.
        await page
            .locator("dl dd")
            .last()
            .locator("span")
            .first()
            .evaluate((element) => (element.textContent = "100,000"));
        for (const width of [430, 390, 360, 320]) {
            await page.setViewportSize({ width, height: 800 });
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: `page at ${width}px` }).toBe(width);
        }
    });

    test("says so when the simulation can't start, and starts it on Try again", async ({ page }) => {
        let blocked = true;
        await page.route(/engine\.worker/, (route) => (blocked ? route.abort() : route.continue()));
        await page.goto("/");
        await expect(page.getByRole("alert")).toContainText("The simulation stopped working.");
        await expect(page.getByText(/Building a network/)).toHaveCount(0);
        blocked = false;
        await page.getByRole("button", { name: "Try again" }).click();
        await expect(page.getByRole("alert")).toHaveCount(0);
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await expect.poll(async () => Number(await page.locator("dl dd").first().textContent())).toBeGreaterThan(0);
    });

    test("says so when the browser can't draw the network, and still runs", async ({ page }) => {
        await page.addInitScript(() => {
            for (const canvas of [HTMLCanvasElement.prototype, OffscreenCanvas.prototype]) {
                const getContext = canvas.getContext as (this: unknown, type: string, ...rest: unknown[]) => unknown;
                canvas.getContext = function (this: unknown, type: string, ...rest: unknown[]) {
                    return type.startsWith("webgl") ? null : getContext.call(this, type, ...rest);
                } as never;
            }
        });
        await page.goto("/");
        await expect(page.getByText("The network couldn’t be drawn in this browser.")).toBeVisible();
        await expect.poll(async () => Number(await page.locator("dl dd").first().textContent())).toBeGreaterThan(0);
    });

    test("explains an infection's course beside its chart, not over it", async ({ page }) => {
        await page.goto("/?auto=0");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        const card = page.getByRole("region", { name: "Course of an infection" });
        await card.evaluate((element) => element.scrollIntoView({ block: "center" }));
        await page.waitForTimeout(300);
        await card.getByRole("button", { name: "About the course of an infection" }).click();
        const tooltip = page.getByRole("tooltip");
        await expect(tooltip).toContainText("the mean time to infecting someone");
        await page.waitForTimeout(300);
        const [chart, tip] = [(await card.locator("svg[role=img]").boundingBox())!, (await tooltip.boundingBox())!];
        const apart = tip.x + tip.width <= chart.x || tip.x >= chart.x + chart.width || tip.y + tip.height <= chart.y || tip.y >= chart.y + chart.height;
        expect(apart).toBe(true);
    });

    test("the header names its authors, linking to their GitHub profiles", async ({ page }) => {
        await page.goto("/");
        await expect(page.getByRole("link", { name: "Victor Karaboychev" })).toHaveAttribute("href", "https://github.com/VictorKaraboychev");
        await expect(page.getByRole("link", { name: "Ziyuan Zhang" })).toHaveAttribute("href", "https://github.com/Ziyuan-Zhang429");
    });

    test("an unknown path opens the simulator, keeping nothing of the path", async ({ page }) => {
        await page.goto("/simulator?disease=measles");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await expect(page).toHaveURL(/\/$|\/\?/);
    });

    test("on large screens, only the side panel scrolls, not the window", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop", "below lg the page scrolls as a whole");
        for (const height of [900, 640]) {
            await page.setViewportSize({ width: 1440, height });
            await page.goto("/");
            await expect(page.locator("[data-ready=true]")).toBeVisible();
            const scroll = await page.evaluate(() => {
                const aside = document.querySelector("aside")!;
                return { window: document.documentElement.scrollHeight - window.innerHeight, aside: aside.scrollHeight - aside.clientHeight };
            });
            expect(scroll.window, `window at ${height}px`).toBeLessThanOrEqual(0);
            expect(scroll.aside, `side panel at ${height}px`).toBeGreaterThan(0);
        }
    });

    test("Space plays and pauses, unless focus is on a control that uses it", async ({ page }) => {
        await page.goto("/?auto=0");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await page.locator("body").click({ position: { x: 2, y: 2 } });
        await page.keyboard.press("Space");
        await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
        await page.keyboard.press("Space");
        await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
        // On the Auto run switch, Space flips the switch instead.
        await page.getByRole("switch", { name: "Auto run" }).focus();
        await page.keyboard.press("Space");
        await expect(page.getByRole("switch", { name: "Auto run" })).toBeChecked();
        await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    });

    test("the scroll wheel adjusts a slider it starts on, but a panel scroll passing over one carries on", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop", "needs a mouse wheel");
        await page.goto("/?auto=0");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        // Initial infected is under Advanced.
        await page.locator("summary", { hasText: /advanced/i }).click();
        const slider = page.getByRole("slider", { name: /Initial infected/ });
        await slider.scrollIntoViewIfNeeded();
        const track = (await slider.locator("xpath=ancestor::div[contains(@class,'grid') or contains(@class,'flex-col')][1]").boundingBox())!;
        await page.mouse.move(track.x + track.width / 2, track.y + track.height - 6);
        await page.waitForTimeout(500);
        await page.mouse.wheel(0, -100);
        await expect(slider).toHaveValue("3");
        await page.mouse.wheel(0, 100);
        await expect(slider).toHaveValue("1");

        // A scroll of the side panel that started elsewhere and passes over the slider leaves it alone.
        // (Started over a heading, not a slider: the Advanced summary.)
        // Sent from the page, so a slow machine can't stretch the gap between the two into a new scroll.
        const heading = page.locator("summary", { hasText: /advanced/i });
        const passOver = async (gapMs: number) => {
            const target = await slider.elementHandle();
            await heading.evaluate(
                async (from, { target, gapMs }) => {
                    const scroll = (element: Element, deltaY: number) =>
                        element.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
                    scroll(from, 40);
                    if (gapMs) await new Promise((resolve) => setTimeout(resolve, gapMs));
                    scroll(target!, -100);
                },
                { target, gapMs },
            );
        };
        await passOver(0);
        await expect(slider).toHaveValue("1");
        // Once that scroll is over, the slider listens again.
        await passOver(500);
        await expect(slider).toHaveValue("3");
    });

    test("the scroll wheel zooms the network about the pointer; double-click shows it whole again", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop", "wheel zoom needs a mouse");
        await page.goto("/?auto=0");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        const host = network(page);
        const point = (index: number) =>
            host.evaluate((element, i) => (element as HTMLElement & { pointOf: (i: number) => { x: number; y: number } }).pointOf(i), index);
        const box = (await host.boundingBox())!;
        const before = await point(0);
        const scrollBefore = await page.evaluate(() => window.scrollY);

        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, -400);
        await expect(page.getByRole("button", { name: "Show whole network" })).toBeVisible();
        // People spread out from the pointer, and the page itself didn't scroll.
        await expect.poll(async () => Math.abs((await point(0)).x - box.width / 2)).toBeGreaterThan(Math.abs(before.x - box.width / 2) * 1.5);
        expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.getByRole("button", { name: "Show whole network" })).toHaveCount(0);
        await expect.poll(() => point(0)).toEqual(before);
    });

    test("vaccinates a share of people with the disease's published vaccine, where there is one", async ({ page }) => {
        await page.goto("/?disease=measles&auto=0");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await flipSwitch(page, "Vaccination");
        await expect(page.getByText("Vaccinated", { exact: true })).toBeVisible();
        // Each slider's tooltip gives the published value it starts from, with its sources.
        expect(await sliderHelp(page, /^Efficacy/)).toMatch(/Measles · 2-dose MMR: ≈ 97% effective.*\[\d+\]/);
        expect(await sliderHelp(page, /^Coverage/)).toMatch(/≈ 77% of children/);
        await expect(page.getByRole("group", { name: /with vaccination/ })).toBeVisible();
        await expect.poll(() => new URL(page.url()).searchParams.get("vaccination")).toBe("1");

        // No licensed SARS vaccine: the toggle is off, with the source saying so.
        await page
            .getByRole("radio", { name: "SARS", exact: true })
            .or(page.getByRole("button", { name: "SARS", exact: true }))
            .first()
            .click();
        await expect(page.getByRole("switch", { name: "Vaccination" })).toBeDisabled();
        expect(await disabledReason(page, "Vaccination")).toMatch(/No licensed vaccine for SARS\..*\[\d+\]/);
        await expect(page.getByText("Vaccinated", { exact: true })).toHaveCount(0);
    });

    test("rebuilds the network at the chosen population size, and keeps it in the URL", async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await page
            .getByRole("radio", { name: "5K", exact: true })
            .or(page.getByRole("button", { name: "5K", exact: true }))
            .first()
            .click();
        await expect(network(page)).toHaveAttribute("data-node-count", "5000", { timeout: 20000 });
        await expect.poll(() => new URL(page.url()).searchParams.get("people")).toBe("5000");
    });

    test("opens on everyone at their own ages, and can put everyone in one age group", async ({ page }) => {
        await page.goto("/?auto=0");
        const groups = page.getByRole("radiogroup", { name: "Population group" }).or(page.getByRole("listbox", { name: "Population group" }));
        await expect(page.getByText(/US ages, each with its own rate: 1\.1% of infections fatal on average/)).toBeVisible();
        await expect(page.getByRole("slider", { name: /Share who die/i })).toHaveAttribute("aria-valuetext", "1.1%");
        await groups.getByText("Elderly", { exact: true }).click();
        await expect(page.getByText(/Fatality at age 75: 4\.6% of infections/)).toBeVisible();
        await expect(page).toHaveURL(/population=elderly/);
        // A pathogen without rates by age keeps its overall rate.
        await page.goto("/?auto=0&disease=ebola");
        await expect(page.getByText(/US ages/)).toHaveCount(0);
    });

    test("runs 100 outbreaks with the same settings, again when a setting changes", async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await page.getByText("Multiple", { exact: true }).click();
        // Auto run would keep moving on to new networks.
        await expect(page.getByRole("switch", { name: "Auto run" })).not.toBeChecked();
        const outcomes = page.getByRole("table", { name: "Outcomes" });
        await expect(outcomes).toContainText(/Took off\d+ of 100/);
        await expect(outcomes).toContainText(/Ever infected9\d(–9\d)?%/);
        await expect(outcomes).not.toContainText("Still going");
        const before = await outcomes.textContent();
        await page.getByText("5K", { exact: true }).click();
        await expect(outcomes).not.toHaveText(before!);
        await expect(outcomes).toContainText(/Took off\d+ of 100/);
        await page.getByText("Single", { exact: true }).click();
        await expect(page.getByRole("group", { name: /people in each compartment/ })).toBeVisible();
    });

    test("sums up each of the 100 outbreaks, and plays the one chosen", async ({ page }) => {
        await page.goto("/?auto=0&seed=12345");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await page.getByText("Multiple", { exact: true }).click();
        const outcomes = page.getByRole("table", { name: "Outcomes" });
        await expect(outcomes).toContainText(/Took off\d+ of 100/);
        const before = await outcomes.textContent();
        const chart = page.getByRole("group", { name: /in each of 100 outbreaks/ });
        await chart.focus();
        await page.keyboard.press("End");
        await expect(chart).toContainText(/Peak of [\d,]+ on day \d+/);
        const peak = Number((await chart.textContent())!.match(/on day (\d+)/)![1]);
        await page.keyboard.press("Enter");
        await expect.poll(() => isPlaying(page)).toBe(true);
        await expect.poll(() => new URL(page.url()).searchParams.get("infected")).toMatch(/^\d+$/);
        // The 100 stay as they were: watching one doesn't pick who starts infected in the others.
        await page.waitForTimeout(1000);
        await expect(outcomes).toHaveText(before!);
        expect(peak).toBeGreaterThan(10);
    });

    test("counts the outbreaks still going when they're stopped, where immunity wanes", async ({ page }) => {
        // Immunity gone within weeks: the infection settles in for good.
        await page.goto("/?auto=0&seed=12345&disease=custom&beta=0.3&contacts=6&ifr=0&waning=1&immunityHalfLife=30&cases=5");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await page.getByText("Multiple", { exact: true }).click();
        const outcomes = page.getByRole("table", { name: "Outcomes" });
        await expect(outcomes).toContainText(/Still going after (a year|\d+ years)(9\d|100) of 100/, { timeout: 15_000 });
        await expect(outcomes).toContainText(/Deaths in (a year|\d+ years)/);
    });

    test("says so when the 100 outbreaks can't run", async ({ page }) => {
        await page.route(/ensemble\.worker/, (route) => route.abort());
        await page.goto("/?auto=0");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await page.getByText("Multiple", { exact: true }).click();
        await expect(page.getByText("Couldn’t run them in this browser.")).toBeVisible();
    });

    test("always includes the latent period, with its citation", async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await expect(page.getByText("Exposed", { exact: true }).first()).toBeVisible();
        expect(await sliderHelp(page, /^Latent/)).toMatch(/COVID-19 \(ancestral\) · ≈ 5\.5 days.*\[\d+\]/);
        await expect(page.getByRole("group", { name: /deterministic SEIRD/ })).toBeVisible();
        await expect(page.getByRole("switch", { name: /Exposed/ })).toHaveCount(0);
    });

    test("offers waning immunity where a disease has a cited half-life or lifelong immunity", async ({ page }) => {
        await page.goto("/?disease=covid-omicron");
        await expect(page.locator("[data-ready=true]")).toBeVisible();
        await flipSwitch(page, "Waning immunity");
        expect(await sliderHelp(page, /^Half-life/, "Waning immunity")).toMatch(/protection against Omicron reinfection/);
        await expect(page.getByRole("group", { name: /with waning immunity/ })).toBeVisible();
        await expect.poll(() => new URL(page.url()).searchParams.get("waning")).toBe("1");

        await page
            .getByRole("radio", { name: "Measles", exact: true })
            .or(page.getByRole("button", { name: "Measles", exact: true }))
            .first()
            .click();
        // Lifelong immunity: available, both immunity sliders at their end, reading Lifelong.
        expect(await sliderHelp(page, /^Full for/)).toMatch(/lifelong after infection/);
        // Full for and Half-life (the vaccine's sliders are hidden while vaccination is off).
        await expect(page.getByRole("group", { name: "Waning immunity", exact: true }).locator("output", { hasText: "Lifelong" })).toHaveCount(2);

        // No published estimate: unavailable.
        await page
            .getByRole("radio", { name: "Ebola", exact: true })
            .or(page.getByRole("button", { name: "Ebola", exact: true }))
            .first()
            .click();
        expect(await disabledReason(page, "Waning immunity")).toContain("No published estimate for Ebola.");
        await expect(page.getByRole("switch", { name: "Waning immunity" })).toBeDisabled();
        await expect(page.getByRole("group", { name: /with waning immunity/ })).toHaveCount(0);
    });

    test("a link to a large SEIRD setup reopens it paused", async ({ page }) => {
        await page.goto("/?people=20000&disease=measles&seed=24680");
        await expect(network(page)).toHaveAttribute("data-node-count", "20000", { timeout: 30000 });
        await expect(page.getByRole("group", { name: /deterministic SEIRD/ })).toBeVisible();
        expect(await isPlaying(page)).toBe(false);
    });
});
