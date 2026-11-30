// Regression: the Edit button on an uploaded set card edits the PDF-derived parts list,
// and the changes persist through the /sets/:id/parts API.
import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
}

async function createSetWithParts(page, fileName) {
  const token = await page.evaluate(() => localStorage.getItem('token'))
  const created = await page.request.post(`/api/sets?name=${encodeURIComponent(fileName)}&brand=Edit%20Kit`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
    data: Buffer.from('%PDF-1.4\n% e2e parts-edit fixture\n'),
  })
  expect(created.ok()).toBeTruthy()
  const id = (await created.json()).set.id

  const saved = await page.request.put(`/api/sets/${id}/parts`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      parts: [
        { name: 'Cross axle 2m', category: 'Accessory', quantity: 4, sortOrder: 0, included: true, serialNumber: '' },
        { name: 'Large Hub', category: 'Controller Hub', quantity: 1, sortOrder: 1, included: true, serialNumber: 'HUB-1' },
      ],
    },
  })
  expect(saved.ok()).toBeTruthy()
  return { id, token }
}

test('the set card Edit button edits and saves the parts list', async ({ page }) => {
  await signIn(page)
  const { id, token } = await createSetWithParts(page, 'EditParts.pdf')

  await page.goto('/inventory')
  const card = page.locator('div.group').filter({ has: page.getByRole('heading', { name: 'EditParts' }) })
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: 'Edit parts for EditParts' }).click()

  const modal = page.locator('div.fixed')
  await expect(modal.getByRole('heading', { name: 'Edit set parts' })).toBeVisible()
  await expect(modal.getByLabel('Part 1 name')).toHaveValue('Cross axle 2m')
  await expect(modal.getByLabel('Part 2 name')).toHaveValue('Large Hub')
  await expect(modal.getByLabel('Part 2 serial number')).toHaveValue('HUB-1')

  await modal.getByLabel('Part 1 name').fill('Cross axle 4m')
  await modal.getByLabel('Part 1 quantity').fill('9')
  await modal.getByLabel('Include Large Hub').uncheck()
  await modal.getByRole('button', { name: 'Save parts' }).click()
  await expect(modal).toHaveCount(0)

  const detail = await page.request.get(`/api/sets/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const body = await detail.json()
  expect(body.parts).toHaveLength(2)
  expect(body.parts[0].name).toBe('Cross axle 4m')
  expect(body.parts[0].quantity).toBe(9)
  expect(body.parts[1].included).toBe(false)
  expect(body.parts[1].serialNumber).toBe('HUB-1')

  // The card's part count comes from included rows only.
  await page.goto('/inventory')
  await expect(card).toContainText('1 parts')
})
