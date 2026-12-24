import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canShowPropertySubmission} from '../app/Core/submissionAccess.ts';

test('system administrators cannot see public property submission entries',()=>{
  assert.equal(canShowPropertySubmission('superadmin',false),false);
});
test('office staff and ordinary owners retain their submission entry',()=>{
  for(const role of ['agency','expert','user'])assert.equal(canShowPropertySubmission(role,false),true);
});
test('a guest can continue to the existing protected panel login flow',()=>{
  assert.equal(canShowPropertySubmission(null,false),true);
});
test('submission entries stay hidden until session role is known',()=>{
  for(const role of [undefined,null,'agency','superadmin'])assert.equal(canShowPropertySubmission(role,true),false);
});
