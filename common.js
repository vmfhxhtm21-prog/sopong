// ===== 모든 페이지가 같이 쓰는 코드 =====
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const sb = window.supabase ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null; // CDN 로딩 실패 시 null
const $ = s => document.querySelector(s);
const ALL_SLOTS = ["토 10:00","토 14:00","토 17:00","일 10:00","일 14:00","일 17:00"];
// 놀이별 최소 인원 (schema.sql 의 join_group 함수 안 숫자와 같아야 해요)
const PLAYS = {"소풍만":2, "술래잡기":4, "보물찾기":4, "피구":6, "배드민턴":2, "프리스비":2};
const PAGES = [["index.html","소풍"],["recommend.html","장소 추천"],["wishlist.html","위시리스트"],["me.html","내 정보"]];
const DEFAULT_SETTINGS = {notify_match:true, notify_member:true, notify_chat:true, notify_news:true, notify_wish:true, browser_push:false};

// ===== 이용 환경 (화면 모드·글자 크기·언어): 이 기기의 브라우저에 저장 =====
const PREF_KEY = "picnicPrefs";
const DEFAULT_PREFS = {theme:"auto", font:"medium", lang:"ko"};
let prefs = {...DEFAULT_PREFS};
try{ prefs = {...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREF_KEY)||"{}")}; }catch(e){}

// 영어 번역표: 한국어 문장 → 영어. 번역할 글자는 data-i18n 속성을 붙이거나 t("한국어")로 감싸요.
const EN = {
  "소풍":"Picnics","장소 추천":"Recommended places","위시리스트":"Wishlist","내 정보":"My page",
  "계정 및 프로필":"Account & profile","알림 설정":"Notifications","이용 환경":"Display & language","개인정보 및 보안":"Privacy & security","공지사항":"Announcements",
  "프로필 수정":"Edit profile","프로필 사진":"Profile photo","닉네임":"Nickname","나이":"Age","프로필 저장":"Save profile",
  "임시 계정으로 이용 중이에요. 이메일을 연결하면 다른 기기에서도 로그인할 수 있어요.":"You're using a temporary account. Link an email to sign in on other devices.",
  "이메일":"Email","이메일 연결하기":"Link email","다른 기기에서 쓰던 계정으로 로그인":"Sign in with an existing account",
  "비밀번호":"Password","로그인":"Sign in","비밀번호를 잊었어요":"I forgot my password",
  "이메일 변경":"Change email","새 이메일":"New email","비밀번호 변경":"Change password",
  "새 비밀번호 (8자 이상)":"New password (8+ characters)","새 비밀번호 확인":"Confirm new password","로그아웃":"Sign out",
  "회원 탈퇴":"Delete account","탈퇴하면 프로필, 신청한 소풍, 위시리스트, 채팅 기록이 모두 지워지고 되돌릴 수 없어요.":"Deleting your account permanently erases your profile, picnics, wishlist and chats.",
  "확인을 위해 '탈퇴'라고 입력하세요":"Type '탈퇴' to confirm","탈퇴하기":"Delete my account",
  "소풍 신청 결과 알림":"Picnic request results","새로운 참가자 알림":"New participants","채팅 메시지 알림":"Chat messages",
  "추천 장소 및 공지 알림":"Recommended places & announcements","위시리스트 장소에 새 팀이 생기면 알림":"New team at a wishlist place",
  "다른 탭을 보고 있을 때 브라우저 알림창으로도 받기":"Also show browser notifications when I'm on another tab",
  "알림은 소풍 가요! 사이트가 열려 있는 동안 받을 수 있어요. 사이트를 닫아 두었다면 다음에 들어올 때 매칭 완료 알림을 확인해 드려요.":"Notifications arrive while the site is open. If it was closed, you'll see match results next time you visit.",
  "화면 모드":"Theme","자동 (기기 설정)":"Auto (device)","라이트":"Light","다크":"Dark",
  "글자 크기":"Text size","작게":"Small","보통":"Medium","크게":"Large","언어":"Language",
  "이 설정은 지금 쓰는 기기에만 저장돼요.":"These settings are saved on this device only.",
  "프로필 공개 범위":"Profile visibility","전체 공개":"Everyone","같은 팀원에게만":"Teammates only","비공개":"Private",
  "차단한 사용자":"Blocked users","차단 해제":"Unblock","차단한 사용자가 없어요.":"You haven't blocked anyone.","개인정보 처리방침":"Privacy policy",
  "비공개 사용자":"Private user"
};
const t = ko => (prefs.lang==="en" && EN[ko]) || ko;
function applyPrefs(){
  const r = document.documentElement;
  if(prefs.theme==="auto") r.removeAttribute("data-theme"); else r.dataset.theme = prefs.theme;
  r.dataset.font = prefs.font; r.lang = prefs.lang;
}
function applyI18n(){ // data-i18n 이 붙은 글자를 현재 언어로 바꿈
  document.querySelectorAll("[data-i18n]").forEach(el=>{
    if(!el.dataset.ko) el.dataset.ko = el.textContent.trim();
    el.textContent = t(el.dataset.ko);
  });
}
function savePrefs(p){
  prefs = {...prefs, ...p};
  try{ localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); }catch(e){}
  applyPrefs(); if($("#siteHeader").innerHTML) renderHeader(); applyI18n();
}
applyPrefs();

