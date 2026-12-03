// ===== 장소 추천 페이지: 사람들이 올린 장소 둘러보기 + 내가 추천하기 =====
let spots = [], counts = {};

async function load(){
  const [s,c] = await Promise.all([
    withRetry(()=>sb.from("spots").select("*, profiles(nickname,age,photo_url)").order("id",{ascending:false})),
    withRetry(()=>sb.rpc("wish_counts"))
  ]);
  if(s.error){ console.error(s.error); toast("장소를 불러오지 못했어요"); return; }
  spots = s.data; counts = {};
  (c.data||[]).forEach(r=>counts[r.spot_id] = +r.n);
  render();
}

function render(){
  const list = [...spots];
  if($("#sort").value==="wish") list.sort((a,b)=>(counts[b.id]||0)-(counts[a.id]||0) || b.id-a.id);
  $("#feed").innerHTML = list.length ? list.map(s=>`
    <article class="spot" id="spot-${s.id}">
      <div class="emo" aria-hidden="true">${esc(s.emo)}</div>
      <h3>${esc(s.name)}</h3>
      <div class="reg">${esc(s.region)}</div>
      <div>${esc(s.descr)}</div>
      <div class="plays">${s.plays.map(p=>`<span class="play-tag">${esc(p)}</span>`).join(" ")}</div>
      <div class="by">${s.profiles ? `${avatar(s.profiles)} ${esc(s.profiles.nickname)} 님의 추천` : (s.created_by ? "비공개 사용자의 추천" : "소풍 가요! 추천")}</div>
      <div class="actions">
        ${heartBtn(s.id)} <span data-count="${s.id}">${counts[s.id]||0}</span>
        ${s.slots.length ? `<a class="btn" href="index.html#spot-${s.id}">소풍 신청하기</a>` : `<span class="note">아직 소풍 시간이 없어요</span>`}
        ${s.created_by===uid ? `<button class="ghost" data-del="${s.id}">삭제</button>` : ""}
      </div>
    </article>`).join("") : `<div class="empty">아직 추천된 장소가 없어요. 첫 번째로 올려 보세요!</div>`;
}

// 하트를 누르면 숫자도 바로 바꿔 줘요
document.addEventListener("wishchange", e=>{
  const id = e.detail.spotId;
  counts[id] = Math.max(0,(counts[id]||0) + (wishIds.has(id)?1:-1));
  document.querySelectorAll(`[data-count="${id}"]`).forEach(x=>x.textContent = counts[id]);
});
$("#sort").addEventListener("change", render);

$("#feed").addEventListener("click", async e=>{
  const b = e.target.closest("[data-del]"); if(!b) return;
  if(!confirm("이 장소를 삭제할까요?")) return;
  const {data,error} = await sb.from("spots").delete().eq("id",+b.dataset.del).select();
  if(error || !data.length){ toast("이미 소풍을 신청한 팀이 있어서 삭제할 수 없어요"); return; }
  toast("삭제했어요"); load();
});

$("#pPlays").innerHTML = Object.keys(PLAYS).filter(p=>p!=="소풍만").map(p=>`<label><input type="checkbox" value="${p}"> ${p}</label>`).join("");
$("#pSlots").innerHTML = ALL_SLOTS.map(t=>`<label><input type="checkbox" value="${t}"> ${t}</label>`).join("");
$("#pBtn").addEventListener("click", async ()=>{
  if(needProfile()) return;
  const name=$("#pName").value.trim(), region=$("#pReg").value.trim(), descr=$("#pDesc").value.trim();
  const slots=[...document.querySelectorAll("#pSlots input:checked")].map(i=>i.value);
  const plays=[...document.querySelectorAll("#pPlays input:checked")].map(i=>i.value);
  if(!name||!region||!descr){ toast("이름, 지역, 소개를 모두 적어 주세요"); return; }
  const {error} = await sb.from("spots").insert({emo:$("#pEmo").value, name, region, descr, slots, plays, created_by:uid});
  if(error){ console.error(error); toast("장소를 올리지 못했어요"); return; }
  ["#pName","#pReg","#pDesc"].forEach(s=>$(s).value="");
  document.querySelectorAll("#pSlots input, #pPlays input").forEach(i=>i.checked=false);
  toast("장소를 올렸어요!"); load();
});

(async ()=>{
  if(!await startApp()) return;
  await load();
  onResume(load);
  subscribeSafe("recommend", ch=>ch.on("postgres_changes",{event:"*",schema:"public",table:"spots"},()=>load()), load);
})();
