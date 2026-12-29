import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {PGlite} from "@electric-sql/pglite"
import {btree_gist} from "@electric-sql/pglite/contrib/btree_gist"

test("isolamento, convite, agenda e bloqueio financeiro",async()=>{
 const db=new PGlite({extensions:{btree_gist}})
 try{
 await db.exec(`create schema auth;create schema extensions;create role anon;create role authenticated;create role service_role;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;
 set search_path=public,extensions;`)
 for(const file of readdirSync("supabase/migrations").sort())await db.exec(readFileSync("supabase/migrations/"+file,"utf8").replace(/^\uFEFF/,""))
 const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222"
 // Simulate elapsed appointment time without weakening the application's scheduling rule.
 async function elapsed(id,hours){
  await db.exec("reset role;alter table public.barber_appointments disable trigger validate_appointment")
  await db.query("update barber_appointments set starts_at=now()-make_interval(hours=>$2),ends_at=now()-make_interval(hours=>$2)+(ends_at-starts_at) where id=$1",[id,hours])
  await db.exec("alter table public.barber_appointments enable trigger validate_appointment;set role authenticated")
 }
 const {rows:[one]}=await db.query("select public.barber_provision_with_address('loja-a','A','a@example.invalid',$1,'secret-a','hash-a','Rua do Teste, 25, Fortaleza - CE') id",[a])
 assert.equal((await db.query("select address from barbershops where id=$1",[one.id])).rows[0].address,"Rua do Teste, 25, Fortaleza - CE")
 await db.query("select public.barber_provision_with_address('loja-a','A','a@example.invalid',$1,'secret-a','hash-a','Outra rua, 50, Fortaleza - CE')",[a])
 assert.equal((await db.query("select address from barbershops where id=$1",[one.id])).rows[0].address,"Rua do Teste, 25, Fortaleza - CE")
 const {rows:[two]}=await db.query("select public.barber_provision('loja-b','B','b@example.invalid',$1,'secret-b','hash-b') id",[b])
 await db.query("insert into auth.users values($1,'a@example.invalid',now()),($2,'b@example.invalid',now())",[a,b])
 await db.query("select barber_sync($1,true),barber_sync($2,true)",[one.id,two.id])
 await db.exec("set role authenticated")
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await db.query("select barber_claim('hash-a')")
 assert.equal((await db.query("select * from barbershops")).rows.length,1)
 await assert.rejects(db.query("select barber_claim('hash-b')"))
 await assert.rejects(db.query("insert into barber_services(shop_id,name,duration_minutes,price_cents) values($1,'Corte',30,4000)",[two.id]))
 await assert.rejects(db.query("select barber_connection($1)",[one.id]))
 const {rows:[service]}=await db.query("insert into barber_services(shop_id,name,duration_minutes,price_cents) values($1,'Corte',30,4000) returning id",[one.id])
 const {rows:[staff]}=await db.query("insert into barber_staff(shop_id,name) values($1,'Barbeiro') returning id",[one.id])
 const {rows:[customer]}=await db.query("insert into barber_customers(shop_id,name) values($1,'Cliente') returning id",[one.id])
 const date=(await db.query("select ((current_date+2)::text||'T12:00:00-03:00')::timestamptz as t")).rows[0].t
 await db.query("select barber_save_special_day($1,current_date+2,true,'09:00','19:00','Teste de agenda')",[one.id])
 await db.query("select barber_book($1,$2,$3,$4,$5)",[one.id,customer.id,service.id,staff.id,date])
 await assert.rejects(db.query("select barber_book($1,$2,$3,$4,$5)",[one.id,customer.id,service.id,staff.id,date]))
 await db.query("update barbershops set loyalty_enabled=true,loyalty_goal=2 where id=$1",[one.id])
 const customerUser="33333333-3333-4333-8333-333333333333"
 await db.exec("reset role")
 await db.query("insert into auth.users values($1,'customer@example.invalid',now())",[customerUser])
 await db.exec("set role authenticated")
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customerUser])
 const {rows:[profile]}=await db.query("select barber_register_customer('loja-a','Cliente online','85999999999') id")
 assert.equal((await db.query("select * from barber_customers")).rows.length,0)
 assert.equal((await db.query("select * from barber_members")).rows.length,0)
 await assert.rejects(db.query("select barber_register_customer('loja-b','Cliente online','85999999999')"))
 const day=(await db.query("select (current_date+2)::text as booking_day")).rows[0].booking_day
 const at=time=>`${day}T${time}:00-03:00`
 const agendaArgs=[one.id,staff.id]
 await assert.rejects(db.query("select barber_add_schedule_block($1,$2,$3,$4,'Bloqueio indevido')",[...agendaArgs,at("15:00"),at("15:45")]),{code:"42501"})
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await db.query("select barber_add_schedule_block($1,$2,$3,$4,'Intervalo')",[...agendaArgs,at("15:00"),at("15:45")])
 const block=(await db.query("select id from barber_schedule_blocks where shop_id=$1",[one.id])).rows[0]
 const blockedSlots=(await db.query("select barber_multi_public_slots('loja-a',array[$1]::uuid[],$2,$3) slot",[service.id,staff.id,day])).rows.map(row=>new Date(row.slot).getTime())
 assert.ok(!blockedSlots.includes(Date.parse(at("14:45"))))
 assert.ok(blockedSlots.includes(Date.parse(at("15:45"))))
 await assert.rejects(db.query("select barber_book_services($1,$2,array[$3]::uuid[],$4,$5)",[one.id,customer.id,service.id,staff.id,at("15:00")]),/bloqueado/i)
 const move=(await db.query("select barber_book_services($1,$2,array[$3]::uuid[],$4,$5) id",[one.id,customer.id,service.id,staff.id,at("16:00")])).rows[0]
 const moveArgs=[one.id,move.id,staff.id]
 const moveSlots=(await db.query("select barber_reschedule_slots($1,$2,$3,$4) slot",[...moveArgs,day])).rows.map(row=>new Date(row.slot).getTime())
 assert.ok(moveSlots.includes(Date.parse(at("16:15"))))
 assert.ok(!moveSlots.includes(Date.parse(at("15:15"))))
 const moveQuery="select barber_reschedule($1,$2,$3,$4,$5,$6)"
 await assert.rejects(db.query(moveQuery,[...moveArgs,at("15:15"),at("16:00"),staff.id]),/indisponível/i)
 await db.query(moveQuery,[...moveArgs,at("16:15"),at("16:00"),staff.id])
 await assert.rejects(db.query(moveQuery,[...moveArgs,at("17:00"),at("16:00"),staff.id]),/alterado/i)
 const moved=(await db.query("select starts_at,ends_at,price_cents,customer_id,service_ids from barber_appointments where id=$1",[move.id])).rows[0]
 assert.equal(new Date(moved.starts_at).getTime(),Date.parse(at("16:15")))
 assert.equal(new Date(moved.ends_at).getTime(),Date.parse(at("16:45")))
 assert.equal(moved.price_cents,4000);assert.equal(moved.customer_id,customer.id);assert.deepEqual(moved.service_ids,[service.id])
 await assert.rejects(db.query("select barber_add_schedule_block($1,$2,$3,$4,'Conflito')",[...agendaArgs,at("16:30"),at("17:00")]),/atendimento/i)
 await db.query("select barber_remove_schedule_block($1,$2)",[one.id,block.id])
 assert.ok((await db.query("select barber_multi_public_slots('loja-a',array[$1]::uuid[],$2,$3) slot",[service.id,staff.id,day])).rows.some(row=>new Date(row.slot).getTime()===Date.parse(at("15:00"))))
 await db.query("select barber_set_appointment_status($1,$2,'cancelled',null)",[one.id,move.id])
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customerUser])
 const slots=(await db.query("select barber_public_slots('loja-a',$1,$2,$3) slot",[service.id,staff.id,day])).rows
 assert.ok(slots.length>2)
 const {rows:[booking]}=await db.query("select barber_customer_book('loja-a',$1,$2,$3) id",[service.id,staff.id,slots[0].slot])
 await assert.rejects(db.query("select barber_customer_book('loja-a',$1,$2,$3)",[service.id,staff.id,slots[0].slot]))
 const second=(await db.query("select barber_customer_book('loja-a',$1,$2,$3) id",[service.id,staff.id,slots[2].slot])).rows[0]
 const own=(await db.query("select barber_customer_dashboard('loja-a') dashboard")).rows[0].dashboard
 assert.equal(own.appointments.length,2)
 await assert.rejects(db.query("select barber_redeem_loyalty($1,$2)",[one.id,profile.id]))
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await assert.rejects(db.query("update barber_appointments set status='completed',payment_method='PIX' where id=$1",[booking.id]))
 await assert.rejects(db.query("update barber_appointments set status='no_show' where id=$1",[booking.id]))
 await elapsed(booking.id,8);await elapsed(second.id,7)
 await db.query("update barber_appointments set status='completed',payment_method='PIX' where id in ($1,$2)",[booking.id,second.id])
 assert.equal(Number((await db.query("select points from barber_loyalty_overview($1) where id=$2",[one.id,profile.id])).rows[0].points),2)
 await db.query("select barber_redeem_loyalty($1,$2)",[one.id,profile.id])
 await assert.rejects(db.query("select barber_redeem_loyalty($1,$2)",[one.id,profile.id]))
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customerUser])
 assert.equal(Number((await db.query("select barber_customer_dashboard('loja-a') dashboard")).rows[0].dashboard.points),0)
 const available=(await db.query("select barber_public_slots('loja-a',$1,$2,$3) slot",[service.id,staff.id,day])).rows
 const cancelBooking=(await db.query("select barber_customer_book('loja-a',$1,$2,$3) id",[service.id,staff.id,available[0].slot])).rows[0]
 await db.query("select barber_customer_cancel('loja-a',$1)",[cancelBooking.id])
 await assert.rejects(db.query("select barber_customer_cancel('loja-a',$1)",[cancelBooking.id]))
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await db.query("update barbershops set online_booking_enabled=false where id=$1",[one.id])
 assert.equal((await db.query("select barber_public_slots('loja-a',$1,$2,$3)",[service.id,staff.id,day])).rows.length,0)
 await assert.rejects(db.query("select barber_save_package($1,null,'Pacote inválido',1000,1,array[$2]::uuid[],true)",[one.id,two.id]))
 const {rows:[packagePlan]}=await db.query("select barber_save_package($1,null,'Pacote mensal',12000,1,array[$2]::uuid[],true) id",[one.id,service.id])
 const {rows:[sale]}=await db.query("select barber_sell_package($1,$2,$3,'PIX') id",[one.id,packagePlan.id,profile.id])
 const startPackage=(await db.query("select ((current_date+3)::text||'T15:00:00-03:00')::timestamptz t")).rows[0].t
 await db.query("select barber_save_special_day($1,current_date+3,true,'09:00','19:00','Teste de funcionamento')",[one.id])
 const packageAppointment=(await db.query("select barber_book($1,$2,$3,$4,$5) id",[one.id,profile.id,service.id,staff.id,startPackage])).rows[0]
 await elapsed(packageAppointment.id,6)
 await db.query("update barber_appointments set status='completed',payment_method='PACKAGE' where id=$1",[packageAppointment.id])
 const sold=(await db.query("select used from barber_package_sales where id=$1",[sale.id])).rows[0]
 assert.equal(sold.used,1)
 await assert.rejects(db.query("update barber_appointments set status='completed',payment_method='PACKAGE' where id=$1",[packageAppointment.id]))
 assert.equal((await db.query("select used from barber_package_sales where id=$1",[sale.id])).rows[0].used,1)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customerUser])
 assert.equal((await db.query("select * from barber_package_sales")).rows.length,0)
 assert.equal((await db.query("select barber_customer_packages('loja-a') packages")).rows[0].packages[0].used,1)
 await assert.rejects(db.query("select barber_save_hours($1,'[]',true)",[one.id]))
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await db.query("update barbershops set online_booking_enabled=true where id=$1",[one.id])
 const hours=Array.from({length:7},(_,weekday)=>({weekday,enabled:weekday!==0,opens_at:"09:00",closes_at:"19:00",break_start:"12:00",break_end:"13:00"}))
 await db.query("select barber_save_hours($1,$2,false)",[one.id,JSON.stringify(hours)])
 const extraDay=(await db.query("select (current_date+4)::text as booking_day")).rows[0].booking_day
 const nextHoliday=(await db.query("select make_date(extract(year from current_date)::int + case when current_date>=make_date(extract(year from current_date)::int,12,25) then 1 else 0 end,12,25)::text as holiday")).rows[0].holiday
 await db.query("select barber_save_special_day($1,$2,false,'09:00','19:00','Folga')",[one.id,extraDay])
 assert.equal((await db.query("select barber_staff_slots($1,$2,$3,$4)",[one.id,service.id,staff.id,extraDay])).rows.length,0)
 const closedDays=(await db.query("select barber_available_days('loja-a',$1,$2)::text as day",[service.id,staff.id])).rows
 assert.ok(!closedDays.some(d=>d.day===extraDay))
 await db.query("select barber_save_special_day($1,$2,true,'10:00','11:00','Expediente especial')",[one.id,extraDay])
 const specialSlots=(await db.query("select barber_public_slots('loja-a',$1,$2,$3) slot",[service.id,staff.id,extraDay])).rows
 assert.equal(specialSlots.length,3)
 const openDays=(await db.query("select barber_available_days('loja-a',$1,$2)::text as day",[service.id,staff.id])).rows
 assert.ok(openDays.some(d=>d.day===extraDay))
 const quick=(await db.query("select barber_book_new_customer($1,'Cliente rápido','85988888888','',$2,$3,$4) id",[one.id,service.id,staff.id,specialSlots[0].slot])).rows[0]
 assert.ok(quick.id)
 await assert.rejects(db.query("select barber_book_new_customer($1,'Cliente duplicado','85977777777','',$2,$3,$4)",[one.id,service.id,staff.id,specialSlots[0].slot]))
 assert.equal((await db.query("select id from barber_customers where name='Cliente duplicado'")).rows.length,0)
 await db.query("select barber_remove_special_day($1,$2)",[one.id,extraDay])
 await db.exec("reset role")
 assert.equal((await db.query("select barber_private.national_holiday($1) holiday",[nextHoliday])).rows[0].holiday,true)
 assert.equal((await db.query("select barber_private.national_holiday('2027-03-26') holiday")).rows[0].holiday,true)
 const workingDay=(await db.query("select (current_date+4+(8-extract(dow from current_date+4)::int)%7)::text as booking_day")).rows[0].booking_day
 const ranges=(await db.query("select opens_at::text,closes_at::text from barber_private.open_ranges($1,$2)",[one.id,workingDay])).rows
 if(ranges.length)assert.deepEqual(ranges,[{opens_at:"09:00:00",closes_at:"12:00:00"},{opens_at:"13:00:00",closes_at:"19:00:00"}])
 await db.exec("set role authenticated")
 const nextDay=(await db.query("select (current_date+10)::text as d,extract(dow from current_date+10)::int dow")).rows[0]
 await db.query("select barber_save_special_day($1,$2,true,'09:00','19:00','Teste multi')",[one.id,nextDay.d])
 await db.query("select barber_save_staff($1,$2,'Barbeiro',40,150000,true)",[one.id,staff.id])
 await db.query("select barber_save_staff_hours($1,$2,$3)",[one.id,staff.id,JSON.stringify([{weekday:nextDay.dow,enabled:true,opens_at:"13:00",closes_at:"15:00"}])])
 const secondService=(await db.query("insert into barber_services(shop_id,name,duration_minutes,price_cents) values($1,'Barba',20,2500) returning id",[one.id])).rows[0]
 const multiServices=[service.id,secondService.id]
 const multiSlots=(await db.query("select barber_multi_public_slots('loja-a',$1,$2,$3) slot",[multiServices,staff.id,nextDay.d])).rows
 assert.equal(multiSlots.length,5)
 assert.equal(new Date(multiSlots[0].slot).toISOString().slice(11,16),"16:00")
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customerUser])
 const multi=(await db.query("select barber_customer_book_services('loja-a',$1,$2,$3) id",[multiServices,staff.id,multiSlots[0].slot])).rows[0]
 await assert.rejects(db.query("select barber_payroll_overview($1,current_date)",[one.id]))
 const list=(await db.query("select barber_customer_dashboard('loja-a') dashboard")).rows[0].dashboard.appointments
 assert.equal(list.find(x=>x.id===multi.id).service,"Corte, Barba")
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 const booked=(await db.query("select price_cents,extract(epoch from ends_at-starts_at)/60 duration,service_ids from barber_appointments where id=$1",[multi.id])).rows[0]
 assert.equal(booked.price_cents,6500);assert.equal(Number(booked.duration),50);assert.equal(booked.service_ids.length,2)
 await assert.rejects(db.query("select barber_book_services($1,$2,$3,$4,$5)",[one.id,profile.id,[service.id,two.id],staff.id,multiSlots[0].slot]))
 const partial=(await db.query("select barber_save_package($1,null,'Parcial',4000,1,array[$2]::uuid[],true) id",[one.id,service.id])).rows[0]
 const partialSale=(await db.query("select barber_sell_package($1,$2,$3,'PIX') id",[one.id,partial.id,profile.id])).rows[0]
 await db.query("select barber_set_package_active($1,$2,false)",[one.id,partial.id])
 await assert.rejects(db.query("select barber_sell_package($1,$2,$3,'PIX')",[one.id,partial.id,profile.id]))
 await db.query("select barber_save_package($1,$2,'Parcial atualizado',5000,2,array[$3]::uuid[],null)",[one.id,partial.id,service.id])
 assert.equal((await db.query("select active from barber_package_plans where id=$1",[partial.id])).rows[0].active,false)
 assert.deepEqual((await db.query("select name,price_cents,credits from barber_package_sales where id=$1",[partialSale.id])).rows[0],{name:"Parcial",price_cents:4000,credits:1})
 await assert.rejects(db.query("select barber_set_package_active($1,$2,true)",[two.id,partial.id]),{code:"42501"})
 await elapsed(multi.id,5)
 await assert.rejects(db.query("update barber_appointments set status='completed',payment_method='PACKAGE' where id=$1",[multi.id]))
 assert.equal((await db.query("select used from barber_package_sales where id=$1",[partialSale.id])).rows[0].used,0)
 await db.query("update barber_appointments set status='completed',payment_method='PIX' where id=$1",[multi.id])
 const payroll=(await db.query("select barber_payroll_overview($1,current_date) p",[one.id])).rows[0].p
 assert.equal(payroll.staff[0].salary_cents,150000);assert.equal(payroll.staff[0].commission_cents,2600)
 await db.query("select barber_record_payroll_payment($1,$2,current_date,current_date,'commission',2600)",[one.id,staff.id])
 const paid=(await db.query("select barber_payroll_overview($1,current_date) p",[one.id])).rows[0].p
 assert.equal(paid.cash_paid,2600);assert.equal(paid.staff[0].commission_paid,2600)
 const finance=(await db.query("select barber_finance_summary($1,current_date) f",[one.id])).rows[0].f
 assert.equal(finance.service_revenue,14500);assert.equal(finance.package_revenue,16000)
 await db.query("insert into barber_expenses(shop_id,description,expense_date,amount_cents) values($1,'Produtos',current_date,1200)",[one.id])
 const ledger=(await db.query("select barber_finance_movements($1,current_date,'all',1) f",[one.id])).rows[0].f
 assert.equal(ledger.rows.filter(row=>row.kind==='service').reduce((sum,row)=>sum+row.amount_cents,0),finance.service_revenue)
 assert.equal(ledger.daily.reduce((sum,row)=>sum+row.income,0),finance.service_revenue+finance.package_revenue)
 assert.equal(ledger.daily.reduce((sum,row)=>sum+row.expense,0),3800)
 const out=(await db.query("select barber_finance_movements($1,current_date,'out',1) f",[one.id])).rows[0].f
 assert.equal(out.total,2);assert.deepEqual(out.rows.map(row=>row.kind).sort(),["commission","expense"])
 assert.equal((await db.query("select barber_finance_movements($1,current_date,'out',2) f",[one.id])).rows[0].f.rows.length,0)
 const expense=out.rows.find(row=>row.kind==="expense")
 await db.query("update barber_expenses set category='Energia elétrica',payment_method='PIX' where id=$1",[expense.id])
 await db.query("insert into barber_expenses(shop_id,description,expense_date,amount_cents,entry_type,category) values($1,'Pomada',current_date,3000,'income','Venda de produtos')",[one.id])
 const categorized=(await db.query("select barber_finance_movements($1,current_date,'category:energia elétrica',1) f",[one.id])).rows[0].f
 assert.equal(categorized.total,1)
 assert.equal(categorized.rows[0].payment_method,"PIX")
 assert.equal(categorized.daily.reduce((sum,row)=>sum+row.income,0),finance.service_revenue+finance.package_revenue+3000)
 assert.ok(categorized.category_totals.some(row=>row.category==="Venda de produtos"&&row.amount_cents===3000))
 const customFinance=(await db.query("select barber_finance_summary($1,current_date) f",[one.id])).rows[0].f
 assert.equal(customFinance.manual_revenue,3000)
 assert.equal(customFinance.expenses,1200)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customerUser])
 await assert.rejects(db.query("select barber_finance_summary($1,current_date)",[one.id]))
 await assert.rejects(db.query("select barber_finance_movements($1,current_date,'all',1)",[one.id]),{code:"42501"})
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 const fullPlan=(await db.query("select barber_save_package($1,null,'Completo',10000,2,$2,true) id",[one.id,multiServices])).rows[0]
 const fullSale=(await db.query("select barber_sell_package($1,$2,$3,'PIX') id",[one.id,fullPlan.id,profile.id])).rows[0]
 const multiPackage=(await db.query("select barber_book_services($1,$2,$3,$4,$5) id",[one.id,profile.id,multiServices,staff.id,multiSlots[4].slot])).rows[0]
 await elapsed(multiPackage.id,4)
 await db.query("update barber_appointments set status='completed',payment_method='PACKAGE' where id=$1",[multiPackage.id])
 const used=(await db.query("select sum(used)::int total from barber_package_sales where id in ($1,$2)",[partialSale.id,fullSale.id])).rows[0].total
 assert.equal(used,2)
 await db.query("select barber_set_package_active($1,$2,true)",[one.id,partial.id])
 assert.equal((await db.query("select active from barber_package_plans where id=$1",[partial.id])).rows[0].active,true)
 const updatedFinance=(await db.query("select barber_finance_summary($1,current_date) f",[one.id])).rows[0].f
 assert.equal(updatedFinance.service_revenue,14500);assert.equal(updatedFinance.package_revenue,26000)
 const past=(await db.query("select now()-interval '2 hours' as t")).rows[0].t
 await assert.rejects(db.query("select barber_book_services($1,$2,$3,$4,$5)",[one.id,profile.id,multiServices,staff.id,past]))
 await assert.rejects(db.query("insert into barber_appointments(shop_id,customer_id,service_id,service_ids,staff_id,starts_at,ends_at,price_cents,recorded_manually) values($1,$2,$3,array[$3]::uuid[],$4,$5,$5::timestamptz+interval '1 hour',1,true)",[one.id,profile.id,service.id,staff.id,past]))
 const barberUser="44444444-4444-4444-8444-444444444444"
 await db.exec("reset role")
 await db.query("insert into auth.users values($1,'barber@example.invalid',now())",[barberUser])
 await db.exec("set role authenticated")
 await assert.rejects(db.query("select barber_save_team_access($1,'barber@example.invalid','barber',null)",[one.id]),{code:"42501"})
 await db.query("select barber_save_team_access($1,'barber@example.invalid','barber',$2)",[one.id,staff.id])
 const another=(await db.query("insert into barber_staff(shop_id,name) values($1,'Outro profissional') returning id",[one.id])).rows[0]
 const otherCustomer=(await db.query("insert into barber_customers(shop_id,name) values($1,'Outro cliente') returning id",[one.id])).rows[0]
 const otherAppointment=(await db.query("select barber_book_services($1,$2,$3,$4,$5) id",[one.id,otherCustomer.id,[service.id],another.id,at("16:00")])).rows[0]
 const {rows:[leave]}=await db.query("select (current_date+9)::text as day, ((current_date+9)::timestamp at time zone 'America/Fortaleza') as begins, ((current_date+10)::timestamp at time zone 'America/Fortaleza') as ends")
 await db.query("select barber_save_special_day($1,$2,true,'09:00','19:00','Teste de folga')",[one.id,leave.day])
 await db.query("select barber_add_schedule_block($1,$2,$3,$4,'Outra folga')",[one.id,another.id,leave.begins,leave.ends])
 const {rows:[otherBlock]}=await db.query("select id from barber_schedule_blocks where staff_id=$1",[another.id])
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[barberUser])
 assert.equal((await db.query("select barber_my_staff($1) id",[one.id])).rows[0].id,staff.id)
 assert.equal((await db.query("select id from barber_appointments where id=$1",[otherAppointment.id])).rows.length,0)
 assert.equal((await db.query("select id from barber_customers where id=$1",[otherCustomer.id])).rows.length,0)
 assert.equal((await db.query("select id from barber_staff where id=$1",[another.id])).rows.length,0)
 await assert.rejects(db.query("select barber_save_team_access($1,'barber@example.invalid','manager',null)",[one.id]),{code:"42501"})
 await assert.rejects(db.query("select barber_set_appointment_status($1,$2,'cancelled',null)",[one.id,otherAppointment.id]),{code:"42501"})
 await assert.rejects(db.query("select barber_finance_summary($1,current_date)",[one.id]),{code:"42501"})
 await assert.rejects(db.query("select barber_add_schedule_block($1,$2,$3,$4,'Acesso indevido')",[one.id,another.id,leave.begins,leave.ends]),{code:"42501"})
 await assert.rejects(db.query("select barber_remove_schedule_block($1,$2)",[one.id,otherBlock.id]),{code:"42501"})
 const publicSlots=()=>db.query("select barber_multi_public_slots('loja-a',array[$1]::uuid[],$2,$3)",[service.id,staff.id,leave.day])
 assert.ok((await publicSlots()).rows.length>0)
 await db.query("select barber_add_schedule_block($1,$2,$3,$4,'Folga')",[one.id,staff.id,leave.begins,leave.ends])
 assert.equal((await publicSlots()).rows.length,0)
 const {rows:[ownBlock]}=await db.query("select id from barber_schedule_blocks where staff_id=$1 and starts_at=$2",[staff.id,leave.begins])
 await db.query("select barber_remove_schedule_block($1,$2)",[one.id,ownBlock.id])
 assert.ok((await publicSlots()).rows.length>0)
 await assert.rejects(db.query("select barber_record_completed($1,$2,null,null,null,$3,$4,$5,'PIX')",[one.id,profile.id,multiServices,another.id,past]))
 await assert.rejects(db.query("select barber_record_completed($1,$2,null,null,null,$3,$4,now()+interval '1 day','PIX')",[one.id,profile.id,multiServices,staff.id]))
 const manual=(await db.query("select barber_record_completed($1,$2,null,null,null,$3,$4,$5,'PIX') id",[one.id,profile.id,multiServices,staff.id,past])).rows[0]
 const recorded=(await db.query("select status,recorded_manually,completed_at,ends_at from barber_appointments where id=$1",[manual.id])).rows[0]
 assert.equal(recorded.status,"completed");assert.equal(recorded.recorded_manually,true);assert.equal(new Date(recorded.completed_at).getTime(),new Date(recorded.ends_at).getTime())
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 assert.equal((await db.query("select id from barber_appointments where id=$1",[otherAppointment.id])).rows.length,1)
 await db.query("select barber_save_team_access($1,'barber@example.invalid','reception',null)",[one.id])
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[barberUser])
 assert.equal((await db.query("select id from barber_appointments where id=$1",[otherAppointment.id])).rows.length,1)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 await db.query("select barber_revoke_member($1,$2)",[one.id,barberUser])
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[barberUser])
 assert.equal((await db.query("select id from barber_appointments where id=$1",[otherAppointment.id])).rows.length,0)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 const monthBefore=(await db.query("select barber_finance_summary($1,current_date) f",[one.id])).rows[0].f
 await elapsed(quick.id,3)
 await db.query("select barber_set_appointment_status($1,$2,'no_show',null)",[one.id,quick.id])
 assert.deepEqual((await db.query("select barber_finance_summary($1,current_date) f",[one.id])).rows[0].f,monthBefore)
 const existingUser="55555555-5555-4555-8555-555555555555"
 const manualCustomer=(await db.query("insert into barber_customers(shop_id,name,phone,email) values($1,'Cliente existente','85912345678','EXISTENTE@example.invalid') returning id",[one.id])).rows[0]
 await assert.rejects(db.query("insert into barber_customers(shop_id,name,phone,email) values($1,'Duplicado','+55 (85) 91234-5678','outro@example.invalid')",[one.id]))
 await assert.rejects(db.query("insert into barber_customers(shop_id,name,email) values($1,'Duplicado',' existente@example.invalid ')",[one.id]))
 const newPlan=(await db.query("select barber_save_package($1,null,'Mensal',9000,4,array[$2]::uuid[],true) id",[one.id,service.id])).rows[0]
 await db.exec("reset role")
 await db.query("insert into auth.users values($1,'existente@example.invalid',now())",[existingUser])
 await db.exec("set role authenticated")
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[existingUser])
 assert.equal((await db.query("select barber_link_customer_email('loja-a') id")).rows[0].id,manualCustomer.id)
 assert.equal((await db.query("select barber_register_customer('loja-a','Cliente existente','85912345678') id")).rows[0].id,manualCustomer.id)
 const subscription=(await db.query("select barber_request_package('loja-a',$1) id",[newPlan.id])).rows[0].id
 assert.equal((await db.query("select barber_request_package('loja-a',$1) id",[newPlan.id])).rows[0].id,subscription)
 assert.equal((await db.query("select barber_customer_subscriptions('loja-a') s")).rows[0].s[0].status,"pending")
 await assert.rejects(db.query("select barber_confirm_package_subscription($1,$2,'PIX')",[one.id,subscription]))
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 assert.deepEqual((await db.query("select barber_finance_summary($1,current_date) f",[one.id])).rows[0].f,monthBefore)
 await db.query("select barber_set_package_active($1,$2,false)",[one.id,newPlan.id])
 const confirmed=(await db.query("select barber_confirm_package_subscription($1,$2,'PIX') id",[one.id,subscription])).rows[0].id
 assert.equal((await db.query("select barber_confirm_package_subscription($1,$2,'PIX') id",[one.id,subscription])).rows[0].id,confirmed)
 await db.query("select barber_set_package_active($1,$2,true)",[one.id,newPlan.id])
 assert.equal((await db.query("select barber_finance_summary($1,current_date) f",[one.id])).rows[0].f.package_revenue,monthBefore.package_revenue+9000)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[existingUser])
 const activeSubscription=(await db.query("select barber_customer_subscriptions('loja-a') s")).rows[0].s[0]
 assert.equal(activeSubscription.status,"active");assert.equal(activeSubscription.credits,4);assert.equal(activeSubscription.used,0)
 await db.query("select barber_cancel_customer_subscription('loja-a',$1)",[subscription])
 assert.equal((await db.query("select barber_customer_subscriptions('loja-a') s")).rows[0].s[0].status,"cancelled")
 assert.equal((await db.query("select barber_request_package('loja-a',$1) id",[newPlan.id])).rows[0].id,subscription)
 await db.exec("reset role")
 await db.query("update public.barber_package_sales set expires_at=now()-interval '1 second' where id=$1",[confirmed])
 await db.exec("set role authenticated")
 assert.equal((await db.query("select barber_customer_subscriptions('loja-a') s")).rows[0].s[0].status,"expired")
 assert.equal((await db.query("select barber_request_package('loja-a',$1) id",[newPlan.id])).rows[0].id,subscription)
 assert.equal((await db.query("select barber_customer_subscriptions('loja-a') s")).rows[0].s[0].status,"pending")
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 const renewal=(await db.query("select barber_confirm_package_subscription($1,$2,'CASH') id",[one.id,subscription])).rows[0].id
 assert.notEqual(renewal,confirmed)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[existingUser])
 assert.equal((await db.query("select barber_customer_subscriptions('loja-a') s")).rows[0].s[0].used,0)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[customerUser])
 assert.ok(!(await db.query("select barber_customer_subscriptions('loja-a') s")).rows[0].s.some(s=>s.id===subscription))
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a])
 const {rows:[tomorrow]}=await db.query("select (((now() at time zone 'America/Fortaleza')::date+1)::text) as day")
 await db.query("select barber_save_special_day($1,$2,true,'09:00','19:00','Teste de lembrete')",[one.id,tomorrow.day])
 const {rows:[reminded]}=await db.query("select barber_book_services($1,$2,$3,$4,$5) id",[one.id,profile.id,[service.id],staff.id,tomorrow.day+"T13:00:00-03:00"])
 await assert.rejects(db.query("select * from barber_due_appointment_reminders()"),{code:"42501"})
 await db.exec("reset role; set role service_role")
 const {rows:[pendingReminder]}=await db.query("select * from barber_due_appointment_reminders() where id=$1",[reminded.id])
 assert.equal(pendingReminder.email,"customer@example.invalid")
 await db.query("select barber_mark_appointment_reminded($1,$2)",[pendingReminder.id,pendingReminder.starts_at])
 await db.query("select barber_mark_appointment_reminded($1,$2)",[pendingReminder.id,pendingReminder.starts_at])
 assert.equal((await db.query("select * from barber_due_appointment_reminders() where id=$1",[reminded.id])).rows.length,0)
 await db.exec("reset role")
 await db.query("select barber_sync($1,false)",[one.id])
 await db.exec("set role authenticated")
 assert.equal((await db.query("select * from barber_appointments")).rows.length,0)
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b])
 await db.query("select barber_claim('hash-b')")
 assert.equal((await db.query("select * from barber_customers")).rows.length,0)
 }finally{await db.close()}
})

