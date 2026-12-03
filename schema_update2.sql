-- ============================================================
-- 소풍 가요! 스키마 업데이트 2 (schema.sql → schema_update.sql 다음에 Run)
-- 프로필 공개 범위, 차단, 알림 항목 추가, 공지사항, 회원 탈퇴
-- ============================================================

-- 1) 프로필 공개 범위: public(전체) / team(같은 팀원에게만) / private(비공개)
alter table profiles add column if not exists visibility text not null default 'public'
  check (visibility in ('public','team','private'));

create or replace function shares_group(other uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from members a join members b on a.group_id = b.group_id
                  where a.user_id = auth.uid() and b.user_id = other);
$$;

drop policy if exists "프로필 조회" on profiles;
create policy "프로필 조회" on profiles for select to authenticated
  using (id = auth.uid() or visibility = 'public' or (visibility = 'team' and shares_group(id)));

-- 2) 차단
create table blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table blocks enable row level security;
create policy "내 차단 조회" on blocks for select to authenticated using (blocker = auth.uid());
create policy "차단하기" on blocks for insert to authenticated with check (blocker = auth.uid());
create policy "차단 해제" on blocks for delete to authenticated using (blocker = auth.uid());

-- 차단한 사람의 채팅은 보이지 않게
drop policy if exists "채팅 조회" on messages;
create policy "채팅 조회" on messages for select to authenticated
  using (can_chat(group_id)
         and not exists (select 1 from blocks b where b.blocker = auth.uid() and b.blocked = messages.user_id));

-- 3) 매칭할 때 서로 차단한 사람이 있는 팀은 건너뛰기 (join_group 교체)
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

  perform pg_advisory_xact_lock(hashtext(format('%s|%s|%s|%s', p_spot, p_slot, p_play, p_cap)));

  select g.id into gid
    from groups g
   where g.spot_id = p_spot and g.slot = p_slot and g.play = p_play and g.cap = p_cap
     and coalesce((select sum(size) from members where group_id = g.id), 0) + p_size <= g.cap
     and not exists (            -- 나와 차단 관계인 사람이 있는 팀은 제외
           select 1 from members m2
             join blocks b on (b.blocker = uid and b.blocked = m2.user_id)
                           or (b.blocker = m2.user_id and b.blocked = uid)
            where m2.group_id = g.id)
   order by g.created_at, g.id
   limit 1;

  if gid is null then
    insert into groups (spot_id, slot, play, cap) values (p_spot, p_slot, p_play, p_cap) returning id into gid;
  end if;

  insert into members (group_id, user_id, size) values (gid, uid, p_size);
  return gid;
end $$;

-- 4) 알림 항목 추가
alter table settings add column if not exists notify_member boolean not null default true; -- 새로운 참가자
alter table settings add column if not exists notify_news   boolean not null default true; -- 추천 장소 및 공지

-- 5) 공지사항 (글은 Supabase 대시보드 Table Editor 에서 직접 추가해요)
create table notices (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now()
);
alter table notices enable row level security;
create policy "공지 조회" on notices for select to authenticated using (true);
alter publication supabase_realtime add table notices;
insert into notices (title, body) values ('소풍 가요!에 오신 걸 환영해요', '마음에 드는 장소를 골라 함께할 사람을 찾아 보세요.');

-- 6) 회원 탈퇴: 계정과 연결된 프로필·신청·위시리스트·채팅·설정·차단이 함께 지워져요
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  delete from auth.users where id = auth.uid();
  delete from groups g where not exists (select 1 from members m where m.group_id = g.id);
end $$;
revoke execute on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
