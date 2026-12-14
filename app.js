"use strict";

const WIN_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const LABELS = ["A3","B3","C3","A2","B2","C2","A1","B1","C1"];
const KEYS = {7:0,8:1,9:2,4:3,5:4,6:5,1:6,2:7,3:8};
const STORAGE_PREFIX = "ooxx-rotation-v1:";

class Board {
  constructor(limit="infinite") {
    this.cells=Array(9).fill(null);
    this.queues={X:[],O:[]};
    this.counts={X:0,O:0};
    this.turn="X";
    this.limit=limit;
    this.ended=false;
    this.winner=null;
    this.lastRemoved=null;
    this.log=[];
  }
  clone() {
    const copy=new Board(this.limit);
    copy.cells=[...this.cells];
    copy.queues={X:[...this.queues.X],O:[...this.queues.O]};
    copy.counts={...this.counts};
    copy.turn=this.turn;
    copy.ended=this.ended;
    copy.winner=this.winner;
    copy.lastRemoved=this.lastRemoved;
    copy.log=this.log.map(x=>({...x}));
    return copy;
  }
  // 每次輪到玩家時，先清除該玩家最早放置的棋子。
  beginTurn() {
    if(this.ended) return null;
    const q=this.queues[this.turn];
    this.lastRemoved=null;
    if(q.length===3){
      const index=q.shift();
      this.cells[index]=null;
      this.lastRemoved=index;
    }
    return this.lastRemoved;
  }
  legalMoves() {return this.ended?[]:this.cells.flatMap((p,i)=>p===null?[i]:[]);}
  checkWinner() {return WIN_LINES.find(l=>l.every(i=>this.cells[i]!==null&&this.cells[i]===this.cells[l[0]]))?.map(i=>this.cells[i])[0]||null;}
  play(index) {
    if(!Number.isInteger(index)||index<0||index>8||!this.legalMoves().includes(index))return false;
    const p=this.turn, removed=this.lastRemoved;
    this.cells[index]=p;
    this.queues[p].push(index);
    this.counts[p]++;
    this.log.push({player:p,index,removed,number:this.counts[p]});
    this.lastRemoved=null;
    const winner=this.checkWinner();
    if(winner){this.ended=true;this.winner=winner;return true;}
    if(this.limit==="100"&&this.counts.X>=100&&this.counts.O>=100){this.ended=true;this.winner="draw";return true;}
    this.turn=p==="X"?"O":"X";
    this.beginTurn();
    return true;
  }
}

class Player {constructor(name,symbol){this.name=name;this.symbol=symbol;}}
class ComputerPlayer extends Player {
  constructor(difficulty){super("電腦 O","O");this.difficulty=difficulty;}
  static evaluate(board) {
    if(board.winner==="O")return 100000;
    if(board.winner==="X")return -100000;
    if(board.winner==="draw")return 0;
    let value=0;
    for(const line of WIN_LINES){
      const xs=line.filter(i=>board.cells[i]==="X").length;
      const os=line.filter(i=>board.cells[i]==="O").length;
      if(xs&&os)continue;
      if(os)value+=(os===2?13:2);
      if(xs)value-=(xs===2?16:2);
    }
    if(board.cells[4]==="O")value+=2;
    if(board.cells[4]==="X")value-=2;
    return value;
  }
  static search(board,depth,alpha=-Infinity,beta=Infinity){
    if(board.ended||depth===0)return ComputerPlayer.evaluate(board);
    const moves=board.legalMoves();
    if(board.turn==="O"){
      let best=-Infinity;
      for(const move of moves){const next=board.clone();next.play(move);best=Math.max(best,ComputerPlayer.search(next,depth-1,alpha,beta));alpha=Math.max(alpha,best);if(alpha>=beta)break;}
      return best;
    }
    let best=Infinity;
    for(const move of moves){const next=board.clone();next.play(move);best=Math.min(best,ComputerPlayer.search(next,depth-1,alpha,beta));beta=Math.min(beta,best);if(alpha>=beta)break;}
    return best;
  }
  choose(board){
    const moves=board.legalMoves();
    if(!moves.length)return null;
    if(this.difficulty==="easy")return {move:moves[Math.floor(Math.random()*moves.length)],details:[],reason:"簡單模式：從合法位置中隨機選擇。"};
    const depth=this.difficulty==="hard"?4:2;
    const details=moves.map(move=>{
      const next=board.clone();next.play(move);
      const raw=ComputerPlayer.search(next,depth-1);
      // 普通模式也優先考慮下一回合的威脅；困難模式搜尋更深。
      return {move,score:raw};
    }).sort((a,b)=>b.score-a.score);
    const top=details.filter(x=>x.score===details[0].score);
    const best=top[Math.floor(Math.random()*top.length)];
    const winning=details[0].score>=100000;
    const avoiding=details.some(x=>x.score<=-10000)&&details[0].score>-10000;
    const reason=winning?"進攻：這步可以形成三顆連線，直接獲勝。":avoiding?"防守：避免落入對手接下來能獲勝的局面。":"局面評估：比較連線機會及棋子輪替後的局面，選擇評分較佳的位置。";
    return {move:best.move,details,reason,depth};
  }
}

