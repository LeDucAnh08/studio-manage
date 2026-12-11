from pathlib import Path
import re,sys,json
sys.stdout.reconfigure(encoding='utf-8')
root=Path(__file__).resolve().parents[2]
audit=Path(__file__).resolve().parent
changed=[]
def change(rel,fun):
    p=root/rel; old=p.read_text(encoding='utf-8'); new=fun(old)
    if old==new:return
    backup=audit/'before'/rel
    if not backup.exists():
        backup.parent.mkdir(parents=True,exist_ok=True); backup.write_text(old,encoding='utf-8')
    p.write_text(new,encoding='utf-8',newline='');changed.append(rel)
def repl(rel,pairs):
    def apply(s):
        for old,new in pairs:
            if old not in s:raise RuntimeError(f'Missing {rel}: {old[:50]}')
            s=s.replace(old,new)
        return s
    change(rel,apply)

repl('ops/seed-client-photo-orders.cjs', [('models.User.findOne({ isActive: true, roles: 5 })','models.User.findOne({ isActive: true, roles: { $in: [0, 1] } })')])
repl('ops/seed-rental-availability.cjs',[("  const financeAdmin = await db\n    .collection('users')\n    .findOne({ username: 'superadmin', roles: { $in: [0, 1] }, isActive: true }, { session });\n",''),('!client || !financeAdmin || !coordinator','!client || !coordinator')])
repl('backend/src/controllers/shootOrdersController.ts',[('!personal && (admin)','admin')])

for rel in ['backend/tests/package-booking.cjs','backend/tests/sepay-deposits.cjs','backend/tests/booking-delivery.cjs']:
    def update(s):
        s=re.sub(r'\baccountant\b','financeAdmin',s)
        if 'package-booking' in rel:s=s.replace("['financeAdmin', 5]","['financeAdmin', 1]")
        if 'sepay-deposits' in rel:s=s.replace('[0, 5, 6, 3]','[0, 1, 6, 3]')
        if 'booking-delivery' in rel:
            s=s.replace('[0, 3, 6, 6, 3, 5]','[0, 3, 6, 6, 3, 1]')
            s=s.replace('[null, client, other, outsider, financeAdmin]','[null, client, other, outsider]')
            s=s.replace('[null, other, outsider, financeAdmin]','[null, other, outsider]')
        return s
    change(rel,update)
change('backend/tests/booking-album.cjs',lambda s:re.sub(r'\baccountant\b','unassignedStaff',s).replace('[0, 3, 6, 3, 5, 6]','[0, 3, 6, 3, 3, 6]'))
repl('backend/tests/shoot-orders.cjs',[
    ('[2, 4].includes(role)','[2, 4, 5].includes(role)'),
    ("['admin', 'manager', 'accountant']","['admin', 'manager']"),
    ("assert.equal((await call('sale')).status, 401);","assert.equal((await call('sale')).status, 401);\n      assert.equal((await call('accountant')).status, 401);"),
    ("(await call('accountant', '?service=concept')).body.data[0].conceptNetReceived","(await call('manager', '?service=concept')).body.data[0].conceptNetReceived"),
])
repl('backend/tests/retired-roles.cjs',[
    ('affiliate: [4],','affiliate: [4], accountant: [5], legacyFinancePhoto: [3, 5],'),
    ("['sale', 'affiliate']","['sale', 'affiliate', 'accountant']"),
    ('for (const role of [2, 4])','for (const role of [2, 4, 5])'),
    ('const scope = shootOrdersScope({ roles: [2, 3] });','const scope = shootOrdersScope({ roles: [2, 3, 5] });'),
    ('requestedRole: 2, passwordHash:', 'requestedRole: 5, passwordHash:'),
])

for rel in ['ops/tests/workflow-audit.cjs','ops/tests/rental-audit.cjs','ops/tests/rental-daily-audit.cjs']:
    change(rel,lambda s: re.sub(r'\baccountant\b','financeAdmin',s).replace('financeAdmin: [5]','financeAdmin: [1]').replace('financeAdmin: 5','financeAdmin: 1'))
repl('ops/tests/report-audit.cjs',[("only admin and accountant can read either report","only administrators can read either report")])
change('ops/tests/rental-availability.cjs',lambda s: re.sub(r'  accountant: \{.*?\n  \},\n','',s,flags=re.S).replace('refs.accountant._id','refs.coordinator._id').replace('refs.client, refs.coordinator, refs.accountant','refs.client, refs.coordinator'))
for rel in ['ops/demo-smoke.cjs','ops/realistic-smoke.cjs']:
    def smoke(s):
        s=re.sub(r'\baccountant\b','financeAdmin',s)
        s=s.replace("login('demo.financeAdmin', 'Staff@1234'","login('superadmin', 'Admin@1234'")
        s=s.replace("login('ketoan.maianh', 'Staff@1234'","login('quanly.ha', 'Staff@1234'")
        return s
    change(rel,smoke)

for rel in ['frontend/src/components/Layout/Sidebar.test.tsx','frontend/src/components/customer/CustomerHeader.test.tsx','frontend/src/pages/BookingWorkflowListPage.test.tsx','frontend/src/pages/DailyRentalPricing.test.tsx','frontend/src/pages/PortfolioPage.test.tsx']:
    change(rel,lambda s: s.replace('roles: [5]','roles: [1]').replace('available to accountants','available to administrators').replace("_id: 'accountant'","_id: 'finance-admin'"))
repl('frontend/src/pages/LoginPage.test.tsx',[
    ('roles: [5, 6]','roles: [1, 6]'),
    ("{ roles: [5], target: '/manage/finance' }","{ roles: [1], target: '/' }"),
    ('roles: [0, 5]','roles: [0, 1]'),
])
repl('frontend/src/pages/StaffFinanceDashboard.test.tsx', [('Kế toán đã hoàn tiền','Đã hoàn tiền')])
repl('frontend/src/pages/RolesRetirement.test.tsx',[
    ('offers only photographer and accountant requests','offers only photographer requests'),
    ("['Thợ chụp ảnh', 'Kế toán']","['Thợ chụp ảnh']"),
    ('removes both sales roles','removes sales and accountant roles'),
    ('expect(choices).toHaveLength(6); // Five role choices plus the account-active checkbox.','expect(choices).toHaveLength(5); // Four role choices plus the account-active checkbox.'),
    ("['Superadmin', 'Admin', 'Thợ chụp ảnh', 'Kế toán', 'Khách hàng']","['Superadmin', 'Admin', 'Thợ chụp ảnh', 'Khách hàng']"),
    ("expect(within(dialog).queryByText(/^Sale$/)).not.toBeInTheDocument();","expect(within(dialog).queryByText(/^Sale$/)).not.toBeInTheDocument();\n    expect(within(dialog).queryByText('Kế toán')).not.toBeInTheDocument();"),
])
manifest=audit/'code-changes.json'
manifest.write_text(json.dumps(sorted(set(json.loads(manifest.read_text())+changed)),indent=2),encoding='utf-8')
print(f'Updated {len(changed)} files for active administrator workflow checks.')
