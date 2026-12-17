import { expect, test } from '@playwright/test';

const shell = '#blog-shell';

test.beforeEach(async ({ page }) => {
	await page.route(/zixianchen\.com|posthog/, (route) => route.abort());
});

test('blog follows the system theme until the reader overrides it', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/blog');
	await expect(page.locator(shell)).toHaveAttribute('data-theme', 'light');

	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(page.locator(shell)).toHaveAttribute('data-theme', 'dark');

	await page.getByRole('button', { name: 'Switch blog to light mode' }).click();
	await page.reload();
	await expect(page.locator(shell)).toHaveAttribute('data-theme', 'light');
});

test('choosing the system theme again resumes following the system', async ({ page }) => {
	await page.goto('/blog');
	await page.getByRole('button', { name: 'Switch blog to light mode' }).click();
	await page.getByRole('button', { name: 'Switch blog to dark mode' }).click();
	await page.emulateMedia({ colorScheme: 'light' });
	await expect(page.locator(shell)).toHaveAttribute('data-theme', 'light');
	await expect(page.getByRole('button', { name: 'Switch blog to dark mode' })).toBeVisible();
});
