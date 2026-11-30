// Browser-level regression: every link in the navigation must have a matching route.
// The app used to send users to React Router's bare "Unexpected Application Error! 404 Not Found"
// after saving a set (no /inventory/:setId route) and from the Borrowing / Return menu items.
import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
}

test('Borrowing and Return menu links open their own pages', async ({ page }) => {
  await signIn(page)

  await page.getByRole('link', { name: 'Borrowing', exact: true }).click()
  await expect(page).toHaveURL(/\/borrowing$/)
  await expect(page.getByRole('heading', { name: 'Borrowing', level: 1 })).toBeVisible()

  await page.getByRole('link', { name: 'Return', exact: true }).click()
  await expect(page).toHaveURL(/\/returns$/)
  await expect(page.getByRole('heading', { name: 'Return', level: 1 })).toBeVisible()
})

test('a set detail URL is handled by the app, not by a router 404', async ({ page }) => {
  await signIn(page)

  await page.goto('/inventory/NO-SUCH-SET')
  await expect(page.getByText('Unexpected Application Error')).toHaveCount(0)
  await expect(page.getByText('Set not found')).toBeVisible()
})

test('unknown URLs show the friendly not-found page', async ({ page }) => {
  await signIn(page)

  await page.goto('/does-not-exist')
  await expect(page.getByRole('heading', { name: 'Page not found', level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to dashboard' })).toBeVisible()
})
