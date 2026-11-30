// Regression: the Coreset Full Details modal highlights parts from the set that are
// missing from the coreset, and its Done button adds them back.
import { test, expect } from '@playwright/test'

let token

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
  token = await page.evaluate(() => localStorage.getItem('token'))
}

async function apiPost(request, path, body) {
  const response = await request.post(path, {
    headers: { Authorization: `Bearer ${token}` },
    data: body,
  })
  expect(response.ok()).toBeTruthy()
  return response.json()
}

test('missing pieces are highlighted in Full Details and Done adds them', async ({ page, request }) => {
  await signIn(page)

  const upload = await request.post('/api/sets?name=Missing.pdf&brand=Missing%20Kit', {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
    data: Buffer.from('%PDF-1.4\n% e2e fixture\n'),
  })
  expect(upload.ok()).toBeTruthy()
  const { set } = await upload.json()

  const saved = await request.put(`/api/sets/${set.id}/parts`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      parts: [
        { name: 'Motor', category: 'Motor', quantity: 1, sortOrder: 0, included: true },
        { name: 'Sensor', category: 'Sensor', quantity: 1, sortOrder: 1, included: true },
      ],
    },
  })
  expect(saved.ok()).toBeTruthy()

  await apiPost(request, `/api/sets/${set.id}/coresets`, {
    description: 'Short kit',
    location: 'Room 1',
    components: [{ name: 'Motor', category: 'Motor', condition: 'Serviceable', status: 'Available' }],
  })

  await page.goto(`/inventory/${set.id}`)
  const row = page.getByRole('row').filter({ has: page.getByText('Short kit', { exact: true }) })
  await expect(row).toContainText('Incomplete')

  await row.getByTitle('View Full Details').click()
  await expect(page.getByRole('heading', { name: 'Coreset Full Details' })).toBeVisible()

  const warning = page.getByTestId('coreset-missing-parts')
  await expect(warning).toContainText('Sensor')
  await expect(warning.getByRole('button', { name: 'Done' })).toBeVisible()

  // The highlighted warning sits above the grouped component list.
  const warningBox = await warning.boundingBox()
  const listBox = await page.getByTestId('coreset-components').boundingBox()
  expect(warningBox.y + warningBox.height).toBeLessThanOrEqual(listBox.y)

  await warning.getByRole('button', { name: 'Done' }).click()

  await expect(warning).toHaveCount(0)
  await expect(page.getByTestId('coreset-components')).toContainText('Sensor')
  await expect(page.getByTestId('coreset-details-content').getByText('Completed', { exact: true })).toBeVisible()
})
