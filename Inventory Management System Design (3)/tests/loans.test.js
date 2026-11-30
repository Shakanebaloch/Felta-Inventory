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
  const loan = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'Juan', borrower_contact: '555', quantity: 4, purpose: 'Class' }, token);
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
  const r = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'Ana', borrower_contact: '1', quantity: 5, purpose: 'x' }, token);
  assert.equal(r.status, 400);
  const afterGet = await api(port, 'GET', `/inventory/${id}`, undefined, token);
  assert.equal(afterGet.body.serviceable_quantity, 3);
});

test('an item with an active loan cannot be deleted', async () => {
  const id = await makeItem(5, 5);
  const loan = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'P', borrower_contact: '1', quantity: 1, purpose: 'x' }, token);
  assert.equal(loan.status, 201);
  const del = await api(port, 'DELETE', `/inventory/${id}`, undefined, token);
  assert.equal(del.status, 409);
});

test('loan follow-ups can be logged and listed', async () => {
  const id = await makeItem(5, 5);
  const loan = await api(port, 'POST', '/loans', { property_number: id, borrower_name: 'P', borrower_contact: '1', quantity: 1, purpose: 'x' }, token);
  const f = await api(port, 'POST', '/loan-follow-ups', { loan_id: loan.body.id, follow_up_method: 'Email', message: 'Please return' }, token);
  assert.equal(f.status, 201);
  const list = await api(port, 'GET', `/loans/${loan.body.id}/follow-ups`, undefined, token);
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);
});
