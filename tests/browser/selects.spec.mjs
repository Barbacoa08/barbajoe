import { expect, loadPackage, test } from "./fixtures.mjs";

for (const packaged of [false, true]) {
	test(`${packaged ? "@light package" : "source"}: native dropdowns keep their names, states, and value space`, async ({
		page,
		browserName,
	}) => {
		if (packaged) await loadPackage(page, "/forms.html");
		else await page.goto("/forms.html");
		const form = page.locator('section[aria-labelledby="selects"] form');
		const status = form.getByRole("combobox", { name: "Status" });
		const person = form.getByRole("combobox", { name: "Completed by" });
		const priority = form.getByRole("combobox", { name: "Priority" });
		await expect(status).toBeVisible();
		await expect(person).toBeVisible();
		await expect(form.getByRole("combobox", { name: "Repeat" })).toBeDisabled();
		await expect(priority).toHaveJSProperty("willValidate", true);
		expect(await priority.evaluate((el) => el.validity.valueMissing)).toBe(
			true,
		);
		await page.locator('section[aria-labelledby="selects"] summary').focus();
		const tab =
			browserName === "webkit" && process.platform === "darwin"
				? "Alt+Tab"
				: "Tab";
		await page.keyboard.press(tab);
		await expect(status).toBeFocused();
		await expect(status).toHaveCSS("outline-style", "solid");
		await page.keyboard.press(tab);
		await expect(person).toBeFocused();
		await page.keyboard.press(tab);
		await expect(priority).toBeFocused();
		await person.evaluate((el) =>
			el.addEventListener("change", () => {
				el.dataset.changed = el.value;
			}),
		);
		await person.selectOption({ label: "Sam" });
		await expect(person).toHaveAttribute("data-changed", "Sam");
		expect(await form.evaluate((el) => new FormData(el).get("assignee"))).toBe(
			"Sam",
		);
		await form.getByRole("button", { name: "Reset" }).click();
		await expect(person).toHaveValue(/@department/);
		await page.setViewportSize({ width: 320, height: 740 });
		for (const dir of ["ltr", "rtl"]) {
			for (const size of [16, 32]) {
				await page.evaluate(
					({ dir, size }) => {
						document.documentElement.dir = dir;
						document.documentElement.style.fontSize = `${size}px`;
					},
					{ dir, size },
				);
				for (const field of [status, person]) {
					const appearance = await field.evaluate((el) => {
						const style = getComputedStyle(el);
						return [
							style.appearance,
							style.backgroundImage,
							style.paddingInlineStart,
							style.paddingInlineEnd,
							style.textOverflow,
						];
					});
					expect(appearance[0]).toBe("none");
					expect(appearance[1]).not.toBe("none");
					expect(appearance[2]).toBe(`${size / 2}px`);
					expect(parseFloat(appearance[3])).toBeGreaterThanOrEqual(42);
					expect(appearance[4]).toBe("ellipsis");
				}
				expect(
					await form.evaluate((el) => el.scrollWidth - el.clientWidth),
				).toBeLessThanOrEqual(1);
			}
		}
	});
}

test("@light packaged dropdowns leave listboxes, other controls, and forced colors native", async ({
	page,
}, testInfo) => {
	await loadPackage(page);
	await page.locator("body").evaluate((el) => {
		el.innerHTML =
			'<select multiple aria-label="Multiple"><option>One</option></select><select size="2" aria-label="List"><option>One</option></select><input type="date"><input type="time"><select aria-label="Single"><option>One</option></select>';
	});
	const native = async (locator) => {
		for (const field of await locator.all()) {
			await expect(field).not.toHaveCSS("appearance", "none");
			await expect(field).toHaveCSS("background-image", "none");
		}
	};
	await native(page.locator("select[multiple], select[size], input"));
	const single = page.getByRole("combobox");
	await expect(single).toHaveCSS("appearance", "none");
	await page.emulateMedia({ forcedColors: "active" });
	const forced = await page.evaluate(
		() => matchMedia("(forced-colors: active)").matches,
	);
	testInfo.annotations.push({
		type: "forced-colors",
		description: forced ? "Active" : "Emulation unavailable",
	});
	if (forced) await native(single);
});

// Read the rendered trailing strip. Computed styles alone cannot catch a
// missing gradient, a broken join, or a double arrow after compilation.
test("@light packed chevron points down and clears long text on the inline end", async ({
	page,
}) => {
	await loadPackage(page);
	await page.setViewportSize({ width: 320, height: 600 });
	await page.locator("body").evaluate((el) => {
		document.documentElement.style.fontSize = "16px";
		el.innerHTML =
			'<form><label>Member<select style="min-height:44px"><option>Alexandra.Long.Nickname@department.example.org</option></select></label></form>';
	});
	const field = page.getByRole("combobox");
	for (const [dir, colorScheme] of [
		["ltr", "light"],
		["rtl", "dark"],
	]) {
		await page.emulateMedia({ colorScheme });
		await page.locator("html").evaluate((el, direction) => {
			el.dir = direction;
		}, dir);
		const png = await field.screenshot();
		const ink = await page.evaluate(async (data) => {
			const img = new Image();
			img.src = `data:image/png;base64,${data}`;
			await img.decode();
			const canvas = document.createElement("canvas");
			canvas.width = img.width;
			canvas.height = img.height;
			const ctx = canvas.getContext("2d");
			ctx.drawImage(img, 0, 0);
			const rtl = document.dir === "rtl";
			const [br, bg, bb] = ctx.getImageData(3, 3, 1, 1).data;
			const xs = [],
				ys = [];
			for (let x = 3; x < 41; x++)
				for (let y = 3; y < img.height - 3; y++) {
					const [r, g, b] = ctx.getImageData(
						rtl ? x : img.width - 1 - x,
						y,
						1,
						1,
					).data;
					if (
						Math.max(Math.abs(r - br), Math.abs(g - bg), Math.abs(b - bb)) > 80
					) {
						xs.push(x);
						ys.push(y);
					}
				}
			return {
				height: img.height,
				start: Math.min(...xs),
				end: Math.max(...xs),
				mid: (Math.max(...ys) + Math.min(...ys) + 1) / 2,
				tip: Math.max(...ys.filter((_, i) => Math.abs(xs[i] - 23) < 2)),
				edge: Math.max(...ys.filter((_, i) => Math.abs(xs[i] - 23) > 4)),
			};
		}, png.toString("base64"));
		expect(ink.height).toBe(44);
		expect(Math.abs(ink.start - 17)).toBeLessThanOrEqual(2);
		expect(Math.abs(ink.end - 30)).toBeLessThanOrEqual(2);
		expect(Math.abs(ink.mid - 22)).toBeLessThanOrEqual(1);
		expect(ink.tip - ink.edge).toBeGreaterThan(2);
	}
});
