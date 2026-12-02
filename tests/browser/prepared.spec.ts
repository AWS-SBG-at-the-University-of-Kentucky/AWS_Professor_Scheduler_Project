import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createPreparedState, PREPARED_CATALOGS } from '../../src/prepared';

test('first launch contains real UK offerings, real faculty, and no import or empty-semester setup', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sections to assign.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import offerings' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New semester', exact: true })).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByLabel('Semester', { exact: true }).locator('option')).toHaveText(['Spring 2027']);
  await expect(page.locator('.metric-value').nth(0)).toHaveText('260');
  await expect(page.locator('.metric-value').nth(1)).toHaveText('45');
  await page.getByLabel('Search sections').fill('CS 115 001');
  await expect(page.locator('.assignment-grid')).toContainText('Isaac Batts');
  await expect(page.locator('.assignment-grid')).toContainText('Lecture CS 115');
  await expect(page.locator('.assignment-grid')).toContainText('Laboratory CS 115');
  await expect(page.locator('.assignment-grid')).toContainText('3 credits');
  await expect(page.getByLabel('Assign CS 115 001', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Faculty directory', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Isaac Batts');
  await expect(page.getByRole('table')).not.toContainText('Maya Chen');
});

test('confirming missing settings enables an assignment and preserves its lecture/lab meetings after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Faculty directory', exact: true }).click();
  await page.getByRole('row').filter({ hasText: 'Isaac Batts' }).getByRole('button', { name: 'Manage' }).click();
  await page.getByLabel('Maximum teaching load (credit hours)').fill('9');
  await page.locator('[name="qualification"][value="CS 115"]').check();
  await page.getByRole('button', { name: 'Save faculty', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Faculty qualifications');
  await page.getByLabel('Demo role').selectOption('faculty');
  await page.getByLabel('Demo professor').selectOption({ label: 'Isaac Batts' });
  await page.getByRole('button', { name: 'My preferences', exact: true }).click();
  await page.locator('[name="rank-0"]').selectOption('CS 115');
  for (const day of ['Mon', 'Wed', 'Fri']) await page.locator(`[name="available-${day}-enabled"]`).check();
  await page.getByRole('button', { name: 'Submit preferences' }).click();
  await expect(page.locator('#toast')).toContainText('Preferences submitted');
  await page.getByLabel('Demo role').selectOption('scheduler');
  await page.getByLabel('Search sections').fill('CS 115 001');
  const isaac = PREPARED_CATALOGS[0].faculty.find(f => f.name === 'Isaac Batts')!;
  await page.getByLabel('Assign CS 115 001', { exact: true }).selectOption(isaac.id);
  await page.getByRole('button', { name: 'Save 1 pending approvals' }).click();
  await expect(page.locator('#toast')).toContainText('approved together');
  await page.reload();
  await page.getByLabel('Search sections').fill('CS 115 001');
  await expect(page.locator('.assignment-grid')).toContainText('Approved');
  await expect(page.locator('.assignment-grid')).toContainText('Isaac Batts');
  await page.getByLabel('Demo role').selectOption('faculty');
  await page.getByLabel('Demo professor').selectOption({ label: 'Isaac Batts' });
  await page.getByRole('button', { name: 'My schedule', exact: true }).click();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Lecture CS 115');
  await expect(page.getByRole('table')).toContainText('Laboratory CS 115');
  await expect(page.getByRole('table')).toContainText('09:00');
  await expect(page.getByRole('table')).toContainText('10:00');
});

test('previous demo data remains intact and cannot hide the real preloaded catalog', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('facultyplan.demo.v1', '{"old":"work"}'));
  await page.goto('/');
  await expect(page.locator('.metric-value').first()).toHaveText('260');
  expect(await page.evaluate(() => localStorage.getItem('facultyplan.demo.v1'))).toBe('{"old":"work"}');
});

