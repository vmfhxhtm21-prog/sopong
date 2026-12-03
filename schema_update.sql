-- ============================================================
-- 소풍 가요! 스키마 업데이트 (schema.sql 을 먼저 실행한 뒤 이어서 Run)
-- 위시리스트, 알림 설정, 장소 추천 페이지용
-- ============================================================

-- 1) 추천한 사람의 닉네임·사진을 보여 주려고 작성자를 profiles 와 연결
alter table spots drop constraint if exists spots_created_by_fkey;
alter table spots add constraint spots_created_by_fkey
  foreign key (created_by) references profiles(id) on delete set null;

-- 2) 내가 올린 장소 삭제 (신청한 팀이 없을 때만)
create policy "내 장소 삭제" on spots for delete to authenticated
  using (created_by = auth.uid() and not exists (select 1 from groups g where g.spot_id = spots.id));

-- 3) 위시리스트
create table wishlist (
  user_id uuid not null references auth.users(id) on delete cascade,
  spot_id bigint not null references spots(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, spot_id)
);
alter table wishlist enable row level security;
create policy "내 위시 조회" on wishlist for select to authenticated using (user_id = auth.uid());
create policy "내 위시 담기" on wishlist for insert to authenticated with check (user_id = auth.uid());
create policy "내 위시 빼기" on wishlist for delete to authenticated using (user_id = auth.uid());

-- 장소별 위시리스트 담은 수 (다른 사람 위시 내용은 못 보고 숫자만 볼 수 있어요)
create or replace function wish_counts() returns table (spot_id bigint, n bigint)
language sql security definer set search_path = public stable as $$
  select w.spot_id, count(*) from wishlist w group by w.spot_id;
$$;
revoke execute on function wish_counts() from public, anon;
grant execute on function wish_counts() to authenticated;

-- 4) 알림 설정
create table settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  notify_match boolean not null default true,   -- 매칭 완료
  notify_chat  boolean not null default true,   -- 새 채팅
  notify_wish  boolean not null default true,   -- 위시리스트 장소에 새 팀
  browser_push boolean not null default false   -- 브라우저 알림창
);
alter table settings enable row level security;
create policy "내 설정 조회" on settings for select to authenticated using (user_id = auth.uid());
create policy "내 설정 추가" on settings for insert to authenticated with check (user_id = auth.uid());
create policy "내 설정 수정" on settings for update to authenticated using (user_id = auth.uid());
