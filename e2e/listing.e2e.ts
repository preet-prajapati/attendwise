import {test,expect} from '@playwright/test';
test.use({viewport:{width:396,height:792},deviceScaleFactor:3});
test('produce mobile store previews using fictional class data',async({page})=>{
  test.setTimeout(75000);
  await page.clock.setFixedTime(new Date('2026-01-05T12:00:00'));
  await page.goto('/');
  await page.locator('canvas[data-renderer="webgl"]').waitFor({timeout:4500}).catch(()=>{});
  await page.screenshot({path:'listing/Welcome.png',animations:'disabled'});
  await page.getByRole('button',{name:/Set up schedule/}).click();
  await page.getByRole('button',{name:/CSV \/ Excel/}).click();
  await page.getByRole('dialog').locator('textarea').fill([
    'Mon,09:00,10:00,Machine Learning','Mon,11:00,12:00,DBMS','Mon,13:00,14:00,Networks',
    'Tue,09:00,10:00,DBMS','Tue,10:00,11:00,Networks','Wed,09:00,10:00,Machine Learning',
    'Thu,09:00,10:00,DBMS','Fri,09:00,10:00,Networks',
  ].join('\n'));
  await page.getByRole('button',{name:/Import 8 slot/}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button',{name:/Import college attendance/}).click();
  const dialog=page.getByRole('dialog');
  await dialog.locator('textarea').fill('Machine Learning 24/30\nDBMS 18/25\nNetworks 28/32');
  await dialog.locator('input[type=date]').fill('2026-01-04');
  await dialog.getByRole('button',{name:/Use reviewed totals/}).click();
  await expect(dialog).toHaveCount(0);
  for(const name of ['Home','Insights','Attendance','Schedule']){
    await page.getByRole('navigation').getByText(name,{exact:true}).click();
    await expect(page.locator('main')).toBeVisible();
    if (name==='Home') await page.locator('canvas[data-renderer="webgl"]').waitFor({timeout:4500}).catch(()=>{});
    if (name==='Home') {
      const mark=await page.getByRole('button',{name:'Present',exact:true}).first().boundingBox();
      const dock=await page.getByRole('navigation').boundingBox();
      expect(mark!.y+mark!.height).toBeLessThan(dock!.y);
    }
    if(name==='Insights'){
      await expect(page.locator('.stat .value').first()).toHaveText('70');
      await expect(page.locator('.stat .value').nth(1)).toHaveText('17');
    }
    await page.screenshot({path:'listing/'+name+'.png',animations:'disabled'});
  }
});
