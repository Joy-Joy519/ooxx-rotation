"use strict";
const labels=["A3","B3","C3","A2","B2","C2","A1","B1","C1"];
const digits=[7,8,9,4,5,6,1,2,3];
const $=id=>document.getElementById(id);
let socket=null,symbol=null,room=null,state=null,clockOffset=0,connecting=false;
function updateView(){
  const waiting=!!room&&state?.phase==="waiting"&&symbol==="X";
  $("room-settings").hidden=!!room;
  $("room-banner").hidden=waiting;
  $("waiting-lobby").hidden=!waiting;
  $("main-layout").hidden=waiting;
  if(waiting)$("lobby-code").textContent=room;
}
function chatAvailability(){
  const ready=!!room&&socket?.readyState===WebSocket.OPEN;
  $("chat-input").disabled=!ready;
  $("chat-send").disabled=!ready;
  $("chat-room-label").textContent=room?`房號 ${room}`:"尚未加入";
}
function clearChat(){
  $("chat-messages").replaceChildren();
  const empty=document.createElement("p");empty.className="chat-empty";empty.id="chat-empty";empty.textContent="還沒有聊天訊息，先打聲招呼吧！";
  $("chat-messages").appendChild(empty);
  $("chat-input").value="";
  chatAvailability();
}
function addChat(message){
  if(!room||!["X","O"].includes(message.player)||typeof message.text!=="string")return;
  $("chat-empty")?.remove();
  const item=document.createElement("div");item.className="chat-item"+(message.player===symbol?" mine":"");
  const meta=document.createElement("div");meta.className="chat-meta";meta.textContent=`${message.player===symbol?"你":message.player+" 玩家"} · ${new Date(message.time).toLocaleTimeString("zh-TW",{hour:"2-digit",minute:"2-digit"})}`;
  const bubble=document.createElement("div");bubble.className="chat-bubble";bubble.textContent=message.text;
  item.append(meta,bubble);$("chat-messages").appendChild(item);
  while($("chat-messages").children.length>50)$("chat-messages").firstElementChild.remove();
  $("chat-messages").scrollTop=$("chat-messages").scrollHeight;
}
function notice(text){$("info").textContent=text;}
function clearRoomQuery(){const u=new URL(location.href);if(u.searchParams.has("room")){u.searchParams.delete("room");history.replaceState({},"",u);}}
function send(msg){if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(msg));else notice("連線已中斷，請重新整理後加入房間。");}
function connect(onReady){
  if(socket?.readyState===WebSocket.OPEN){onReady();return;}
  if(connecting)return;
  connecting=true;
  const protocol=location.protocol==="https:"?"wss:":"ws:";
  socket=new WebSocket(`${protocol}//${location.host}/ws`);
  $("connection").textContent="連線中";
  socket.addEventListener("open",()=>{connecting=false;$("connection").textContent="已連線";onReady();});
  socket.addEventListener("message",e=>{
    let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==="error"){notice(m.message);return;}
    if(m.type==="chat"){addChat(m);return;}
    if(m.type==="joined"){
      symbol=m.symbol;room=m.room;clearChat();$("room-code").textContent=room;$("room-banner-code").textContent=room;$("room-banner-help").textContent=symbol==="X"?"房間已建立！請將房號提供給另一位玩家。":"已成功加入房間。";$("copy-code").disabled=false;$("identity").textContent=`你是 ${symbol}（${symbol==="X"?"房主":"加入者"}）`;
      $("copy").disabled=false;$("create").disabled=true;$("join").disabled=true;$("limit").disabled=true;$("room-input").disabled=true;
      const u=new URL(location.href);u.searchParams.set("room",room);history.replaceState({},"",u);
      notice(symbol==="X"?"房間建立成功，等待另一位玩家加入。":"已加入房間，開始對戰。");updateView();
    }
    if(m.type==="state"){
      const previous=state;
      state=m;clockOffset=m.serverTime-Date.now();updateView();render();
      if(m.phase==="playing"&&previous?.phase==="finished")notice("新局開始！雙方已同意再戰，輪到 X 落子。");
    }
  });
  socket.addEventListener("close",()=>{$("connection").textContent="連線中斷";notice("連線中斷，請重新整理網頁。遊戲中斷線會判負。");connecting=false;symbol=null;state=null;room=null;clearRoomQuery();clearChat();$("create").disabled=false;$("join").disabled=false;$("limit").disabled=false;$("room-input").disabled=false;$("copy").disabled=true;$("copy-code").disabled=true;$("room-code").textContent="尚未加入";$("room-banner-code").textContent="尚未建立房間";$("room-banner-help").textContent="連線已中斷，請重新整理後再建立或加入房間。";updateView();render();});
  socket.addEventListener("error",()=>notice("無法連線伺服器。請確認已使用 npm start 啟動網路版，且裝置連得到該伺服器。"));
}
function render(){
  const b=state?.board;
  $("connection").textContent=socket?.readyState===1?(state?.phase==="waiting"?"等待對手":state?.phase==="playing"?"對戰中":state?.phase==="finished"?"遊戲結束":"已連線"):"尚未連線";
  $("counter").textContent=b?`共 ${b.counts.X+b.counts.O} 次有效落子`:"0 次有效落子";
  for(const p of ["X","O"]){
    $("count-"+p.toLowerCase()).textContent=state?`${state.players[p]?"在線":"離線"} · ${b.counts[p]} / ${state.limit==="100"?100:"∞"} 次有效落子`:"等待玩家";
    $("player-"+p.toLowerCase()).classList.toggle("active",!!b&&state.phase==="playing"&&b.turn===p);
  }
  if(!state)$("message").textContent="建立或加入房間開始對戰";
  else if(state.phase==="waiting")$("message").textContent="等待另一位玩家加入房間";
  else if(state.phase==="finished")$("message").textContent=b.winner==="draw"?"本局平手":`${b.winner} 獲勝${b.winner===symbol?"，恭喜你！":""}`;
  else $("message").textContent=b.turn===symbol?`輪到你（${symbol}）落子`:`等待 ${b.turn} 落子`;
  if(b){
    $("hint").textContent=state.phase==="finished"?(state.endReason||"本局結束"):
      state.phase==="waiting"?"將房間連結分享給朋友後即可開始。":
      (b.lastRemoved!==null?`此回合已移除 ${b.turn} 的 ${labels[b.lastRemoved]}，可在該位置重新落子。`:
       "棋盤上最早放置的棋子會縮小且變淡；第四顆起每回合先清除最舊棋子。");
  }
  const board=$("board");board.replaceChildren();
  for(let i=0;i<9;i++){
    const node=document.createElement("button");node.className="cell";node.type="button";
    const p=b?.cells[i]??null;
    const oldest=!!p&&b.queues[p].length===3&&b.queues[p][0]===i;
    const legal=!!b&&state.phase==="playing"&&b.turn===symbol&&p===null;
    node.disabled=!legal;node.classList.toggle("legal",legal);node.dataset.ghost=symbol||"";
    if(p){const piece=document.createElement("span");piece.className=`symbol ${p}${oldest?" oldest":""}`;piece.textContent=p;node.appendChild(piece);}
    const key=document.createElement("span");key.className="key";key.textContent=digits[i];node.appendChild(key);
    node.setAttribute("aria-label",`${labels[i]}：${p||"空格"}，按 ${digits[i]}`);
    node.addEventListener("click",()=>{if(legal)send({type:"move",index:i});});
    board.appendChild(node);
  }
  const list=$("history");list.replaceChildren();
  if(!b?.log.length){const li=document.createElement("li");li.textContent="尚未落子";list.appendChild(li);}
  else for(const entry of b.log){const li=document.createElement("li");li.textContent=`${entry.player} → ${labels[entry.index]}${entry.removed===null?"":`（先清除 ${labels[entry.removed]}）`}`;list.appendChild(li);}
  list.scrollTop=list.scrollHeight;
  $("resign").disabled=state?.phase!=="playing";
  $("rematch").disabled=state?.phase!=="finished"||state.rematchVotes?.includes(symbol)||!state.players.X||!state.players.O;
  if(state?.phase==="finished"){
    if(!state.players.X||!state.players.O)notice(`${state.endReason||"本局結束"}；對手已離線，無法再戰。`);
    else notice((state.endReason||"本局結束")+(state.rematchVotes.length?`；已同意再戰：${state.rematchVotes.join("、")}`:"。雙方可按再戰一局。"));
  }
  renderClock();
}
function renderClock(){
  const el=$("timer");
  if(!state||state.phase!=="playing"||!state.deadline){el.textContent="--";el.classList.remove("urgent");return;}
  const secs=Math.max(0,Math.ceil((state.deadline-Date.now()-clockOffset)/1000));
  el.textContent=String(secs).padStart(2,"0");el.classList.toggle("urgent",secs<=5);
}
document.addEventListener("DOMContentLoaded",()=>{
  $("chat-form").addEventListener("submit",event=>{
    event.preventDefault();
    const value=$("chat-input").value.trim();
    if(!room||!value)return;
    if(value.length>200){notice("訊息最多 200 字。");return;}
    send({type:"chat",text:value});
    $("chat-input").value="";
  });
  $("create").addEventListener("click",()=>connect(()=>send({type:"create",limit:$("limit").value})));
  $("join").addEventListener("click",()=>{
    const code=$("room-input").value.trim().toUpperCase();
    if(!/^[A-HJ-NP-Z2-9]{6}$/.test(code)){notice("請輸入 6 位正確的房間代碼。");return;}
    connect(()=>send({type:"join",room:code}));
  });
  const copyCode=async()=>{
    if(!room)return;
    try{await navigator.clipboard.writeText(room);notice("已複製房號："+room);}
    catch{notice("目前無法自動複製，請手動選取房號："+room);}
  };
  $("copy-code").addEventListener("click",copyCode);
  $("lobby-copy-code").addEventListener("click",copyCode);
  const copyLink=async()=>{
    const u=new URL(location.href);u.searchParams.set("room",room);
    try{await navigator.clipboard.writeText(u.href);notice("已複製邀請連結。");}catch{notice("請複製網址列的房間連結分享給對手。");}
  };
  $("copy").addEventListener("click",copyLink);
  $("lobby-copy-link").addEventListener("click",copyLink);
  $("lobby-leave").addEventListener("click",()=>{if(confirm("確定取消房間並離開嗎？"))location.href="online.html";});
  $("resign").addEventListener("click",()=>{if(confirm("確定認輸嗎？"))send({type:"resign"});});
  $("rematch").addEventListener("click",()=>send({type:"rematch"}));
  $("leave").addEventListener("click",()=>{if(room&&!confirm("確定離開？進行中的對局會判負。"))return;location.href="online.html";});
  document.addEventListener("keydown",e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName))return;
    const pos=digits.indexOf(Number(e.key));
    if(pos>=0&&e.key.length===1&&state?.phase==="playing"&&state.board.turn===symbol){e.preventDefault();const index=pos;if(state.board.cells[index]===null)send({type:"move",index});}
  });
  const fromUrl=new URL(location.href).searchParams.get("room");
  if(fromUrl){$("room-input").value=fromUrl.toUpperCase();notice("已填入邀請代碼，按「加入房間」開始對戰。");}
  setInterval(renderClock,150);
  updateView();
  clearChat();
  render();
});
