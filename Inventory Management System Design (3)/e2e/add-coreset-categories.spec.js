// Regression: Add Coreset groups the set's parts by category in the canonical
// display order, and the checkboxes still map to the right parts.
import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
}

test('Add Coreset lists parts by category and keeps checkbox selection aligned', async ({ page, request }) => {
  await signIn(page)
  const token = await page.evaluate(() => localStorage.getItem('token'))

  const upload = await request.post('/api/sets?name=Grouped.pdf&brand=Grouped%20Kit', {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
    data: Buffer.from('%PDF-1.4\n% e2e fixture\n'),
  })
  expect(upload.ok()).toBeTruthy()
  const { set } = await upload.json()

  const parts = [
    { name: 'Zebra clip', category: 'Accessory', quantity: 1, sortOrder: 0, included: true },
    { name: 'Beta motor', category: 'Motor', quantity: 1, sortOrder: 1, included: true },
    { name: 'Large Hub', category: 'Controller Hub', quantity: 1, sortOrder: 2, included: true },
    { name: 'Color Sensor', category: 'Sensor', quantity: 1, sortOrder: 3, included: true },
    { name: 'Kit chassis', category: 'Robotics Kit', quantity: 1, sortOrder: 4, included: true },
    { name: 'Alpha motor', category: 'Motor', quantity: 1, sortOrder: 5, included: true },
  ]
  const saved = await request.put(`/api/sets/${set.id}/parts`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { parts },
  })
  expect(saved.ok()).toBeTruthy()

  await page.goto(`/inventory/${set.id}`)
  await page.getByRole('button', { name: 'Add Coreset' }).click()
  await expect(page.getByRole('heading', { name: 'Add Coreset' })).toBeVisible()

  const headings = page.getByTestId('add-coreset-category-heading')
  await expect(headings.locator('span:first-child')).toHaveText([
    'Motor', 'Sensor', 'Robotics Kit', 'Controller Hub', 'Accessory',
  ])

  const motorGroup = page.locator('[data-testid="add-coreset-component-group"][data-category="Motor"]')
  await expect(motorGroup.getByTestId('add-coreset-part').locator('span:first-of-type')).toHaveText(['Alpha motor', 'Beta motor'])

  // Set a grouped part's quantity to 0 to prove selection still targets it.
  await motorGroup.getByTestId('add-coreset-part').filter({ hasText: 'Beta motor' }).getByLabel('Quantity for Beta motor').fill('0')
  await page.getByPlaceholder('e.g. STEM Room cabinet 2').fill('Room 1')
  await page.getByRole('button', { name: 'Add Coreset' }).last().click()

  const detail = await request.get(`/api/sets/${set.id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  expect(detail.ok()).toBeTruthy()
  const body = await detail.json()
  expect(body.coresets).toHaveLength(1)
  const names = body.coresets[0].components.map((c) => c.name)
  expect(names).toContain('Alpha motor')
  expect(names).not.toContain('Beta motor')
  expect(names).toHaveLength(parts.length - 1)
})
