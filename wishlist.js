// ===== 위시리스트 페이지 =====
async function load(){
  const {data,error} = await withRetry(()=>sb.from("wishlist")
    .select("created_at, spots(*, profiles(nickname,age,photo_url))")
    .eq("user_id",uid).order("created_at",{ascending:false}));
  if(error){ console.error(error); toast("위시리스트를 불러오지 못했어요"); return; }
  const list = data.map(r=>r.spots).filter(Boolean);
  $("#cnt").textContent = list.length ? `(${list.length})` : "";
  $("#wish").innerHTML = list.length ? list.map(s=>`
    <article class="spot">
      <div class="emo" aria-hidden="true">${esc(s.emo)}</div>
      <h3>${esc(s.name)} ${heartBtn(s.id)}</h3>
      <div class="reg">${esc(s.region)}</div>
      <div>${esc(s.descr)}</div>
      <div class="plays">${s.plays.map(p=>`<span class="play-tag">${esc(p)}</span>`).join(" ")}</div>
      <div class="by">${s.profiles ? `${avatar(s.profiles)} ${esc(s.profiles.nickname)} 님의 추천` : (s.created_by ? "비공개 사용자의 추천" : "소풍 가요! 추천")}</div>
      <div class="actions">${s.slots.length ? `<a class="btn" href="index.html#spot-${s.id}">소풍 신청하러 가기</a>` : `<span class="note">아직 소풍 시간이 없어요</span>`}</div>
    </article>`).join("") : `<div class="empty">담아 둔 장소가 없어요. <a href="recommend.html">장소 추천</a>에서 마음에 드는 곳에 ♡를 눌러 보세요.</div>`;
}
document.addEventListener("wishchange", load); // 하트를 풀면 목록에서 사라져요
onResume(()=>{ if(uid) load(); });
(async ()=>{ if(await startApp()) load(); })();
