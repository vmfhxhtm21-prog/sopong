// ===== 소풍 페이지: 신청한 소풍(위) + 소풍 찾기(아래) =====
let spots = [], groups = [], seq = 0, joining = false;
const isMine = g => g.members.some(m=>m.user_id===uid);
function cond(){return {cap:+$("#cap").value, party:Math.max(0,Math.min(5,+$("#party").value||0))+1, play:$("#play").value};}

async function loadAll(){
  const my = ++seq; // 늦게 도착한 옛 응답이 새 화면을 덮어쓰지 않게
  const [s,g] = await Promise.all([
    withRetry(()=>sb.from("spots").select("*").order("id",{ascending:false})),
    withRetry(()=>sb.from("groups").select("*, members(user_id,size,profiles(nickname,age,photo_url))").order("created_at"))
  ]);
  if(my!==seq) return;
  if(s.error||g.error){ console.error(s.error,g.error); toast(friendly(s.error||g.error)); return; }
  spots = s.data; groups = g.data;
  renderSpots(); renderMine();
}

// 화면에 보여 주기용 계산. 실제 매칭은 서버의 join_group 함수가 해요.
function findGroup(spotId, slot, cap, size, play){
  return groups.find(g=>g.spot_id===spotId && g.slot===slot && g.cap===cap && g.play===play && filled(g)+size<=cap);
}

// ----- 위: 신청한 소풍 -----
function renderMine(){
  const mine = groups.filter(isMine);
  $("#cnt").textContent = mine.length ? `(${mine.length})` : "";
  $("#mine").innerHTML = mine.length ? mine.map(g=>{
    const s = spots.find(x=>x.id===g.spot_id) || {emo:"",name:"(삭제된 명소)"}, full = filled(g)===g.cap;
    return `<div class="team">
      <div><strong>${esc(s.emo)} ${esc(s.name)}</strong> · ${esc(g.slot)} · <span class="play-tag">${esc(g.play)}</span><br>
      <span class="tag ${full?"ok":""}">${full?"매칭 완료":`대기 중 ${filled(g)}/${g.cap}`}</span>
      <small> 멤버: ${g.members.map(m=>`<span class="member">${avatar(m.profiles)} ${who(m.profiles)}${m.size>1?` +${m.size-1}`:""}</span>`).join(" ")}</small></div>
      <div>
        ${full?`<a class="btn" href="chat.html?id=${g.id}">단톡방 열기</a>`:""}
        <button class="ghost" data-leave="${g.id}">나가기</button>
      </div></div>`;
  }).join("") : `<div class="empty">아직 신청한 소풍이 없어요. 아래에서 시간을 골라 보세요.</div>`;
}

// ----- 아래: 소풍 찾기 -----
function renderSpots(){
  const {cap,party,play} = cond();
  const list = spots.filter(s=>s.slots.length);
  $("#spots").innerHTML = list.length ? list.map(s=>`
    <article class="spot" id="spot-${s.id}">
      <div class="emo" aria-hidden="true">${esc(s.emo)}</div>
      <h3>${esc(s.name)} ${heartBtn(s.id)}</h3>
      <div class="reg">${esc(s.region)}</div>
      <div>${esc(s.descr)}</div>
      <div class="plays">${s.plays.length ? s.plays.map(p=>`<span class="play-tag">${esc(p)}</span>`).join(" ") : `<span class="play-tag">소풍만</span>`}</div>
      <div class="slots">${s.slots.map(t=>{
        const playOk = play==="소풍만" || s.plays.includes(play);
        const minOk = cap >= PLAYS[play];
        const g = (party<=cap && playOk && minOk) ? findGroup(s.id,t,cap,party,play) : null;
        const info = !playOk ? "이 놀이는 불가" : !minOk ? `${play}는 ${PLAYS[play]}명 이상` : party>cap ? "인원 초과" : g ? `${filled(g)}/${cap}명 대기 중` : "새 팀 만들기";
        return `<button class="slot ${g?"hot":""}" data-spot="${s.id}" data-slot="${t}" ${(!playOk||!minOk)?"disabled":""}><b>${t}</b><small>${info}</small></button>`;
      }).join("")}</div>
    </article>`).join("") : `<div class="empty">소풍 시간이 있는 장소가 아직 없어요. '장소 추천'에서 올려 보세요.</div>`;
}

async function join(spotId, slot){
  if(needProfile() || joining) return; joining = true; // 연타해도 한 번만
  const {cap,party,play} = cond();
  const {data,error} = await sb.rpc("join_group",{p_spot:spotId, p_slot:slot, p_play:play, p_cap:cap, p_size:party});
  joining = false;
  if(error){ toast(friendly(error)); return; }
  await loadAll(); refreshMyGroups();
  const g = groups.find(x=>x.id===data);
  toast(g && filled(g)===g.cap ? "매칭 완료! 신청한 소풍에서 단톡방을 열어 보세요 🎉" : "대기 팀에 들어갔어요. 인원이 차면 알려 드려요");
  $("#h-mine").scrollIntoView({behavior:"smooth"});
}

async function main(){
  $("#play").innerHTML = Object.keys(PLAYS).map(p=>`<option>${p}</option>`).join("");
  $("#spots").innerHTML = '<div class="skel"></div>'.repeat(3);
  if(!await startApp()){ $("#spots").innerHTML = ""; return; }
  await loadAll();
  // 위시리스트 등에서 #spot-번호 로 들어오면 그 장소로 이동
  if(location.hash.startsWith("#spot-")){
    const el = document.getElementById(location.hash.slice(1));
    if(el){ el.scrollIntoView({block:"center"}); el.classList.add("pick"); }
  }
  let tm; const later = () => { clearTimeout(tm); tm = setTimeout(loadAll, 300); };
  onResume(loadAll);
  subscribeSafe("picnic-list", ch=>ch
    .on("postgres_changes",{event:"*",schema:"public",table:"members"},later)
    .on("postgres_changes",{event:"*",schema:"public",table:"groups"},later)
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"spots"},later), loadAll);
}

$("#cap").addEventListener("change", renderSpots);
$("#play").addEventListener("change", renderSpots);
$("#party").addEventListener("input", renderSpots);
$("#spots").addEventListener("click", e=>{ const b=e.target.closest(".slot"); if(b && !b.disabled) join(+b.dataset.spot, b.dataset.slot); });
$("#mine").addEventListener("click", async e=>{
  const b = e.target.closest("[data-leave]"); if(!b) return;
  const {error} = await sb.rpc("leave_group",{p_group:+b.dataset.leave});
  if(error){ toast(friendly(error)); return; }
  toast("팀에서 나왔어요"); loadAll();
});
main();
