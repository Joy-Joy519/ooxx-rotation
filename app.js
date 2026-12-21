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
  static search(board,depth,alpha=-Infinity,beta=Infinity,metrics=null){
    if(metrics)metrics.nodes++;
    if(board.ended||depth===0)return ComputerPlayer.evaluate(board);
    const moves=board.legalMoves();
    if(board.turn==="O"){
      let best=-Infinity;
      for(const move of moves){const next=board.clone();next.play(move);best=Math.max(best,ComputerPlayer.search(next,depth-1,alpha,beta,metrics));alpha=Math.max(alpha,best);if(alpha>=beta)break;}
      return best;
    }
    let best=Infinity;
    for(const move of moves){const next=board.clone();next.play(move);best=Math.min(best,ComputerPlayer.search(next,depth-1,alpha,beta,metrics));beta=Math.min(beta,best);if(alpha>=beta)break;}
    return best;
  }
  choose(board){
    const moves=board.legalMoves();
    if(!moves.length)return null;
    if(this.difficulty==="easy")return {move:moves[Math.floor(Math.random()*moves.length)],details:[],reason:"簡單模式：從合法位置中隨機選擇。"};
    const depth=this.difficulty==="hard"?4:2;
    const metrics={nodes:0};
    const details=moves.map(move=>{
      const next=board.clone();next.play(move);
      const raw=ComputerPlayer.search(next,depth-1,-Infinity,Infinity,metrics);
      // 普通模式也優先考慮下一回合的威脅；困難模式搜尋更深。
      return {move,score:raw};
    }).sort((a,b)=>b.score-a.score);
    const top=details.filter(x=>x.score===details[0].score);
    const best=top[Math.floor(Math.random()*top.length)];
    const winning=details[0].score>=100000;
    const avoiding=details.some(x=>x.score<=-10000)&&details[0].score>-10000;
    const reason=winning?"進攻：這步可以形成三顆連線，直接獲勝。":avoiding?"防守：避免落入對手接下來能獲勝的局面。":"局面評估：比較連線機會及棋子輪替後的局面，選擇評分較佳的位置。";
    return {move:best.move,details,reason,depth,nodes:metrics.nodes};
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
    this.suggestion=null;this.recommendations=null;this.preview=null;this.coachAnswer="";
    this.analysis=null;this.analysisTab="situation";
    this.hintsUsed=0;this.usedHint=false;this.recommendations=null;this.preview=null;this.coachAnswer="";this.statFilter="clean";this.lastAIBefore=null;this.lastHumanTurn=null;this.lastHumanMove=null;this.reviewBoard=null;this.recommendationRanked=null;
  }
  init(){
    for(const id of ["board","mode","limit","difficulty","lesson","new-game","restart","undo","suggest","resign","reset-stats","message","status-pill","move-counter","hint-line","count-x","count-o","name-o","player-x","player-o","analysis-text","analysis-detail","history","stats-scope","stat-wins","stat-losses","stat-draws","stat-rate","stat-total","stat-streak","stat-best","rate-bar","difficulty-wrap","lesson-wrap","confirm-dialog","dialog-title","dialog-body","coach-panel","coach-why","coach-other","coach-next","coach-answer","coach-candidates","hints-left","preview-banner","preview-exit","stat-filters","analysis-tabs"]){this.dom[id]=document.getElementById(id);}
    this.dom.board.innerHTML="";
    for(let i=0;i<9;i++){
      const b=document.createElement("button");b.className="cell";b.type="button";b.setAttribute("aria-label",`${LABELS[i]}，數字鍵 ${[7,8,9,4,5,6,1,2,3][i]}`);b.addEventListener("click",()=>this.humanMove(i));this.dom.board.appendChild(b);
    }
    this.dom.mode.addEventListener("change",()=>this.refreshSettings());
    this.dom["new-game"].addEventListener("click",()=>this.newGame());
    this.dom.restart.addEventListener("click",()=>this.newGame());
    this.dom.undo.addEventListener("click",()=>this.undo());
    this.dom.suggest.addEventListener("click",()=>this.showSuggestion());
    this.dom["analysis-tabs"].addEventListener("click",e=>{const tab=e.target.closest("[data-analysis-tab]");if(tab){this.analysisTab=tab.dataset.analysisTab;this.renderAnalysis();}});
    this.dom["coach-why"].addEventListener("click",()=>this.coachExplain("why"));
    this.dom["coach-other"].addEventListener("click",()=>this.coachExplain("other"));
    this.dom["coach-next"].addEventListener("click",()=>this.showSuggestion());
    this.dom["preview-exit"].addEventListener("click",()=>{this.preview=null;this.render();});
    this.dom["stat-filters"].addEventListener("click",e=>{const btn=e.target.closest("[data-stat]");if(btn){this.statFilter=btn.dataset.stat;this.renderStats();}});
    this.dom.resign.addEventListener("click",()=>this.confirmAction("確定認輸？","這場遊戲將判定你敗北。",()=>this.resign()));
    this.dom["reset-stats"].addEventListener("click",()=>this.confirmAction("清除戰績？","只會清除目前對戰模式與難度的本機戰績。",()=>this.resetStats()));
    this.dom.difficulty.addEventListener("change",()=>this.refreshSettings());
    this.dom.limit.addEventListener("change",()=>this.refreshSettings());
    this.dom.lesson.addEventListener("change",()=>{this.lesson=this.dom.lesson.value;this.preview=null;this.render();});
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
    // 下拉選單只是下一局的設定；當前對局及其戰績維持原狀。
  }
  newGame(){
    this.epoch++;clearTimeout(this.job);this.job=null;
    this.mode=this.dom.mode.value;
    this.difficulty=this.dom.difficulty.value;
    this.lesson=this.dom.lesson.value;
    this.board=new Board(this.dom.limit.value);
    this.snapshots=[];this.busy=false;this.suggestion=null;this.analysis=null;this.analysisTab="situation";
    this.hintsUsed=0;this.usedHint=false;this.recommendations=null;this.preview=null;this.coachAnswer="";this.lastHumanTurn=null;this.lastHumanMove=null;this.reviewBoard=null;this.recommendationRanked=null;
    this.refreshSettings();this.render();
  }
  humanMove(index){
    if(this.preview||this.busy||this.board.ended||(this.mode==="ai"&&this.board.turn==="O"))return;
    const old=this.board.clone();
    if(!this.board.play(index))return;
    this.snapshots.push(old);
    if(this.mode==="ai"){this.lastHumanTurn=old;this.lastHumanMove=index;}
    this.reviewBoard=null;this.recommendationRanked=null;
    this.suggestion=null;this.recommendations=null;this.preview=null;this.coachAnswer="";
    this.analysis=null;
    this.finishOrRender();
    if(!this.board.ended&&this.mode==="ai")this.scheduleAI();
  }
  scheduleAI(){
    this.busy=true;this.render();
    const epoch=this.epoch;
    this.job=setTimeout(()=>{
      if(epoch!==this.epoch||this.board.ended||this.board.turn!=="O")return;
      const before=this.board.clone();
      let choice=null;
      let warning="";
      try{
        choice=new ComputerPlayer(this.difficulty).choose(before);
      }catch(error){
        console.error("OOXX 電腦決策發生錯誤：",error);
        warning="電腦策略分析遇到問題，這回合改用安全落子。";
      }
      try{
        // 即使教練模組載入失敗，也不能阻止電腦完成合法落子。
        const legal=this.board.legalMoves();
        const move=choice&&legal.includes(choice.move)?choice.move:legal[0];
        if(move!==undefined){
          let coach={
            basic:warning||`我這步選了 ${LABELS[move]}！繼續看看接下來的變化吧。`,
            why:`我這步落在 ${LABELS[move]}。這次沒有完整的策略分析可以顯示。`,
            alternatives:"本回合暫時無法顯示其他候選位置的比較。"
          };
          // 教練說明是額外功能，不應影響遊戲核心。
          if(choice&&typeof CoachEngine!=="undefined"){
            try{
              // 搜尋與分析分離：實際落子依 ComputerPlayer 的結果，報告只讀資料。
              coach=CoachEngine.createReport(before,choice,move);
            }catch(error){
              console.error("OOXX 教練分析發生錯誤：",error);
              coach.basic="這一步已經順利完成，但詳細教學暫時無法顯示。";
            }
          }
          this.board.play(move);
          this.analysis={...(choice||{}),move,position:LABELS[move],difficulty:this.difficulty,
            depth:choice?.depth||0,nodes:choice?.nodes||0,coach};
        }
      }catch(error){
        console.error("OOXX 電腦回合執行失敗：",error);
        const legal=this.board.legalMoves();
        if(legal.length){
          this.board.play(legal[0]);
          this.analysis=null;
        }
      }finally{
        // 無論搜尋或文字生成是否成功，都必須解除思考鎖定。
        this.busy=false;this.job=null;
        if(epoch===this.epoch)this.finishOrRender();
      }
    },350);
  }
  finishOrRender(){if(this.board.ended)this.recordResult();this.render();}
  undo(){
    if(this.busy||!this.snapshots.length||this.board.ended)return;
    this.epoch++;clearTimeout(this.job);this.job=null;
    this.board=this.snapshots.pop();
    this.busy=false;this.analysis=null;this.suggestion=null;this.recommendations=null;this.preview=null;this.coachAnswer="";this.lastHumanTurn=null;this.lastHumanMove=null;this.reviewBoard=null;this.recommendationRanked=null;this.render();
  }
  // 對局中的提示：成功取得推薦後才扣次數；對局結束可免費檢討最後一手。
  showSuggestion(){
    if(this.busy||this.mode!=="ai"||this.lesson!=="advanced")return;
    if(this.board.ended){this.showPostgameReview();return;}
    if(this.board.turn!=="X")return;
    if(!this.recommendations){
      if(this.hintsUsed>=3){this.coachAnswer="本局三次提示已用完；可以繼續自行下棋，賽後仍能免費檢討。";this.renderAnalysis();return;}
      try{
        if(typeof CoachEngine==="undefined")throw new Error("CoachEngine 未載入");
        const ranked=CoachEngine.displayScores(CoachEngine.rank(this.board,3));
        if(!ranked.length){this.coachAnswer="目前沒有可推薦的合法位置。";this.renderAnalysis();return;}
        this.recommendationRanked=ranked;
        this.recommendations=ranked.slice(0,3);
        this.hintsUsed++;this.usedHint=true;
      }catch(error){
        console.error("OOXX 落子提示失敗：",error);
        this.coachAnswer="提示分析暫時失敗，沒有扣除提示次數。請確認 ai-coach.js 成功載入後再試。";
        this.renderAnalysis();return;
      }
    }
    this.reviewBoard=null;
    this.suggestion=this.recommendations[0].move;
    this.coachAnswer="已標出前三個推薦位置。點選右側候選項即可預演你的一步；預演不會真正落子。";
    this.render();
  }
  showPostgameReview(){
    if(!this.board.ended||this.mode!=="ai"||this.lesson!=="advanced")return;
    if(!this.lastHumanTurn){this.coachAnswer="這局沒有可回顧的玩家落子。";this.renderAnalysis();return;}
    try{
      if(typeof CoachEngine==="undefined")throw new Error("CoachEngine 未載入");
      const ranked=CoachEngine.displayScores(CoachEngine.rank(this.lastHumanTurn,3));
      if(!ranked.length){this.coachAnswer="最後一手之前沒有可比較的合法位置。";this.renderAnalysis();return;}
      this.reviewBoard=this.lastHumanTurn.clone();
      this.recommendationRanked=ranked;
      this.recommendations=ranked.slice(0,3);
      this.preview=null;this.suggestion=null;
      const chosen=ranked.find(c=>c.move===this.lastHumanMove);
      const best=ranked[0];
      const comparison=chosen&&chosen.score===best.score?"你當時選的位置也是並列最佳選擇之一。":`你當時選了 ${LABELS[this.lastHumanMove]}（相對評分 ${chosen?.score??"不適用"}），這次有限深度分析最推薦 ${LABELS[best.move]}（相對評分 ${best.score}）。`;
      this.coachAnswer=`賽後回顧：${comparison} 右側顯示最後一次玩家落子前的前三個候選位置；點選可單步預演。搜尋評分不是勝率，也不保證一定能避免落敗。`;
    }catch(error){
      console.error("OOXX 賽後檢討失敗：",error);
      this.coachAnswer="賽後檢討暫時無法計算，請確認 ai-coach.js 已正常載入。";
    }
    this.render();
  }
  coachExplain(type){
    if(this.lesson!=="advanced"||this.mode!=="ai")return;
    if(!this.analysis){this.coachAnswer="電腦還沒落子呢！等我下完一手，就能一起聊聊這一步的想法。";}
    else {this.coachAnswer=type==="why"?this.analysis.coach.why:this.analysis.coach.alternatives;this.analysisTab=type==="why"?"situation":"compare";}
    this.renderAnalysis();
  }
  showPreview(entry){
    if(!this.recommendations||!this.recommendations.some(x=>x.move===entry.move))return;
    const source=this.reviewBoard||this.board;
    try{
      const info=CoachEngine.candidateText(source,entry,this.recommendationRanked||this.recommendations);
      this.preview={move:entry.move,board:entry.preview};this.suggestion=entry.move;
      this.coachAnswer=`${this.reviewBoard?"賽後回顧 · ":""}${info.title}：${info.reason} ${info.risk} 這只是單步預演，不會修改實際對局。`;
    }catch(error){
      console.error("OOXX 預演說明失敗：",error);
      this.preview={move:entry.move,board:entry.preview};this.suggestion=entry.move;
      this.coachAnswer=`已預演 ${LABELS[entry.move]}，不會修改正式對局。`;
    }
    this.render();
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
  getStatKey(category=this.statFilter){
    const prefix=category==="legacy"?STORAGE_PREFIX:"ooxx-rotation-v2:";
    const basic=prefix+this.mode+":"+(this.mode==="ai"?this.difficulty:"pvp")+":"+this.board.limit;
    return category==="legacy"?basic:basic+":"+category;
  }
  emptyStats(){return {wins:0,losses:0,draws:0,streak:0,best:0};}
  readStats(category){
    try{const v=JSON.parse(localStorage.getItem(this.getStatKey(category))||"{}");return {...this.emptyStats(),...v};}
    catch{return this.emptyStats();}
  }
  loadStats(){
    if(this.statFilter!=="all")return this.readStats(this.mode==="pvp"?"legacy":this.statFilter);
    const a=this.readStats("clean"),b=this.readStats("assisted");
    return {wins:a.wins+b.wins,losses:a.losses+b.losses,draws:a.draws+b.draws,streak:0,best:Math.max(a.best,b.best)};
  }
  recordResult(){
    if(this.board.resultRecorded)return;
    this.board.resultRecorded=true;
    const category=this.mode==="ai"?(this.usedHint?"assisted":"clean"):"legacy";
    const stats=this.readStats(category);
    if(this.board.winner==="draw"){stats.draws++;stats.streak=0;}
    else if(this.board.winner==="X"){stats.wins++;stats.streak++;stats.best=Math.max(stats.best,stats.streak);}
    else {stats.losses++;stats.streak=0;}
    try{localStorage.setItem(this.getStatKey(category),JSON.stringify(stats));}catch{}
  }
  resetStats(){
    const categories=this.statFilter==="all"?["clean","assisted"]:[this.mode==="pvp"?"legacy":this.statFilter];
    try{for(const c of categories)localStorage.removeItem(this.getStatKey(c));}catch{}
    this.renderStats();
  }
  renderStats(){
    const s=this.loadStats(),total=s.wins+s.losses+s.draws,rate=total?Math.round(s.wins/total*100):0;
    for(const [id,value] of Object.entries({"stat-wins":s.wins,"stat-losses":s.losses,"stat-draws":s.draws,"stat-rate":rate+"%","stat-total":total,"stat-streak":this.statFilter==="all"?"—":s.streak,"stat-best":s.best}))this.dom[id].textContent=value;
    this.dom["rate-bar"].style.width=rate+"%";
    const categories={clean:"無提示",assisted:"有提示",all:"全部戰績"};
    this.dom["stats-scope"].textContent=(this.mode==="ai"?`人機 · ${{easy:"簡單",normal:"普通",hard:"困難"}[this.difficulty]}`:"雙人")+` · ${this.board.limit==="100"?"每人 100 次":"無限落子"} · ${this.mode==="pvp"?"雙人戰績":categories[this.statFilter]}`;
    this.dom["stat-filters"].hidden=this.mode!=="ai";
    for(const btn of this.dom["stat-filters"].querySelectorAll("[data-stat]"))btn.classList.toggle("selected",btn.dataset.stat===this.statFilter);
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
    const showing=this.preview?.board||b;
    for(let i=0;i<9;i++){
      const node=cells[i],p=showing.cells[i],old=p!==null&&showing.queues[p].length===3&&showing.queues[p][0]===i;
      const canAct=!b.ended&&!this.busy&&(this.mode==="pvp"||b.turn==="X");
      const legal=canAct&&!p&&!this.preview;
      node.disabled=!legal;
      node.classList.toggle("legal",legal);node.classList.toggle("suggested",!this.preview&&!this.reviewBoard&&!!this.recommendations?.some(x=>x.move===i));
      node.classList.toggle("preview-new",!!this.preview&&this.preview.move===i);
      node.classList.toggle("preview-removal",!!this.preview&&b.lastRemoved===i&&i!==this.preview.move);
      node.dataset.ghost=b.turn;
      node.innerHTML=p?`<span class="symbol ${p}${old?" oldest":""}" aria-hidden="true">${p}</span>`:"";
      const key=document.createElement("span");key.className="key";key.textContent=[7,8,9,4,5,6,1,2,3][i];node.appendChild(key);
      if(!this.preview&&!this.reviewBoard&&this.recommendations){const rank=this.recommendations.findIndex(x=>x.move===i);if(rank>=0){const badge=document.createElement("span");badge.className="rank-label";badge.textContent="#"+(rank+1);node.appendChild(badge);}}
      node.setAttribute("aria-label",`${LABELS[i]}，${p?"棋子 "+p+(old?"，即將清除":""):"空格"}，按鍵 ${key.textContent}`);
    }
    this.dom["preview-banner"].hidden=!this.preview;
    if(this.preview)this.dom["preview-banner"].firstChild.textContent=this.reviewBoard?"賽後策略預演：這是上一手前的棋盤，不會改變對局。":"策略預演中：這不是正式落子。";
    this.dom.undo.disabled=!!this.preview||this.busy||!this.snapshots.length||b.ended;
    this.dom.suggest.textContent=b.ended?"🔎 賽後檢討":"💡 落子提示";
    this.dom.suggest.disabled=this.mode!=="ai"||this.lesson!=="advanced"||this.busy||(!b.ended&&(b.turn!=="X"||(!this.recommendations&&this.hintsUsed>=3)));
    this.dom.resign.disabled=b.ended||this.busy||!!this.preview;
    this.renderAnalysis();this.renderHistory();this.renderStats();
  }
  renderAnalysis(){
    const text=this.dom["analysis-text"],detail=this.dom["analysis-detail"];
    detail.hidden=true;detail.replaceChildren();
    const advanced=this.mode==="ai"&&this.lesson==="advanced";
    this.dom["coach-panel"].hidden=!advanced;
    this.dom["analysis-tabs"].hidden=!advanced||!this.analysis;
    this.dom["hints-left"].textContent=`本局剩餘 ${3-this.hintsUsed} / 3 次提示${this.usedHint?" · 本局已使用提示":""}`;
    this.dom["coach-next"].textContent=this.board.ended?"檢討我上一手":"我下一步該怎麼下？";
    this.dom["coach-next"].disabled=this.busy||(!this.board.ended&&(this.board.turn!=="X"||(!this.recommendations&&this.hintsUsed>=3)));
    this.dom["coach-why"].disabled=!this.analysis;
    this.dom["coach-other"].disabled=!this.analysis;
    this.dom["coach-answer"].textContent=this.coachAnswer||"點選上方問題，我們一起分析這一步！";
    if(this.mode!=="ai"){text.textContent="雙人對戰模式不提供電腦決策教學。";return;}
    if(this.lesson==="off"){text.textContent="教學模式已關閉。可在上方設定切換。";return;}
    text.textContent=this.analysis?.coach.basic||"電腦落子後，我會用簡單的方式跟你分享這一步的想法。";
    if(!advanced)return;
    const container=this.dom["coach-candidates"];
    container.replaceChildren();container.hidden=!this.recommendations?.length;
    if(this.recommendations){
      for(const item of this.recommendations){
        const info=CoachEngine.candidateText(this.reviewBoard||this.board,item,this.recommendationRanked||this.recommendations);
        const button=document.createElement("button");button.type="button";button.className="coach-choice";
        button.classList.toggle("active",this.preview?.move===item.move);
        const title=document.createElement("strong");title.textContent=info.title;
        const score=document.createElement("span");score.className="score";score.textContent=`${item.displayScore} 分`;title.prepend(score);
        const bar=document.createElement("div");bar.className="coach-score";const inner=document.createElement("span");inner.style.width=item.displayScore+"%";bar.appendChild(inner);
        const reason=document.createElement("small");reason.textContent=info.reason;
        const risk=document.createElement("small");risk.textContent=`注意：${info.risk}`;
        button.append(title,bar,reason,risk);
        button.addEventListener("click",()=>this.showPreview(item));container.appendChild(button);
      }
    }
    for(const button of this.dom["analysis-tabs"].querySelectorAll("[data-analysis-tab]")){
      button.classList.toggle("selected",button.dataset.analysisTab===this.analysisTab);
      button.setAttribute("aria-pressed",String(button.dataset.analysisTab===this.analysisTab));
    }
    if(this.analysis){
      detail.hidden=false;
      const report=this.analysis.coach;
      // 使用 textContent 組建元素，不將模型或使用者文字插入 HTML。
      const row=(label,value)=>{const item=document.createElement("div");item.className="coach-report-row";
        const l=document.createElement("span");l.textContent=label;
        const v=document.createElement("strong");v.textContent=String(value);item.append(l,v);detail.appendChild(item);};
      const paragraph=text=>{const p=document.createElement("p");p.textContent=text;detail.appendChild(p);};
      if(!report?.metrics){paragraph("這回合的完整分析資料暫時無法取得，但不會影響正常對戰。");return;}
      if(this.analysisTab==="situation"){
        row("本回合落子",this.analysis.position);
        row("主要策略",report.categoryLabel);
        row("實際搜尋深度",report.metrics.depth===0?"隨機決策（未搜尋）":`${report.metrics.depth} 層`);
        row("搜尋節點數",report.metrics.depth===0?"不適用":report.metrics.nodes.toLocaleString("zh-TW"));
        row("被比較的合法位置",report.metrics.candidateCount);
        paragraph(report.situation);
        paragraph("評分由電腦 O 的角度計算；這不是獲勝機率，也不保證能預測所有未來局面。");
      }else if(this.analysisTab==="compare"){
        if(report.candidates.length===0){paragraph("簡單難度採隨機落子，沒有實際搜尋評分可比較。");}
        else{
          for(const candidate of report.candidates){
            const item=document.createElement("div");item.className="coach-compare-item";
            const head=document.createElement("div");head.className="coach-report-row";
            const label=document.createElement("span");label.textContent=`${candidate.position}${candidate.chosen?"（本回合選擇）":""}`;
            const value=document.createElement("strong");value.textContent=`${candidate.score>0?"+":""}${candidate.score}`;
            head.append(label,value);item.appendChild(head);
            const desc=document.createElement("small");desc.textContent=candidate.description;item.appendChild(desc);detail.appendChild(item);
          }
          paragraph(report.comparisonNote);
        }
      }else{
        row("本回合先移除",report.rotation.removed||"無");
        row("O 下次可能移除",report.rotation.nextO||"尚未滿三顆");
        row("X 下一回合移除",report.rotation.nextX||"尚未滿三顆");
        paragraph(report.rotation.explanation);
        paragraph(report.risk);
      }
    }
  }
  renderHistory(){
    const list=this.dom.history;list.replaceChildren();
    if(!this.board.log.length){const li=document.createElement("li");li.className="muted";li.textContent="本局尚未落子";list.appendChild(li);return;}
    this.board.log.forEach(entry=>{const li=document.createElement("li");li.textContent=entry.resigned?`${entry.resigned} 認輸`:`${entry.player} → ${LABELS[entry.index]}${entry.removed===null?"":`（先移除 ${LABELS[entry.removed]}）`}`;list.appendChild(li);});
    list.scrollTop=list.scrollHeight;
  }
}

if(typeof module!=="undefined"&&module.exports){module.exports={Board,ComputerPlayer,GameController,WIN_LINES,LABELS};}
if(typeof document!=="undefined")document.addEventListener("DOMContentLoaded",()=>{const game=new GameController();game.init();});
