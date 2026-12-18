import assert from 'node:assert/strict'
import {cleanName,greetingName} from '../adminName.js'

assert.equal(greetingName({email:'owner@example.test'}),'')
assert.equal(greetingName({user_metadata:{display_name:'Hbee'}}),'Hbee')
assert.equal(greetingName({user_metadata:{hbee_name:' Wareez ',name:'Other'}}),'Wareez')
assert.equal(greetingName({user_metadata:{name:'owner@example.test'}}),'')
assert.equal(cleanName('  Àbí  Rose  '),'Àbí Rose')
assert.equal(cleanName('a'.repeat(41)),'')
assert.equal(cleanName({}),'')
console.log('PASS: personal greetings, missing names and email privacy')
