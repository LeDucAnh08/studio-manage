from pathlib import Path
import re, json, hashlib, sys
sys.stdout.reconfigure(encoding='utf-8')
root=Path(__file__).resolve().parents[2]
audit=Path(__file__).resolve().parent
changes=[]
def write(path,text):
    old=path.read_text(encoding='utf-8')
    if text==old: return
    rel=path.relative_to(root)
    backup=audit/'before'/rel
    if not backup.exists():
        backup.parent.mkdir(parents=True,exist_ok=True)
        backup.write_text(old,encoding='utf-8')
    path.write_text(text,encoding='utf-8',newline='')
    changes.append(str(rel))
def edit(rel,pairs):
    path=root/rel
    text=path.read_text(encoding='utf-8')
    for old,new in pairs:
        if old not in text: raise RuntimeError(f'Missing expected text in {rel}: {old[:70]}')
        text=text.replace(old,new)
    write(path,text)

# These are existing role allowlists, never role renumbering.
for folder in ['backend/src','frontend/src']:
    for path in (root/folder).rglob('*'):
        if path.suffix not in ['.ts','.tsx'] or '.test.' in path.name: continue
        text=path.read_text(encoding='utf-8')
        for old,new in [('[0, 1, 3, 5, 6]','[0, 1, 3, 6]'),('[0, 1, 3, 5]','[0, 1, 3]'),('[0, 1, 5, 6]','[0, 1, 6]'),('[0, 1, 5]','[0, 1]'),('[3, 5]','[3]')]:
            text=text.replace(old,new)
        text=text.replace('0 | 1 | 3 | 5 | 6','0 | 1 | 3 | 6')
        text=text.replace('retired IDs 2 and 4','retired IDs 2, 4 and 5')
        text=text.replace("  5: 'Kế toán',\n",'')
        write(path,text)

edit('backend/src/controllers/transactionController.ts',[
    ('r === 0 || r === 1 || r === 5','r === 0 || r === 1'),
    ('thông báo admin/kế toán','thông báo quản trị viên'),
    ('Superadmin (0), Admin (1), Kế toán (5)','Superadmin (0), Admin (1)'),
])
edit('backend/src/controllers/shootOrdersController.ts',[('admin || has(5)','admin')])
edit('backend/src/controllers/workflowController.ts',[
    (' && !isRole(actor, 5)',''),
    (' || isRole(actor, 5)',''),
    ("          if (isRole(actor, 5)) return event.audience === 'accounting';\n",''),
    ("      (action === 'payment.record' && isRole(actor, 5)) ||\n",''),
])
edit('backend/src/controllers/rentalController.ts',[
    ('roles(req, 0, 1, 5, 6)','roles(req, 0, 1, 6)'),
    ('roles(req, 0, 1, 5)','roles(req, 0, 1)'),
    ('roles(req, 5) && !roles(req, 0, 1, 6) ? undefined : order.phone','order.phone'),
])
edit('backend/src/services/conceptBooking.ts',[
    ('export const finance = (actor: any) => admin(actor) || actor.roles.includes(5);','export const finance = admin;'),
    (' || actor.roles.includes(5)',''),
    ('Chỉ kế toán đối soát.','Chỉ quản trị viên đối soát.'),
    ('Chỉ kế toán ghi hoàn tiền.','Chỉ quản trị viên ghi hoàn tiền.'),
])
edit('backend/src/routes/conceptOrders.ts',[('admin(actor) || actor.roles.includes(5)','admin(actor)')])
# requireRole calls accept stable active role IDs only.
for path in (root/'backend/src').rglob('*.ts'):
    text=path.read_text(encoding='utf-8')
    text=re.sub(r'requireRole\(([^)]*)\)',lambda m: 'requireRole('+', '.join(x.strip() for x in m[1].split(',') if x.strip()!='5')+')',text)
    write(path,text)

