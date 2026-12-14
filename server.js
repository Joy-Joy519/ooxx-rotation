"use strict";
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const {WebSocketServer}=require("ws");
const {RoomManager}=require("./online-core.js");
const port=Number(process.env.PORT)||3000;
const root=__dirname;
const allowed=new Set(["/","/index.html","/style.css","/app.js","/ai-coach.js","/online.html","/online.css","/online.js"]);
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8"};
const server=http.createServer((req,res)=>{
  let pathname;
  try{pathname=new URL(req.url,"http://localhost").pathname;}catch{res.writeHead(400).end();return;}
  if(!["GET","HEAD"].includes(req.method)||!allowed.has(pathname)){res.writeHead(404,{"Content-Type":"text/plain; charset=utf-8"}).end("Not Found");return;}
  const name=pathname==="/"?"/index.html":pathname;
  const file=path.join(root,name);
  fs.readFile(file,(err,data)=>{
    if(err){res.writeHead(404).end("Not Found");return;}
    res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream","Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"});
    res.end(req.method==="HEAD"?undefined:data);
  });
});
const wss=new WebSocketServer({server,path:"/ws",maxPayload:4096,perMessageDeflate:false});
const manager=new RoomManager();
wss.on("connection",socket=>{
  socket.on("message",raw=>{
    let msg;
    try{msg=JSON.parse(raw.toString());}catch{socket.send(JSON.stringify({type:"error",message:"訊息格式錯誤。"}));return;}
    if(!msg||typeof msg!=="object"||Array.isArray(msg)){socket.send(JSON.stringify({type:"error",message:"訊息格式錯誤。"}));return;}
    let result;
    switch(msg.type){
      case "create":result=manager.create(socket,msg.limit);break;
      case "join":result=manager.join(socket,msg.room);break;
      case "move":result=manager.move(socket,msg.index);break;
      case "resign":result=manager.resign(socket);break;
      case "rematch":result=manager.rematch(socket);break;
      case "chat":result=manager.chat(socket,msg.text);break;
      default:result={error:"未知操作。"};
    }
    if(result?.error)socket.send(JSON.stringify({type:"error",message:result.error}));
  });
  socket.on("close",()=>manager.leave(socket));
  socket.on("error",()=>{});
});
const clock=setInterval(()=>manager.tick(),200);
server.on("close",()=>clearInterval(clock));
if(require.main===module)server.listen(port,"0.0.0.0",()=>console.log(`OOXX 網路版：http://localhost:${port}/online.html`));
module.exports={server,manager};
