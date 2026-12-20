import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import test from 'node:test';
import {marked,nextMonday,owner,sessionCookie,startWorker} from './worker-fixture.mjs';

test('Fendi preview saves isolated test bookings, prevents races and releases cancellations',async t=>{
  const {request,close}=await startWorker({bindings:{BOOKING_FENDI_PREVIEW:'true'}});t.after(close);
  const catalog=await(await request('/api/bootstrap?public=1')).json();
  assert.equal(catalog.settings.name,'Fendi Nail Salon');
  assert.equal(catalog.preview,true);
  assert.equal(catalog.settings.timezone,'America/New_York');
  assert.equal(catalog.staff.length,3);
  assert.equal(catalog.services.length,9);
  assert.ok(catalog.services.every(s=>s.staffIds.length > 0 && s.staffIds.every(id=>catalog.staff.some(member=>member.id===id))));
  assert.deepEqual(catalog.services.find(s=>s.id==='extensions').staffIds,['ava-preview']);
  assert.ok(catalog.staff.every(s=>s.weekly.length===0));
  assert.ok(!catalog.bookings && !catalog.identity);
  const date=nextMonday(catalog.today),service=catalog.services[0];
  const query='/api/slots?'+new URLSearchParams({date,serviceId:service.id});
  const slots=(await(await request(query)).json()).slots;
  assert.ok(slots.some(s=>s.staffId==='linh-preview'));
  assert.ok(slots.some(s=>s.staffId==='ava-preview'));
  assert.ok(!slots.some(s=>s.staffId==='technician-preview'));
  assert.ok(slots.every(s=>s.start>=600 && s.start+service.duration<=1140));
  const selected=slots.find(s=>s.staffId==='linh-preview' && s.start===660);
  const body={...selected,date,serviceId:service.id,clientName:'Preview QA',phone:'2025550181',expectedPrice:service.price,expectedDuration:service.duration,expectedCurrency:'USD'};
  const create=(b,key=randomUUID())=>request('/api/bookings',{method:'POST',headers:{'Idempotency-Key':key},body:b});
  const attempts=await Promise.all([create(body),create({...body,phone:'2025550182'})]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409]);
  const winner=(await attempts.find(r=>r.status===201).json()).booking;
  const remaining=(await(await request(query)).json()).slots;
  assert.ok(!remaining.some(s=>s.staffId===winner.staffId && s.start===winner.start));
  const other=slots.find(s=>s.start===selected.start && s.staffId!==selected.staffId);
  assert.ok(other,'Two technicians can serve concurrently');
  assert.equal((await create({...body,...other,phone:'2025550183'})).status,201);
  assert.equal((await create({...body,start:selected.start+15,phone:'2025550184'})).status,409);
  assert.equal((await create({...body,start:480,phone:'2025550185'})).status,409);
  assert.equal((await create({...body,start:780,expectedPrice:999})).status,409);
  assert.equal((await create({...body,phone:''})).status,400);
  const list='/api/bookings?from='+date+'&to='+date;
  assert.equal((await request(list)).status,403);
  const setup=await request('/api/admin/setup',{method:'POST',headers:owner,body:{password:randomUUID()+randomUUID()}});
  assert.equal(setup.status,201);
  const admin={...owner,...marked,cookie:sessionCookie(setup)};
  assert.equal((await request(list,{headers:admin})).status,200);
  assert.equal((await request('/api/bookings/'+winner.id,{method:'PATCH',headers:admin,body:{status:'cancelled'}})).status,200);
  assert.ok((await(await request(query)).json()).slots.some(s=>s.staffId===winner.staffId&&s.start===winner.start));
  const key=randomUUID();
  const saved=await create(body,key);assert.equal(saved.status,201);
  const replay=await create(body,key);assert.equal(replay.status,200);
  assert.equal((await saved.json()).booking.id,(await replay.json()).booking.id);
  const home=await request('/');assert.equal(home.status,200);
  const markup=await home.text();
  assert.ok(markup.includes('Fendi Nail Salon'));
  assert.ok(!markup.includes('booking-frame'));
  assert.ok(markup.includes('tel:+16176120000'));
  assert.doesNotMatch(markup, /call (?:\(617\) 612-0000 )?to book/i);
  assert.ok(markup.includes('href="/book"'));
  assert.ok(markup.includes('Book a time'));
  assert.ok(markup.includes('href="/book?service=gel-manicure"'));
  assert.ok(markup.includes('href="/book?staff=ava-preview"'));
  assert.ok(markup.includes('href="/book?service=nail-art&amp;look=cobalt"'));
  for (const slug of ['linh','technician','ava']) {
    const profile=await request('/team/'+slug);
    assert.equal(profile.status,200);
    assert.ok((await profile.text()).includes('book?staff='+slug+'-preview'));
  }
  const bookingPage=await(await request('/book')).text();
  assert.ok(bookingPage.includes('Test bookings only'));
});