let uid = null, authUser = null, profile = null, settings = {...DEFAULT_SETTINGS};
let wishIds = new Set(), blockedIds = new Set(), myGroupIds = new Set(), activeChat = null;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const filled = g => g.members.reduce((a,m)=>a+m.size,0);
function toast(m){
  let el = $("#toast");
  if(!el){ el = document.createElement("div"); el.id = "toast"; el.setAttribute("role","status"); document.body.append(el); }
  el.textContent = m; el.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(()=>el.classList.remove("on"), 2800);
}
// 프로필 사진이 있으면 <img>, 없으면 닉네임 첫 글자 (p: profiles 한 줄, 비공개면 null)
function avatar(p){
  return p && p.photo_url ? `<img class="avatar-img" src="${esc(p.photo_url)}" alt="">`
                          : `<span class="avatar-ch">${esc(((p&&p.nickname)||"?")[0])}</span>`;
}
const who = p => p ? `${esc(p.nickname)} (${p.age}세)` : t("비공개 사용자");
function needProfile(){
  if(profile) return false;
  toast("먼저 '내 정보'에서 프로필(닉네임, 나이)을 저장해 주세요"); return true;
}

// ===== 연결 상태 안내 · 자동 재시도 · 복귀 시 새로고침 =====
let netBad = false; const resumeFns = []; let lastResume = 0;
function showNet(msg, withBtn){
  let el = $("#netBanner");
  if(!el){ el = document.createElement("div"); el.id = "netBanner"; el.setAttribute("role","status"); document.body.prepend(el); }
  el.innerHTML = `<span>${esc(msg)}</span>` + (withBtn ? `<button type="button" onclick="location.reload()">다시 시도</button>` : "");
  el.hidden = false;
}
function setNet(ok){ netBad = !ok; const el = $("#netBanner"); if(ok){ if(el) el.hidden = true; } else showNet("연결이 불안정해요. 자동으로 다시 연결하는 중…"); }
const isNetErr = r => !!(r && r.error && (r.status===0 || r.error.status===0 || r.status>=500 || /fetch|network|load failed|timeout/i.test(r.error.message||"")));
async function withRetry(fn, tries=3){ // 네트워크 오류일 때만 기다렸다 다시 시도 (읽기 요청용)
  let r; for(let i=0;i<tries;i++){ r = await fn(); if(!isNetErr(r)) return r; await sleep(500*2**i); } return r;
}
const friendly = e => /fetch|network|load failed|timeout/i.test((e&&e.message)||"") ? "연결이 불안정해요. 잠시 뒤에 다시 시도해 주세요" : ((e&&e.message)||"문제가 생겼어요");
function onResume(fn){ resumeFns.push(fn); }
function resume(){ if(document.hidden || Date.now()-lastResume<2000) return; lastResume = Date.now(); resumeFns.forEach(f=>{ try{ f(); }catch(e){} }); }
window.addEventListener("online", ()=>{ setNet(true); resume(); });
window.addEventListener("offline", ()=>setNet(false));
document.addEventListener("visibilitychange", resume);
window.addEventListener("pageshow", e=>{ if(e.persisted) resume(); });
// 실시간 구독: 끊겼다가 다시 붙으면 그동안 놓친 변경을 onBack 으로 다시 불러와요
function subscribeSafe(name, setup, onBack){
  let lost = false;
  return setup(sb.channel(name)).subscribe(st=>{
    if(st==="SUBSCRIBED"){ setNet(true); if(lost){ lost = false; onBack && onBack(); } }
    else if(st==="CHANNEL_ERROR" || st==="TIMED_OUT" || st==="CLOSED"){ lost = true; setNet(false); }
  });
}