test('saved preferences remain reviewable when missing settings block assignment, with actionable fixes', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Demo role').selectOption('faculty');
  await page.getByLabel('Demo professor').selectOption({ label: 'Isaac Batts' });
  await page.getByRole('button', { name: 'My preferences', exact: true }).click();
  await page.locator('[name="rank-0"]').selectOption('CS 115');
  for (const day of ['Mon', 'Wed', 'Fri']) await page.locator(`[name="available-${day}-enabled"]`).check();
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Draft saved');
  await page.getByLabel('Demo role').selectOption('scheduler');
  await page.getByLabel('Search sections').fill('CS 115 001');
  const summary = page.locator('.eligibility-summary');
  await expect(summary).toContainText('Isaac Batts');
  await expect(summary).not.toContainText('CS 115 credits are unknown');
  await expect(summary).toContainText('CS 115 is not marked as a qualified course');
  await expect(summary).toContainText('Teaching limit: 0 credits');
  await page.getByRole('button', { name: 'Review preferences for Isaac Batts', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Draft saved — usable for matching');
  await expect(page.getByRole('dialog')).toContainText('Mon 09:00');
  await expect(page.getByRole('dialog')).toContainText('preferences do not have a separate approval step');
  await page.getByRole('button', { name: 'Review course credits', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Confirm CS 115', exact: true })).toHaveCount(0);
  await expect(page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'CS 115', exact: true }) })).toContainText('3 credits');
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await page.getByLabel('Search sections').fill('CS 115 001');
  await page.getByRole('button', { name: 'Review faculty settings for Isaac Batts', exact: true }).click();
  await page.getByLabel('Maximum teaching load (credit hours)').fill('9');
  await page.locator('[name="qualification"][value="CS 115"]').check();
  await page.getByRole('button', { name: 'Save faculty', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Faculty qualifications');
  await expect(page.getByLabel('Assign CS 115 001', { exact: true })).toBeEnabled();
  await expect(summary).toContainText('Isaac Batts · Eligible');
  const isaac = PREPARED_CATALOGS[0].faculty.find(f => f.name === 'Isaac Batts')!;
  await page.getByLabel('Assign CS 115 001', { exact: true }).selectOption(isaac.id);
  await page.getByRole('button', { name: 'Save 1 pending approvals' }).click();
  await expect(page.locator('#toast')).toContainText('approved together');
});

test('availability diagnostics include the lab when only the lecture hours are covered', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Demo role').selectOption('faculty');
  await page.getByLabel('Demo professor').selectOption({ label: 'Isaac Batts' });
  await page.getByRole('button', { name: 'My preferences', exact: true }).click();
  await page.locator('[name="rank-0"]').selectOption('CS 115');
  for (const day of ['Mon', 'Wed', 'Fri']) {
    await page.locator(`[name="available-${day}-enabled"]`).check();
    await page.locator(`[name="available-${day}-start"]`).fill('10:00');
  }
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Draft saved');
  await page.getByLabel('Demo role').selectOption('scheduler');
  await page.getByLabel('Search sections').fill('CS 115 001');
  await expect(page.locator('.eligibility-summary')).toContainText('Hard availability does not cover Mon 09:00–09:50 (Laboratory CS 115)');
});

