from pathlib import Path
import sys,re,shutil
sys.stdout.reconfigure(encoding='utf-8')
folder=Path('C:/Users/Admin/Downloads/Đồ án 2026/Bao cao Yume Studio/_build')
for name in ['chapter2.py','chapter2_analysis.py','usecase_scenarios.py','draw_diagrams.py']:
    p=folder/name; s=p.read_text(encoding='utf-8')
    backup=folder/'before-accountant-retirement'/name
    if not backup.exists():
        backup.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,backup)
    s=s.replace('bốn nhóm người dùng đang hoạt động','ba nhóm người dùng đang hoạt động')
    s=s.replace('quản trị viên, thợ chụp ảnh và kế toán','quản trị viên và thợ chụp ảnh')
    s=s.replace('quản trị viên cấp cao, quản trị viên, thợ chụp ảnh và kế toán','quản trị viên cấp cao, quản trị viên và thợ chụp ảnh')
    s=s.replace('; kế toán xử lý nghiệp vụ tài chính theo quyền của mình','; quản trị viên đồng thời xử lý nghiệp vụ tài chính')
    for old,new in [('Quản trị viên và kế toán theo quyền được cấp','Quản trị viên'),('quản trị viên hoặc kế toán','quản trị viên'),('Quản trị viên hoặc kế toán','Quản trị viên'),('quản trị viên và kế toán','quản trị viên')]:s=s.replace(old,new)
    if name=='chapter2_analysis.py':s='\n'.join(line for line in s.split('\n') if "bullet('Kế toán'," not in line)
    if name=='draw_diagrams.py':
        s=s.replace("(200,'Khách hàng'","(270,'Khách hàng'")
        s=s.replace("(600,'Quản trị viên'","(800,'Quản trị viên'")
        s=s.replace("(1000,'Thợ chụp ảnh'","(1330,'Thợ chụp ảnh'")
        s='\n'.join(line for line in s.split('\n') if "(1400,'Kế toán'" not in line)
        s=s.replace("d.text(200,335,'Hệ thống Yume Studio'","d.text(270,335,'Hệ thống Yume Studio'")
        s=s.replace('x+174','x+235').replace('x+155,y','x+220,y')
        s=s.replace('d.uc(x,y,label,155,81,31)','d.uc(x,y,label,220,81,33)')
        s=s.replace("'Điều phối lịch\\nvà đơn hàng', 'Quản lý trang phục\\nvà giao nhận'","'Điều phối đơn hàng,\\nlịch và bàn giao', 'Quản lý kho,\\nthanh toán và báo cáo'")
        s=s.replace("'Quản trị viên\\nhoặc kế toán'","'Quản trị viên'")
    p.write_text(s,encoding='utf-8')
    assert 'kế toán' not in s.lower(),f'Remaining role in {name}'
build=folder/'build_report.py'
s=build.read_text(encoding='utf-8').replace('Bao_cao_do_an_Yume_Studio_v02.docx','Bao_cao_do_an_Yume_Studio_v03.docx')
build.write_text(s,encoding='utf-8')
ps=folder/'render_word.ps1';ps.write_text(ps.read_text(encoding='utf-8').replace('Bao_cao_do_an_Yume_Studio_v02.docx','Bao_cao_do_an_Yume_Studio_v03.docx'),encoding='utf-8')
print('Updated report source and overview to three active user groups.')