test('Fendi configuration without explicit demo seeding starts empty',async t=>{
  const {request,close}=await startWorker({bindings:{BOOKING_FENDI_PREVIEW:'true',BOOKING_DEMO_DATA:''}});t.after(close);
  const catalog=await(await request('/api/bootstrap?public=1')).json();
  assert.deepEqual(catalog.services,[]);assert.deepEqual(catalog.staff,[]);
  assert.equal(catalog.preview,true);
  assert.equal((await request('/api/bookings',{method:'POST',body:{}})).status,403);
});

test('legacy single-service retries remain idempotent after the multi-service upgrade', async t => {
  const fixtureRoutes = `
    if (pathname === "/__test/old-receipt") {
      const { id, staffId, serviceId, date, start, key, fingerprint } = await request.json();
      await env.DB.prepare(
        "INSERT INTO appointments(id,staff_id,service_id,day,start,end,status,details,request_key,fingerprint) VALUES(?,?,?,?,?,?,'confirmed',?,?,?)"
      ).bind(id, staffId, serviceId, date, start, start+30, JSON.stringify({clientName:'Old preview',price:25}),key,fingerprint).run();
      return new Response(null, {status:204});
    }
  `;
  const {request, close} = await startWorker({fixtureRoutes});
  t.after(close);
  const catalog = await (await request('/api/bootstrap?public=1')).json();
  const id = randomUUID(), key = randomUUID();
  const body = {
    expectedPrice:25, expectedDuration:30, expectedCurrency:'USD',
    date:nextMonday(catalog.today), start:600, serviceId:'classic-manicure', staffId:'linh-preview',
    clientName:'Old preview', email:'', phone:'2025550100', notes:'',
  };
  const fingerprint = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const fixture = await request('/__test/old-receipt',{method:'POST', body:{...body,id,key,fingerprint}});
  assert.equal(fixture.status,204);
  const replay = changes => request('/api/bookings',{method:'POST',headers:{'Idempotency-Key':key},body:{...body,...changes}});
  for (const input of [{}, {serviceIds:[body.serviceId]}]) {
    const response = await replay(input);
    assert.equal(response.status,200);
    const result = await response.json();
    assert.equal(result.booking.id,id);
    assert.equal(result.cancelToken,undefined);
  }
  assert.equal((await replay({clientName:'Different client'})).status,409);
});

test('a customer can reserve several services in one continuous appointment',async t=>{
  const {request,close}=await startWorker();t.after(close);
  const catalog=await(await request('/api/bootstrap?public=1')).json();
  const date=nextMonday(catalog.today);
  const [first,second]=catalog.services;
  const serviceIds=[first.id,second.id];
  const query='/api/slots?'+new URLSearchParams({date,serviceIds:serviceIds.join(',')});
  const slotResponse=await request(query);
  const slotResult=await slotResponse.json();
  assert.equal(slotResponse.status,200,JSON.stringify(slotResult));
  const slots=slotResult.slots;
  assert.ok(slots.length>0);
  assert.ok(slots.every(slot=>slot.start+first.duration+second.duration<=1140));
  const chosen=slots[0];
  const body={...chosen,date,serviceId:first.id,serviceIds,clientName:'Two services',phone:'2025550199',expectedPrice:first.price+second.price,expectedDuration:first.duration+second.duration,expectedCurrency:'USD'};
  const book=changes=>request('/api/bookings',{method:'POST',headers:{'Idempotency-Key':randomUUID()},body:{...body,...changes}});
  assert.equal((await book({serviceIds:[first.id,first.id]})).status,400);
  assert.equal((await book({serviceId:second.id})).status,400);
  assert.equal((await book({expectedDuration:first.duration})).status,409);
  const saved=await book({});
  assert.equal(saved.status,201);
  const appointment=(await saved.json()).booking;
  assert.deepEqual(appointment.serviceIds,serviceIds);
  assert.deepEqual(appointment.serviceNames,[first.name,second.name]);
  assert.equal(appointment.end-appointment.start,first.duration+second.duration);
  assert.equal(appointment.price,first.price+second.price);
  assert.equal((await book({serviceIds:[first.id],expectedPrice:first.price,expectedDuration:first.duration,start:chosen.start+15})).status,409);
  const after=(await(await request(query)).json()).slots;
  assert.ok(!after.some(slot=>slot.staffId===chosen.staffId && slot.start===chosen.start));
  const setup=await request('/api/admin/setup',{method:'POST',headers:owner,body:{password:randomUUID()+randomUUID()}});
  assert.equal(setup.status,201);
  const admin={...owner,...marked,cookie:sessionCookie(setup)};
  const updated=await request('/api/services/'+second.id,{method:'PUT',headers:admin,body:{...second,staffIds:['linh-preview']}});
  assert.equal(updated.status,200);
  const restricted=(await(await request(query)).json()).slots;
  assert.ok(restricted.length>0);
  assert.ok(restricted.every(slot=>slot.staffId==='linh-preview'));
  assert.equal((await book({staffId:'technician-preview'})).status,409);
});
