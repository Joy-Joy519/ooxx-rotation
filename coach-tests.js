"use strict";
const assert=require('node:assert/strict');
const {Board,ComputerPlayer}=require('./app.js');
const CoachEngine=require('./ai-coach.js');
const start=new Board();
const snapshot=JSON.stringify(start);
const moves=CoachEngine.rank(start,3);
assert.equal(moves.length,9);
assert.equal(JSON.stringify(start),snapshot,'分析不可修改原始棋盤');
assert.ok(moves.every(x=>start.legalMoves().includes(x.move)));
assert.ok(moves.every(x=>typeof x.score==='number'&&x.preview.counts.X===1));
assert.ok(moves.every(x=>x.preview.turn==='O'));
const scored=CoachEngine.displayScores(moves);
assert.ok(scored.every(x=>x.displayScore>=0&&x.displayScore<=100));
assert.equal(scored[0].displayScore,100);
assert.ok(scored.every((x,i)=>i===0||scored[i-1].score>=x.score));
// 產生三顆 X，輪到 X 時其最老棋子已從盤面移除，可以原位重下。
const board=new Board();
for(const index of [0,1,3,4,8,5])assert.equal(board.play(index),true);
assert.equal(board.turn,'X');assert.equal(board.lastRemoved,0);
const before=JSON.stringify(board);
const ranked=CoachEngine.rank(board,2);
assert.ok(ranked.some(x=>x.move===0),'允許重新落入剛清除的位置');
assert.equal(JSON.stringify(board),before,'模擬不得改動原始棋盤');
const reclaim=ranked.find(x=>x.move===0);
assert.equal(reclaim.preview.cells[0],'X');
assert.equal(reclaim.preview.counts.X,4);
assert.equal(reclaim.preview.queues.X.at(-1),0);
const text=CoachEngine.candidateText(board,reclaim,ranked);
assert.ok(text.reason&&text.risk);
// 立即獲勝的策略應能正確辨識。
const winning=new Board();for(const n of [0,3,1,4])winning.play(n);
const w=CoachEngine.rank(winning,2).find(x=>x.move===2);
assert.equal(w.win,true);
assert.equal(CoachEngine.priority(winning,2).type,'win');
// 模擬提示計數/戰績分類：不需要 DOM 的邏輯測試。
console.log('通過：合法推薦、排名分數、原局不變、原位重下、預演計數與直接獲勝分析。');
