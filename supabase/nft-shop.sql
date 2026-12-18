-- NFT shop. Safe to run again. Does not remove purchases already recorded.
-- Prices must match src/game/nftPrices.ts. A purchase charges that price, stores the
-- ETH address the NFT should be sent to, and keeps the token from being sold twice.

create table if not exists public.nft_prices (
  token text primary key,
  price integer not null check (price > 0)
);

create table if not exists public.nft_redemptions (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  price integer not null check (price > 0),
  eth_address text,
  redeemed_at timestamptz not null default now()
);

alter table public.nft_redemptions add column if not exists eth_address text;
alter table public.nft_redemptions add column if not exists completed_at timestamptz;

-- The first Juice was delivered. Later runs leave an already completed row alone.
update public.nft_redemptions
  set completed_at = coalesce(completed_at, now())
  where token = 'juice-1';

alter table public.nft_prices enable row level security;
alter table public.nft_redemptions enable row level security;
revoke all on public.nft_prices from anon, authenticated;
revoke all on public.nft_redemptions from anon, authenticated;

truncate public.nft_prices;
insert into public.nft_prices (token, price) values
  ('milk-1', 80000),
  ('juice-1', 10000),
  ('juice-2', 10000),
  ('cub-1027', 30000),
  ('cub-1350', 25000),
  ('cub-2331', 25000),
  ('cub-2756', 25000),
  ('cub-3471', 30000),
  ('cub-3931', 25000),
  ('cub-4436', 25000),
  ('cub-12053', 5000),
  ('cub-12074', 5000),
  ('cub-12961', 5000),
  ('cub-13640', 6000),
  ('cub-13930', 5000),
  ('cub-14034', 5000),
  ('cub-14122', 5000),
  ('cub-14298', 5000),
  ('cub-14304', 6000),
  ('cub-14458', 5000),
  ('cub-14472', 5000),
  ('cub-14571', 6000),
  ('cub-16079', 6000),
  ('cub-16462', 5000),
  ('cub-16972', 5000),
  ('cub-16999', 5000),
  ('cub-17100', 6000),
  ('cub-17395', 5000),
  ('cub-17437', 5000),
  ('cub-19302', 5000),
  ('cub-19894', 7000),
  ('cub-20202', 6000),
  ('cub-20985', 5000),
  ('cub-22300', 5000),
  ('cub-22630', 5000),
  ('cub-22974', 6000),
  ('cub-23927', 6000),
  ('cub-27100', 6000),
  ('cub-29573', 5000),
  ('cub-29983', 6000),
  ('cub-30747', 5000);

create or replace function public.nft_shop_sold()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(token order by redeemed_at, token), '[]'::jsonb)
  from public.nft_redemptions;
$$;

create or replace function public.redeem_nft(p_token text, p_eth text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_token text := btrim(coalesce(p_token, ''));
  eth text := lower(btrim(coalesce(p_eth, '')));
  cost integer;
  balance integer;
  banned boolean;
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  select coalesce(p.banned, false) into banned from public.profiles p where p.id = uid;
  if banned then
    return jsonb_build_object('ok', false, 'reason', 'banned');
  end if;
  if eth !~ '^0x[0-9a-f]{40}$' then
    return jsonb_build_object('ok', false, 'reason', 'eth');
  end if;
  select price into cost from public.nft_prices where token = v_token;
  if cost is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if exists (select 1 from public.nft_redemptions where token = v_token) then
    select cub_cash into balance from public.profiles where id = uid;
    return jsonb_build_object('ok', false, 'reason', 'sold', 'cubCash', balance);
  end if;

  select cub_cash into balance from public.profiles where id = uid for update;
  if balance is null or balance < cost then
    return jsonb_build_object('ok', false, 'reason', 'broke', 'cubCash', coalesce(balance, 0));
  end if;

  perform set_config('cub.cash_write', 'allow', true);
  perform set_config('cub.cash_reason', 'Spent: NFT shop - ' || v_token, true);
  update public.profiles
    set cub_cash = cub_cash - cost
    where id = uid and cub_cash >= cost
    returning cub_cash into balance;
  if balance is null then
    return jsonb_build_object('ok', false, 'reason', 'broke');
  end if;

  begin
    insert into public.nft_redemptions (token, user_id, price, eth_address)
    values (v_token, uid, cost, eth);
  exception
    when unique_violation then
      perform set_config('cub.cash_write', 'allow', true);
      perform set_config('cub.cash_reason', 'Refund: NFT shop - ' || v_token, true);
      update public.profiles
        set cub_cash = cub_cash + cost
        where id = uid
        returning cub_cash into balance;
      return jsonb_build_object('ok', false, 'reason', 'sold', 'cubCash', balance);
  end;

  return jsonb_build_object('ok', true, 'cubCash', balance, 'token', v_token);
end;
$$;

create or replace function public.admin_nft_purchases()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.admin_guard();
  return (
    select coalesce(jsonb_agg(item order by item->>'at' desc), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'token', r.token,
        'price', r.price,
        'eth', coalesce(r.eth_address, ''),
        'at', r.redeemed_at,
        'userId', r.user_id,
        'username', coalesce(nullif(p.username, ''), names.username, 'Player'),
        'completed', r.completed_at is not null
      ) as item
      from public.nft_redemptions r
      left join public.profiles p on p.id = r.user_id
      left join auth.users u on u.id = r.user_id
      cross join lateral (
        select left(lower(coalesce(nullif(btrim(u.raw_user_meta_data->>'username'), ''), split_part(coalesce(u.email, ''), '@', 1))), 12) as username
      ) names
    ) rows
  );
end;
$$;

create or replace function public.admin_nft_complete(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := btrim(coalesce(p_token, ''));
begin
  perform public.admin_guard();
  update public.nft_redemptions
    set completed_at = coalesce(completed_at, now())
    where token = v_token;
  if not found then
    raise exception 'No purchase found';
  end if;
end;
$$;

revoke all on function public.nft_shop_sold() from public, anon, authenticated;
revoke all on function public.redeem_nft(text, text) from public, anon, authenticated;
revoke all on function public.admin_nft_purchases() from public, anon, authenticated;
revoke all on function public.admin_nft_complete(text) from public, anon, authenticated;
grant execute on function public.nft_shop_sold() to anon, authenticated;
grant execute on function public.redeem_nft(text, text) to authenticated;
grant execute on function public.admin_nft_purchases() to authenticated;
grant execute on function public.admin_nft_complete(text) to authenticated;
