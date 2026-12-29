import {test,expect} from '@playwright/test';

test('offline grid OCR reads merged labs and ignores narrow breaks',async({page,context})=>{
  test.setTimeout(150000);
  await page.goto('/');
  await page.getByRole('button',{name:'Set up schedule'}).click();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.reload();
  await page.getByRole('button',{name:'Scan photo / PDF'}).click();
  const input=page.locator('input[accept*=".pdf"]');
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1630;c.height=477;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='black';ctx.textAlign='center';ctx.textBaseline='middle';
    function cell(x:number,y:number,w:number,h:number,lines:string[],bold=false){
      ctx.strokeRect(x+.5,y+.5,w,h);
      ctx.font=(bold?'bold ':'')+'19px "Times New Roman",serif';
      lines.forEach((t,i)=>ctx.fillText(t,x+w/2,y+h/2+(i-(lines.length-1)/2)*24));
    }
    const x=[28,158,347,537,559,802,1013,1035,1225,1414,1591];
    const y=[52,75,161,237,314,385,465];
    ctx.font='19px "Times New Roman",serif';
    ctx.fillText('W.E.F: 01-06-2026',1450,12);
    cell(28,25,1563,27,['INTEGRATED PROGRAM    •    SEMESTER 4'],true);
    const titles=['Day/Time','9.00 AM to 10.00 AM','10.00 AM to 11.00','','11.15 AM to 12.15 PM','12.15 PM to 1.15 PM','','2.00 PM to 3.00 PM','3.00 PM to 4.00 PM','4:00 PM to 5:00'];
    titles.forEach((t,i)=>cell(x[i],y[0],x[i+1]-x[i],t?23:413,t?[t]:[...'RECESS'],true));
    ['Monday','Tuesday','Wednesday','Thursday','Friday'].forEach((day,i)=>{
      const draw=(a:number,b:number,lines:string[])=>cell(x[a],y[i+1],x[b]-x[a],y[i+2]-y[i+1],lines,a===0);
      draw(0,1,[day]);draw(1,2,['AP','(AB)','L-02']);draw(2,3,['IoT','(BC)','L-02']);
      draw(4,6,['DSP-LAB','(AB,CD)','LAB-2']);
      if(i===1||i===3){draw(7,9,['AP-LAB','(BC,AB)','LAB-2']);draw(9,10,['Seminar','(BC)','L-02']);}
      else {draw(7,8,['Math','(CD)','L-02']);draw(8,9,['PE-T','(AB)','L-02']);draw(9,10,[]);}
    });
    return c.toDataURL('image/png').split(',')[1];
  });
  await context.setOffline(true);
  page.on('pageerror',e=>console.log('OCR error',e.message));
  await input.setInputFiles({name:'weekly.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText(/Reading timetable/)).toHaveCount(0,{timeout:100000});
  await expect(dialog).toContainText('25 slots · 32 hours');
  const cells=dialog.locator('.grid-list summary');
  await expect(cells).toHaveCount(25);
  await expect(cells.nth(2)).toContainText('Mon · 11:15–13:15');
  await expect(cells.nth(2)).toContainText('DSP-LAB');
  await expect(cells.nth(8)).toContainText('Tue · 14:00–16:00');
  await expect(cells.nth(8)).toContainText('AP-LAB');
  await expect(cells.nth(9)).toContainText('L-02');
  await cells.first().click();
  const editor=dialog.locator('details[open]');
  await editor.getByLabel('Subject').fill('Physics');
  await editor.getByLabel('Start').fill('09:05');
  await expect(cells.nth(5)).toContainText('09:05');
  await editor.getByLabel('Start').fill('09:00');
  await cells.first().click();
  await dialog.getByRole('button',{name:/Import 25 slot/}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.timetable-day .session-row')).toHaveCount(25);
  await expect(page.locator('.timetable-day').first()).toContainText('Physics');
});