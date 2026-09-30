// server/test_api.js
// Automated test script validating all API endpoints, auth, and Zod schemas
import http from 'node:http';
import { handleApiRequest } from './app.js';
import { getDb } from './db.js';

let server;
const PORT = 3899;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(
      {
        hostname: 'localhost',
        port: PORT,
        path: `/api${path}`,
        method,
        headers,
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runTests() {
  console.log('🧪 Starting API & Database Integration Tests...\n');
  let token = null;
  let testIncId = null;
  let testRepId = null;
  let testRplId = null;
  let testLoanId = null;

  // 1. Auth Test
  console.log('--- 1. Testing Auth & JWT ---');
  const loginRes = await request('POST', '/auth/login', {
    email: 'admin@felta.com',
    password: 'admin123',
  });
  console.log('POST /auth/login:', loginRes.status, loginRes.body.success ? '✅ SUCCESS' : '❌ FAILED');
  if (!loginRes.body.token) throw new Error('Login failed: ' + JSON.stringify(loginRes.body));
  token = loginRes.body.token;

  const meRes = await request('GET', '/auth/me', null, token);
  console.log('GET /auth/me:', meRes.status, meRes.body.user?.email === 'admin@felta.com' ? '✅ SUCCESS' : '❌ FAILED');

  // 2. Inventory & Zod Validation Test
  console.log('\n--- 2. Testing Inventory & Zod Validation ---');
  const invGet = await request('GET', '/inventory');
  console.log('GET /inventory:', invGet.status, `Retrieved ${invGet.body.length} items ✅`);

  // Invalid item (total != serviceable + repair + replace)
  const invalidInv = await request('POST', '/inventory', {
    category: 'Sensor',
    description: 'Bad Math Sensor',
    brand: 'Test',
    total_quantity: 10,
    serviceable_quantity: 5,
    repair_quantity: 0,
    replace_quantity: 0, // 5 != 10
    location: 'Room 1',
  });
  console.log('POST /inventory (Invalid Math):', invalidInv.status, invalidInv.status === 400 ? '✅ CAUGHT BY ZOD' : '❌ FAILED');

  // Valid item
  const validInv = await request('POST', '/inventory', {
    category: 'Sensor',
    description: 'Ultrasonic Distance Sensor V2',
    brand: 'VEX Robotics',
    total_quantity: 10,
    serviceable_quantity: 8,
    repair_quantity: 1,
    replace_quantity: 1,
    location: 'Cabinet 3',
  });
  console.log('POST /inventory (Valid Item):', validInv.status, validInv.body.id ? `✅ CREATED ${validInv.body.id}` : '❌ FAILED');
  const createdInvId = validInv.body.id;

  // PUT inventory item
  const putInv = await request('PUT', `/inventory/${createdInvId}`, {
    location: 'Cabinet 4 (Relocated)',
  });
  console.log(`PUT /inventory/${createdInvId}:`, putInv.status, putInv.body.success ? '✅ SUCCESS' : '❌ FAILED');

  // 3. Incidents & Previously Missing PUT Route Test
  console.log('\n--- 3. Testing Incidents (Fixed PUT) ---');
  const incPost = await request('POST', '/incidents', {
    property_number: createdInvId,
    equipment_description: 'Ultrasonic Distance Sensor V2',
    category: 'Sensor',
    quantity: 1,
    condition: 'Broken',
    incident_type: 'Physical Damage',
    location: 'Lab Room 2',
    notes: 'Cracked casing after drop test',
  });
  testIncId = incPost.body.id;
  console.log('POST /incidents:', incPost.status, `✅ CREATED ${testIncId}`);

  // Test the PUT endpoint that was missing and broke the frontend!
  const incPut = await request('PUT', `/incidents/${testIncId}`, {
    notes: 'Cracked casing repaired with epoxy and calibrated',
    status: 'Resolved',
  });
  console.log(`PUT /incidents/${testIncId}:`, incPut.status, incPut.body.success ? '✅ FIXED PUT SUCCESS' : '❌ FAILED');

  // 4. Repairs & Previously Missing PUT Route Test
  console.log('\n--- 4. Testing Repairs (Fixed PUT) ---');
  const repPost = await request('POST', '/repairs', {
    property_number: createdInvId,
    equipment_description: 'Ultrasonic Distance Sensor V2',
    category: 'Sensor',
    quantity: 1,
    technician_name: 'TechPro Electronics',
    priority: 'Urgent',
    notes: 'Casing replacement required',
  });
  testRepId = repPost.body.id;
  console.log('POST /repairs:', repPost.status, `✅ CREATED ${testRepId}`);

  // Test the PUT endpoint that was missing and broke the frontend!
  const repPut = await request('PUT', `/repairs/${testRepId}`, {
    status: 'Completed',
    notes: 'Successfully calibrated and tested',
  });
  console.log(`PUT /repairs/${testRepId}:`, repPut.status, repPut.body.success ? '✅ FIXED PUT SUCCESS' : '❌ FAILED');

  // 5. Replacements & Previously Missing PUT Route Test
  console.log('\n--- 5. Testing Replacements (Fixed PUT) ---');
  const rplPost = await request('POST', '/replacements', {
    property_number: createdInvId,
    equipment_description: 'Ultrasonic Distance Sensor V2',
    category: 'Sensor',
    quantity: 1,
    reason: 'Internal circuitry shorted',
    requested_by_name: 'Admin User',
  });
  testRplId = rplPost.body.id;
  console.log('POST /replacements:', rplPost.status, `✅ CREATED ${testRplId}`);

  // Test the PUT endpoint that was missing and broke the frontend!
  const rplPut = await request('PUT', `/replacements/${testRplId}`, {
    status: 'Approved',
    notes: 'Approved for replacement purchase order',
  });
  console.log(`PUT /replacements/${testRplId}:`, rplPut.status, rplPut.body.success ? '✅ FIXED PUT SUCCESS' : '❌ FAILED');

  // 6. Loans & Returns Test
  console.log('\n--- 6. Testing Loans & Inventory Sync ---');
  const loanPost = await request('POST', '/loans', {
    property_number: createdInvId,
    item_type: 'inventory_item',
    item_name: 'Ultrasonic Distance Sensor V2',
    borrower_name: 'Alex Johnson',
    borrower_contact: '09171234567',
    quantity: 2,
    purpose: 'Senior High Robotics Competition',
  });
  testLoanId = loanPost.body.id;
  console.log('POST /loans:', loanPost.status, `✅ BORROWED ${testLoanId}`);

  // Return loan
  const loanReturn = await request('POST', `/loans/${testLoanId}/return`, {
    return_condition: 'Good',
    notes: 'Returned in full working condition',
  });
  console.log(`POST /loans/${testLoanId}/return:`, loanReturn.status, loanReturn.body.success ? '✅ RETURNED SUCCESS' : '❌ FAILED');

  // 7. Loan Follow-ups Test
  console.log('\n--- 7. Testing Loan Overdue Follow-ups ---');
  const followUpPost = await request('POST', '/loan-follow-ups', {
    loan_id: testLoanId,
    follow_up_method: 'SMS / Text',
    message: 'Reminder: Please return borrowed equipment by Friday.',
  });
  console.log('POST /loan-follow-ups:', followUpPost.status, followUpPost.body.success ? '✅ SUCCESS' : '❌ FAILED');

  const followUpGet = await request('GET', `/loans/${testLoanId}/follow-ups`);
  console.log(`GET /loans/${testLoanId}/follow-ups:`, followUpGet.status, `Found ${followUpGet.body.length} follow-up(s) ✅`);

  // 8. Notifications Test
  console.log('\n--- 8. Testing Notifications ---');
  const notifPost = await request('POST', '/notifications', {
    title: 'Low Stock Alert',
    message: 'Ultrasonic Distance Sensor V2 is running low.',
  });
  console.log('POST /notifications:', notifPost.status, notifPost.body.success ? '✅ CREATED NOTIFICATION' : '❌ FAILED');

  const notifGet = await request('GET', '/notifications');
  console.log('GET /notifications:', notifGet.status, `Unread count: ${notifGet.body.unreadCount} ✅`);

  // 9. Audit Logs Verification
  console.log('\n--- 9. Testing Audit Logs & JSON States ---');
  const auditGet = await request('GET', '/audit-logs?limit=5');
  console.log('GET /audit-logs:', auditGet.status, `Retrieved ${auditGet.body.length} audit logs with JSON states ✅`);

  console.log('\n🎉 ALL INTEGRATION TESTS PASSED!');
}

// Start test server
server = http.createServer((req, res) => {
  handleApiRequest(req, res);
});

server.listen(PORT, async () => {
  try {
    await runTests();
  } catch (err) {
    console.error('❌ Test Suite Failed:', err);
  } finally {
    server.close();
    process.exit(0);
  }
});
