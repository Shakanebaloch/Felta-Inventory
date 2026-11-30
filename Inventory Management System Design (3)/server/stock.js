// server/stock.js
// Stock bookkeeping rules shared by the inventory, loan, incident, repair and replacement routes.
//
// An inventory item always satisfies   total = serviceable + repair + replace.
//   • Loans take units out of "serviceable" AND "total" (the units are off-site) and give them back on return.
//   • Incidents / repairs / replacements move units between "serviceable" and the repair / replace buckets.
//     Which record is currently responsible for which units is stored in stock_holds. Every change is
//     "release what this record held, then hold what it should hold now", so quantities cannot drift.
import { HttpError } from './errors.js';

const BUCKET_COLUMN = { repair: 'repair_quantity', replace: 'replace_quantity' };

/** Stock status derived from the number of serviceable units. */
export function stockStatus(serviceable) {
  return serviceable === 0 ? 'Out of Stock' : serviceable <= 5 ? 'Low Stock' : 'In Stock';
}

/**
 * Work out what a property number refers to: a general inventory item, a core set, or a
 * core-set component. Returns null if it is none of them.
 */
export function resolveAsset(db, propertyNumber) {
  const id = String(propertyNumber || '').trim();
  if (!id) return null;

  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  if (item) {
    return { type: 'inventory_item', id: item.id, name: item.description, category: item.category, location: item.location, row: item };
  }

  const set = db.prepare('SELECT * FROM core_sets WHERE id = ?').get(id);
  if (set) {
    return { type: 'core_set', id: set.id, name: set.description, category: set.category, location: set.location, row: set };
  }

  const comp = db.prepare('SELECT * FROM core_set_components WHERE id = ?').get(id);
  if (comp) {
    const parent = db.prepare('SELECT location FROM core_sets WHERE id = ?').get(comp.core_set_id);
    return {
      type: 'component',
      id: comp.id,
      name: comp.name,
      category: comp.category,
      location: parent ? parent.location : '',
      setId: comp.core_set_id,
      row: comp,
    };
  }

  return null;
}

export function requireAsset(db, propertyNumber) {
  const asset = resolveAsset(db, propertyNumber);
  if (!asset) {
    throw new HttpError(
      400,
      `Unknown property number "${String(propertyNumber || '').trim()}". Add it to the inventory first.`
    );
  }
  return asset;
}

/** Core sets and components exist one at a time; only general items have a quantity. */
export function requireQuantityFor(asset, quantity) {
  if (asset.type !== 'inventory_item' && Number(quantity) !== 1) {
    throw new HttpError(400, 'Core sets and components are handled one at a time (quantity must be 1).');
  }
}

/** Active (not yet returned) loans that involve this property number. */
export function activeLoansFor(db, propertyNumber) {
  return db
    .prepare(`SELECT id, borrower_name FROM loans WHERE property_number = ? AND status != 'Returned'`)
    .all(propertyNumber);
}

/** Apply a quantity change to an inventory item and keep its stock status in step. */
function writeItemQuantities(db, item, next, now) {
  const serviceable = next.serviceable ?? item.serviceable_quantity;
  const repair = next.repair ?? item.repair_quantity;
  const replace = next.replace ?? item.replace_quantity;
  const total = next.total ?? item.total_quantity;
  db.prepare(`
    UPDATE inventory_items
    SET total_quantity = ?, serviceable_quantity = ?, repair_quantity = ?, replace_quantity = ?,
        status = ?, updated_at = ?
    WHERE id = ?
  `).run(total, serviceable, repair, replace, stockStatus(serviceable), now, item.id);
}

/** Take units out of circulation for a loan (caller has already checked availability). */
export function lendUnits(db, itemId, quantity, now) {
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(itemId);
  writeItemQuantities(
    db,
    item,
    { serviceable: item.serviceable_quantity - quantity, total: item.total_quantity - quantity },
    now
  );
}

/** Put loaned units back into circulation. */
export function receiveUnits(db, itemId, quantity, now) {
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(itemId);
  if (!item) return;
  writeItemQuantities(
    db,
    item,
    { serviceable: item.serviceable_quantity + quantity, total: item.total_quantity + quantity },
    now
  );
}

/**
 * Make `recordId` hold exactly `desired` ({ itemId, bucket, quantity }) — or nothing if desired is null.
 * First releases whatever the record held before, then holds the new amount. Throws a 400 (and the
 * caller's transaction rolls back) if there are not enough serviceable units to move.
 */
export function syncStockHold(db, recordId, desired, now) {
  const current = db.prepare('SELECT * FROM stock_holds WHERE record_id = ?').get(recordId);

  if (current) {
    const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(current.item_id);
    if (item) {
      const column = BUCKET_COLUMN[current.bucket];
      // Never release more than the bucket holds (it may have been adjusted by hand since).
      const releasable = Math.min(current.quantity, item[column]);
      writeItemQuantities(
        db,
        item,
        {
          serviceable: item.serviceable_quantity + releasable,
          [current.bucket]: item[column] - releasable,
        },
        now
      );
    }
    db.prepare('DELETE FROM stock_holds WHERE record_id = ?').run(recordId);
  }

  if (!desired || !(desired.quantity > 0)) return;

  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(desired.itemId);
  if (!item) return;

  if (item.serviceable_quantity < desired.quantity) {
    throw new HttpError(
      400,
      `Only ${item.serviceable_quantity} serviceable unit(s) of ${item.id} (${item.description}) are available, ` +
        `so ${desired.quantity} cannot be moved out of service.`
    );
  }

  const column = BUCKET_COLUMN[desired.bucket];
  writeItemQuantities(
    db,
    item,
    {
      serviceable: item.serviceable_quantity - desired.quantity,
      [desired.bucket]: item[column] + desired.quantity,
    },
    now
  );
  db.prepare('INSERT INTO stock_holds (record_id, item_id, bucket, quantity) VALUES (?, ?, ?, ?)').run(
    recordId,
    desired.itemId,
    desired.bucket,
    desired.quantity
  );
}

// ─── Which units each kind of record should be holding ──────────────────────────

const OPEN_INCIDENT_BUCKET = { Repairable: 'repair', 'Under Repair': 'repair', 'For Replacement': 'replace' };

/** Incidents hold their units while open. */
export function incidentHold(asset, incident) {
  const bucket = OPEN_INCIDENT_BUCKET[incident.status];
  if (!asset || asset.type !== 'inventory_item' || !bucket) return null;
  return { itemId: asset.id, bucket, quantity: Number(incident.quantity) };
}

/**
 * A repair holds units only when it is NOT tied to an incident (a linked repair's units are
 * already held by its incident, so counting them again would double-count).
 */
export function repairHold(asset, repair) {
  if (!asset || asset.type !== 'inventory_item' || repair.incident_id || repair.status === 'Completed') return null;
  return { itemId: asset.id, bucket: 'repair', quantity: Number(repair.quantity) };
}

/** Same rule for replacements (their bucket is "replace"). */
export function replacementHold(asset, replacement) {
  if (!asset || asset.type !== 'inventory_item' || replacement.incident_id || replacement.status === 'Completed') return null;
  return { itemId: asset.id, bucket: 'replace', quantity: Number(replacement.quantity) };
}
