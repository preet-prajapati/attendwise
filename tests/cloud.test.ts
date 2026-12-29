import {it,expect} from 'vitest';
import {seal,openBackup} from '../src/core/cloud';

it('round trips an encrypted student snapshot with a fresh nonce',async()=>{
  const message = JSON.stringify({name:'Sample student', note:'सप्ताह'});
  const pass = 'test backup passphrase';
  const first = await seal(message,pass);
  expect(first).not.toContain('student');
  expect(await openBackup(first,pass)).toBe(message);
  expect(await seal(message,pass)).not.toBe(first);
  await expect(openBackup(first,'wrong passphrase')).rejects.toThrow();
});
