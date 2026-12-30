import {it,expect} from 'vitest';
import {cloudConfig,classLink} from '../src/core/hosting';
it('defaults to local mode and accepts private deployments with public client keys',()=>{
  const host='https://sync.example.org:8080';
  const key='sb_publishable_example';
  expect(cloudConfig('','')).toBeNull();
  expect(cloudConfig(host+'/',key)?.url).toBe(host);
  expect(cloudConfig('http://sync.example.org',key)).toBeNull();
  expect(cloudConfig(host+'/path',key)).toBeNull();
  expect(cloudConfig(host,'sb_secret_test')).toBeNull();
  const jwt=(role:string)=>'a.'+btoa(JSON.stringify({role}))+'.b';
  expect(cloudConfig(host,jwt('anon'))).toBeTruthy();
  expect(cloudConfig(host,jwt('service_role'))).toBeNull();
});
it('keeps class codes in the fragment of the configured web app',()=>{
  expect(classLink('https://example.org/app/','AW2-test')).toBe('https://example.org/app/#/join/AW2-test');
  expect(()=>classLink('javascript:alert(0)','test')).toThrow();
});
