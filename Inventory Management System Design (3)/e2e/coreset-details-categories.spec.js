// Regression: Coreset Full Details groups components by category in the app's canonical
// order and sorts the names inside each group.
import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
}

test('full details groups components by category and sorts names within each group', async ({ page, request }) => {
  await signIn(page)
  const token = await page.evaluate(() => localStorage.getItem('token'))

  const upload = await request.post('/api/sets?name=Categories.pdf&brand=Category%20Kit', {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
    data: Buffer.from('%PDF-1.4\n% e2e fixture\n'),
  })
  expect(upload.ok()).toBeTruthy()
  const { set } = await upload.json()

  const component = (name, category, id) => ({
    name, category, serialNumber: id, condition: 'Serviceable', status: 'Available',
  })
  const created = await request.post(`/api/sets/${set.id}/coresets`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      description: 'Category Kit',
      location: 'Room 1',
      components: [
        component('Zebra clip', 'Accessory', 'A1'),
        component('Beta motor ×3', 'Motor', 'M2'),
        component('Sensor A', 'Sensor', 'S1'),
        component('Alpha motor', 'Motor', 'M1'),
        component('Kit chassis', 'Robotics Kit', 'R1'),
        ...Array.from({ length: 60 }, (_, i) => component(`Filler ${String(i + 1).padStart(3, '0')}`, 'Accessory', `F${i + 1}`)),
      ],
    },
  })
  expect(created.ok()).toBeTruthy()

  await page.goto(`/inventory/${set.id}`)
  const row = page.getByRole('row').filter({ has: page.getByText('Category Kit', { exact: true }) })
  await row.getByTitle('View Full Details').click()

  await expect(page.getByRole('heading', { name: 'Coreset Full Details' })).toBeVisible()

  // The modal body is the single scroll container for the whole details view.
  const contentBox = await page.getByTestId('coreset-details-content').boundingBox()
  expect(contentBox.width).toBeGreaterThan(900)
  const scrollArea = page.getByTestId('coreset-details-content').locator('..')
  await expect(scrollArea).toHaveCSS('overflow-y', 'auto')
  await expect.poll(() => scrollArea.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await scrollArea.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(page.getByText('Filler 060')).toBeVisible()

  const headings = page.getByTestId('component-category-heading')
  await expect(headings.locator('span:first-child')).toHaveText(['Motor', 'Sensor', 'Robotics Kit', 'Accessory'])
  await expect(page.locator('[data-testid="component-group"][data-category="Motor"] [data-testid="component-category-heading"] span:last-child')).toHaveText('2')

  const motorGroup = page.locator('[data-testid="component-group"][data-category="Motor"]')
  await expect(motorGroup.locator('thead th')).toHaveText(['ID', 'Name', 'Quantity', 'Status'])

  const motorNames = motorGroup.locator('tbody tr td:nth-child(2)')
  await expect(motorNames).toHaveText(['Alpha motor', 'Beta motor'])

  const motorQuantities = motorGroup.locator('tbody tr td:nth-child(3)')
  await expect(motorQuantities).toHaveText(['1', '3'])

  // Every category table keeps the same column widths, so rows align across groups.
  const widthsOf = (group) => group.locator('thead th').evaluateAll((cells) =>
    cells.map((cell) => Math.round(cell.getBoundingClientRect().width))
  )
  expect(await widthsOf(motorGroup)).toEqual(
    await widthsOf(page.locator('[data-testid="component-group"][data-category="Accessory"]'))
  )

  // Headings, headers and cells share one padding scale.
  const paddingOf = (locator) => locator.first().evaluate((el) => {
    const style = getComputedStyle(el)
    return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft]
  })
  const headingPadding = await paddingOf(motorGroup.getByTestId('component-category-heading'))
  expect(await paddingOf(motorGroup.locator('thead th'))).toEqual(headingPadding)
  expect(await paddingOf(motorGroup.locator('tbody td'))).toEqual(headingPadding)

  // Component rows and category groups are evenly spaced.
  const rowHeights = await motorGroup.locator('tbody tr').evaluateAll((rows) =>
    rows.map((row) => Math.round(row.getBoundingClientRect().height))
  )
  expect(new Set(rowHeights).size).toBe(1)

  const groupBoxes = await page.getByTestId('component-group').evaluateAll((groups) =>
    groups.map((group) => {
      const box = group.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom }
    })
  )
  const groupGaps = groupBoxes.slice(1).map((box, i) => Math.round(box.top - groupBoxes[i].bottom))
  expect(new Set(groupGaps).size).toBe(1)
})
