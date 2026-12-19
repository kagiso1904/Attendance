from fixtures import visit,navigate
import os
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
with TemporaryDirectory() as folder, sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'))
 for role in ['admin','student','lecturer']:
  page=b.new_page(viewport={'width':390 if role=='student' else 1380,'height':840})
  page.on('pageerror',lambda x: print('ERROR',x))
  page.set_default_timeout(2500)
  visit(page,role)
  page.wait_for_selector('nav',state='attached')
  def click(t):page.get_by_role('button',name=t,exact=True).first.click()
  for name in page.locator('nav button').all_text_contents():
   navigate(page,name)
   assert page.locator('h1').text_content()==name
   assert page.evaluate('document.body.scrollWidth<=innerWidth'),name
   if name=='Reports':
    with page.expect_download() as d:click('Excel')
    d.value.save_as(os.path.join(folder,'report.xlsx'))
   if name=='Attendance' and role!='student':
    f=page.locator('form[data-action="session.create"]')
    f.locator('select[name=module]').select_option(index=1)
    f.locator('[name=label]').fill('Practical')
    click('Open session')
    page.wait_for_selector('#qrimage')
    if page.evaluate("document.fullscreenEnabled"):
     click("Full screen")
     page.wait_for_function("!!document.fullscreenElement")
    click('Leave display')
    click('Roster')
    page.locator('#detail .dataView tbody input[type=checkbox]').first.check()
    with page.expect_download() as roster:click('Export CSV')
    import csv
    with roster.value.path().open(encoding='utf-8-sig') as file:
     exported=list(csv.reader(file))
    assert len(exported)==3 and exported[0][4]=='Selected'
    page.locator('#detail .closeDetail').click()
   if name=='Attendance' and role=='student':
    page.locator('[name=token]').fill('DEMO');click('Submit attendance')
    page.locator('.receipt').get_by_text('present',exact=False).first.wait_for()
  print(role,'OK')
  from zipfile import ZipFile
  with ZipFile(os.path.join(folder,'report.xlsx')) as book:
   assert b'CSC201' in book.read('xl/worksheets/sheet1.xml')
