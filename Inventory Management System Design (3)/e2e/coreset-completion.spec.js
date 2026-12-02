// Regression: the coreset table on a set page shows completion (Completed / Incomplete)
// based on the set's parts list, not just on the components that happen to exist.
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

async function apiPost(request, path, body, extraHeaders = {}) {
  const response = await request.post(path, {
    headers: { Authorization: `Bearer ${token}`, ...extraHeaders },
    data: body,
  })
  expect(response.ok()).toBeTruthy()
  return response.json()
}

async function apiPut(request, path, body) {
  const response = await request.put(path, {
    headers: { Authorization: `Bearer ${token}` },
    data: body,
  })
  expect(response.ok()).toBeTruthy()
  return response.json()
}

const motor = { name: 'Motor', category: 'Motor', serialNumber: 'M', condition: 'Serviceable', status: 'Available' }
const sensor = { name: 'Sensor', category: 'Sensor', serialNumber: 'S', condition: 'Serviceable', status: 'Available' }

test('coresets are Incomplete when a set part was skipped or is not serviceable', async ({ page, request }) => {
  await signIn(page)

  const { set } = await apiPost(request, '/api/sets?name=Completion.pdf&brand=Completion%20Kit', Buffer.from('%PDF-1.4\n% e2e fixture\n'), {
    'Content-Type': 'application/pdf',
  })

  await apiPut(request, `/api/sets/${set.id}/parts`, {
    parts: [
      { name: 'Motor', category: 'Motor', quantity: 1, sortOrder: 0, included: true, serialNumber: '' },
      { name: 'Sensor', category: 'Sensor', quantity: 1, sortOrder: 1, included: true, serialNumber: '' },
    ],
  })

  await apiPost(request, `/api/sets/${set.id}/coresets`, {
    description: 'Complete Kit', location: 'Room 1', components: [motor, sensor],
  })
  await apiPost(request, `/api/sets/${set.id}/coresets`, {
    description: 'Skipped Kit', location: 'Room 1', components: [motor],
  })
  await apiPost(request, `/api/sets/${set.id}/coresets`, {
    description: 'Damaged Kit', location: 'Room 1', components: [motor, { ...sensor, condition: 'Defective' }],
  })

  await page.goto(`/inventory/${set.id}`)

  const rowFor = (label) => page.getByRole('row').filter({ has: page.getByText(label, { exact: true }) })

  await expect(rowFor('Complete Kit')).toContainText('Completed')
  await expect(rowFor('Complete Kit')).toContainText('Available')

  // The part was unchecked during Add Coreset, so no component row exists for it.
  await expect(rowFor('Skipped Kit')).toContainText('Incomplete')

  await expect(rowFor('Damaged Kit')).toContainText('Incomplete')
})
