from fixtures import visit,navigate
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'))
 for role in ['student','lecturer','admin']:
  page=b.new_page(viewport={'width':390 if role=='student' else 1300,'height':850})
  page.on('dialog',lambda d:d.accept())
  page.on('pageerror',lambda e:print('JS',e))
  page.set_default_timeout(2000)
  visit(page,role)
  def nav(t):navigate(page,t)
  def click(t):page.get_by_role('button',name=t,exact=True).first.click()
  nav('Inbox');click('Mark as read')
  page.locator('article').get_by_text('Read',exact=True).first.wait_for()
  nav('Timetable')
  with page.expect_download() as d:click('Download calendar')
  assert 'BEGIN:VEVENT' in d.value.path().read_text()
  nav('Student services')
  if role=='student':
   page.locator('[name=module]').select_option(index=1)
   page.locator('[name=category]').select_option(index=1)
   page.locator('[name=detail]').fill('Test request')
   click('Request support')
   page.locator('.case').first.wait_for()
  else:
   page.locator('.case summary').first.click()
   page.locator('[name=stage]').select_option('Support plan')
   page.locator('[name=reply]').fill('Review next week')
   click('Send update')
   page.locator('.case summary').filter(has_text='Support plan').first.wait_for()
  if role=='admin':
   nav('University');page.locator('[name=title]').fill('Demo institution');click('Update header')
   page.locator('.brand').filter(has_text='Demo institution').wait_for()
   nav('Insights');assert page.locator('.statline').count()
  print(role,'5.0 flows passed')
  if role=='admin':
   nav('Connections')
   assert page.locator('article button:disabled').count()>=11
  if role=='lecturer':
   nav('Attendance')
   click('Manual register')
   page.locator('[name=present]').first.check()
   page.locator('[name=reason]').fill('Network outage')
   page.context.set_offline(True)
   page.wait_for_function('!navigator.onLine')
   click('Confirm and submit')
   page.wait_for_selector('#pendingSync')
   page.context.set_offline(False)
   page.wait_for_selector('#pendingSync',state='detached')
   click('Manual register')
   page.get_by_text('All attendance records are complete.').wait_for()
   page.locator("#detail .closeDetail").click()
  for code,title in [('af','Oorsig'),('st','Kakaretso'),('zu','Isifinyezo'),('xh','Isishwankathelo'),('en','Overview')]:
   page.select_option('#locale',code)
   nav(title)
   assert page.locator('.topline h1').text_content()==title
  print(role,'extended checks passed')
