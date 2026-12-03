// ===== 단톡방 페이지: chat.html?id=팀번호 =====
const gid = +new URLSearchParams(location.search).get("id");

let mseq = 0, sending = false;
async function loadMessages(){
  const my = ++mseq;
  const {data,error} = await sb.from("messages").select("*, profiles(nickname,age,photo_url)")
    .eq("group_id",gid).order("created_at");
  if(error){ console.error(error); return; }
  if(my!==mseq) return;
  $("#log").innerHTML = data.length ? data.map(m=>`<div class="msg ${m.user_id===uid?"me":""}">${avatar(m.profiles)}<div><small>${who(m.profiles)}</small>${esc(m.body)}</div></div>`).join("")
    : `<div class="msg sys">단톡방이 열렸어요 🎉 먼저 인사해 보세요!</div>`;
  $("#log").scrollTop = 1e9;
}
async function send(){
  const v = $("#msg").value.trim(); if(!v || sending) return;
  sending = true; $("#sendBtn").disabled = true; // 중복 전송 방지 (실패하면 입력한 글은 그대로 남아요)
  const {error} = await sb.from("messages").insert({group_id:gid, user_id:uid, body:v});
  sending = false; $("#sendBtn").disabled = false;
  if(error){ console.error(error); toast(friendly(error)); return; }
  $("#msg").value = ""; loadMessages();
}
$("#members").addEventListener("click", async e=>{ // 차단하면 그 사람의 메시지는 더 이상 보이지 않아요
  const b = e.target.closest("[data-block]"); if(!b) return;
  if(!confirm("이 사용자를 차단할까요? 차단하면 이 사람의 메시지가 보이지 않고, 앞으로 같은 팀으로 매칭되지 않아요.")) return;
  const {error} = await sb.from("blocks").insert({blocker:uid, blocked:b.dataset.block});
  if(error){ console.error(error); toast("차단하지 못했어요"); return; }
  blockedIds.add(b.dataset.block); toast("차단했어요. 설정은 '내 정보'에서 바꿀 수 있어요"); loadMessages();
});
$("#sendBtn").addEventListener("click", send);
$("#msg").addEventListener("keydown", e=>{ if(e.key==="Enter" && !e.isComposing) send(); }); // 한글 입력 중 Enter 로 글자가 두 번 보내지는 문제 방지

(async ()=>{
  if(!await startApp()) return;
  const {data:g, error:ge} = await withRetry(()=>sb.from("groups")
    .select("*, spots(emo,name), members(user_id,size,profiles(nickname,age,photo_url))").eq("id",gid).maybeSingle());
  if(isNetErr({error:ge})){ showNet("단톡방을 불러오지 못했어요", true); return; }
  // 내가 멤버가 아니거나 아직 인원이 덜 찼으면 들어갈 수 없어요
  if(!g || !g.members.some(m=>m.user_id===uid) || filled(g)!==g.cap){
    $("#chatBox").hidden = true; $("#denied").hidden = false; return;
  }
  activeChat = gid; // 이 방의 새 메시지는 알림을 띄우지 않음
  $("#chatTitle").textContent = `${g.spots.emo} ${g.spots.name} · ${g.slot} · ${g.play} (${g.cap}명)`;
  $("#members").innerHTML = g.members.map(m=>`<span class="member">${avatar(m.profiles)} ${who(m.profiles)}${m.user_id!==uid ? ` <button type="button" class="ghost" data-block="${m.user_id}">차단</button>` : ""}</span>`).join(" ");
  await loadMessages();
  subscribeSafe("chat-"+gid, ch=>ch.on("postgres_changes",{event:"INSERT",schema:"public",table:"messages",filter:`group_id=eq.${gid}`}, ()=>loadMessages()), loadMessages);
  onResume(loadMessages);
  setInterval(()=>{ if(netBad && !document.hidden) loadMessages(); }, 5000); // 실시간이 끊긴 동안은 5초마다 직접 확인
})();