test('catalog credits are read-only, use maxima, preserve zero, and migrate existing preferences and approvals', async ({ page }) => {
  const legacy = createPreparedState('spring-2027'); delete legacy.creditCatalogVersion;
  for (const course of legacy.courses) { delete course.creditRule; course.credits = course.id === 'CS 115' ? 3 : 0; }
  const isaac = legacy.faculty.find(f => f.name === 'Isaac Batts')!; isaac.qualified = ['CS 115']; isaac.maxCredits = 9;
  const pref = legacy.preferences.find(p => p.facultyId === isaac.id)!; pref.rankedCourses = ['CS 115']; pref.status = 'submitted';
  pref.availability = ['Mon', 'Wed', 'Fri'].map(day => ({ day: day as 'Mon', start: '09:00', end: '17:00' }));
  legacy.assignments = [{ id: 'existing-approval', sectionId: 'UK-97310242', facultyId: isaac.id, approvedAt: '2026-12-01T22:00:00Z', reason: 'Keep this approval' }];
  legacy.revision = 4;
  await page.addInitScript(snapshot => { if (!localStorage.getItem('facultyplan.uk.v1')) localStorage.setItem('facultyplan.uk.v1', JSON.stringify(snapshot)); }, legacy);
  await page.goto('/');
  await page.getByLabel('Search sections').fill('CS 115 001');
  await expect(page.locator('.assignment-grid')).toContainText('Isaac Batts');
  await expect(page.locator('.assignment-grid')).toContainText('Approved');
  await page.getByRole('button', { name: 'Course settings', exact: true }).click();
  const row = (code: string) => page.getByRole('row').filter({ has: page.getByRole('cell', { name: code, exact: true }) });
  await expect(row('CS 115')).toContainText('3 credits');
  await expect(row('CS 215')).toContainText('4 credits');
  await expect(row('CS 611')).toContainText('9 credits');
  await expect(row('CS 611')).toContainText('Maximum used for teaching load');
  await expect(row('CS 748')).toContainText('0 credits');
  await expect(row('CS 748')).not.toContainText('Credits unknown');
  await expect(page.getByRole('button', { name: 'Confirm CS 115', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Confirmed credits for CS 465', { exact: true })).toBeVisible();
  await page.getByLabel('Demo role').selectOption('faculty');
  await page.getByLabel('Demo professor').selectOption({ label: 'Isaac Batts' });
  await page.getByRole('button', { name: 'My preferences', exact: true }).click();
  await expect(page.locator('[name="rank-0"]')).toHaveValue('CS 115');
  await expect(page.locator('[name="available-Mon-enabled"]')).toBeChecked();
  await page.reload();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('facultyplan.uk.v1')!));
  expect(saved.revision).toBe(5);
  expect(saved.assignments[0].id).toBe('existing-approval');
  expect(saved.audit.filter((a: { action: string }) => a.action === 'Catalog credit hours applied')).toHaveLength(1);
});

test.describe('mobile accessibility of the prepared catalog', () => {
  // CI Firefox spent about 25 seconds scanning the complete 260-section overview.
  // Give each full-page audit its own budget while retaining every rendered row.
  test.describe.configure({ timeout: 60_000 });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Sections to assign.' })).toBeVisible();
  });

  test('preloaded offerings are accessible on mobile', async ({ page }) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  });

  test('credit confirmation controls are accessible on mobile', async ({ page }) => {
    await page.getByRole('button', { name: 'Course settings', exact: true }).click();
    await expect(page.getByLabel('Confirmed credits for CS 465', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Confirmed credits for CS 115', { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  });
});

test.beforeEach(async ({ context }) => {
  await context.addInitScript(id => { if (!localStorage.getItem('facultyplan.identity')) localStorage.setItem('facultyplan.identity', JSON.stringify({ role: 'scheduler', facultyId: id })); }, PREPARED_CATALOGS[0].faculty[0].id);
});

test('first-visit role picker opens Isaac Batts preferences with the prepared catalog', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('facultyplan.identity'));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Who are you today?' })).toBeVisible();
  await expect(page.locator('.welcome-lead')).toContainText('UK offerings are already loaded');
  await page.getByLabel('Which professor?').selectOption({ label: 'Isaac Batts' });
  await page.getByRole('button', { name: /Continue as professor/ }).click();
  await expect(page.getByRole('heading', { name: 'Your semester, your preferences.' })).toBeVisible();
  await expect(page.getByLabel('Demo professor')).toHaveValue(PREPARED_CATALOGS[0].faculty.find(f => f.name === 'Isaac Batts')!.id);
});
