-- ============================================================
-- 소풍 가요! Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 Run
-- ============================================================

-- 1) 테이블 -----------------------------------------------------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 10),
  age int not null check (age between 1 and 99),
  photo_url text
);

create table spots (
  id bigint generated always as identity primary key,
  emo text not null,
  name text not null check (char_length(name) <= 20),
  region text not null check (char_length(region) <= 20),
  descr text not null check (char_length(descr) <= 100),
  slots text[] not null,
  plays text[] not null default '{}',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table groups (
  id bigint generated always as identity primary key,
  spot_id bigint not null references spots(id) on delete cascade,
  slot text not null,
  play text not null,
  cap int not null check (cap between 2 and 6),
  created_at timestamptz not null default now()
);

create table members (
  id bigint generated always as identity primary key,
  group_id bigint not null references groups(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  size int not null check (size between 1 and 6),   -- 나 + 일행 수
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create table messages (
  id bigint generated always as identity primary key,
  group_id bigint not null references groups(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 100),
  created_at timestamptz not null default now()
);

-- 2) 단톡방 권한 확인 함수: 내가 멤버이고 인원이 모두 찼을 때만 true -------
create or replace function can_chat(gid bigint) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from members m where m.group_id = gid and m.user_id = auth.uid())
     and (select coalesce(sum(size), 0) from members where group_id = gid)
       = (select cap from groups where id = gid);
$$;

-- 3) 매칭 함수: "먼저 만들어진 팀부터" 채우는 규칙을 서버에서 처리 ------------
create or replace function join_group(p_spot bigint, p_slot text, p_play text, p_cap int, p_size int)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  gid bigint;
  minp int;
begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  if not exists (select 1 from profiles where id = uid) then
    raise exception '프로필을 먼저 저장해 주세요';
  end if;

  minp := case p_play when '술래잡기' then 4 when '보물찾기' then 4 when '피구' then 6 else 2 end;
  if p_cap < minp then raise exception '% 는 %명 이상이 필요해요', p_play, minp; end if;
  if p_size < 1 or p_size > p_cap then raise exception '일행이 희망 인원보다 많아요'; end if;
  if not exists (select 1 from spots where id = p_spot and p_slot = any(slots)) then
    raise exception '없는 시간대예요';
  end if;
  if p_play <> '소풍만' and not exists (select 1 from spots where id = p_spot and p_play = any(plays)) then
    raise exception '이 명소에서는 고른 놀이를 할 수 없어요';
  end if;
  if exists (select 1 from members m join groups g on g.id = m.group_id
             where m.user_id = uid and g.spot_id = p_spot and g.slot = p_slot) then
    raise exception '이미 신청한 시간대예요';
  end if;

  -- 같은 조건으로 동시에 들어오면 한 명씩 순서대로 처리 (줄 세우기)
  perform pg_advisory_xact_lock(hashtext(format('%s|%s|%s|%s', p_spot, p_slot, p_play, p_cap)));

  select g.id into gid
    from groups g
   where g.spot_id = p_spot and g.slot = p_slot and g.play = p_play and g.cap = p_cap
     and coalesce((select sum(size) from members where group_id = g.id), 0) + p_size <= g.cap
   order by g.created_at, g.id
   limit 1;

  if gid is null then
    insert into groups (spot_id, slot, play, cap) values (p_spot, p_slot, p_play, p_cap) returning id into gid;
  end if;

  insert into members (group_id, user_id, size) values (gid, uid, p_size);
  return gid;
end $$;

create or replace function leave_group(p_group bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from members where group_id = p_group and user_id = auth.uid();
  delete from groups where id = p_group and not exists (select 1 from members where group_id = p_group);
end $$;

revoke execute on function join_group(bigint, text, text, int, int) from public, anon;
revoke execute on function leave_group(bigint) from public, anon;
grant execute on function join_group(bigint, text, text, int, int) to authenticated;
grant execute on function leave_group(bigint) to authenticated;

-- 4) 접근 규칙 (RLS) : 이걸 켜야 남의 데이터를 함부로 못 건드려요 -----------
alter table profiles enable row level security;
alter table spots    enable row level security;
alter table groups   enable row level security;
alter table members  enable row level security;
alter table messages enable row level security;

create policy "프로필 조회" on profiles for select to authenticated using (true);
create policy "내 프로필 추가" on profiles for insert to authenticated with check (id = auth.uid());
create policy "내 프로필 수정" on profiles for update to authenticated using (id = auth.uid());

create policy "명소 조회" on spots for select to authenticated using (true);
create policy "명소 올리기" on spots for insert to authenticated with check (created_by = auth.uid());

create policy "팀 조회" on groups  for select to authenticated using (true);
create policy "멤버 조회" on members for select to authenticated using (true);
-- groups, members 의 추가·삭제는 join_group / leave_group 함수로만 가능

create policy "채팅 조회" on messages for select to authenticated using (can_chat(group_id));
create policy "채팅 쓰기" on messages for insert to authenticated
  with check (user_id = auth.uid() and can_chat(group_id));

-- 5) 프로필 사진 저장소 -------------------------------------------
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "사진 보기" on storage.objects for select using (bucket_id = 'avatars');
create policy "내 사진 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "내 사진 바꾸기" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- 6) 실시간 알림 켜기 ------------------------------------------------
alter publication supabase_realtime add table messages, members, groups, spots;

-- 7) 시작용 명소 데이터 ------------------------------------------------
insert into spots (emo, name, region, descr, slots, plays) values
('🌸','올림픽공원 벚꽃길','서울 송파구','넓은 잔디밭과 벚꽃 터널이 있어 돗자리 펴기 좋아요.','{"토 10:00","토 14:00","일 10:00"}','{"술래잡기","프리스비"}'),
('🏞️','북한강 자전거길 쉼터','경기 남양주','강을 보며 도시락 먹기 좋은 조용한 쉼터예요.','{"토 10:00","일 14:00","일 17:00"}','{"배드민턴"}'),
('🌅','월미공원 노을 언덕','인천 중구','해 질 무렵 바다가 붉게 물드는 언덕이에요.','{"토 17:00","일 17:00"}','{}'),
('🌳','수원 화성 성곽 잔디','경기 수원','성곽을 따라 걷다가 쉬어 가기 좋아요.','{"토 14:00","일 10:00","일 14:00"}','{"술래잡기","보물찾기","피구"}');