class GameController {
  constructor(){
    this.dom={};
    this.board=new Board();
    this.mode="ai";
    this.difficulty="normal";
    this.lesson="basic";
    this.snapshots=[];
    this.busy=false;
    this.job=null;
    this.epoch=0;
    this.suggestion=null;
    this.analysis=null;
  }
  init(){
    for(const id of ["board","mode","limit","difficulty","lesson","new-game","restart","undo","suggest","resign","reset-stats","message","status-pill","move-counter","hint-line","count-x","count-o","name-o","player-x","player-o","analysis-text","analysis-detail","history","stats-scope","stat-wins","stat-losses","stat-draws","stat-rate","stat-total","stat-streak","stat-best","rate-bar","difficulty-wrap","lesson-wrap","confirm-dialog","dialog-title","dialog-body"]){this.dom[id]=document.getElementById(id);}
    this.dom.board.innerHTML="";
    for(let i=0;i<9;i++){
      const b=document.createElement("button");b.className="cell";b.type="button";b.setAttribute("aria-label",`${LABELS[i]}，數字鍵 ${[7,8,9,4,5,6,1,2,3][i]}`);b.addEventListener("click",()=>this.humanMove(i));this.dom.board.appendChild(b);
    }
    this.dom.mode.addEventListener("change",()=>this.refreshSettings());
    this.dom["new-game"].addEventListener("click",()=>this.newGame());
    this.dom.restart.addEventListener("click",()=>this.newGame());
    this.dom.undo.addEventListener("click",()=>this.undo());
    this.dom.suggest.addEventListener("click",()=>this.showSuggestion());
    this.dom.resign.addEventListener("click",()=>this.confirmAction("確定認輸？","這場遊戲將判定你敗北。",()=>this.resign()));
    this.dom["reset-stats"].addEventListener("click",()=>this.confirmAction("清除戰績？","只會清除目前對戰模式與難度的本機戰績。",()=>this.resetStats()));
    this.dom.difficulty.addEventListener("change",()=>this.refreshSettings());
    this.dom.limit.addEventListener("change",()=>this.refreshSettings());
    this.dom.lesson.addEventListener("change",()=>{this.lesson=this.dom.lesson.value;this.render();});
    document.addEventListener("keydown",e=>{
      if(e.ctrlKey||e.altKey||e.metaKey||this.dom["confirm-dialog"].open||["SELECT","INPUT","TEXTAREA"].includes(document.activeElement?.tagName))return;
      const i=KEYS[e.key];if(i!==undefined){e.preventDefault();this.humanMove(i);}
    });
    this.newGame();
  }
  refreshSettings(){
    const ai=this.dom.mode.value==="ai";
    this.dom["difficulty-wrap"].hidden=!ai;
    this.dom["lesson-wrap"].hidden=!ai;
    this.renderStats();
  }
  newGame(){
    this.epoch++;clearTimeout(this.job);this.job=null;
    this.mode=this.dom.mode.value;
    this.difficulty=this.dom.difficulty.value;
    this.lesson=this.dom.lesson.value;
    this.board=new Board(this.dom.limit.value);
    this.snapshots=[];this.busy=false;this.suggestion=null;this.analysis=null;
    this.refreshSettings();this.render();
  }
  humanMove(index){
    if(this.busy||this.board.ended||(this.mode==="ai"&&this.board.turn==="O"))return;
    const old=this.board.clone();
    if(!this.board.play(index))return;
    this.snapshots.push(old);
    this.suggestion=null;
    this.analysis=null;
    this.finishOrRender();
    if(!this.board.ended&&this.mode==="ai")this.scheduleAI();
  }
  scheduleAI(){
    this.busy=true;this.render();
    const epoch=this.epoch;
    this.job=setTimeout(()=>{
      if(epoch!==this.epoch||this.board.ended||this.board.turn!=="O")return;
      const computer=new ComputerPlayer(this.difficulty);
      const choice=computer.choose(this.board);
      if(choice){this.board.play(choice.move);this.analysis={...choice,position:LABELS[choice.move],difficulty:this.difficulty};}
      this.busy=false;this.job=null;this.finishOrRender();
    },350);
  }
  finishOrRender(){if(this.board.ended)this.recordResult();this.render();}
  undo(){
    if(this.busy||!this.snapshots.length||this.board.ended)return;
    this.epoch++;clearTimeout(this.job);this.job=null;
    this.board=this.snapshots.pop();
    this.busy=false;this.analysis=null;this.suggestion=null;this.render();
  }
  showSuggestion(){
    if(this.board.ended||this.busy||this.mode!=="ai"||this.board.turn!=="X")return;
    const legal=this.board.legalMoves();
    let best=-Infinity,bestMove=null;
    for(const move of legal){const test=this.board.clone();test.play(move);const score=ComputerPlayer.search(test,3);if(-score>best){best=-score;bestMove=move;}}
    this.suggestion=bestMove;this.render();
  }
  resign(){
    if(this.board.ended||this.busy)return;
    this.epoch++;clearTimeout(this.job);this.busy=false;
    this.board.ended=true;this.board.winner=this.board.turn==="X"?"O":"X";
    this.board.log.push({resigned:this.board.turn});
    this.recordResult();this.render();
  }
  confirmAction(title,body,onConfirm){
    const dialog=this.dom["confirm-dialog"];
    this.dom["dialog-title"].textContent=title;
    this.dom["dialog-body"].textContent=body;
    const handler=()=>{dialog.removeEventListener("close",handler);if(dialog.returnValue==="confirm")onConfirm();};
    dialog.addEventListener("close",handler);
    dialog.showModal();
  }
  getStatKey(){return STORAGE_PREFIX+this.mode+":"+(this.mode==="ai"?this.difficulty:"pvp")+":"+this.board.limit;}
  loadStats(){try{return {...{wins:0,losses:0,draws:0,streak:0,best:0},...JSON.parse(localStorage.getItem(this.getStatKey())||"{}")};}catch{return {wins:0,losses:0,draws:0,streak:0,best:0};}}
  recordResult(){
    if(this.board.resultRecorded)return;
    this.board.resultRecorded=true;
    const stats=this.loadStats();
    if(this.board.winner==="draw"){stats.draws++;stats.streak=0;}
    else if(this.board.winner==="X"){stats.wins++;stats.streak++;stats.best=Math.max(stats.best,stats.streak);}
    else {stats.losses++;stats.streak=0;}
    try{localStorage.setItem(this.getStatKey(),JSON.stringify(stats));}catch{/* 私密模式等情況可能不允許保存 */}
  }
  resetStats(){try{localStorage.removeItem(this.getStatKey());}catch{}this.renderStats();}
  renderStats(){
    const s=this.loadStats(),total=s.wins+s.losses+s.draws,rate=total?Math.round(s.wins/total*100):0;
    for(const [id,value] of Object.entries({"stat-wins":s.wins,"stat-losses":s.losses,"stat-draws":s.draws,"stat-rate":rate+"%","stat-total":total,"stat-streak":s.streak,"stat-best":s.best}))this.dom[id].textContent=value;
    this.dom["rate-bar"].style.width=rate+"%";
    this.dom["stats-scope"].textContent=this.mode==="ai"?`人機 · ${{easy:"簡單",normal:"普通",hard:"困難"}[this.difficulty]} · ${this.board.limit==="100"?"每人 100 次":"無限落子"}`:`雙人 · ${this.board.limit==="100"?"每人 100 次":"無限落子"}（以 X 計）`;
  }
  render(){
    const b=this.board;
    this.dom["name-o"].textContent=this.mode==="ai"?"電腦 O":"玩家 O";
    for(const p of ["X","O"]){
      this.dom["count-"+p.toLowerCase()].textContent=`${b.counts[p]} / ${b.limit==="100"?100:"∞"} 次有效落子`;
      this.dom["player-"+p.toLowerCase()].classList.toggle("active",!b.ended&&b.turn===p);
    }
    const message=b.ended?(b.winner==="draw"?"本局平手！":(this.mode==="ai"?(b.winner==="X"?"你贏了！":"電腦獲勝！"):`玩家 ${b.winner} 獲勝！`)):(this.busy?"電腦思考中…":`輪到 ${this.mode==="ai"&&b.turn==="X"?"玩家 X":this.mode==="ai"?"電腦 O":"玩家 "+b.turn}`);
    this.dom.message.textContent=message;
    this.dom["status-pill"].textContent=b.ended?"遊戲結束":`目前回合：${b.turn}`;
    this.dom["move-counter"].textContent=`已完成 ${b.counts.X+b.counts.O} 次有效落子`;
    this.dom["hint-line"].textContent=b.ended?"可重新開始進行下一場對戰。":b.lastRemoved!==null?`回合開始：已移除 ${b.turn} 最早的 ${LABELS[b.lastRemoved]}，現在可以選擇任何空格（包含該位置）。`:"每人最多保留三顆棋子；即將清除的棋子會縮小且變淡。";
    const cells=this.dom.board.children;
    for(let i=0;i<9;i++){
      const node=cells[i],p=b.cells[i],old=p!==null&&b.queues[p].length===3&&b.queues[p][0]===i;
      const canAct=!b.ended&&!this.busy&&(this.mode==="pvp"||b.turn==="X");
      const legal=canAct&&!p;
      node.disabled=!legal;
      node.classList.toggle("legal",legal);node.classList.toggle("suggested",this.suggestion===i);
      node.dataset.ghost=b.turn;
      node.innerHTML=p?`<span class="symbol ${p}${old?" oldest":""}" aria-hidden="true">${p}</span>`:"";
      const key=document.createElement("span");key.className="key";key.textContent=[7,8,9,4,5,6,1,2,3][i];node.appendChild(key);
      node.setAttribute("aria-label",`${LABELS[i]}，${p?"棋子 "+p+(old?"，即將清除":""):"空格"}，按鍵 ${key.textContent}`);
    }
    this.dom.undo.disabled=this.busy||!this.snapshots.length||b.ended;
    this.dom.suggest.disabled=this.mode!=="ai"||this.busy||b.ended||b.turn!=="X";
    this.dom.resign.disabled=b.ended||this.busy;
    this.renderAnalysis();this.renderHistory();this.renderStats();
  }
  renderAnalysis(){
    const text=this.dom["analysis-text"],detail=this.dom["analysis-detail"];
    detail.hidden=true;detail.replaceChildren();
    if(this.mode!=="ai"){text.textContent="雙人對戰模式不提供電腦決策教學。";return;}
    if(this.lesson==="off"){text.textContent="教學模式已關閉。可在上方設定切換。";return;}
    if(this.suggestion!==null){text.textContent=`提示：可以考慮 ${LABELS[this.suggestion]}。此提示只供參考。`;return;}
    if(!this.analysis){text.textContent="電腦落子後會在這裡說明策略。";return;}
    const a=this.analysis;
    text.textContent=`電腦選擇 ${a.position}。${a.reason}`;
    if(this.lesson==="advanced"){
      detail.hidden=false;
      const strong=document.createElement("strong");strong.textContent=`候選位置與局面分數（搜尋深度 ${a.depth||0}）`;detail.appendChild(strong);
      if(a.details.length){const ul=document.createElement("ul");for(const x of a.details){const li=document.createElement("li");li.textContent=`${LABELS[x.move]}：${x.score}`;ul.appendChild(li);}detail.appendChild(ul);}
      else{const p=document.createElement("p");p.textContent="簡單模式使用隨機落子，沒有搜尋評分。";detail.appendChild(p);}
    }
  }
  renderHistory(){
    const list=this.dom.history;list.replaceChildren();
    if(!this.board.log.length){const li=document.createElement("li");li.className="muted";li.textContent="本局尚未落子";list.appendChild(li);return;}
    this.board.log.forEach(entry=>{const li=document.createElement("li");li.textContent=entry.resigned?`${entry.resigned} 認輸`:`${entry.player} → ${LABELS[entry.index]}${entry.removed===null?"":`（先移除 ${LABELS[entry.removed]}）`}`;list.appendChild(li);});
    list.scrollTop=list.scrollHeight;
  }
}

if(typeof module!=="undefined"&&module.exports){module.exports={Board,ComputerPlayer,WIN_LINES,LABELS};}
if(typeof document!=="undefined")document.addEventListener("DOMContentLoaded",()=>{const game=new GameController();game.init();});
