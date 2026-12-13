/**
 * Permission catalog and seeded role matrix.
 * A permission string is `<module>:<action>`; `*` means everything.
 */
export const MODULES = [
  'dashboard',
  'students',
  'guardians',
  'staff',
  'attendance',
  'academics',
  'exams',
  'finance',
  'library',
  'transport',
  'inventory',
  'communication',
  'users',
  'roles',
  'settings',
  'audit',
  'reports',
  'schools',
  'backup',
];

export const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print', 'manage'];

export const PERMISSION_CATALOG = MODULES.map((module) => ({
  module,
  permissions: ACTIONS.map((action) => `${module}:${action}`),
}));

const grant = (modules, actions = ACTIONS) =>
  modules.flatMap((module) => actions.map((action) => `${module}:${action}`));

const SCHOOL_MODULES = MODULES.filter((m) => m !== 'schools');

/** Portal users may only read their own linked records (enforced server side). */
export const PORTAL_ROLES = ['student', 'parent'];

export const ROLE_SEEDS = [
  {
    key: 'platform_super_admin',
    name: 'Platform Super Admin',
    category: 'platform',
    description: 'Full control over every school on the platform.',
    permissions: ['*'],
  },
  {
    key: 'platform_admin',
    name: 'Platform Administrator',
    category: 'platform',
    description: 'Platform operations across all schools.',
    permissions: grant(MODULES.filter((m) => m !== 'backup')),
  },
  {
    key: 'school_super_admin',
    name: 'School Super Admin',
    category: 'school',
    description: 'Full control of a single school including appearance and roles.',
    permissions: grant(SCHOOL_MODULES),
  },
  {
    key: 'school_admin',
    name: 'School Administrator',
    category: 'school',
    description: 'Day to day administration of the school.',
    permissions: grant(SCHOOL_MODULES),
  },
  {
    key: 'principal',
    name: 'Principal / Headmaster',
    category: 'leadership',
    description: 'Oversight of academics, finance and staff.',
    permissions: [
      ...grant(SCHOOL_MODULES, ['view', 'export', 'print']),
      ...grant(['students', 'staff', 'attendance', 'exams', 'finance', 'communication'], ['approve']),
      ...grant(['academics', 'exams', 'communication'], ['create', 'edit']),
    ],
  },
  {
    key: 'vice_principal',
    name: 'Vice Principal',
    category: 'leadership',
    description: 'Deputy oversight of academics and discipline.',
    permissions: [
      ...grant(SCHOOL_MODULES, ['view', 'export', 'print']),
      ...grant(['attendance', 'exams'], ['approve']),
      ...grant(['students', 'attendance', 'academics', 'communication'], ['create', 'edit']),
    ],
  },
  {
    key: 'academic_director',
    name: 'Academic Director',
    category: 'leadership',
    description: 'Owns curriculum, timetable and examinations.',
    permissions: [
      ...grant(['academics', 'exams', 'curriculum', 'students', 'staff', 'attendance', 'communication'], ACTIONS),
      ...grant(['finance', 'reports', 'dashboard'], ['view', 'export', 'print']),
    ],
  },
  {
    key: 'school_secretary',
    name: 'School Secretary',
    category: 'support',
    description: 'Admissions, records and front office communication.',
    permissions: [
      ...grant(['students', 'guardians', 'communication'], ['view', 'create', 'edit', 'print']),
      ...grant(['attendance', 'academics', 'reports', 'dashboard', 'staff'], ['view']),
      ...grant(['reports'], ['export', 'print']),
    ],
  },
  {
    key: 'teacher',
    name: 'Teacher',
    category: 'academic',
    description: 'Teaching staff: attendance, marks and class communication.',
    permissions: [
      ...grant(['students', 'guardians', 'academics', 'attendance', 'exams', 'communication', 'reports', 'dashboard'], ['view']),
      ...grant(['attendance', 'exams'], ['create', 'edit']),
      ...grant(['communication', 'reports'], ['create', 'print', 'export']),
    ],
  },
  {
    key: 'class_teacher',
    name: 'Class Teacher',
    category: 'academic',
    description: 'Teacher with responsibility for a class roster.',
    permissions: [
      ...grant(['students', 'guardians', 'academics', 'attendance', 'exams', 'communication', 'reports', 'dashboard'], ['view']),
      ...grant(['attendance', 'exams', 'students'], ['create', 'edit']),
      ...grant(['communication', 'reports'], ['create', 'print', 'export']),
    ],
  },
  {
    key: 'subject_teacher',
    name: 'Subject Teacher',
    category: 'academic',
    description: 'Teaches a specific subject and records marks.',
    permissions: [
      ...grant(['students', 'academics', 'attendance', 'exams', 'communication', 'dashboard'], ['view']),
      ...grant(['exams', 'attendance'], ['create', 'edit']),
    ],
  },
  {
    key: 'examination_officer',
    name: 'Examination Officer',
    category: 'academic',
    description: 'Runs examinations, grading and results publication.',
    permissions: [
      ...grant(['exams'], ACTIONS),
      ...grant(['students', 'academics', 'attendance', 'reports', 'dashboard'], ['view', 'export', 'print']),
      ...grant(['exams'], ['approve']),
    ],
  },
  {
    key: 'academic_coordinator',
    name: 'Academic Coordinator',
    category: 'academic',
    description: 'Coordinates classes, subjects and curriculum.',
    permissions: [
      ...grant(['academics'], ACTIONS),
      ...grant(['students', 'staff', 'attendance', 'exams', 'reports', 'dashboard'], ['view', 'export', 'print']),
      ...grant(['exams'], ['create', 'edit']),
    ],
  },
  {
    key: 'accountant',
    name: 'Accountant',
    category: 'finance',
    description: 'Fees, payments, expenses and financial reporting.',
    permissions: [
      ...grant(['finance'], ['view', 'create', 'edit', 'export', 'print']),
      ...grant(['students', 'reports', 'dashboard'], ['view', 'export', 'print']),
    ],
  },
  {
    key: 'cashier',
    name: 'Cashier',
    category: 'finance',
    description: 'Receives payments and prints receipts.',
    permissions: [
      ...grant(['finance'], ['view', 'create', 'print']),
      ...grant(['students', 'dashboard'], ['view']),
    ],
  },
  {
    key: 'finance_manager',
    name: 'Finance Manager',
    category: 'finance',
    description: 'Full financial control including approvals.',
    permissions: [
      ...grant(['finance'], ACTIONS),
      ...grant(['students', 'reports', 'dashboard', 'audit'], ['view', 'export', 'print']),
    ],
  },
  {
    key: 'hr_manager',
    name: 'HR Manager',
    category: 'support',
    description: 'Staff records, payroll, leave and appraisals.',
    permissions: [
      ...grant(['staff'], ACTIONS),
      ...grant(['attendance', 'users', 'reports', 'dashboard'], ['view', 'export', 'print']),
      ...grant(['staff'], ['approve']),
    ],
  },
  {
    key: 'librarian',
    name: 'Librarian',
    category: 'support',
    description: 'Catalog, circulation and fines.',
    permissions: [
      ...grant(['library'], ACTIONS),
      ...grant(['students', 'dashboard'], ['view']),
    ],
  },
  {
    key: 'transport_manager',
    name: 'Transport Manager',
    category: 'support',
    description: 'Vehicles, drivers, routes and transport fees.',
    permissions: [
      ...grant(['transport'], ACTIONS),
      ...grant(['students', 'dashboard'], ['view']),
    ],
  },
  {
    key: 'inventory_manager',
    name: 'Inventory Manager',
    category: 'support',
    description: 'Assets, stock and purchases.',
    permissions: [
      ...grant(['inventory'], ACTIONS),
      ...grant(['reports', 'dashboard'], ['view', 'export']),
    ],
  },
  {
    key: 'it_administrator',
    name: 'IT Administrator',
    category: 'support',
    description: 'Accounts, appearance settings and audit trail.',
    permissions: [
      ...grant(['users'], ['view', 'create', 'edit', 'manage']),
      ...grant(['settings', 'audit', 'backup'], ['view', 'edit', 'manage', 'export']),
      ...grant(['dashboard'], ['view']),
    ],
  },
  {
    key: 'receptionist',
    name: 'Receptionist',
    category: 'support',
    description: 'Front desk: visitors, admissions and messages.',
    permissions: [
      ...grant(['students', 'guardians', 'communication'], ['view', 'create', 'edit']),
      ...grant(['attendance', 'academics', 'dashboard'], ['view']),
    ],
  },
  {
    key: 'school_nurse',
    name: 'School Nurse',
    category: 'support',
    description: 'Student health records and attendance notes.',
    permissions: [
      ...grant(['students'], ['view', 'edit']),
      ...grant(['attendance', 'dashboard'], ['view']),
    ],
  },
  {
    key: 'student',
    name: 'Student',
    category: 'portal',
    description: 'Student self-service portal.',
    permissions: [
      ...grant(['dashboard', 'reports', 'communication', 'attendance', 'exams', 'academics', 'finance', 'library', 'transport'], ['view']),
      ...grant(['reports'], ['print']),
    ],
  },
  {
    key: 'parent',
    name: 'Parent / Guardian',
    category: 'portal',
    description: 'Guardian portal for linked children.',
    permissions: [
      ...grant(['dashboard', 'reports', 'communication', 'attendance', 'exams', 'academics', 'finance', 'transport'], ['view']),
      ...grant(['reports', 'finance'], ['print']),
    ],
  },
];

export function hasPermission(permissions, module, action) {
  if (!Array.isArray(permissions)) return false;
  if (permissions.includes('*')) return true;
  return permissions.includes(`${module}:${action}`) || permissions.includes(`${module}:manage`);
}
