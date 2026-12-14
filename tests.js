"use strict";
const assert=require("node:assert/strict");
const {Board,ComputerPlayer}=require("./app.js");

function move(b,index){assert.equal(b.play(index),true,`合法落子 ${index}`);}
function normalGame(limit="infinite"){
  const b=new Board(limit);
  for(const n of [0,1,3,4,8,5])move(b,n);
  assert.equal(b.ended,false);
  assert.deepEqual(b.queues.X,[3,8]);
  assert.equal(b.cells[0],null,"第 4 次落子開始前必須先清掉最老棋子");
  return b;
}
// 輪替：第 4 次允許使用剛清除的格子。
const b=normalGame();
move(b,0);
assert.deepEqual(b.queues.X,[3,8,0]);
assert.equal(b.cells[0],"X");
assert.equal(b.counts.X,4);
assert.equal(b.cells[3],"X");
assert.equal(b.play(0),false,"不能在對手回合重覆下在佔用位置");
move(b,1);
assert.equal(b.cells[3],null,"第 5 次輪到 X 時應清除第二早的棋子");
assert.deepEqual(b.queues.X,[8,0]);
assert.equal(b.counts.X,4,"回合開始移除不計入有效落子");

const wins=new Board();
for(const n of [0,3,1,4,2])move(wins,n);
assert.equal(wins.ended,true);assert.equal(wins.winner,"X");
assert.equal(wins.play(7),false);

const invalid=new Board();
move(invalid,0);assert.equal(invalid.play(0),false);assert.equal(invalid.counts.O,0);

const max=new Board("100");
// 刻意設定接近限制的無勝負合法盤面，檢查終局計數順序。
max.counts.X=99;max.counts.O=99;
move(max,0);
assert.equal(max.ended,false,"X 完成第 100 次仍須等待 O");
move(max,4);
assert.equal(max.winner,"draw");assert.equal(max.ended,true);

const aiBoard=new Board();
for(const n of [0,3,1,4])move(aiBoard,n);
// 直接檢查搜尋回傳有限分數。
assert.equal(typeof ComputerPlayer.search(aiBoard,2),"number");
const aiStart=new Board();move(aiStart,0);
for(const level of ["easy","normal","hard"]){
  const ai=new ComputerPlayer(level);
  const selection=ai.choose(aiStart);
  assert.ok(aiStart.legalMoves().includes(selection.move),`${level} 應選合法位置`);
}
console.log("通過：輪替、原位重下、有效計數、非法落子、勝負、100 次平手、電腦合法落子。");
