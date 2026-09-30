// server/schemas.js
// Zod schemas for validating incoming request payloads
import { z } from './zod.js';

// ─── AUTH & USERS ─────────────────────────────────────────────────────────────
export const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z.object({
  full_name: z.string().min(2, 'Full name must have at least 2 characters'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  role: z.enum(['Admin', 'Custodian', 'Faculty', 'Staff']).optional().default('Staff'),
  contact_number: z.string().optional().default(''),
});

export const userUpdateSchema = z.object({
  full_name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  role: z.enum(['Admin', 'Custodian', 'Faculty', 'Staff']).optional(),
  contact_number: z.string().optional(),
  is_active: z.number().int().optional(),
});

// ─── INVENTORY ITEMS ──────────────────────────────────────────────────────────
export const inventoryItemCategoryEnum = [
  'Robotics Kit',
  'Controller Hub',
  'Sensor',
  'Motor',
  'Battery',
  'Controller',
  'Accessory',
];

export const inventoryItemStatusEnum = ['In Stock', 'Low Stock', 'Out of Stock'];

export const inventoryItemSchema = z.object({
  id: z.string().optional(),
  category: z.enum(inventoryItemCategoryEnum, 'Invalid inventory category'),
  description: z.string().min(1, 'Description is required'),
  brand: z.string().min(1, 'Brand is required'),
  serial_number: z.string().optional().default(''),
  kit_reference: z.string().optional().default('-'),
  total_quantity: z.number().int().nonnegative('Total quantity cannot be negative'),
  serviceable_quantity: z.number().int().nonnegative('Serviceable quantity cannot be negative'),
  repair_quantity: z.number().int().nonnegative().optional().default(0),
  replace_quantity: z.number().int().nonnegative().optional().default(0),
  location: z.string().min(1, 'Location is required'),
  status: z.enum(inventoryItemStatusEnum).optional(),
  accountable_person_id: z.string().nullable().optional(),
  accountable_person_name: z.string().optional().default(''),
  acquisition_date: z.string().optional(),
  notes: z.string().optional().default(''),
}).refine(
  (data) => {
    const total = Number(data.total_quantity);
    const s = Number(data.serviceable_quantity);
    const rep = Number(data.repair_quantity || 0);
    const rpl = Number(data.replace_quantity || 0);
    return total === s + rep + rpl;
  },
  'Total quantity must equal serviceable + repair + replace quantities'
);

export const inventoryItemUpdateSchema = z.object({
  category: z.enum(inventoryItemCategoryEnum).optional(),
  description: z.string().min(1).optional(),
  brand: z.string().min(1).optional(),
  serial_number: z.string().optional(),
  kit_reference: z.string().optional(),
  total_quantity: z.number().int().nonnegative().optional(),
  serviceable_quantity: z.number().int().nonnegative().optional(),
  repair_quantity: z.number().int().nonnegative().optional(),
  replace_quantity: z.number().int().nonnegative().optional(),
  location: z.string().optional(),
  status: z.enum(inventoryItemStatusEnum).optional(),
  accountable_person_id: z.string().nullable().optional(),
  accountable_person_name: z.string().optional(),
  acquisition_date: z.string().optional(),
  notes: z.string().optional(),
});

// ─── CORE SETS & COMPONENTS ───────────────────────────────────────────────────
export const componentConditionEnum = ['Serviceable', 'Under Repair', 'Defective'];
export const componentStatusEnum = ['Available', 'In Repair', 'Borrowed'];

export const coreSetComponentSchema = z.object({
  id: z.string().optional(),
  core_set_id: z.string().optional(),
  name: z.string().min(1, 'Component name is required'),
  category: z.string().min(1, 'Component category is required'),
  serial_number: z.string().optional().default(''),
  condition: z.enum(componentConditionEnum).optional().default('Serviceable'),
  status: z.enum(componentStatusEnum).optional().default('Available'),
  accountable_person_id: z.string().nullable().optional(),
  accountable_person_name: z.string().optional().default(''),
  acquisition_date: z.string().optional(),
  notes: z.string().optional().default(''),
});

export const coreSetSchema = z.object({
  id: z.string().optional(),
  category: z.string().optional().default('Robotics Kit'),
  description: z.string().min(1, 'Description is required'),
  brand: z.string().min(1, 'Brand is required'),
  location: z.string().min(1, 'Location is required'),
  status: z.enum(['In Stock', 'Low Stock', 'Out of Stock']).optional().default('In Stock'),
  completion_status: z.enum(['Complete', 'Incomplete']).optional().default('Incomplete'),
  accountable_person_id: z.string().nullable().optional(),
  accountable_person_name: z.string().optional().default(''),
  acquisition_date: z.string().optional(),
  notes: z.string().optional().default(''),
  components: z.array(coreSetComponentSchema).optional().default([]),
});

// ─── LOANS & BORROWING ────────────────────────────────────────────────────────
export const loanItemTypeEnum = ['inventory_item', 'core_set', 'component'];
export const loanStatusEnum = ['Active', 'Overdue', 'Returned'];

export const loanSchema = z.object({
  id: z.string().optional(),
  property_number: z.string().min(1, 'Property number is required'),
  item_type: z.enum(loanItemTypeEnum).optional().default('inventory_item'),
  item_name: z.string().min(1, 'Item name is required'),
  borrower_name: z.string().min(1, 'Borrower name is required'),
  borrower_id: z.string().nullable().optional(),
  borrower_contact: z.string().min(1, 'Borrower contact is required'),
  quantity: z.number().int().positive('Quantity must be at least 1').optional().default(1),
  purpose: z.string().min(1, 'Purpose is required'),
  borrow_date: z.string().optional(),
  due_date: z.string().optional(),
  status: z.enum(loanStatusEnum).optional().default('Active'),
  notes: z.string().optional().default(''),
});

export const loanReturnSchema = z.object({
  return_date: z.string().optional(),
  return_condition: z.string().optional().default('Good'),
  notes: z.string().optional(),
});

export const loanFollowUpSchema = z.object({
  loan_id: z.string().min(1, 'Loan ID is required'),
  follow_up_method: z.enum(['Personal Notice', 'Email', 'SMS / Text', 'Phone Call']),
  message: z.string().min(1, 'Message is required'),
  sent_by: z.string().nullable().optional(),
});

// ─── INCIDENTS ────────────────────────────────────────────────────────────────
export const incidentConditionEnum = ['Broken', 'Defective', 'Under Repair', 'Lost'];
export const incidentTypeEnum = [
  'Physical Damage',
  'Water Damage',
  'Power Failure',
  'Mechanical Failure',
  'Loss / Missing',
  'Other',
];
export const incidentStatusEnum = ['Repairable', 'For Replacement', 'Under Repair', 'Resolved'];

export const incidentSchema = z.object({
  id: z.string().optional(),
  property_number: z.string().min(1, 'Property number is required'),
  equipment_description: z.string().min(1, 'Equipment description is required'),
  category: z.string().min(1, 'Category is required'),
  quantity: z.number().int().positive('Quantity must be at least 1').optional().default(1),
  condition: z.enum(incidentConditionEnum).optional().default('Defective'),
  incident_type: z.enum(incidentTypeEnum),
  location: z.string().optional().default(''),
  status: z.enum(incidentStatusEnum).optional().default('Repairable'),
  reported_by_name: z.string().min(1, 'Reported by name is required'),
  reported_by_id: z.string().nullable().optional(),
  notes: z.string().optional().default(''),
  reported_date: z.string().optional(),
});

export const incidentResolveSchema = z.object({
  resolved_date: z.string().optional(),
  resolution_notes: z.string().optional().default('Resolved'),
});

// ─── REPAIRS ──────────────────────────────────────────────────────────────────
export const repairPriorityEnum = ['Urgent', 'Normal', 'Low'];
export const repairStatusEnum = ['Pending Pickup', 'In Progress', 'Completed'];

export const repairSchema = z.object({
  id: z.string().optional(),
  incident_id: z.string().nullable().optional(),
  property_number: z.string().min(1, 'Property number is required'),
  equipment_description: z.string().min(1, 'Equipment description is required'),
  category: z.string().min(1, 'Category is required'),
  quantity: z.number().int().positive().optional().default(1),
  technician_name: z.string().min(1, 'Technician name is required'),
  priority: z.enum(repairPriorityEnum).optional().default('Normal'),
  status: z.enum(repairStatusEnum).optional().default('Pending Pickup'),
  filed_date: z.string().optional(),
  estimated_return: z.string().optional().default(''),
  completed_date: z.string().nullable().optional(),
  notes: z.string().optional().default(''),
});

// ─── REPLACEMENTS ─────────────────────────────────────────────────────────────
export const replacementStatusEnum = ['Pending Approval', 'Approved', 'Completed'];

export const replacementSchema = z.object({
  id: z.string().optional(),
  incident_id: z.string().nullable().optional(),
  property_number: z.string().min(1, 'Property number is required'),
  equipment_description: z.string().min(1, 'Equipment description is required'),
  category: z.string().min(1, 'Category is required'),
  quantity: z.number().int().positive().optional().default(1),
  reason: z.string().min(1, 'Reason is required'),
  status: z.enum(replacementStatusEnum).optional().default('Pending Approval'),
  requested_by_name: z.string().min(1, 'Requested by is required'),
  approved_by_id: z.string().nullable().optional(),
  filed_date: z.string().optional(),
  notes: z.string().optional().default(''),
});

// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────
export const notificationSchema = z.object({
  user_id: z.string().nullable().optional(),
  title: z.string().min(1, 'Notification title is required'),
  message: z.string().min(1, 'Notification message is required'),
  link: z.string().optional().default(''),
});
