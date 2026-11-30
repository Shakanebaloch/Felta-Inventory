// database/seed.js
// Baseline data for the Felta Inventory Management System.
//
// This is a single-user, standalone system. A fresh database contains exactly
// ONE account and no demo/operational records — the operator adds their own
// inventory, loans, incidents, etc. from the app.
//
// The account credentials can be overridden at initialization time via
// environment variables (useful for a first-run setup or a password reset):
//   FELTA_ADMIN_NAME      (default: "Felta Administrator")
//   FELTA_ADMIN_EMAIL     (default: "admin@felta.com")
//   FELTA_ADMIN_PASSWORD  (default: "admin123")
//   FELTA_ADMIN_CONTACT   (default: "")

import { DEFAULT_PASSWORD } from '../server/auth.js';

export const SEED_USER = {
  id: 'usr-owner',
  full_name: process.env.FELTA_ADMIN_NAME || 'Felta Administrator',
  email: process.env.FELTA_ADMIN_EMAIL || 'admin@felta.com',
  password: process.env.FELTA_ADMIN_PASSWORD || DEFAULT_PASSWORD,
  contact_number: process.env.FELTA_ADMIN_CONTACT || '',
};
