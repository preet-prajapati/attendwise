import {it,expect} from 'vitest';
import {expiryFor} from '../supabase/functions/play-verify/entitlement';

it('checks the product, eligible base plan, subscription state and remaining access',()=>{
  const now=Date.parse('2026-12-20');
  const check=(plan:string,state='ACTIVE',time=now,product='attendwise_pro')=>expiryFor({
    subscriptionState:'SUBSCRIPTION_STATE_'+state,
    lineItems:[{productId:product,expiryTime:'2027-01-01T00:00:00Z',offerDetails:{basePlanId:plan}}]
  },'attendwise_pro',time);
  expect(check('monthly')).toBeGreaterThan(now);
  expect(check('annual','CANCELED')).toBeGreaterThan(now);
  expect(check('annual','IN_GRACE_PERIOD')).toBeGreaterThan(now);
  expect(check('monthly','ON_HOLD')).toBe(0);
  expect(check('monthly','PENDING')).toBe(0);
  expect(check('other')).toBe(0);
  expect(check('annual','ACTIVE',now,'other')).toBe(0);
  expect(check('annual','CANCELED',Date.parse('2027-02-01'))).toBe(0);
});
