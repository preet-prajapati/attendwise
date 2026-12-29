import {it,expect} from 'vitest';
import {period,readDay,subjectText,detectGrid} from '../src/core/grid';
it('resolves dot times and mixed meridiems around noon',()=>{
  expect(period('9.00 AM to 10.00 AM')).toEqual([540,600]);
  expect(period('10.00 AM to 11.00',600)).toEqual([600,660]);
  expect(period('11.15 AM to 12.15 PM',660)).toEqual([675,735]);
  expect(period('12.15 PM to 1.15 PM',735)).toEqual([735,795]);
  expect(period('4:00 PM to 5:00',960)).toEqual([960,1020]);
  expect(period('10.00 to 9.30 AM')).toBeNull();
  expect(period('Lunch')).toBeNull();
});
it('cleans day and lab names',()=>{
  expect(readDay('Monday:')).toBe(1);
  expect(subjectText(' DSP - LAB ')).toBe('DSP-LAB');
  expect(subjectText('IoT')).toBe('IoT');
});
it('falls back for non-tabular images',()=>{
  expect(detectGrid(new Uint8Array(20000),200,100)).toBeNull();
});