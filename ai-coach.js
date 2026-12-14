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
