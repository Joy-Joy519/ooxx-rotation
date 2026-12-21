"use strict";
/* 策略分析與文字說明：僅讀取並複製棋盤，不改動原局。 */
const CoachDeps = typeof module!=="undefined"&&module.exports ? require("./app.js") : {ComputerPlayer,LABELS};
const {ComputerPlayer:CoachComputerPlayer,LABELS:CoachLabels}=CoachDeps;
const CoachEngine = {
  rank(board,depth=3){
    if(board.ended)return [];
    const moves=board.legalMoves();
    return moves.map(move=>{
      const next=board.clone(); next.play(move);
      const raw=next.ended ? (next.winner==="O"?100000:next.winner==="X"?-100000:0) : CoachComputerPlayer.search(next,depth-1);
      const score=board.turn==="X"?-raw:raw;
      return {move,score,preview:next,win:next.ended&&next.winner===board.turn};
    }).sort((a,b)=>b.score-a.score||a.move-b.move);
  },
  priority(before,move){
    const player=before.turn,other=player==="X"?"O":"X";
    const after=before.clone();after.play(move);
    if(after.winner===player)return {type:"win",description:"這一步可以直接連成三顆，現在就能獲勝！"};
    const threatened=this.hasImmediateWin(before,other);
    const avoided=threatened&&!this.hasImmediateWin(after,other);
    if(avoided)return {type:"defend",description:"這一步能降低對手下一回合直接連線的風險。"};
    if(before.lastRemoved!==null&&move===before.lastRemoved)return {type:"reclaim",description:"這一步重新占住剛清空的位置，原本的布局也能延續。"};
    if(move===4)return {type:"center",description:"我選了中央，因為它參與四條連線，之後可以嘗試更多方向。"};
    return {type:"setup",description:"我比較了目前能落子的地方，這格在搜尋評估裡表現不錯。別忘了棋子還會輪替喔！"};
  },
  hasImmediateWin(state,player){
    if(state.ended)return false;
    const s=state.clone();
    if(s.turn!==player){s.turn=player;s.beginTurn();}
    return s.legalMoves().some(m=>{const n=s.clone();n.play(m);return n.winner===player;});
  },
  explain(before,choice,ranked){
    const p=this.priority(before,choice.move);
    const position=CoachLabels[choice.move];
    return {type:p.type, basic:`我這步選了 ${position}！${p.description}`,why:`我選 ${position} 是因為：${p.description}`,alternatives:ranked.length>1?`我也考慮了 ${ranked.filter(x=>x.move!==choice.move).slice(0,2).map(x=>CoachLabels[x.move]).join('、')}。它們也都是合法選擇，不過在這次搜尋評估中，${position} 的表現${ranked[0]?.score===ranked[1]?.score?'與其他最佳選擇相同':'較好'}。`:'目前沒有其他合法位置可以比較。'};
  },
  createReport(before,choice,playedMove){
    const after=before.clone();after.play(playedMove);
    const choices=Array.isArray(choice?.details)?choice.details:[];
    const actualDepth=Number(choice?.depth)||0;
    const metrics={depth:actualDepth,nodes:Number(choice?.nodes)||0,candidateCount:before.legalMoves().length};
    const priority=this.priority(before,playedMove);
    const labels={win:"直接獲勝",defend:"阻止對手",reclaim:"原位重下",center:"控制中央",setup:"局面布局"};
    const nextO=after.queues.O.length===3?after.queues.O[0]:null;
    const nextX=after.queues.X.length===3?after.queues.X[0]:null;
    const opponentThreat=!after.ended&&this.hasImmediateWin(after,"X");
    const risk=after.ended?"這步已經結束對局，不需要再擔心下一回合的攻防。":opponentThreat?"小心！輪到你時，X 可能有一步直接連成三顆的機會。":"依照目前盤面，X 下一手沒有立即三連線的機會；但之後的輪替仍可能改變局面。";
    const candidates=choices.slice(0,Math.min(5,choices.length)).map(c=>({
      position:CoachLabels[c.move],score:c.score,chosen:c.move===playedMove,
      description:c.score>=100000?"搜尋判定有利於 O 獲勝":c.score<=-100000?"搜尋判定對 O 非常不利":"以連線與輪替局面評估得到的相對分數"
    }));
    const chosenRank=choices.findIndex(c=>c.move===playedMove)+1;
    const equal=choices.filter(c=>c.score===choices[0]?.score).length;
    const comparisonNote=actualDepth===0?"簡單難度是隨機落子，沒有實際評分。":chosenRank>0?`本回合所選位置在搜尋排名第 ${chosenRank}；分數相同時可能隨機挑選。${equal>1?`有 ${equal} 個位置並列最佳。`:""}`:"本回合選擇是合法位置；實際比較結果以表中分數為準。";
    const name=CoachLabels[playedMove];
    const direct=after.winner==="O";
    const beforeRemoved=before.lastRemoved!==null?CoachLabels[before.lastRemoved]:null;
    const rotation={removed:beforeRemoved,nextO:nextO===null?null:CoachLabels[nextO],nextX:nextX===null?null:CoachLabels[nextX],
      explanation:beforeRemoved?`這回合開始前，我已經先移除了 ${beforeRemoved} 的 O。接下來如果又輪到我且仍有三顆棋子，${nextO===null?"沒有待移除棋子":CoachLabels[nextO]+" 的 O"} 會是最早的一顆。`:`我這回合沒有需要清除的舊棋子。${nextO===null?"目前 O 還沒滿三顆。":"下一次輪到 O，最早的棋子會先移除。"}`};
    const situation=direct?`這一步落在 ${name}，立刻完成三連線！`:actualDepth===0?`簡單難度隨機選了 ${name}，沒有使用 Minimax 排名。${risk}`:`我把 O 下在 ${name}，${priority.description} ${risk}`;
    const why=actualDepth===0?`我這步落在 ${name}，因為簡單模式會隨機選擇合法格子喔！這不是搜尋得出的最佳位置。`:`我選 ${name}，主要是${labels[priority.type]||"局面布局"}。這次搜尋了 ${metrics.nodes} 個節點、深度 ${actualDepth} 層。${risk}`;
    const alternatives=actualDepth===0?"簡單模式沒有替候選位置做搜尋評分，所以我不會假裝比較過其他選項喔！":`我確實比較了 ${choices.length} 個合法位置。${candidates.map(x=>`${x.position} ${x.score>0?"+":""}${x.score} 分`).join("、")}。${comparisonNote}`;
    const basic=direct?`我這步放在 ${name}，三顆連成一線啦！`:actualDepth===0?`簡單難度隨機選到 ${name}；這不是搜尋得出的最佳位置。`:`我這步選了 ${name}！${priority.description}`;
    return {basic,why,alternatives,type:priority.type,categoryLabel:labels[priority.type]||"局面布局",metrics,candidates,situation,risk,rotation,comparisonNote};
  },
  candidateText(board,entry,ranked){
    const p=this.priority(board,entry.move);const name=CoachLabels[entry.move];
    const ranking=ranked.findIndex(x=>x.move===entry.move)+1;
    let risk='實際對手回應仍可能改變局勢。';
    if(!entry.preview.ended&&this.hasImmediateWin(entry.preview,entry.preview.turn))risk='要注意！對手接下來可能有直接連線的機會。';
    else if(entry.preview.ended&&entry.preview.winner===board.turn)risk='這一步能直接獲勝。';
    return {title:`第 ${ranking} 名 · ${name}`,reason:p.description,risk};
  },
  // 搜尋分數可正可負；用排名中的相對範圍轉換為 0~100 的展示分數，而不是勝率。
  displayScores(items){
    if(!items.length)return [];
    const max=items[0].score,min=items[items.length-1].score;
    return items.map(e=>({...e,displayScore:max===min?100:Math.round(40+60*(e.score-min)/(max-min))}));
  }
};
if(typeof module!=="undefined"&&module.exports)module.exports=CoachEngine;
