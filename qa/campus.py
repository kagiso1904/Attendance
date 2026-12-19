import os
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'))
 for role in ['student','lecturer','admin']:
  page=b.new_page(viewport={'width':390 if role=='student' else 1300,'height':850})
  page.on('dialog',lambda d:d.accept())
  page.on('pageerror',lambda e:print('JS',e))
  page.set_default_timeout(2000)
  page.goto('http://localhost:8050/?demo='+role)
  def nav(t):page.locator('nav').get_by_text(t,exact=True).click()
  def click(t):page.get_by_role('button',name=t,exact=True).first.click()
  nav('Inbox');click('Mark as read')
  assert page.get_by_text('Read',exact=True).count()
  nav('Timetable')
  with page.expect_download() as d:click('Download calendar')
  assert 'BEGIN:VEVENT' in d.value.path().read_text()
  nav('Student services')
  if role=='student':
   page.locator('[name=module]').select_option(index=1)
   page.locator('[name=category]').select_option(index=1)
   page.locator('[name=detail]').fill('Test request')
   click('Request support')
   assert page.locator('.case').count()
  else:
   page.locator('.case summary').first.click()
   page.locator('[name=stage]').select_option('Support plan')
   page.locator('[name=reply]').fill('Review next week')
   click('Send update')
   assert 'Support plan' in page.locator('.case summary').first.inner_text()
  if role=='admin':
   nav('University');page.locator('[name=title]').fill('Demo institution');click('Update header')
   assert page.locator(".brand").inner_text()=="Demo institution"
   nav('Insights');assert page.locator('.statline').count()
  print(role,'4.0 flows passed')
  if role=='admin':
   nav('Connections')
   assert page.locator('article button:disabled').count()>=11
   with page.expect_download() as export:click('Download sample mappings')
   import json
   specs=json.loads(export.value.path().read_text())
   assert len(specs)==11 and all(c['enabled']==False for c in specs)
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
   page.get_by_text('All marks recorded.').wait_for()
  for code,title in [('af','Oorsig'),('st','Kakaretso'),('zu','Isifinyezo'),('xh','Isishwankathelo'),('en','Overview')]:
   page.select_option('#locale',code)
   nav(title)
   assert page.locator('.topline h1').inner_text()==title
  print(role,'extended checks passed')
