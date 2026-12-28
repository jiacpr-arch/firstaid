-- ทดสอบ firstaid-promptpay-slips.sql กับฐานข้อมูล **ในเครื่องเท่านั้น** (ห้ามรันบน production) — ROLLBACK ตอนจบ
--   psql -v ON_ERROR_STOP=1 -f supabase/firstaid-promptpay-slips.test.sql <ฐานข้อมูลที่มี lesson_entitlements (รวม expires_at),
--   บทบาท anon/authenticated/service_role และรัน firstaid-promptpay-slips.sql แล้ว>
\set ON_ERROR_STOP on
begin;

create function pg_temp.lid(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.slip(p_key text, p_owner uuid, p_session text, p_ref text, p_more jsonb default '{}') returns jsonb language sql as $$
  select firstaid_promptpay_slip('submit', jsonb_build_object(
    'buyerKey', p_key, 'ownerId', p_owner, 'sessionId', p_session, 'paymentIntent', 'pi_' || p_session, 'reference', p_ref, 'amountThb', 59,
    'ipHash', 'ip', 'slipPath', 'firstaid/' || gen_random_uuid() || '.jpg', 'item', case when p_session is null then null else '{"chapter":2}'::jsonb end) || p_more)
$$;
create function pg_temp.act(p_action text, p_id uuid, p_more jsonb default '{}') returns jsonb language sql as
  $$ select firstaid_promptpay_slip(p_action, jsonb_build_object('id', p_id) || p_more) $$;
-- เหมือน grantPaidSession ใน api/_lib/stripeCheckout.js
create function pg_temp.webhook(p_owner uuid, p_session text) returns void language sql as $$
  insert into lesson_entitlements (learner_id, chapter, source, order_ref, expires_at) values (p_owner, 2, 'stripe', 'stripe:' || p_session, null)
  on conflict (learner_id, chapter) do update set source = 'stripe', order_ref = excluded.order_ref, expires_at = null
$$;
create function pg_temp.has(p_owner uuid) returns text language sql as
  $$ select order_ref from lesson_entitlements where learner_id = p_owner and chapter = 2 and (expires_at is null or expires_at > now()) $$;

do $$
declare r jsonb; v_id uuid; a uuid := pg_temp.lid(1); b uuid := pg_temp.lid(2); c uuid := pg_temp.lid(3); d uuid := pg_temp.lid(4); e uuid := pg_temp.lid(5);
  g uuid := pg_temp.lid(6); h uuid := pg_temp.lid(7); n int;
begin
  -- เลขตรง: เปิดทันที, ส่งซ้ำไม่เพิ่ม, webhook ทีหลังไม่ซ้ำ
  r := pg_temp.slip('learner:a', a, 'cs_a', '11111111111'); v_id := (r->>'id')::uuid;
  assert r->>'status' = 'waiting' and pg_temp.has(a) = 'stripe:cs_a', 'opens';
  assert (select opened and previous is null from firstaid_promptpay_slips where id = v_id), 'opened by this slip';
  assert (pg_temp.slip('learner:a', a, 'cs_a', '11111111111')->>'existing')::boolean and (select count(*) from firstaid_promptpay_slips) = 1, 'same slip again';
  perform pg_temp.webhook(a, 'cs_a');
  assert (select count(*) from lesson_entitlements) = 1, 'webhook after the slip adds nothing';

  assert pg_temp.act('get', v_id)->>'stripe_session_id' = 'cs_a' and not pg_temp.act('get', v_id) ? 'ip_hash'
    and jsonb_array_length(firstaid_promptpay_slip('list')) = 1, 'staff can read';

  -- ค้างได้ครั้งละใบ, เลข/checkout หนึ่งเปิดครั้งเดียว, เลขไม่ตรงไม่เปิดอะไร
  assert pg_temp.slip('learner:a', a, 'cs_a2', '22222222222')->>'reason' = 'another_waiting', 'one unconfirmed slip per buyer';
  assert pg_temp.slip('user:a', a, 'cs_a3', '22222222223')->>'reason' = 'another_waiting', 'also by owner';
  assert pg_temp.slip('learner:b', b, 'cs_b', '11111111111')->>'reason' = 'reference_used', 'reference opens once';
  assert pg_temp.slip('learner:b', b, 'cs_a', '33333333333')->>'reason' = 'reference_used', 'checkout opens once';
  assert pg_temp.slip('learner:c', c, null, '44444444444')->>'status' = 'unmatched', 'no match';
  assert (select count(*) from lesson_entitlements) = 1, 'nothing else opened';

  -- เอาคืน แล้วเงินเข้าทีหลังเปิดใหม่ได้
  assert (pg_temp.act('review', v_id, '{"decision":"reject","by":"staff","note":"fake"}')->>'ok')::boolean and pg_temp.has(a) is null, 'taken back';
  assert pg_temp.slip('learner:a', a, 'cs_a', '11111111111')->>'reason' = 'rejected_before', 'rejected slip cannot reopen';
  assert exists (select 1 from jsonb_array_elements(firstaid_promptpay_slip('due')) x where x->>'id' = v_id::text and x->>'email' = 'false'), 'still checked, never emailed';
  perform pg_temp.webhook(a, 'cs_a'); perform pg_temp.act('settled', v_id);
  assert pg_temp.has(a) is not null and (select status from firstaid_promptpay_slips where id = v_id) = 'confirmed', 'money after a rejection opens it again';

  -- โค้ดที่มีวันหมดอายุ: สลิปเปิดทับเป็นถาวร เอาคืนแล้วได้ของเดิมกลับ
  insert into lesson_entitlements (learner_id, chapter, source, order_ref, expires_at) values (d, 2, 'voucher', 'V1', now() + interval '5 days');
  r := pg_temp.slip('learner:d', d, 'cs_d', '55555555555');
  assert (select expires_at is null from lesson_entitlements where learner_id = d), 'permanent';
  perform pg_temp.act('review', (r->>'id')::uuid, '{"decision":"reject"}');
  assert (select source = 'voucher' and order_ref = 'V1' and expires_at > now() from lesson_entitlements where learner_id = d), 'old access restored';

  -- มีสิทธิ์ถาวรอยู่แล้ว หรือมีการซื้ออื่นมาทับ: เอาคืนไม่กระทบ
  perform pg_temp.webhook(e, 'cs_old');
  r := pg_temp.slip('learner:e', e, 'cs_e', '66666666666');
  assert r->>'status' = 'waiting' and not (select opened from firstaid_promptpay_slips where id = (r->>'id')::uuid), 'already owned';
  perform pg_temp.act('review', (r->>'id')::uuid, '{"decision":"reject"}');
  assert pg_temp.has(e) = 'stripe:cs_old', 'paid access untouched';
  r := pg_temp.slip('learner:b', b, 'cs_b2', '66666666667');
  perform pg_temp.webhook(b, 'cs_b_paid');
  perform pg_temp.act('review', (r->>'id')::uuid, '{"decision":"reject"}');
  assert pg_temp.has(b) = 'stripe:cs_b_paid', 'later purchase untouched';

  -- guest: เปิดให้บัญชีที่ล็อกอิน บัญชีเดียว และค้างได้ใบเดียว
  r := pg_temp.slip('phone:0810000001', null, 'cs_g', '77777777777', '{"guest":true}'); v_id := (r->>'id')::uuid;
  assert r->>'status' = 'waiting' and not exists (select 1 from lesson_entitlements where order_ref = 'stripe:cs_g'), 'guest waits for login';
  assert firstaid_promptpay_slip('claimable', '{"sessionId":"cs_g"}')->>'status' = 'ok' and firstaid_promptpay_slip('claimable', '{"sessionId":"cs_zz"}')->>'status' = 'none';
  assert firstaid_promptpay_slip('claim', jsonb_build_object('sessionId', 'cs_g', 'ownerId', g))->>'status' = 'ok' and pg_temp.has(g) = 'stripe:cs_g', 'guest opens';
  assert firstaid_promptpay_slip('claim', jsonb_build_object('sessionId', 'cs_g', 'ownerId', h))->>'status' = 'claimed' and pg_temp.has(h) is null, 'one account only';
  perform pg_temp.slip('phone:0810000002', null, 'cs_g2', '77777777778', '{"guest":true,"item":{"chapter":3}}');
  assert firstaid_promptpay_slip('claim', jsonb_build_object('sessionId', 'cs_g2', 'ownerId', g))->>'status' = 'busy'
    and not exists (select 1 from lesson_entitlements where learner_id = g and chapter = 3), 'one waiting slip per account';
  assert (pg_temp.act('review', v_id, '{"decision":"close"}')->>'ok')::boolean and pg_temp.has(g) = 'stripe:cs_g', 'closing keeps access';
  assert not (pg_temp.act('review', v_id, '{"decision":"reject"}')->>'ok')::boolean, 'closed stays closed';
  assert firstaid_promptpay_slip('claim', jsonb_build_object('sessionId', 'cs_g2', 'ownerId', g))->>'status' = 'ok', 'next one opens';

  -- เปิดไม่สำเร็จ: สลิปไม่หาย
  r := pg_temp.slip('learner:c', c, 'cs_c', '88888888888', '{"item":{"chapter":99}}');
  assert r->>'status' = 'unmatched' and r->>'reason' = 'open_failed', 'failed grant keeps the slip';

  -- เมลถึง Stripe: หลัง 30 นาที ครั้งเดียว
  r := pg_temp.slip('learner:h', h, 'cs_h', '99999999999'); v_id := (r->>'id')::uuid;
  assert not (pg_temp.act('email_claim', v_id)->>'ok')::boolean, 'not before 30 minutes';
  update firstaid_promptpay_slips set created_at = now() - interval '31 minutes' where id = v_id;
  assert (pg_temp.act('email_claim', v_id)->>'ok')::boolean and not (pg_temp.act('email_claim', v_id)->>'ok')::boolean, 'one sender';
  perform pg_temp.act('emailed', v_id, '{"ok":true}');
  update firstaid_promptpay_slips set email_claimed_at = now() - interval '1 hour' where id = v_id;
  assert not (pg_temp.act('email_claim', v_id)->>'ok')::boolean, 'once per slip';

  for n in 1..5 loop perform pg_temp.slip('learner:f', null, null, '1234567890' || n, '{"ipHash":"f"}'); end loop;
  assert (firstaid_promptpay_slip('prepare', '{"buyerKey":"learner:f","ipHash":"new"}')->>'limited')::boolean, 'rate limit';
  assert not (firstaid_promptpay_slip('prepare', '{"buyerKey":"learner:z","ipHash":"new"}')->>'limited')::boolean;
  begin
    perform pg_temp.slip('learner:z', null, null, '12345678', '{"slipPath":"hub/x.jpg"}');
    raise exception 'accepted a file outside firstaid/';
  exception when others then assert sqlerrm = 'bad slip path', sqlerrm; end;

  -- เข้าถึงได้เฉพาะ service_role
  assert (select relrowsecurity from pg_class where oid = 'public.firstaid_promptpay_slips'::regclass);
  assert not has_table_privilege('anon', 'public.firstaid_promptpay_slips', 'select') and not has_table_privilege('authenticated', 'public.firstaid_promptpay_slips', 'select');
  assert not has_function_privilege('anon', 'public.firstaid_promptpay_slip(text,jsonb)', 'execute') and not has_function_privilege('authenticated', 'public.firstaid_promptpay_slip(text,jsonb)', 'execute');
  assert not has_function_privilege('authenticated', 'public.firstaid_promptpay_slip_open(public.firstaid_promptpay_slips,uuid)', 'execute');
  assert not has_function_privilege('authenticated', 'public.firstaid_promptpay_slip_undo(public.firstaid_promptpay_slips)', 'execute');
  assert has_function_privilege('service_role', 'public.firstaid_promptpay_slip(text,jsonb)', 'execute');
  raise notice 'firstaid-promptpay-slips: all checks passed';
end $$;
rollback;
