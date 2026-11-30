import test from 'node:test'
import assert from 'node:assert/strict'
import {nightlyRate,stayPrice,submitPricing,reviewPricing,validatePricing,pricingOf} from './pricingRules.js'
const room={id:'a',rate:100,stock:2,publication:'Published'}
const admin={role:'admin',name:'Admin 1'},staff={role:'front_desk',name:'f-staff'},manager={role:'manager',name:'manager 1'}
const pricing={baseRate:100,remark:'Default',rules:[{type:'Date Range',start:'2026-10-01',end:'2026-10-31',rate:120,prior:10,remark:'October'},{type:'Selected Day',days:[5,6],rate:150,prior:20,remark:'Weekend'},{type:'Specific Date',dates:['2026-10-23'],rate:200,prior:30,remark:'Event'}]}
test('published pricing resolves higher Prior, inclusive ranges and base fallback',()=>{const r={...room,pricing};assert.equal(nightlyRate(r,'2026-10-23'),200);assert.equal(nightlyRate(r,'2026-10-24'),150);assert.equal(nightlyRate(r,'2026-10-22'),120);assert.equal(nightlyRate(r,'2026-11-01'),100);assert.equal(stayPrice(r,'2026-10-22','2026-10-25',2),940)})
test('staff and Admin submit directly; only Manager can review',()=>{for(const user of [staff,admin]){const pending=submitPricing(room,pricing,user,'now');assert.equal(pending.rateRequest.status,'Pending Approval');assert.equal(pending.rate,100);assert.equal(nightlyRate(pending,'2026-10-23'),100);assert.throws(()=>reviewPricing(pending,'approve','',user,'later'),/Only Manager/);const approved=reviewPricing(pending,'approve','',manager,'later');assert.equal(nightlyRate(approved,'2026-10-23'),200);assert.equal(approved.rateRequest,null)}})
test('reject requires remark, retains published rates and supports resubmission',()=>{const pending=submitPricing(room,pricing,admin,'now');assert.throws(()=>reviewPricing(pending,'reject','',manager,'now'),/remark/);const rejected=reviewPricing(pending,'reject','Revise event rate',manager,'now');assert.deepEqual(pricingOf(rejected),pricingOf(room));assert.equal(rejected.rateHistory[0].status,'Rejected');assert.equal(submitPricing(rejected,pricing,staff,'later').rateRequest.status,'Pending Approval')})
test('invalid and ambiguous rules rejected; pending cannot be overwritten',()=>{assert.throws(()=>validatePricing({...pricing,rules:pricing.rules.map(r=>({...r,prior:10}))}),/unique/);assert.throws(()=>validatePricing({...pricing,rules:[{...pricing.rules[0],start:'2026-02-30'}]}),/date range/);assert.throws(()=>submitPricing(submitPricing(room,pricing,staff,'now'),pricing,staff,'later'),/pending/);assert.throws(()=>submitPricing({...room,publication:'Pending Approval'},pricing,admin,'now'),/unpublished/)})
test('legacy pending rates remain reviewable without losing approved rules',()=>{const legacy={...room,rateDraft:{status:'Pending Approval',rate:150,baseRate:100,reason:'Legacy request'}};assert.equal(reviewPricing(legacy,'approve','',manager,'now').rate,150)})
test('staff submit and a Manager approves; a Manager whose right is switched off cannot',()=>{
 const waiting=submitPricing(room,{...pricing,baseRate:130},staff,'2026-11-25')
 assert.equal(waiting.rateRequest.submittedBy,'f-staff')
 assert.throws(()=>reviewPricing(waiting,'approve','',staff,'2026-11-25'),/Only Manager/)
 assert.throws(()=>reviewPricing(waiting,'approve','',{...manager,can_approve_rates:false},'2026-11-25'),/Can approve rates/)
 assert.equal(reviewPricing(waiting,'approve','',{...manager,can_approve_rates:true},'2026-11-25').rate,130)
})
