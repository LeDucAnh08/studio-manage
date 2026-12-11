const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
function rewrite(file, change) {
  const target = path.join(root, file);
  const old = fs.readFileSync(target, 'utf8');
  const next = change(old);
  if (next !== old) fs.writeFileSync(target, next);
}
const keepRoles = value => value.split(',').map(x => x.trim()).filter(x => x && !['2', '4'].includes(x)).join(', ');
for (const file of fs.readdirSync(path.join(root, 'backend/src/routes')).filter(x => x.endsWith('.ts')))
  rewrite(`backend/src/routes/${file}`, text => text.replace(/requireRole\(([\d,\s]+)\)/g, (_, roles) => `requireRole(${keepRoles(roles)})`));
for (const file of ['frontend/src/App.tsx', 'frontend/src/config/navItems.ts'])
  rewrite(file, text => text.replace(/(allowedRoles[:=]\s*\{?\[)([\d,\s]+)(\])/g, (_, start, roles, end) => start + keepRoles(roles) + end));
for (const file of ['frontend/src/utils/staffRole.ts', 'backend/src/controllers/scheduleController.ts', 'backend/src/controllers/shootOrdersController.ts'])
  rewrite(file, text => text.replaceAll('[0, 1, 2, 4]', '[0, 1]'));
rewrite('backend/src/controllers/shootOrdersController.ts', text => text.replaceAll('admin || has(2) || has(5)', 'admin || has(5)'));
for (const file of ['backend/src/services/conceptBooking.ts', 'backend/src/routes/conceptOrders.ts'])
  rewrite(file, text => text.replaceAll('[2, 5]', '[5]').replaceAll('[0, 1, 2, 3]', '[0, 1, 3]').replaceAll(' && !req.user.roles.includes(2)', ''));
rewrite('backend/src/controllers/rentalController.ts', text => text.replace(/roles\(req, ([\d,\s]+)\)/g, (_, roles) => `roles(req, ${keepRoles(roles)})`));
rewrite('frontend/src/pages/RentalDetailPage.tsx', text => text.replace('sale = admin || roles.includes(2)', 'canManageQuotes = admin').replace(/\bsale\b/g, 'canManageQuotes'));
rewrite('frontend/src/pages/DashboardPage.tsx', text => text.replaceAll(' || r === 2', ''));
rewrite('frontend/src/services/userService.ts', text => text.replaceAll('getSales', 'getCoordinators').replaceAll('/users/sales', '/users/coordinators'));
rewrite('frontend/src/store/slices/usersSlice.ts', text => text.replaceAll('fetchSales', 'fetchCoordinators').replaceAll('getSales', 'getCoordinators').replace(/\bsales\b/g, 'coordinators'));
rewrite('frontend/src/pages/SchedulesPage.tsx', text => text.replaceAll('fetchSales', 'fetchCoordinators').replaceAll('sales: salesUsers', 'coordinators: coordinatorUsers').replaceAll('salesUsers', 'coordinatorUsers').replaceAll('schedule-sale', 'schedule-coordinator').replaceAll('Người chốt lớp (Sale)', 'Người phụ trách').replaceAll("key: 'sale'", "key: 'coordinator'").replaceAll("header: 'Sale'", "header: 'Người phụ trách'").replaceAll("label: 'Sale'", "label: 'Người phụ trách'"));
rewrite('ops/seed-demo.cjs', text => text.split('\n').filter(line => !line.includes("username: 'demo.sale'")).join('\n'));
rewrite('ops/fixtures/realistic-catalog.cjs', text => text.split('\n').filter(line => !['sale.ngocan', 'sale.tuonglinh', 'ctv.khanhvy'].some(name => line.includes(name))).join('\n'));
rewrite('ops/seed-realistic.cjs', text => text.replace('const sales = catalog.staff.filter((user) => user.roles.includes(2));', 'const coordinators = catalog.staff.filter((user) => user.roles.some((role) => [0, 1].includes(role)));').replaceAll('sales[index % sales.length]', 'coordinators[index % coordinators.length]'));
for (const file of ['ops/seed-rental-availability.cjs', 'ops/tests/rental-availability.cjs'])
  rewrite(file, text => text.replace(/\bsale\b/g, 'coordinator').replaceAll('demo.coordinator', 'superadmin').replaceAll('roles: 2', 'roles: 0').replaceAll('roles: [2]', 'roles: [0]'));
rewrite('ops/demo-scenario.cjs', text => text.replace("    const sale = 'demo.sale';\n", '').replace('completedRental, sale,', 'completedRental, admin,'));
rewrite('ops/demo-smoke.cjs', text => text.replace("login('demo.sale', 'Staff@1234')", "login('superadmin', 'Admin@1234')").replace(/\bsale\b/g, 'coordinator').replace('Sale can read rental service', 'Admin can read rental service'));
