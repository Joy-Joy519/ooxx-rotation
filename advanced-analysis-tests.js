"use strict";
const assert=require('node:assert/strict');
const {Board,ComputerPlayer,GameController,LABELS}=require('./app.js');
const CoachEngine=require('./ai-coach.js');
const state=new Board();
state.play(0); // X opens, O now to play
const snapshot=JSON.stringify(state);
for(const difficulty of ['easy','normal','hard']){
  const chosen=new ComputerPlayer(difficulty).choose(state);
  const report=CoachEngine.createReport(state,chosen,chosen.move);
  assert.equal(report.metrics.depth,chosen.depth||0);
  assert.equal(report.metrics.nodes,chosen.nodes||0);
  assert.equal(report.metrics.candidateCount,state.legalMoves().length);
  assert.ok(report.basic.includes(LABELS[chosen.move]));
  assert.ok(report.why.includes(LABELS[chosen.move]));
  assert.ok(report.rotation.explanation.length>5);
  if(difficulty==='easy'){
    assert.equal(report.candidates.length,0);
    assert.match(report.why,/隨機/);
  }else{
    assert.ok(report.metrics.nodes>0);
    assert.ok(report.candidates.length>0);
    assert.equal(report.candidates[0].score,chosen.details[0].score);
    assert.ok(report.alternatives.includes(LABELS[chosen.details[0].move]));
  }
  assert.equal(JSON.stringify(state),snapshot,'報告不可改變原盤');
}
// 輪替移除資訊須吻合棋盤現況，並非事後虛構。
const rotated=new Board();
for(const i of [0,1,3,2,8,5])assert.equal(rotated.play(i),true);
assert.equal(rotated.turn,'X');assert.equal(rotated.lastRemoved,0);
assert.ok(rotated.legalMoves().includes(0));
const choice=new ComputerPlayer('normal').choose(rotated);
// 報告對 X 的合法模擬狀態仍不修改原局。
const hint=CoachEngine.rank(rotated,2)[0];
assert.ok(hint.preview.counts.X===4);
assert.ok(rotated.cells[0]===null);
// UI source includes tabs and a real report builder.
const fs=require('node:fs');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
for(const key of ['situation','compare','rotation'])assert.ok(html.includes(`data-analysis-tab="${key}"`));
assert.ok(fs.readFileSync(__dirname+'/app.js','utf8').includes('createReport(before,choice,move)'));
console.log('通過：難度差異、真實搜尋數據、報告來源、輪替模擬、介面頁籤與原局不變。');
