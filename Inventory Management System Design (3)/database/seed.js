// database/seed.js
// Populates felta_inventory.db with exact mock records from the frontend application

export const USERS_SEED = [
  {
    id: "usr-001",
    full_name: "Admin User",
    email: "admin@felta.com",
    password_hash: "$2b$10$epOZG/D2v3m/yUf8cQYf8eM3e9uR7A4U7iUjCjKkJh2K5Yy7eWb0i", // 'admin123'
    role: "Admin",
    contact_number: "09170000000"
  },
  {
    id: "usr-002",
    full_name: "Maria Santos",
    email: "maria.santos@felta.com",
    password_hash: "$2b$10$epOZG/D2v3m/yUf8cQYf8eM3e9uR7A4U7iUjCjKkJh2K5Yy7eWb0i",
    role: "Custodian",
    contact_number: "09175551234"
  },
  {
    id: "usr-003",
    full_name: "Juan dela Cruz",
    email: "juan.delacruz@felta.com",
    password_hash: "$2b$10$epOZG/D2v3m/yUf8cQYf8eM3e9uR7A4U7iUjCjKkJh2K5Yy7eWb0i",
    role: "Staff",
    contact_number: "09189876543"
  },
  {
    id: "usr-004",
    full_name: "Dr. H. Wells",
    email: "h.wells@felta.com",
    password_hash: "$2b$10$epOZG/D2v3m/yUf8cQYf8eM3e9uR7A4U7iUjCjKkJh2K5Yy7eWb0i",
    role: "Faculty",
    contact_number: "09171234567"
  }
];

export const INVENTORY_SEED = [
  {
    id: "PROP-1042",
    category: "Robotics Kit",
    description: "Advanced Student Kit V2",
    brand: "Lego Education",
    serial_number: "SN-9421A",
    kit_reference: "KIT-A1",
    total_quantity: 40,
    serviceable_quantity: 35,
    repair_quantity: 3,
    replace_quantity: 2,
    location: "Room 101",
    status: "In Stock",
    accountable_person_id: "usr-002",
    accountable_person_name: "Maria Santos",
    acquisition_date: "2022-06-15",
    notes: "Annual inspection due June 2025."
  },
  {
    id: "PROP-1043",
    category: "Controller Hub",
    description: "Main Processing Unit",
    brand: "VEX",
    serial_number: "SN-1123X",
    kit_reference: "-",
    total_quantity: 15,
    serviceable_quantity: 2,
    repair_quantity: 10,
    replace_quantity: 3,
    location: "Storage B",
    status: "Low Stock",
    accountable_person_id: "usr-003",
    accountable_person_name: "Juan dela Cruz",
    acquisition_date: "2021-03-10",
    notes: "10 units currently with technician for firmware update."
  },
  {
    id: "PROP-1044",
    category: "Sensor",
    description: "Ultrasonic Distance Sensor",
    brand: "Arduino",
    serial_number: "SN-4432P",
    kit_reference: "-",
    total_quantity: 50,
    serviceable_quantity: 0,
    repair_quantity: 0,
    replace_quantity: 50,
    location: "Storage A",
    status: "Out of Stock",
    accountable_person_id: "usr-002",
    accountable_person_name: "Maria Santos",
    acquisition_date: "2020-09-01",
    notes: "All units defective due to water damage. Replacement batch ordered."
  },
  {
    id: "PROP-1045",
    category: "Motor",
    description: "High Torque Servo",
    brand: "Rev Robotics",
    serial_number: "SN-9912",
    kit_reference: "KIT-M",
    total_quantity: 120,
    serviceable_quantity: 110,
    repair_quantity: 5,
    replace_quantity: 5,
    location: "Room 102",
    status: "In Stock",
    accountable_person_id: "usr-003",
    accountable_person_name: "Juan dela Cruz",
    acquisition_date: "2023-01-20",
    notes: "5 units sent out for calibration."
  }
];

