// Regression: the uploaded set PDF is shown inline, and the set detail page no longer
// shows the extracted parts list card.
import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
}

async function createSet(page, fileName) {
  const token = await page.evaluate(() => localStorage.getItem('token'))
  const response = await page.request.post(`/api/sets?name=${encodeURIComponent(fileName)}&brand=Viewer%20Kit`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/pdf',
    },
    // The upload route only checks the %PDF signature; a tiny document keeps the test fast.
    data: Buffer.from('%PDF-1.4\n% e2e viewer fixture\n'),
  })
  expect(response.ok()).toBeTruthy()
  const body = await response.json()
  return body.set.id
}

test('set detail hides the parts list and View PDF opens the uploaded document', async ({ page }) => {
  await signIn(page)
  const setId = await createSet(page, 'ViewerDetail.pdf')

  await page.goto(`/inventory/${setId}`)
  await expect(page.getByRole('heading', { name: 'Parts list', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'View PDF' }).click()
  const iframe = page.locator('iframe[title^="PDF:"]')
  await expect(iframe).toBeVisible()
  await expect(iframe).toHaveAttribute('src', /^blob:/)
})

test('the All Sets card View PDF button opens the same inline viewer', async ({ page }) => {
  await signIn(page)
  await createSet(page, 'ViewerCard.pdf')

  await page.goto('/inventory')
  await page.getByRole('button', { name: 'View PDF' }).first().click()

  const iframe = page.locator('iframe[title^="PDF:"]')
  await expect(iframe).toBeVisible()
  await expect(iframe).toHaveAttribute('src', /^blob:/)
})
