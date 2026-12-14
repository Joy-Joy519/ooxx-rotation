"use strict";
const {Board} = require("./app.js");
const {randomBytes} = require("node:crypto");
const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const turnSeconds = 15;
function roomCode(){return Array.from(randomBytes(6),n=>ROOM_CHARS[n%ROOM_CHARS.length]).join("");}
function snapshot(room){
  const b=room.board;
  return {type:"state",room:room.code,limit:b.limit,phase:room.phase,board:{cells:[...b.cells],queues:{X:[...b.queues.X],O:[...b.queues.O]},counts:{...b.counts},turn:b.turn,ended:b.ended,winner:b.winner,lastRemoved:b.lastRemoved,log:b.log.slice(-200)},players:{X:!!room.players.X,O:!!room.players.O},deadline:room.deadline,serverTime:Date.now(),endReason:room.endReason,rematchVotes:[...room.rematchVotes]};
}
class RoomManager{
  constructor({now=()=>Date.now(),send=(socket,data)=>{if(socket&&socket.readyState===1)socket.send(JSON.stringify(data));}}={}){
    this.rooms=new Map();this.members=new Map();this.now=now;this.send=send;
  }
  create(socket,limit="infinite"){
    if(this.members.has(socket))return {error:"你已加入房間，請先離開。"};
    if(!["infinite","100"].includes(limit))return {error:"無效的落子模式。"};
    let code;do{code=roomCode();}while(this.rooms.has(code));
    const room={code,board:new Board(limit),players:{X:socket,O:null},phase:"waiting",deadline:null,endReason:null,rematchVotes:new Set(),updatedAt:this.now(),chatLastSent:{X:-Infinity,O:-Infinity},chatMessages:[]};
    this.rooms.set(code,room);this.members.set(socket,{code,symbol:"X"});
    this.send(socket,{type:"joined",room:code,symbol:"X"});this.broadcast(room);
    return {room};
  }
  join(socket,code){
    if(this.members.has(socket))return {error:"你已加入房間，請先離開。"};
    const room=this.rooms.get(String(code||"").toUpperCase());
    if(!room)return {error:"找不到房間，請檢查代碼。"};
    if(room.players.O||room.phase!=="waiting")return {error:"房間已滿或已開始。"};
    room.players.O=socket;this.members.set(socket,{code:room.code,symbol:"O"});room.phase="playing";room.deadline=this.now()+turnSeconds*1000;room.updatedAt=this.now();
    this.send(socket,{type:"joined",room:room.code,symbol:"O"});this.broadcast(room);return {room};
  }
  broadcast(room){for(const symbol of ["X","O"]){if(room.players[symbol])this.send(room.players[symbol],snapshot(room));}}
  finish(room,winner,reason){
    room.board.ended=true;room.board.winner=winner;room.phase="finished";room.deadline=null;room.endReason=reason;room.rematchVotes.clear();room.updatedAt=this.now();this.broadcast(room);
  }
  move(socket,index){
    const member=this.members.get(socket);if(!member)return {error:"請先加入房間。"};
    const room=this.rooms.get(member.code);if(!room||room.phase!=="playing")return {error:"遊戲尚未開始或已結束。"};
    if(room.deadline!==null&&this.now()>=room.deadline){this.finish(room,room.board.turn==="X"?"O":"X","逾時判負");return {error:"回合已逾時。"};}
    if(room.board.turn!==member.symbol)return {error:"還沒輪到你。"};
    if(!room.board.play(index))return {error:"非法落子，請選擇空白位置。"};
    room.updatedAt=this.now();
    if(room.board.ended){room.phase="finished";room.endReason=room.board.winner==="draw"?"雙方各 100 次有效落子":"三顆棋子連線";room.deadline=null;}
    else room.deadline=this.now()+turnSeconds*1000;
    this.broadcast(room);return {ok:true};
  }
  resign(socket){
    const m=this.members.get(socket);if(!m)return {error:"尚未加入房間。"};
    const room=this.rooms.get(m.code);if(!room||room.phase!=="playing")return {error:"對局未進行中。"};
    this.finish(room,m.symbol==="X"?"O":"X","對手認輸");return {ok:true};
  }
  rematch(socket){
    const m=this.members.get(socket);if(!m)return {error:"尚未加入房間。"};
    const room=this.rooms.get(m.code);if(!room||room.phase!=="finished"||!room.players.X||!room.players.O)return {error:"目前無法再戰。"};
    room.rematchVotes.add(m.symbol);
    if(room.rematchVotes.size===2){
      const limit=room.board.limit;room.board=new Board(limit);room.phase="playing";room.endReason=null;room.deadline=this.now()+turnSeconds*1000;room.rematchVotes.clear();
    }
    room.updatedAt=this.now();this.broadcast(room);return {ok:true};
  }
  chat(socket,text){
    const member=this.members.get(socket);
    if(!member)return {error:"請先加入房間才能傳送訊息。"};
    const room=this.rooms.get(member.code);
    if(!room||room.players[member.symbol]!==socket)return {error:"房間已不存在。"};
    if(typeof text!=="string")return {error:"訊息格式錯誤。"};
    const clean=text.trim();
    if(!clean||clean.length>200||/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(clean))return {error:"訊息不可空白，最多 200 字。"};
    const now=this.now();
    if(now-room.chatLastSent[member.symbol]<500)return {error:"訊息傳送太快，請稍後再試。"};
    room.chatLastSent[member.symbol]=now;
    const message={type:"chat",player:member.symbol,text:clean,time:now};
    room.chatMessages.push(message);
    if(room.chatMessages.length>50)room.chatMessages.shift();
    for(const player of ["X","O"]){if(room.players[player])this.send(room.players[player],message);}
    return {ok:true};
  }
  leave(socket){
    const m=this.members.get(socket);if(!m)return;
    const room=this.rooms.get(m.code);this.members.delete(socket);
    if(!room)return;
    room.players[m.symbol]=null;
    const other=m.symbol==="X"?"O":"X";
    if(room.players[other]){
      if(room.phase==="playing")this.finish(room,other,"對手離線");
      else this.broadcast(room);
    } else this.rooms.delete(room.code);
    room.updatedAt=this.now();
  }
  tick(){
    for(const room of this.rooms.values()){
      if(room.phase==="playing"&&room.deadline!==null&&this.now()>=room.deadline){
        this.finish(room,room.board.turn==="X"?"O":"X","15 秒內未落子");
      }
      if(room.phase==="finished"&&this.now()-room.updatedAt>2*60*60*1000){
        for(const s of [room.players.X,room.players.O])if(s)this.members.delete(s);
        this.rooms.delete(room.code);
      }
    }
  }
}
module.exports={RoomManager,snapshot,turnSeconds};