edit('frontend/src/pages/RegisterRequestPage.tsx',[("  { value: 5, label: 'Kế toán' },\n",'')])
edit('frontend/src/pages/LoginPage.tsx',[("          : user.roles.length === 1 && user.roles.includes(5)\n            ? '/manage/finance'\n            : '/',","          : '/',")])
edit('frontend/src/components/ProtectedRoute.tsx',[("  const home = user?.roles?.includes(6)\n    ? '/account/orders'\n    : user?.roles?.includes(5) && user.roles.length === 1\n      ? '/manage/finance'\n      : '/';","  const home = user?.roles?.includes(6) ? '/account/orders' : '/';")])
edit('frontend/src/pages/RentalDetailPage.tsx',[('finance = admin || roles.includes(5)','finance = admin')])
edit('frontend/src/pages/DashboardPage.tsx',[('r === 0 || r === 1 || r === 5','r === 0 || r === 1')])
edit('frontend/src/pages/FinancePage.tsx',[
    ('const canRefund = user?.roles.some((r) => r === 5) ?? false;','const canRefund = isAdmin;'),
    ('Kế toán đã hoàn tiền','Đã hoàn tiền'),
])
edit('frontend/src/pages/BookingWorkflowListPage.tsx',[
    ('  const isAccountant = !!user?.roles.includes(5);\n',''),
    ('...(isAccountant','...(isAdmin'),
    ("          isAccountant\n            ? 'Theo dõi các khoản thu, cọc và số dư của hồ sơ dịch vụ.'\n            : isPhotographer","          isPhotographer"),
    ('isAdmin || isAccountant','isAdmin'),
])
edit('frontend/src/pages/BookingWorkflowDetailPage.tsx',[
    ('  const isAccountant = !isAdmin && roles.includes(5);\n',''),
    ('isAdmin || isClient || isAccountant','isAdmin || isClient'),
    ('isAdmin || isAccountant','isAdmin'),
    ('Admin/Kế toán','Quản trị viên'),('Admin hoặc Kế toán','quản trị viên'),
    ('''          {isAccountant && (
            <p className="text-sm text-muted-foreground">
              Kế toán chỉ xem và ghi nhận khoản thu, cọc, thanh toán còn lại hoặc hoàn tiền trong hồ
              sơ này.
            </p>
          )}
''',''),
])

edit('ops/fixtures/realistic-catalog.cjs',[
    ("    ['accountant', 'ketoan.maianh', 'Bùi Mai Anh', 5],\n",''),
    ('staff.accountant._id','staff.admin._id'),
])
edit('ops/fixtures/realistic-services.cjs',[('const accountant = catalog.staffByKey.accountant;','const financeAdmin = catalog.staffByKey.admin;'),('accountant._id','financeAdmin._id')])
edit('ops/seed-realistic.cjs',[('catalog.staffByKey.accountant._id','catalog.staffByKey.admin._id')])
edit('ops/seed-demo.cjs',[("  { username: 'demo.accountant', password: 'Staff@1234', roles: [5], name: 'Kế toán demo' },\n",'')])
edit('ops/demo-scenario.cjs',[("const accountant = 'demo.accountant';","const financeAdmin = 'superadmin';"),(', accountant,',', financeAdmin,')])
edit('ops/seed-rental-availability.cjs',[
    ('refs.accountant._id','refs.coordinator._id'),
    ('const accountant = await db','const financeAdmin = await db'),
    (".findOne({ username: 'demo.accountant', roles: 5, isActive: true }, { session });",".findOne({ username: 'superadmin', roles: { $in: [0, 1] }, isActive: true }, { session });"),
    ('!accountant','!financeAdmin'),('coordinator, accountant or','coordinator, administrator or'),
    ('return { client, accountant, coordinator, depositCategory, types };','return { client, coordinator, depositCategory, types };'),
])
edit('ops/seed-client-photo-orders.cjs',[
    ('      accountant,','      financeAdmin,'),
    ('        accountant &&','        financeAdmin &&'),
    ('accountant._id','financeAdmin._id'),
])
manifest_path=audit/'code-changes.json'
old_manifest=json.loads(manifest_path.read_text()) if manifest_path.exists() else []
manifest_path.write_text(json.dumps(sorted(set(old_manifest+changes)),indent=2),encoding='utf-8')
print(f'Updated {len(changes)} file writes; originals retained in audit/before.')
