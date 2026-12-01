// Date Borrowed in the Log Borrow modal: defaults to today's local calendar date
// (never the UTC day), defaults Due Date a week out, and refuses to save an empty
// or future date.
import { test, expect } from '@playwright/test'

const pad = (n) => String(n).padStart(2, '0')
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const shift = (days) => fmt(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + days))

async function signIn(page) {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@felta.com')
  await page.getByLabel('Password').fill('admin123')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/$/)
}

// The modal's Field renders the label as a sibling of the input, so it has to be
// paired up positionally rather than through an associated <label>.
const dateField = (modal, label) => modal.locator(`label:text-is("${label}") + input`)

test('the Log Borrow modal defaults Date Borrowed to today and rejects an empty or future date', async ({ page }) => {
  await signIn(page)
  await page.goto('/borrowing')
  await page.getByRole('button', { name: 'Log Borrow' }).click()

  const modal = page.locator('div.fixed')
  await expect(modal.getByRole('heading', { name: 'Log Borrow' })).toBeVisible()

  const borrowed = dateField(modal, 'Date Borrowed')
  const due = dateField(modal, 'Due Date')
  await expect(borrowed).toHaveValue(fmt(new Date()))
  await expect(due).toHaveValue(shift(7))

  // An empty date is refused client-side, so the modal stays open.
  await borrowed.fill('')
  await modal.getByRole('button', { name: 'Save Record' }).click()
  await expect(modal.getByText('Date Borrowed is required.')).toBeVisible()
  await expect(modal.getByRole('heading', { name: 'Log Borrow' })).toBeVisible()

  // A future date is refused as well.
  await borrowed.fill(shift(1))
  await modal.getByRole('button', { name: 'Save Record' }).click()
  await expect(modal.getByText('Date Borrowed cannot be a future date.')).toBeVisible()
  await expect(modal.getByRole('heading', { name: 'Log Borrow' })).toBeVisible()

  // Yesterday is allowed, but not a due date that falls before it.
  await borrowed.fill(shift(-1))
  await due.fill(shift(-2))
  await modal.getByRole('button', { name: 'Save Record' }).click()
  await expect(modal.getByText('Due Date cannot be earlier than Date Borrowed.')).toBeVisible()
  await expect(modal.getByRole('heading', { name: 'Log Borrow' })).toBeVisible()
})
