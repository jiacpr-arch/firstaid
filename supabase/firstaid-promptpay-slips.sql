-- สลิปพร้อมเพย์: "โอนแล้ว แต่เว็บยังไม่ปลดล็อก" (ดู CLAUDE.md หัวข้อ "สลิปพร้อมเพย์")
-- Target project: tpoiyykbgsgnrdwzgzvn (public, ที่เดียวกับ lesson_entitlements) — รันก่อน deploy โค้ด
-- เพิ่มของใหม่อย่างเดียว ไม่แตะตาราง/ฟังก์ชันเดิม รันซ้ำได้ · เข้าถึงได้เฉพาะ service role (RLS เปิด ไม่มี policy)
-- รูปสลิปอยู่ใน bucket `slips` ที่มีอยู่แล้ว (private ใช้ร่วมกับ jia-learning-hub) ใต้โฟลเดอร์ firstaid/ — ไฟล์นี้ไม่แก้ bucket
-- กติกาเดียวกับ acls-emr supabase-cleanup/promptpay-slips.sql (คนละฐานข้อมูล จึงเป็นคนละตาราง)
--
-- status: waiting   เลขตรงกับ QR, เปิดสิทธิ์แล้ว (guest = เปิดตอนล็อกอิน), Stripe ยังไม่ยืนยันยอด
--         unmatched เลขไม่ตรง หรือเปิดเองไม่ได้ (มีสลิปค้างอยู่แล้ว ฯลฯ) — ไม่เปิดอะไร รอทีมงาน
--         confirmed Stripe ยืนยันยอดแล้ว · closed ทีมงานปิดเรื่อง (สิทธิ์คงอยู่) · rejected สลิปไม่จริง (เอาสิทธิ์คืนแล้ว)

create table if not exists public.firstaid_promptpay_slips (
  id uuid primary key default gen_random_uuid(),
  buyer_key text not null,                  -- learner:<id> | user:<auth user id> | phone:<เบอร์ที่บันทึกตอนซื้อ>
  owner_id uuid,                            -- learner_id ที่ได้สิทธิ์ (guest = ใส่ตอน claim)
  buyer_name text,
  buyer_phone text,
  stripe_session_id text,
  payment_intent text,
  reference text not null check (reference ~ '^[0-9A-Z]{6,40}$'),
  amount_thb integer,
  item jsonb,                               -- สิ่งที่ซื้อ: {chapter} (0 = ทั้งคอร์ส)
  slip_path text not null,
  status text not null check (status in ('waiting', 'unmatched', 'confirmed', 'closed', 'rejected')),
  opened boolean not null default false,    -- สิทธิ์ถูกเปิดโดยสลิปใบนี้ (เอาคืนได้เฉพาะส่วนนี้)
  previous jsonb,                           -- แถว lesson_entitlements เดิมก่อนสลิปเปิดทับ (คืนให้ตอนเอาสิทธิ์คืน)
  reason text,                              -- ทำไมถึงไม่เปิดให้ทั้งที่เลขตรง
  ip_hash text,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  email_claimed_at timestamptz,
  emailed_at timestamptz,
  email_failed_at timestamptz,
  confirmed_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text,
  review_note text
);
create index if not exists firstaid_promptpay_slips_status_idx on public.firstaid_promptpay_slips (status, created_at desc);
create index if not exists firstaid_promptpay_slips_buyer_idx on public.firstaid_promptpay_slips (buyer_key, created_at desc);
create index if not exists firstaid_promptpay_slips_ip_idx on public.firstaid_promptpay_slips (ip_hash, created_at desc);
-- เลขอ้างอิงหนึ่งเลข และ checkout หนึ่งรายการ เปิดสิทธิ์ได้ครั้งเดียว
create unique index if not exists firstaid_promptpay_slips_reference_uidx on public.firstaid_promptpay_slips (reference) where status in ('waiting', 'confirmed', 'closed');
create unique index if not exists firstaid_promptpay_slips_session_uidx on public.firstaid_promptpay_slips (stripe_session_id) where status in ('waiting', 'confirmed', 'closed');
alter table public.firstaid_promptpay_slips enable row level security;
revoke all on public.firstaid_promptpay_slips from public, anon, authenticated;
grant all on public.firstaid_promptpay_slips to service_role;