export const CORE_SETS_SEED = [
  {
    id: "CS-0005",
    category: "Robotics Kit",
    description: "VEX V5 Classroom Starter Kit",
    brand: "VEX Robotics",
    location: "Room 101",
    status: "In Stock",
    completion_status: "Incomplete",
    accountable_person_id: "usr-002",
    accountable_person_name: "Maria Santos",
    acquisition_date: "2022-08-01",
    notes: "Missing 1 battery; ordered replacement.",
    components: [
      { id: "CS-0005-01", name: "V5 Robot Brain", category: "Controller Hub", serial_number: "SN-9421A", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2022-08-01", notes: "" },
      { id: "CS-0005-02", name: "V5 Controller", category: "Controller", serial_number: "SN-9421B", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2022-08-01", notes: "" },
      { id: "CS-0005-03", name: "V5 Smart Motor", category: "Motor", serial_number: "SN-9421C", condition: "Under Repair", status: "In Repair", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2022-08-01", notes: "Sent to technician on 2024-11-10." },
      { id: "CS-0005-04", name: "V5 Radio", category: "Sensor", serial_number: "SN-9421D", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2022-08-01", notes: "" },
      { id: "CS-0005-05", name: "V5 Robot Battery", category: "Battery", serial_number: "SN-9421E", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2022-08-01", notes: "" }
    ]
  },
  {
    id: "CS-0006",
    category: "Robotics Kit",
    description: "LEGO Spike Prime Set",
    brand: "Lego Education",
    location: "Storage B",
    status: "Low Stock",
    completion_status: "Incomplete",
    accountable_person_id: "usr-003",
    accountable_person_name: "Juan dela Cruz",
    acquisition_date: "2021-06-15",
    notes: "Large motor is defective.",
    components: [
      { id: "CS-0006-01", name: "Large Hub", category: "Controller Hub", serial_number: "SN-1123X", condition: "Serviceable", status: "Available", accountable_person_id: "usr-003", accountable_person_name: "Juan dela Cruz", acquisition_date: "2021-06-15", notes: "" },
      { id: "CS-0006-02", name: "Large Motor", category: "Motor", serial_number: "SN-1123Y", condition: "Defective", status: "In Repair", accountable_person_id: "usr-003", accountable_person_name: "Juan dela Cruz", acquisition_date: "2021-06-15", notes: "Overheated during session on 2024-10-05." },
      { id: "CS-0006-03", name: "Color Sensor", category: "Sensor", serial_number: "SN-1123Z", condition: "Serviceable", status: "Available", accountable_person_id: "usr-003", accountable_person_name: "Juan dela Cruz", acquisition_date: "2021-06-15", notes: "" }
    ]
  },
  {
    id: "CS-0007",
    category: "Robotics Kit",
    description: "Arduino Advanced Kit",
    brand: "Arduino",
    location: "Storage A",
    status: "In Stock",
    completion_status: "Complete",
    accountable_person_id: "usr-002",
    accountable_person_name: "Maria Santos",
    acquisition_date: "2023-02-28",
    notes: "All components verified complete as of March 2024.",
    components: [
      { id: "CS-0007-01", name: "Arduino Mega 2560", category: "Controller Hub", serial_number: "SN-8822A", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2023-02-28", notes: "" },
      { id: "CS-0007-02", name: "Ultrasonic Sensor", category: "Sensor", serial_number: "SN-8822B", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2023-02-28", notes: "" },
      { id: "CS-0007-03", name: "Servo Motor", category: "Motor", serial_number: "SN-8822C", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2023-02-28", notes: "" },
      { id: "CS-0007-04", name: "Breadboard", category: "Accessory", serial_number: "-", condition: "Serviceable", status: "Available", accountable_person_id: "usr-002", accountable_person_name: "Maria Santos", acquisition_date: "2023-02-28", notes: "" }
    ]
  }
];

export const LOANS_SEED = [
  {
    id: "L-0901",
    property_number: "PROP-1042",
    item_type: "inventory_item",
    item_name: "Advanced Student Kit V2",
    borrower_name: "Dr. H. Wells",
    borrower_id: "usr-004",
    borrower_contact: "09171234567",
    quantity: 2,
    purpose: "Classroom demonstration for STEM week",
    borrow_date: "2024-10-10",
    due_date: "2024-10-17",
    status: "Active",
    return_date: null,
    return_condition: "Good",
    notes: ""
  },
  {
    id: "L-0902",
    property_number: "PROP-1045",
    item_type: "inventory_item",
    item_name: "High Torque Servo",
    borrower_name: "Lab 2 Team",
    borrower_id: null,
    borrower_contact: "09189876543",
    quantity: 5,
    purpose: "Robotics competition practice",
    borrow_date: "2024-09-28",
    due_date: "2024-10-05",
    status: "Overdue",
    return_date: null,
    return_condition: "Good",
    notes: "Team has not returned despite two follow-up messages."
  },
  {
    id: "L-0900",
    property_number: "CS-0005",
    item_type: "core_set",
    item_name: "VEX V5 Classroom Starter Kit",
    borrower_name: "Engineering Dept.",
    borrower_id: null,
    borrower_contact: "09201122334",
    quantity: 1,
    purpose: "Faculty training session",
    borrow_date: "2024-09-15",
    due_date: "2024-09-22",
    status: "Returned",
    return_date: "2024-09-21",
    return_condition: "Good",
    notes: "Returned on time. All components accounted for."
  },
  {
    id: "L-0899",
    property_number: "CS-0007",
    item_type: "core_set",
    item_name: "Arduino Advanced Kit",
    borrower_name: "Maria Santos",
    borrower_id: "usr-002",
    borrower_contact: "09175551234",
    quantity: 1,
    purpose: "Research project",
    borrow_date: "2024-09-01",
    due_date: "2024-09-10",
    status: "Returned",
    return_date: "2024-09-10",
    return_condition: "Good",
    notes: ""
  }
];

export const INCIDENTS_SEED = [
  {
    id: "INC-2024",
    property_number: "PROP-1043",
    equipment_description: "Main Processing Unit",
    category: "Controller Hub",
    quantity: 2,
    condition: "Defective",
    incident_type: "Power Failure",
    location: "Room 101",
    status: "Repairable",
    reported_by_name: "Maria Santos",
    reported_by_id: "usr-002",
    notes: "Unit failed to power on after session. Suspected blown fuse.",
    reported_date: "2024-10-14",
    resolved_date: null,
    resolution_notes: null
  },
  {
    id: "INC-2023",
    property_number: "PROP-1044",
    equipment_description: "Ultrasonic Distance Sensor",
    category: "Sensor",
    quantity: 50,
    condition: "Broken",
    incident_type: "Water Damage",
    location: "Storage A",
    status: "For Replacement",
    reported_by_name: "Juan dela Cruz",
    reported_by_id: "usr-003",
    notes: "Entire batch exposed to flooding during typhoon.",
    reported_date: "2024-10-12",
    resolved_date: null,
    resolution_notes: null
  },
  {
    id: "INC-2022",
    property_number: "CS-0005-03",
    equipment_description: "V5 Smart Motor (CS-0005-03)",
    category: "Motor",
    quantity: 1,
    condition: "Under Repair",
    incident_type: "Mechanical Failure",
    location: "Room 101",
    status: "Under Repair",
    reported_by_name: "Maria Santos",
    reported_by_id: "usr-002",
    notes: "Grinding noise detected during operation. Sent to technician.",
    reported_date: "2024-09-30",
    resolved_date: null,
    resolution_notes: null
  }
];

export const REPAIRS_SEED = [
  {
    id: "REP-0041",
    incident_id: "INC-2024",
    property_number: "PROP-1043",
    equipment_description: "Main Processing Unit",
    category: "Controller Hub",
    quantity: 2,
    technician_name: "TechPro Services",
    priority: "Urgent",
    status: "In Progress",
    filed_date: "2024-10-14",
    estimated_return: "2024-10-28",
    completed_date: null,
    notes: "Suspected blown fuse. Diagnostic in progress."
  },
  {
    id: "REP-0040",
    incident_id: "INC-2022",
    property_number: "CS-0005-03",
    equipment_description: "V5 Smart Motor",
    category: "Motor",
    quantity: 1,
    technician_name: "VEX Authorized Center",
    priority: "Normal",
    status: "Pending Pickup",
    filed_date: "2024-10-01",
    estimated_return: "2024-11-05",
    completed_date: null,
    notes: "Awaiting courier to pick up unit."
  },
  {
    id: "REP-0039",
    incident_id: null,
    property_number: "CS-0006-02",
    equipment_description: "Large Motor (LEGO)",
    category: "Motor",
    quantity: 1,
    technician_name: "TechPro Services",
    priority: "Low",
    status: "Completed",
    filed_date: "2024-08-15",
    estimated_return: "2024-09-01",
    completed_date: "2024-09-01",
    notes: "Motor replaced. Unit returned and verified."
  }
];

export const REPLACEMENTS_SEED = [
  {
    id: "RPL-0018",
    incident_id: "INC-2023",
    property_number: "PROP-1044",
    equipment_description: "Ultrasonic Distance Sensor",
    category: "Sensor",
    quantity: 50,
    reason: "Water Damage — Total Loss",
    status: "Approved",
    requested_by_name: "Maria Santos",
    approved_by_id: "usr-001",
    filed_date: "2024-10-12",
    notes: "Purchase order submitted. Awaiting delivery."
  },
  {
    id: "RPL-0017",
    incident_id: null,
    property_number: "CS-0005-05",
    equipment_description: "V5 Robot Battery",
    category: "Battery",
    quantity: 1,
    reason: "End of Life — Capacity < 50%",
    status: "Completed",
    requested_by_name: "Juan dela Cruz",
    approved_by_id: "usr-001",
    filed_date: "2024-07-20",
    notes: "Replacement unit received and installed."
  }
];

export const AUDIT_SEED = [
  {
    id: "AUD-8835",
    module: "Inventory",
    action: "Added new item",
    affected_item: "V5 Robot Brain",
    property_number: "CS-0005-01",
    status: "Success",
    details: "New component added to Core Set CS-0005.",
    before_state: JSON.stringify({ state: "none" }),
    after_state: JSON.stringify({ id: "CS-0005-01", name: "V5 Robot Brain", status: "Available", condition: "Serviceable" }),
    user_name: "J. Smith",
    created_at: "2024-10-15 14:45:00"
  },
  {
    id: "AUD-8834",
    module: "Loans",
    action: "Logged borrow",
    affected_item: "Advanced Student Kit V2",
    property_number: "PROP-1042",
    status: "Success",
    details: "Borrowing transaction recorded for Dr. H. Wells. Due: 2024-10-17.",
    before_state: JSON.stringify({ status: "In Stock", qty: 40 }),
    after_state: JSON.stringify({ status: "In Stock", qty: 38, borrowed: 2, borrower: "Dr. H. Wells" }),
    user_name: "A. Doe",
    created_at: "2024-10-15 14:12:00"
  },
  {
    id: "AUD-8833",
    module: "Inventory",
    action: "Updated inventory item",
    affected_item: "Robotics Kit",
    property_number: "PROP-1042",
    status: "Success",
    details: "Serviceable count updated after inspection.",
    before_state: JSON.stringify({ serviceable: 33 }),
    after_state: JSON.stringify({ serviceable: 35 }),
    user_name: "J. Smith",
    created_at: "2024-10-15 10:32:00"
  },
  {
    id: "AUD-8832",
    module: "Loans",
    action: "Processed return",
    affected_item: "VEX V5 Classroom Starter Kit",
    property_number: "CS-0005",
    status: "Success",
    details: "Return processed for Engineering Dept. All components verified complete.",
    before_state: JSON.stringify({ status: "Active", due: "2024-09-22" }),
    after_state: JSON.stringify({ status: "Returned", returnDate: "2024-09-21", condition: "Good" }),
    user_name: "A. Doe",
    created_at: "2024-10-15 09:15:00"
  },
  {
    id: "AUD-8831",
    module: "Incidents",
    action: "Added incident",
    affected_item: "Main Processing Unit",
    property_number: "PROP-1043",
    status: "Success",
    details: "Incident INC-2024 filed. Type: Power Failure. Status: Repairable.",
    before_state: JSON.stringify({ state: "normal" }),
    after_state: JSON.stringify({ id: "INC-2024", type: "Power Failure", status: "Repairable" }),
    user_name: "M. Johnson",
    created_at: "2024-10-14 16:45:00"
  },
  {
    id: "AUD-8830",
    module: "Repairs",
    action: "Updated repair status",
    affected_item: "V5 Smart Motor",
    property_number: "CS-0005-03",
    status: "Success",
    details: "Repair status updated from Pending Pickup to In Progress.",
    before_state: JSON.stringify({ status: "Pending Pickup" }),
    after_state: JSON.stringify({ status: "In Progress", technician: "VEX Authorized Center" }),
    user_name: "M. Johnson",
    created_at: "2024-10-14 14:30:00"
  },
  {
    id: "AUD-8829",
    module: "Inventory",
    action: "Deleted inventory item",
    affected_item: "Legacy Hub",
    property_number: "PROP-004",
    status: "Warning",
    details: "Item removed from active inventory. Record archived.",
    before_state: JSON.stringify({ status: "Out of Stock", total: 0 }),
    after_state: JSON.stringify({ archived: true }),
    user_name: "J. Smith",
    created_at: "2024-10-14 10:20:00"
  },
  {
    id: "AUD-8828",
    module: "Replacements",
    action: "Approved replacement",
    affected_item: "Ultrasonic Distance Sensor",
    property_number: "PROP-1044",
    status: "Success",
    details: "Replacement RPL-0018 approved. Purchase order to be submitted.",
    before_state: JSON.stringify({ status: "Pending Approval" }),
    after_state: JSON.stringify({ status: "Approved" }),
    user_name: "Admin User",
    created_at: "2024-10-13 15:10:00"
  }
];

export const NOTIFICATIONS_SEED = [
  {
    id: "notif-001",
    user_id: "usr-001",
    title: "Overdue Loan Alert",
    message: "High Torque Servo (L-0902) borrowed by Lab 2 Team is overdue.",
    link: "/loans",
    is_read: 0
  },
  {
    id: "notif-002",
    user_id: "usr-001",
    title: "Urgent Repair Needed",
    message: "Main Processing Unit (PROP-1043) is flagged for Urgent repair with TechPro Services.",
    link: "/incidents",
    is_read: 0
  }
];
