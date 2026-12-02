import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, closeServer, api, loginToken } from './helpers.mjs';

let server, port, token;
before(async () => { ({ server, port } = await startServer()); token = await loginToken(port); });
after(() => closeServer(server));

async function makeItem(qty = 10, serviceable = 10) {
  const r = await api(port, 'POST', '/inventory', {
    category: 'Motor', description: 'Motor', brand: 'Acme', location: 'Lab',
    total_quantity: qty, serviceable_quantity: serviceable, repair_quantity: qty - serviceable, replace_quantity: 0,
  }, token);
  assert.equal(r.status, 201);
  return r.body.id;
}

test('borrow reduces serviceable stock; return restores it; double return is rejected', async () => {
  const id = await makeItem();
  const loan = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'Juan', borrower_contact: '09171234567', quantity: 4, purpose: 'Class' }, token);
  assert.equal(loan.status, 201);
  const loanId = loan.body.id;

  const after1 = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(after1.body.serviceable_quantity, 6);

  const ret = await api(port, 'POST', `/loans/${loanId}/return`, { return_condition: 'Good' }, token);
  assert.equal(ret.status, 200);
  const after2 = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(after2.body.serviceable_quantity, 10);

  const again = await api(port, 'POST', `/loans/${loanId}/return`, {}, token);
  assert.equal(again.status, 409);
  const after3 = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(after3.body.serviceable_quantity, 10);
});

test('borrowing more than available stock is refused', async () => {
  const id = await makeItem(3, 3);
  const r = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'Ana', borrower_contact: '09171234567', quantity: 5, purpose: 'x' }, token);
  assert.equal(r.status, 400);
  const afterGet = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(afterGet.body.serviceable_quantity, 3);
});

test('an item with an active loan cannot be deleted', async () => {
  const id = await makeItem(5, 5);
  const loan = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'P', borrower_contact: '09171234567', quantity: 1, purpose: 'x' }, token);
  assert.equal(loan.status, 201);
  const del = await api(port, 'DELETE', `/inventory/${id}`, undefined, token);
  assert.equal(del.status, 409);
});

test('loan follow-ups can be logged and listed', async () => {
  const id = await makeItem(5, 5);
  const loan = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'P', borrower_contact: '09171234567', quantity: 1, purpose: 'x' }, token);
  const f = await api(port, 'POST', '/loan-follow-ups', { loan_id: loan.body.id, follow_up_method: 'Email', message: 'Please return' }, token);
  assert.equal(f.status, 201);
  const list = await api(port, 'GET', `/loans/${loan.body.id}/follow-ups`, undefined, token);
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);
});

test('borrow date rejects a future date and a due date before it; an explicit past date is kept', async () => {
  const id = await makeItem(10, 10);
  const payload = { property_number: id, borrower_name: 'Ana', borrower_contact: '09171234567', quantity: 1, purpose: 'Class' };

  const future = await api(port, 'POST', '/loans', { ...payload, date: '2999-01-01' }, token);
  assert.equal(future.status, 400);
  assert.match(future.body.error, /future/i);

  const dueBefore = await api(port, 'POST', '/loans', { ...payload, date: '2020-01-10', due: '2020-01-09' }, token);
  assert.equal(dueBefore.status, 400);
  assert.match(dueBefore.body.error, /before/i);

  const ok = await api(port, 'POST', '/loans', { ...payload, date: '2020-01-10', due: '2020-02-10' }, token);
  assert.equal(ok.status, 201);

  const list = await api(port, 'GET', '/loans', undefined, token);
  const row = list.body.find((l) => l.id === ok.body.id);
  assert.ok(row, 'the new loan should be listed');
  assert.equal(row.date, '2020-01-10');

  const audit = await api(port, 'GET', `/audit-logs?module=Loans&search=${encodeURIComponent(ok.body.id)}`, undefined, token);
  const entry = audit.body.find((e) => e.action === 'Logged borrow');
  assert.ok(entry, 'expected a "Logged borrow" audit entry');
  assert.ok(String(entry.after).includes('2020-01-10'), 'the audit after state should carry the borrow date');

  const editFuture = await api(port, 'PUT', `/loans/${ok.body.id}`, { date: '2999-01-01' }, token);
  assert.equal(editFuture.status, 400);
  assert.match(editFuture.body.error, /future/i);

  const editDue = await api(port, 'PUT', `/loans/${ok.body.id}`, { due: '2020-01-01' }, token);
  assert.equal(editDue.status, 400);
  assert.match(editDue.body.error, /before/i);
});
