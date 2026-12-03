// ===== 내 정보 페이지: 계정·프로필 / 알림 / 이용 환경 / 개인정보·보안 =====
let photoFile = null;
const back = () => location.href.split("#")[0]; // 이메일 확인 후 돌아올 주소

// ---------- 프로필 ----------
function fillProfile(){
  if(profile){ $("#nick").value = profile.nickname; $("#age").value = profile.age; }
  $("#visibility").value = profile ? (profile.visibility||"public") : "public";
  $("#avatar").innerHTML = profile ? avatar(profile) : "🙂";
}
async function saveProfile(){
  const nickname = $("#nick").value.trim(), age = parseInt($("#age").value,10);
  if(!nickname){ toast("닉네임을 입력해 주세요"); $("#nick").focus(); return; }
  if(!(age>=1 && age<=99)){ toast("나이를 1~99 사이로 입력해 주세요"); $("#age").focus(); return; }
  let photo_url = profile ? profile.photo_url : null;
  if(photoFile){
    const path = `${uid}/avatar`;
    const {error} = await sb.storage.from("avatars").upload(path, photoFile, {upsert:true, contentType:photoFile.type});
    if(error){ console.error(error); toast("사진 업로드에 실패했어요"); return; }
    photo_url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl + "?t=" + Date.now();
  }
  const {error} = await sb.from("profiles").upsert({id:uid, nickname, age, photo_url});
  if(error){ console.error(error); toast("프로필 저장에 실패했어요"); return; }
  profile = {...(profile||{visibility:"public"}), id:uid, nickname, age, photo_url}; photoFile = null;
  fillProfile(); toast("프로필을 저장했어요");
}
$("#photo").addEventListener("change", e=>{
  const f = e.target.files[0]; if(!f) return;
  if(!f.type.startsWith("image/")){ toast("이미지 파일만 올릴 수 있어요"); return; }
  if(f.size > 2*1024*1024){ toast("사진은 2MB 이하만 가능해요"); e.target.value=""; return; }
  photoFile = f;
  $("#avatar").innerHTML = `<img class="avatar-img" src="${URL.createObjectURL(f)}" alt="">`; // 미리보기 (저장을 눌러야 올라가요)
});
$("#saveProfile").addEventListener("click", saveProfile);

// ---------- 계정: 이메일 연결 · 로그인 · 변경 · 탈퇴 ----------
async function refreshAuth(){
  const {data:{user}} = await sb.auth.getUser(); authUser = user;
  const anon = !!user.is_anonymous;
  $("#accAnon").hidden = !anon; $("#accMember").hidden = anon;
  const pending = user.new_email ? `${user.new_email} 로 확인 메일을 보냈어요. 메일의 링크를 눌러 주세요.` : "";
  $("#pendingEmail").textContent = pending; $("#pendingEmail2").textContent = pending;
  $("#curEmail").textContent = user.email || "";
}
const okEmail = v => /^\S+@\S+\.\S+$/.test(v);

$("#linkBtn").addEventListener("click", async ()=>{
  const email = $("#linkEmail").value.trim();
  if(!okEmail(email)){ toast("이메일 주소를 확인해 주세요"); return; }
  const {error} = await sb.auth.updateUser({email}, {emailRedirectTo: back()});
  if(error){ toast(friendly(error)); return; }
  toast("확인 메일을 보냈어요. 링크를 누르면 연결이 끝나요"); refreshAuth();
});
$("#loginBtn").addEventListener("click", async ()=>{
  const email = $("#loginEmail").value.trim(), password = $("#loginPw").value;
  if(!okEmail(email) || !password){ toast("이메일과 비밀번호를 입력해 주세요"); return; }
  if(!confirm("로그인하면 지금 쓰는 임시 계정의 기록은 사라져요. 계속할까요?")) return;
  const {error} = await sb.auth.signInWithPassword({email, password});
  if(error){ toast("이메일 또는 비밀번호를 확인해 주세요"); return; }
  location.reload();
});
$("#forgotBtn").addEventListener("click", async ()=>{
  const email = $("#loginEmail").value.trim();
  if(!okEmail(email)){ toast("위 칸에 이메일을 먼저 입력해 주세요"); return; }
  const {error} = await sb.auth.resetPasswordForEmail(email, {redirectTo: back()});
  toast(error ? error.message : "비밀번호를 바꿀 수 있는 메일을 보냈어요");
});
$("#emailBtn").addEventListener("click", async ()=>{
  const email = $("#newEmail").value.trim();
  if(!okEmail(email)){ toast("이메일 주소를 확인해 주세요"); return; }
  const {error} = await sb.auth.updateUser({email}, {emailRedirectTo: back()});
  if(error){ toast(friendly(error)); return; }
  toast("확인 메일을 보냈어요. 메일의 링크를 눌러 주세요"); refreshAuth();
});
$("#pwBtn").addEventListener("click", async ()=>{
  const pw = $("#newPw").value;
  if(pw.length < 8){ toast("비밀번호는 8자 이상이어야 해요"); return; }
  if(pw !== $("#newPw2").value){ toast("비밀번호 확인이 달라요"); return; }
  const {error} = await sb.auth.updateUser({password:pw});
  if(error){ toast(friendly(error)); return; }
  $("#newPw").value = $("#newPw2").value = ""; toast("비밀번호를 바꿨어요");
});
$("#logoutBtn").addEventListener("click", async ()=>{ await sb.auth.signOut(); location.reload(); });
$("#delBtn").addEventListener("click", async ()=>{
  if($("#delConfirm").value.trim() !== "탈퇴"){ toast("'탈퇴'라고 입력해 주세요"); return; }
  if(!confirm("정말 탈퇴할까요? 모든 기록이 지워지고 되돌릴 수 없어요.")) return;
  await sb.storage.from("avatars").remove([`${uid}/avatar`]); // 프로필 사진 파일도 삭제
  const {error} = await sb.rpc("delete_my_account");
  if(error){ console.error(error); toast("탈퇴에 실패했어요. 잠시 뒤에 다시 시도해 주세요"); return; }
  try{ localStorage.removeItem("fullSeen:"+uid); }catch(e){}
  await sb.auth.signOut(); location.href = "index.html";
});

