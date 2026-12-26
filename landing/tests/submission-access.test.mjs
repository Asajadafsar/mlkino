import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canShowPropertySubmission,propertySubmissionUrls} from '../app/Core/submissionAccess.ts';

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
test('submission choices use the configured local panel without switching to production',()=>{
  assert.deepEqual(propertySubmissionUrls('http://localhost:3000///',true),{panel:'http://localhost:3000',file:'http://localhost:3000/files/create',request:'http://localhost:3000/requests/create'});
});
test('production always uses the deployed domain even when the build has local panel settings',()=>{
  const expected={panel:'/panel',file:'/panel/files/create',request:'/panel/requests/create'};
  for(const configured of ['http://localhost:3000','http://127.0.0.1:3000','http://[::1]:3000','http://192.168.1.5:3000','https://mlkino.com/panel/','']){
    assert.deepEqual(propertySubmissionUrls(configured,false),expected,configured);
  }
});
test('production destinations follow the actual server domain',()=>{
  const urls=propertySubmissionUrls('http://localhost:3000',false);
  for(const origin of ['https://mlkino.com','https://staging.example.com']){
    assert.equal(new URL(urls.file,origin).href,origin+'/panel/files/create');
    assert.equal(new URL(urls.request,origin).href,origin+'/panel/requests/create');
  }
});
test('an unconfigured destination falls back to the production panel',()=>{
  assert.equal(propertySubmissionUrls('',false).file,'/panel/files/create');
  assert.equal(propertySubmissionUrls('  ',false).request,'/panel/requests/create');
});
