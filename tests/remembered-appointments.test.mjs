import assert from 'node:assert/strict';
import test from 'node:test';
import {forgetAppointments,readRememberedAppointments,rememberAppointment,REMEMBERED_APPOINTMENTS_KEY} from '../lib/remembered-appointments.ts';

test('same-browser appointment access keeps only valid, unique, bounded tokens and can forget them',()=>{
  const values=new Map();
  globalThis.Event=class {constructor(type){this.type=type;}};
  globalThis.window={
    localStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},
    dispatchEvent:()=>{},
  };
  assert.equal(rememberAppointment('invalid'),false);
  assert.deepEqual(readRememberedAppointments(),[]);
  for(let i=0;i<22;i++) assert.equal(rememberAppointment(i.toString(16).padStart(64,'0')),true);
  assert.equal(readRememberedAppointments().length,20);
  const latest=21..toString(16).padStart(64,'0');
  assert.equal(readRememberedAppointments()[0],latest);
  rememberAppointment(latest);
  assert.equal(readRememberedAppointments().filter(token=>token===latest).length,1);
  assert.ok(!values.get(REMEMBERED_APPOINTMENTS_KEY).includes('phone'));
  forgetAppointments([latest]);
  assert.ok(!readRememberedAppointments().includes(latest));
  forgetAppointments(readRememberedAppointments());
  assert.equal(values.has(REMEMBERED_APPOINTMENTS_KEY),false);
});