// ---------- 알림 설정: 바꾸는 즉시 저장 ----------
const NOTI = {notify_match:"#nMatch", notify_member:"#nMember", notify_chat:"#nChat", notify_news:"#nNews", notify_wish:"#nWish", browser_push:"#nPush"};
function fillSettings(){ for(const k in NOTI) $(NOTI[k]).checked = settings[k]; }
async function saveSettings(){
  const next = {}; for(const k in NOTI) next[k] = $(NOTI[k]).checked;
  const {error} = await sb.from("settings").upsert({user_id:uid, ...next});
  if(error){ console.error(error); toast("알림 설정을 저장하지 못했어요"); return; }
  settings = {...settings, ...next}; toast("알림 설정을 저장했어요");
}
document.querySelectorAll("#alertBox input").forEach(i=>i.addEventListener("change", async e=>{
  if(e.target.id==="nPush" && e.target.checked){
    if(!("Notification" in window)){ toast("이 브라우저는 알림창을 지원하지 않아요"); e.target.checked=false; return; }
    if(await Notification.requestPermission() !== "granted"){ toast("브라우저 설정에서 알림을 허용해 주세요"); e.target.checked=false; return; }
  }
  saveSettings();
}));

// ---------- 이용 환경 ----------
$("#prefTheme").value = prefs.theme; $("#prefFont").value = prefs.font; $("#prefLang").value = prefs.lang;
$("#prefTheme").addEventListener("change", e=>savePrefs({theme:e.target.value}));
$("#prefFont").addEventListener("change", e=>savePrefs({font:e.target.value}));
$("#prefLang").addEventListener("change", e=>savePrefs({lang:e.target.value}));

// ---------- 개인정보 및 보안 ----------
$("#visibility").addEventListener("change", async e=>{
  if(!profile){ toast("먼저 프로필을 저장해 주세요"); e.target.value = "public"; return; }
  const {error} = await sb.from("profiles").update({visibility:e.target.value}).eq("id",uid);
  if(error){ toast("공개 범위를 바꾸지 못했어요"); return; }
  profile.visibility = e.target.value; toast("공개 범위를 바꿨어요");
});
async function loadBlocked(){
  const {data,error} = await sb.from("blocks").select("blocked, profiles(nickname,age,photo_url)").eq("blocker",uid);
  if(error){ console.error(error); return; }
  $("#blocked").innerHTML = data.length ? data.map(b=>`<li>${avatar(b.profiles)} ${b.profiles?esc(b.profiles.nickname):t("비공개 사용자")}
    <button class="ghost" data-unblock="${b.blocked}">${t("차단 해제")}</button></li>`).join("")
    : `<li class="empty">${t("차단한 사용자가 없어요.")}</li>`;
}
$("#blocked").addEventListener("click", async e=>{
  const b = e.target.closest("[data-unblock]"); if(!b) return;
  const {error} = await sb.from("blocks").delete().eq("blocker",uid).eq("blocked",b.dataset.unblock);
  if(error){ toast("차단을 풀지 못했어요"); return; }
  blockedIds.delete(b.dataset.unblock); toast("차단을 풀었어요"); loadBlocked();
});

// ---------- 공지사항 ----------
async function loadNotices(){
  const {data} = await sb.from("notices").select("*").order("created_at",{ascending:false}).limit(5);
  $("#notices").innerHTML = (data||[]).map(n=>`<li><strong>${esc(n.title)}</strong>
    <small>${new Date(n.created_at).toLocaleDateString(prefs.lang==="en"?"en-US":"ko-KR")}</small><p>${esc(n.body)}</p></li>`).join("");
}

(async ()=>{
  if(!await startApp()) return;
  fillProfile(); fillSettings();
  await refreshAuth(); loadBlocked(); loadNotices();
})();
