import { test, expect } from '@playwright/test';

test.setTimeout(75000);

test('calendar rotation, goal, week selection and read-only class forecast',async ({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-01-05T14:00:00'));
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const canvas=page.locator('.model canvas');
  const available=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'));
  if(available) await expect(canvas).toHaveAttribute('data-renderer','webgl',{timeout:10000});
  console.log('Calendar renderer',await canvas.getAttribute('data-renderer'));
  await button('Raise target').click();
  await expect(page.locator('#goal')).toHaveValue('80');
  await button('Pause 3D animation').click();
  const model=page.locator('.model-hit');
  await model.press('ArrowLeft');
  const bounds=(await model.boundingBox())!;
  await page.mouse.move(bounds.x+100,bounds.y+90);
  await page.mouse.down();
  await page.mouse.move(bounds.x+185,bounds.y+90,{steps:6});
  await page.mouse.up();
  await button('Play 3D animation').click();
  if(available) await expect(canvas).toHaveAttribute('data-renderer','webgl');
  await button('Classes').click();
  await button('Set up schedule').click();
  await button('CSV / Excel').click();
  await page.getByRole('dialog').locator('textarea').fill('Mon,09:00,10:00,Math\nTue,11:00,12:00,Math');
  await page.getByRole('button',{name:/Import 2 slot/}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button('Edit Math at 09:00').click();
  await expect(page.getByRole('dialog',{name:'Edit slot'})).toBeVisible();
  await button('Cancel').click();
  await page.getByRole('navigation').getByText('Home').click();
  await page.getByRole('group',{name:/Math.*9:00/}).getByRole('button',{name:'Present',exact:true}).click();
  await expect(page.getByText('1 marked present')).toBeVisible();
  await expect(page.getByText('Target 80%')).toBeVisible();
  await button('What if?').click();
  await button('Miss').click();
  await expect(page.locator('.big-score')).toHaveText('50.0%');
  await page.getByRole('slider',{name:'Number of upcoming classes'}).press('ArrowRight');
  await expect(page.locator('.big-score')).toHaveText('33.3%');
  await button('Attend').click();
  await expect(page.locator('.big-score')).toHaveText('100.0%');
  await button('Close forecast').click();
  await expect(page.locator('a.lesson')).toContainText('100.0%');
  await button('Next week').click();
  await page.getByRole('button',{name:/Tue 2026-01-13/}).click();
  await page.getByText('Edit attendance').click();
  await expect(page.locator('.cal-cell.selected')).toHaveAttribute('aria-label','2026-01-13');
  await page.getByRole('navigation').getByText('Home').click();
  await expect(page.locator('a.lesson')).toContainText('100.0%');
  expect(errors).toEqual([]);
});

test('reduced motion, no GPU, narrow and desktop layouts',async ({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==='webgl2'?null:get.call(this,type,...args);
    } as typeof get;
  });
  await page.goto('/');
  await expect(page.locator('.sheet')).toBeVisible();
  await expect(page.locator('.pause')).toBeHidden();
  await page.locator('#goal').press('ArrowLeft');
  await expect(page.locator('.sheet')).toContainText('70%');
  const fits=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  for(const width of [320,1024,1440]){
    await page.setViewportSize({width,height:800});await fits();
  }
  await page.getByRole('button',{name:/Set up schedule/}).click();
  await page.getByRole('button',{name:'Dark mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  for(const width of [320,1280]){
    await page.setViewportSize({width,height:800});
    for(const item of ['Home','Schedule','Attendance','Insights','Profile']){
      await page.getByRole('navigation').getByText(item,{exact:true}).click();
      await expect(page.getByRole('navigation').getByText(item,{exact:true}).locator('..')).toHaveAttribute('aria-current','page');
      await fits();
    }
  }
});