// ===== 상단 메뉴 (모든 페이지 공통) =====
function renderHeader(){
  const cur = (location.pathname.split("/").pop() || "index.html").replace("chat.html","index.html");
  $("#siteHeader").innerHTML = `<div class="wrap"><a class="logo" href="index.html">소풍 가요!</a>
    <nav aria-label="메뉴">${PAGES.map(([f,n])=>`<a href="${f}" ${f===cur?'aria-current="page"':""}>${t(n)}</a>`).join("")}</nav></div>`;
}

async function refreshMyGroups(){
  const {data} = await sb.from("members").select("group_id").eq("user_id",uid);
  myGroupIds = new Set((data||[]).map(r=>r.group_id));
}

// ===== 시작: 로그인(익명 또는 이메일) → 프로필·설정·위시·차단 → 알림 켜기. 각 페이지가 맨 먼저 호출 =====
async function startApp(){
  renderHeader(); applyI18n();
  if(!sb || /여기에/.test(SUPABASE_URL+SUPABASE_ANON_KEY)){ showNet(sb ? "config.js 에 Supabase 주소와 키를 먼저 넣어 주세요" : "필요한 파일을 불러오지 못했어요. 인터넷 연결을 확인해 주세요", !sb); return false; }
  let r; for(let i=0;i<4;i++){ r = await sb.auth.getSession(); if(!r.error) break; await sleep(600*2**i); }
  if(r.error){ console.error(r.error); showNet("서버에 연결하지 못했어요. 인터넷 상태를 확인해 주세요", true); return false; }
  let session = r.data.session; // 오류일 땐 새 임시 계정을 만들지 않아요 (기존 기록이 사라지는 것을 막기 위해)
  if(!session){
    const {data,error} = await withRetry(()=>sb.auth.signInAnonymously());
    if(error){ console.error(error); if(isNetErr({error})) showNet("서버에 연결하지 못했어요. 인터넷 상태를 확인해 주세요", true); else toast("로그인 실패: Supabase에서 Anonymous 로그인을 켰는지 확인하세요"); return false; }
    session = data.session;
  }
  authUser = session.user; uid = authUser.id;
  const [p,s,w,b] = await Promise.all([
    withRetry(()=>sb.from("profiles").select("*").eq("id",uid).maybeSingle()),
    withRetry(()=>sb.from("settings").select("*").eq("user_id",uid).maybeSingle()),
    withRetry(()=>sb.from("wishlist").select("spot_id").eq("user_id",uid)),
    withRetry(()=>sb.from("blocks").select("blocked").eq("blocker",uid))
  ]);
  if([p,s,w,b].some(isNetErr)){ showNet("내 정보를 불러오지 못했어요. 다시 시도해 주세요", true); return false; }
  profile = p.data;
  settings = {...DEFAULT_SETTINGS, ...(s.data||{})};
  wishIds = new Set((w.data||[]).map(r=>r.spot_id));
  blockedIds = new Set((b.data||[]).map(r=>r.blocked));
  await refreshMyGroups();
  setupNotifications();
  return true;
}