-- ปลดล็อกถาวรเหมือน webhook (order_ref = Checkout Session id เดิม webhook ที่มาทีหลังจึง upsert ทับแถวเดียวกัน ไม่ให้ซ้ำ)
-- แล้วจดว่าสลิปใบนี้เป็นคนเปิดหรือไม่ — มีสิทธิ์ถาวรของหมวดนี้อยู่แล้ว = ไม่แตะแถวเดิม
create or replace function public.firstaid_promptpay_slip_open(s public.firstaid_promptpay_slips, p_owner uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_prev lesson_entitlements; v_chapter int := (s.item->>'chapter')::int;
begin
  if p_owner is null or v_chapter is null then raise exception 'no owner or chapter'; end if;
  select * into v_prev from lesson_entitlements where learner_id = p_owner and chapter = v_chapter for update;
  if v_prev.learner_id is not null and v_prev.expires_at is null then return; end if;
  insert into lesson_entitlements (learner_id, chapter, source, order_ref, expires_at)
    values (p_owner, v_chapter, 'stripe', 'stripe:' || s.stripe_session_id, null)
    on conflict (learner_id, chapter) do update set source = excluded.source, order_ref = excluded.order_ref, expires_at = null;
  update firstaid_promptpay_slips set opened = true, previous = case when v_prev.learner_id is not null then to_jsonb(v_prev) end where id = s.id;
end $$;
revoke all on function public.firstaid_promptpay_slip_open(public.firstaid_promptpay_slips, uuid) from public, anon, authenticated;

-- เอาคืนเฉพาะที่สลิปใบนี้เปิด แล้วคืนสิทธิ์เดิม (เช่น โค้ดที่มีวันหมดอายุ) — แถวที่ถูกเปลี่ยนเป็นการซื้ออื่นไปแล้วไม่แตะ
create or replace function public.firstaid_promptpay_slip_undo(s public.firstaid_promptpay_slips) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from lesson_entitlements
    where learner_id = s.owner_id and chapter = (s.item->>'chapter')::int and order_ref = 'stripe:' || s.stripe_session_id;
  if found and s.previous is not null then
    insert into lesson_entitlements select * from jsonb_populate_record(null::lesson_entitlements, s.previous);
  end if;
end $$;
revoke all on function public.firstaid_promptpay_slip_undo(public.firstaid_promptpay_slips) from public, anon, authenticated;

-- ทุกการตัดสินใจอยู่ที่นี่ (api/_lib/promptpaySlip.js เรียก)
create or replace function public.firstaid_promptpay_slip(p_action text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s firstaid_promptpay_slips;
  v_key text := p->>'buyerKey';
  v_owner uuid := (p->>'ownerId')::uuid;
  v_session text := p->>'sessionId';
  v_ref text := p->>'reference';
  v_why text;
  v_rows jsonb;
begin
  if p_action = 'prepare' then
    return jsonb_build_object('limited',
      (select count(*) from firstaid_promptpay_slips where buyer_key = v_key and created_at > now() - interval '1 hour') >= 5
      or (select count(*) from firstaid_promptpay_slips where ip_hash = p->>'ipHash' and created_at > now() - interval '1 hour') >= 10);
  end if;

  if p_action in ('submit', 'claim', 'review') then
    perform pg_advisory_xact_lock(hashtextextended('firstaid-promptpay-slip', 0));
  end if;

  if p_action = 'submit' then
    if coalesce(p->>'slipPath', '') !~ '^firstaid/[0-9a-f-]{36}\.(jpg|png|webp)$' then raise exception 'bad slip path'; end if;
    if v_session is not null then
      select * into s from firstaid_promptpay_slips where stripe_session_id = v_session and status in ('waiting', 'confirmed', 'closed');
      if s.id is not null and s.buyer_key = v_key and s.reference = v_ref then
        return jsonb_build_object('id', s.id, 'status', s.status, 'existing', true);
      end if;
      v_why := case
        when exists (select 1 from firstaid_promptpay_slips where status = 'rejected' and stripe_session_id = v_session) then 'rejected_before'
        when s.id is not null or exists (select 1 from firstaid_promptpay_slips where reference = v_ref and status in ('waiting', 'confirmed', 'closed')) then 'reference_used'
        when exists (select 1 from firstaid_promptpay_slips where status = 'waiting' and (buyer_key = v_key or owner_id = v_owner)) then 'another_waiting' end;
    end if;
    insert into firstaid_promptpay_slips (buyer_key, owner_id, buyer_name, buyer_phone, stripe_session_id, payment_intent, reference, amount_thb, item, slip_path, status, reason, ip_hash)
      values (v_key, v_owner, p->>'name', p->>'phone', v_session, p->>'paymentIntent', v_ref, (p->>'amountThb')::int,
        nullif(p->'item', 'null'::jsonb), p->>'slipPath', case when v_session is not null and v_why is null then 'waiting' else 'unmatched' end, v_why, p->>'ipHash')
      returning * into s;
    if s.status = 'waiting' and (p->>'guest') is distinct from 'true' then
      begin
        perform firstaid_promptpay_slip_open(s, v_owner);
      exception when others then  -- สลิปต้องไม่หาย: ให้ทีมงานจัดการต่อ
        raise warning 'promptpay slip open failed: %', sqlerrm;
        update firstaid_promptpay_slips set status = 'unmatched', reason = 'open_failed' where id = s.id returning * into s;
      end;
    end if;
    return jsonb_build_object('id', s.id, 'status', s.status, 'reason', s.reason);
  end if;

  -- guest: สลิปของ checkout นี้ (session id มาจาก cookie HttpOnly) ใช้เปิดสิทธิ์ให้บัญชีที่ login ได้ไหม
  if p_action in ('claimable', 'claim') then
    select * into s from firstaid_promptpay_slips where stripe_session_id = v_session and status in ('waiting', 'closed') for update;
    if s.id is null then return jsonb_build_object('status', 'none'); end if;
    if p_action = 'claimable' then return jsonb_build_object('status', 'ok'); end if;
    if v_owner is null then raise exception 'no owner'; end if;
    if s.owner_id is not null and s.owner_id <> v_owner then return jsonb_build_object('status', 'claimed'); end if;
    if s.owner_id is null then
      -- บัญชีเดียวค้างได้ครั้งละใบ แม้ซื้อแบบ guest ด้วยหลายเบอร์
      if s.status = 'waiting' and exists (select 1 from firstaid_promptpay_slips where status = 'waiting' and id <> s.id and (owner_id = v_owner or buyer_key = 'learner:' || v_owner)) then
        return jsonb_build_object('status', 'busy');
      end if;
      update firstaid_promptpay_slips set owner_id = v_owner where id = s.id;
      perform firstaid_promptpay_slip_open(s, v_owner);
    end if;
    return jsonb_build_object('status', 'ok');
  end if;

  if p_action = 'list' then
    return coalesce((select jsonb_agg(to_jsonb(x) - 'ip_hash' - 'previous' order by x.created_at desc)
      from (select * from firstaid_promptpay_slips where (status = 'waiting' or (status = 'unmatched' and reviewed_at is null)) order by created_at desc limit 100) x), '[]'::jsonb);
  end if;
  if p_action = 'get' then
    return (select to_jsonb(x) - 'ip_hash' - 'previous' from firstaid_promptpay_slips x where x.id = (p->>'id')::uuid);
  end if;

  if p_action = 'review' then
    select * into s from firstaid_promptpay_slips where id = (p->>'id')::uuid for update;
    if s.id is null or not (s.status = 'waiting' or (s.status = 'unmatched' and s.reviewed_at is null)) then return jsonb_build_object('ok', false); end if;
    if coalesce(p->>'decision', '') not in ('close', 'reject') then raise exception 'bad decision'; end if;
    if p->>'decision' = 'reject' and s.opened then perform firstaid_promptpay_slip_undo(s); end if;
    update firstaid_promptpay_slips set
      -- สลิปที่เลขไม่ตรง ปิดแล้วยังเป็น unmatched (มี reviewed_at): ไม่ไปจองเลขอ้างอิงของใคร
      status = case when p->>'decision' = 'reject' then 'rejected' when s.status = 'waiting' then 'closed' else 'unmatched' end,
      opened = s.opened and p->>'decision' <> 'reject',
      reviewed_at = now(), reviewed_by = p->>'by', review_note = left(p->>'note', 500)
      where id = s.id;
    return jsonb_build_object('ok', true);
  end if;

  -- cron ทุก 15 นาที: หมุนเวียนตรวจกับ Stripe ใบที่ไม่ได้ตรวจนานสุดก่อน
  if p_action = 'due' then
    with pick as (
      select id from firstaid_promptpay_slips where stripe_session_id is not null
        and (status = 'waiting' or (status = 'unmatched' and reviewed_at is null and created_at > now() - interval '30 days')
          -- เงินเข้าหลังทีมงานเอาสิทธิ์คืนไปแล้ว: ต้องเปิดให้ใหม่ (guest ที่ผูกบัญชีแล้ว webhook ไม่รู้ว่าเป็นใคร)
          or (status = 'rejected' and reviewed_at > now() - interval '30 days'))
        order by checked_at nulls first, created_at limit 30
    ), hit as (
      update firstaid_promptpay_slips x set checked_at = now() from pick where x.id = pick.id returning x.*
    )
    select jsonb_agg((to_jsonb(h) - 'ip_hash' - 'previous') || jsonb_build_object('email',
      h.status = 'waiting' and h.emailed_at is null and h.email_failed_at is null and h.created_at < now() - interval '30 minutes') order by h.created_at)
      into v_rows from hit h;
    return coalesce(v_rows, '[]'::jsonb);
  end if;
  -- หลาย deployment รัน cron เดียวกันพร้อมกัน: มีตัวเดียวที่ได้ส่งเมล (ค้างเกิน 10 นาทีถือว่าล้ม ส่งใหม่ได้ — Resend กันซ้ำด้วย Idempotency-Key)
  if p_action = 'email_claim' then
    update firstaid_promptpay_slips set email_claimed_at = now()
      where id = (p->>'id')::uuid and status = 'waiting' and emailed_at is null and email_failed_at is null
        and created_at < now() - interval '30 minutes' and (email_claimed_at is null or email_claimed_at < now() - interval '10 minutes')
      returning * into s;
    return jsonb_build_object('ok', s.id is not null);
  end if;
  if p_action = 'emailed' then
    update firstaid_promptpay_slips set emailed_at = case when p->>'ok' = 'true' then now() end, email_failed_at = case when p->>'ok' = 'true' then null else now() end
      where id = (p->>'id')::uuid and emailed_at is null;
    return jsonb_build_object('ok', found);
  end if;
  if p_action = 'settled' then
    -- ใบอื่นของ checkout เดียวกันที่ค้างอยู่ก็จบไปด้วย
    update firstaid_promptpay_slips set status = 'confirmed', confirmed_at = now()
      where id = (p->>'id')::uuid and status in ('waiting', 'unmatched', 'rejected')
        and not exists (select 1 from firstaid_promptpay_slips o where o.id <> firstaid_promptpay_slips.id and o.status in ('waiting', 'confirmed', 'closed')
          and (o.stripe_session_id = firstaid_promptpay_slips.stripe_session_id or o.reference = firstaid_promptpay_slips.reference));
    if not found then
      update firstaid_promptpay_slips set reviewed_at = now(), review_note = 'ยอดเข้าแล้ว มีสลิปใบอื่นของรายการเดียวกัน'
        where id = (p->>'id')::uuid and status = 'unmatched';
    end if;
    return jsonb_build_object('ok', true);
  end if;
  raise exception 'bad action';
end $$;
revoke all on function public.firstaid_promptpay_slip(text, jsonb) from public, anon, authenticated;
grant execute on function public.firstaid_promptpay_slip(text, jsonb) to service_role;

-- Undo:
--   drop function public.firstaid_promptpay_slip(text, jsonb); drop function public.firstaid_promptpay_slip_open(public.firstaid_promptpay_slips, uuid);
--   drop function public.firstaid_promptpay_slip_undo(public.firstaid_promptpay_slips); drop table public.firstaid_promptpay_slips;
--   (รูปใน bucket slips โฟลเดอร์ firstaid/ ลบเองใน Dashboard)
