"use strict";
const assert=require("node:assert/strict");
const {GameController}=require("./app.js");
const CoachEngine=require("./ai-coach.js");
const oldCoach=global.CoachEngine;
const oldSetTimeout=global.setTimeout;
const oldLog=console.error;
global.setTimeout=fn=>{fn();return 1;};
console.error=()=>{};
function check(coach){
  global.CoachEngine=coach;
  const g=new GameController();
  g.difficulty="hard";g.lesson="advanced";g.mode="ai";
  g.render=()=>{};g.finishOrRender=()=>{};
  assert.equal(g.board.play(0),true);
  g.scheduleAI();
  assert.equal(g.busy,false,"電腦落子後必須解除 busy");
  assert.equal(g.board.counts.O,1,"電腦應完成一顆棋子");
  assert.equal(g.board.turn,"X","電腦落子後應輪到玩家");
  assert.ok(g.analysis?.coach?.basic,"必須保留安全文字");
}
try{
  check(CoachEngine);
  check(undefined);
  check({...CoachEngine,rank(){throw new Error("simulated explanation failure");}});
}finally{
  global.CoachEngine=oldCoach;
  global.setTimeout=oldSetTimeout;
  console.error=oldLog;
}
console.log("通過：電腦正常落子、教練模組缺失及策略說明例外時仍可繼續遊戲。");
