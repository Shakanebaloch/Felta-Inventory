// Manual set creation: a kit with no PDF is added through Add Set Manually, appears on
// the card without a View PDF button, and its name can be corrected in the edit modal.
import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
}

test('a set can be added by hand without a PDF and then renamed', async ({ page }) => {
  await signIn(page)
  await page.goto('/inventory')
  await page.getByRole('button', { name: 'Add Set Manually' }).click()

  let modal = page.locator('div.fixed')
  await expect(modal.getByRole('heading', { name: 'Add set manually' })).toBeVisible()
  await modal.getByLabel('Set name').fill('Manual Motor Truck')
  await modal.getByLabel('Brand / kit name').fill('Felta')
  await modal.getByRole('button', { name: 'Add row' }).click()
  await modal.getByLabel('Part 1 name').fill('Drive motor')
  await modal.getByLabel('Part 1 quantity').fill('2')
  await modal.getByRole('button', { name: 'Create set' }).click()

  // Lands on the new set, which has no PDF of its own.
  await expect(page).toHaveURL(/\/inventory\/SET-\d+$/)
  await expect(page.getByRole('heading', { name: 'Manual Motor Truck' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'View PDF' })).toHaveCount(0)

  // The card list shows the manual set with its part count and no View PDF action.
  await page.goto('/inventory')
  const card = page.locator('div.group').filter({ has: page.getByRole('heading', { name: 'Manual Motor Truck' }) })
  await expect(card).toBeVisible()
  await expect(card).toContainText('1 parts')
  await expect(card).toContainText('No PDF')
  await expect(card.getByRole('button', { name: 'View PDF' })).toHaveCount(0)

  // A duplicate name is refused.
  await page.getByRole('button', { name: 'Add Set Manually' }).click()
  modal = page.locator('div.fixed')
  await modal.getByLabel('Set name').fill('manual motor truck')
  await modal.getByRole('button', { name: 'Create set' }).click()
  await expect(modal.getByText('already exists')).toBeVisible()
  await modal.getByRole('button', { name: 'Cancel' }).click()

  // Renaming from the edit modal updates the card.
  await card.getByRole('button', { name: 'Edit parts for Manual Motor Truck' }).click()
  modal = page.locator('div.fixed')
  await expect(modal.getByRole('heading', { name: 'Edit set parts' })).toBeVisible()
  await modal.getByLabel('Set name').fill('Motor Truck Kit')
  await modal.getByRole('button', { name: 'Save parts' }).click()
  await expect(modal).toHaveCount(0)

  const renamedCard = page.locator('div.group').filter({ has: page.getByRole('heading', { name: 'Motor Truck Kit' }) })
  await expect(renamedCard).toBeVisible()
  await expect(renamedCard).toContainText('1 parts')
  await expect(renamedCard.getByRole('button', { name: 'View PDF' })).toHaveCount(0)
})