// ===== 위시리스트 하트 버튼 (data-wish 가 붙은 버튼은 어느 페이지에서든 동작) =====
function heartBtn(id){
  const on = wishIds.has(id);
  return `<button type="button" class="heart" data-wish="${id}" aria-pressed="${on}" aria-label="위시리스트">${on?"♥":"♡"}</button>`;
}
document.addEventListener("click", async e=>{
  const b = e.target.closest("[data-wish]"); if(!b || !uid) return;
  const id = +b.dataset.wish;
  if(wishIds.has(id)){
    const {error} = await sb.from("wishlist").delete().eq("user_id",uid).eq("spot_id",id);
    if(error){ toast("위시리스트에서 빼지 못했어요"); return; }
    wishIds.delete(id); toast("위시리스트에서 뺐어요");
  }else{
    const {error} = await sb.from("wishlist").insert({user_id:uid, spot_id:id});
    if(error){ toast("위시리스트에 담지 못했어요"); return; }
    wishIds.add(id); toast("위시리스트에 담았어요 ♥");
  }
  const on = wishIds.has(id);
  document.querySelectorAll(`[data-wish="${id}"]`).forEach(x=>{ x.textContent = on?"♥":"♡"; x.setAttribute("aria-pressed", on); });
  document.dispatchEvent(new CustomEvent("wishchange",{detail:{spotId:id}}));
});

// ===== 알림 (사이트가 열려 있는 동안 동작) =====
function notify(title, body){
  toast(body ? `${title} ${body}` : title);
  if(settings.browser_push && "Notification" in window && Notification.permission==="granted" && document.hidden){
    try{ new Notification(title, {body}); }catch(e){}
  }
}
async function checkFull(){ // 내 팀이 새로 가득 찼는지 (마지막으로 확인한 이후 기준)
  const ids = [...myGroupIds]; if(!ids.length) return;
  const {data:gs} = await sb.from("groups").select("id,cap,members(size)").in("id",ids);
  const full = (gs||[]).filter(g=>g.members.reduce((a,m)=>a+m.size,0)===g.cap).map(g=>g.id);
  const key = "fullSeen:"+uid; let seen = [];
  try{ seen = JSON.parse(localStorage.getItem(key)||"[]"); }catch(e){}
  const fresh = full.filter(id=>!seen.includes(id));
  if(!fresh.length) return;
  try{ localStorage.setItem(key, JSON.stringify([...seen,...fresh])); }catch(e){}
  if(settings.notify_match) notify("매칭 완료! 🎉","단톡방이 열렸어요. 신청한 소풍에서 확인하세요.");
}
function setupNotifications(){
  checkFull();
  let tm; const later = () => { clearTimeout(tm); tm = setTimeout(async()=>{ await refreshMyGroups(); checkFull(); }, 500); };
  onResume(()=>refreshMyGroups().then(checkFull));
  subscribeSafe("notify-"+uid, ch=>ch
    .on("postgres_changes",{event:"*",schema:"public",table:"members"}, p=>{
      if(p.eventType==="INSERT" && p.new.user_id!==uid && myGroupIds.has(p.new.group_id) && settings.notify_member && !blockedIds.has(p.new.user_id))
        notify("새로운 참가자가 들어왔어요 👋","");
      later();
    })
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages"}, p=>{
      if(p.new.user_id===uid || p.new.group_id===activeChat || !settings.notify_chat || blockedIds.has(p.new.user_id)) return;
      notify("새 메시지가 왔어요 💬","");
    })
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"groups"}, p=>{
      if(!settings.notify_wish || !wishIds.has(p.new.spot_id)) return;
      setTimeout(async ()=>{ // 내가 방금 만든 팀이면 알리지 않음
        const {data} = await sb.from("members").select("id").eq("group_id",p.new.id).eq("user_id",uid);
        if(!data || !data.length) notify("위시리스트 장소에 새 소풍 팀이 생겼어요 ♥","");
      }, 1200);
    })
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"spots"}, p=>{
      if(!settings.notify_news || p.new.created_by===uid || blockedIds.has(p.new.created_by)) return;
      notify("새 추천 장소가 올라왔어요 🌳", p.new.name);
    })
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"notices"}, p=>{
      if(settings.notify_news) notify("📢 공지", p.new.title);
    }), ()=>refreshMyGroups().then(checkFull));
}
applyI18n();
