import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  inferCategory, rowsFromOcrText, rowsFromTextItems, splitQuantityRuns, textLines,
} from '../src/lib/pdfParse.js';

test('reads the original "10x Name" parts-list format', () => {
  assert.deepEqual(splitQuantityRuns('10x Cross axle 2m 1xLarge Hub'), [
    { quantity: 10, name: 'Cross axle 2m' },
    { quantity: 1, name: 'Large Hub' },
  ]);
});

test('accepts multiplication sign, Qty, pcs and column-style quantities', () => {
  assert.deepEqual(splitQuantityRuns('10 × Cross axle'), [{ quantity: 10, name: 'Cross axle' }]);
  assert.deepEqual(splitQuantityRuns('Qty: 12 Large hub'), [{ quantity: 12, name: 'Large hub' }]);
  assert.deepEqual(splitQuantityRuns('6 pcs Technic beam'), [{ quantity: 6, name: 'Technic beam' }]);
  assert.deepEqual(splitQuantityRuns('8  Technic pin'), [{ quantity: 8, name: 'Technic pin' }]);
});

test('does not mistake sizes for quantities', () => {
  assert.deepEqual(splitQuantityRuns('ø24x7mm and 2x2 brick'), []);
  assert.deepEqual(splitQuantityRuns('Cross axle 2m'), []);
});

test('groups pdf.js text items into visual lines before parsing', () => {
  const items = [
    { str: '10', transform: [1, 0, 0, 1, 0, 10] },
    { str: 'Cross axle 2m', transform: [1, 0, 0, 1, 80, 10.5] },
    { str: 'Qty', transform: [1, 0, 0, 1, 0, 20] },
    { str: '12', transform: [1, 0, 0, 1, 60, 20] },
    { str: 'Large hub', transform: [1, 0, 0, 1, 90, 20] },
  ];
  assert.deepEqual(textLines(items), ['Qty 12 Large hub', '10 Cross axle 2m']);
  assert.deepEqual(rowsFromTextItems(items), [
    { quantity: 12, name: 'Large hub' },
    { quantity: 10, name: 'Cross axle 2m' },
  ]);
});

test('parses OCR text line by line', () => {
  assert.deepEqual(rowsFromOcrText('4 Motor\n16x Blue peg\nQty 9 Sensor'), [
    { quantity: 4, name: 'Motor' },
    { quantity: 16, name: 'Blue peg' },
    { quantity: 9, name: 'Sensor' },
  ]);
});

test('categorises known robotics parts', () => {
  assert.equal(inferCategory('Smart Hub'), 'Controller Hub');
  assert.equal(inferCategory('Medium Motor'), 'Motor');
  assert.equal(inferCategory('Colour Sensor'), 'Sensor');
  assert.equal(inferCategory('Cross axle 2m'), 'Accessory');
});
