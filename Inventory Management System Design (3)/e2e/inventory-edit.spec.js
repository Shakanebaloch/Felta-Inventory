// Browser-level E2E: the user can sign in, add an inventory item, and — the core
// regression from P1 — editing that item actually persists when they click Save.
import { test, expect } from '@playwright/test'

test('sign in, add an item, edit it, and the edit persists', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)

  // Add an item
  await page.goto('/inventory')
  await page.getByRole('button', { name: /Add Item/i }).click()
  let modal = page.locator('div.fixed').first()
  await modal.locator('input[placeholder="PROP-XXXX"]').fill('PROP-1001')
  await modal.locator('select').first().selectOption('Motor')
  await modal.locator('input[placeholder="Item description"]').fill('Motor A')
  await modal.locator('input[placeholder="e.g. VEX Robotics"]').fill('Acme')
  await modal.locator('input[placeholder="e.g. Room 101"]').fill('Lab')
  const nums = modal.locator('input[type="number"]')
  await nums.nth(0).fill('10')
  await nums.nth(1).fill('10')
  await modal.getByRole('button', { name: 'Save Item' }).click()
  await expect(page.getByText('Motor A').first()).toBeVisible()
  await expect(page.getByText('Lab').first()).toBeVisible()

  // Edit that item (the P1 path) and save
  await page.locator('button[title="Edit Item"]').first().click()
  modal = page.locator('div.fixed').first()
  await modal.locator('input[placeholder="Item description"]').fill('Motor A v2')
  await modal.locator('input[placeholder="e.g. Room 101"]').fill('Lab B')
  const nums2 = modal.locator('input[type="number"]')
  await nums2.nth(0).fill('8')
  await nums2.nth(1).fill('8')
  await modal.getByRole('button', { name: 'Save Item' }).click()

  await expect(page.getByText('Motor A v2').first()).toBeVisible()
  await expect(page.getByText('Lab B').first()).toBeVisible()

  // A fresh load confirms the edit really reached the backend
  await page.goto('/inventory')
  await expect(page.getByText('Motor A v2').first()).toBeVisible()
  await expect(page.getByText('Lab B').first()).toBeVisible()
})
