const express=require('express'),http=require('http'),fs=require('fs'),crypto=require('crypto');
const {Server}=require('socket.io'),{Chess}=require('chess.js');
const {BOT_TOKEN,DEV,PORT=3000,DB='db.json',BOT_USERNAME='',CHANNEL='',ADMIN_ID=''}=process.env;
const app=express();app.use(express.static('public'));
const srv=http.createServer(app),io=new Server(srv,{cors:{origin:'*'}});
const users=fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{};
const save=()=>{fs.writeFileSync(DB+'.tmp',JSON.stringify(users));fs.renameSync(DB+'.tmp',DB)};
const SKINS={
  fire:['frame','🔥 Olov ramka',50],neon:['frame','💠 Neon ramka',50],diamond:['frame','💎 Olmos ramka',50],
  gold:['frame','👑 Oltin ramka',50],
  emerald:['board','🟩 Zumrad taxta',50],ocean:['board','🟦 Okean taxta',50],
  sunset:['bg','🌅 Shafaq foni',50],forest:['bg','🌲 O‘rmon foni',50]};
const C=users._cfg={channel:CHANNEL,ad:5,sub:5,limit:20,...users._cfg};
const GAMES=['chess','checkers','billiards','football'],BETS=[5,10,20,30],queue={},rooms={},online={};

// Telegram imzosini tekshirish
function verify(data){
  const p=new URLSearchParams(data),hash=p.get('hash');p.delete('hash');
  const str=[...p].map(([k,v])=>k+'='+v).sort().join('\n');
  const key=crypto.createHmac('sha256','WebAppData').update(BOT_TOKEN||'').digest();
  if(!BOT_TOKEN||crypto.createHmac('sha256',key).update(str).digest('hex')!==hash)return null;
  if(Date.now()/1000-p.get('auth_date')>86400)return null;
  return {user:JSON.parse(p.get('user')),ref:(p.get('start_param')||'').replace('ref_','')};
}

// Shashka (rus qoidalari): 0-63 katak, w pastda
const own=(p,c)=>p&&p.toLowerCase()===c;
function pieceMoves(b,i){
  const p=b[i],c=p.toLowerCase(),king=p!==c,caps=[],steps=[];
  for(const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
    let r=(i>>3)+dr,k=i%8+dc,enemy=false;
    for(let n=1;r>=0&&r<8&&k>=0&&k<8;n++,r+=dr,k+=dc){
      const t=r*8+k;
      if(b[t]){if(b[t]==='x')break;if(own(b[t],c)||enemy)break;enemy=true;}
      else if(enemy){caps.push([i,t,dr,dc]);if(!king)break;}
      else{if(king||(n===1&&dr===(c==='w'?-1:1)))steps.push([i,t]);if(!king)break;}
      if(!king&&!enemy)break;
      if(!king&&n===2)break;
    }
  }
  return {caps,steps};
}
function checkerMoves(r){
  if(r.chain!=null)return pieceMoves(r.b,r.chain).caps;
  let caps=[],steps=[];
  r.b.forEach((p,i)=>{if(own(p,r.turn)){const m=pieceMoves(r.b,i);caps.push(...m.caps);steps.push(...m.steps)}});
  return caps.length?caps:steps;
}

// Billiard: 400x200 stol, shar radiusi 6, 8-shar qoidalari
const R=6,POCKETS=[[0,0],[200,-2],[400,0],[0,200],[200,202],[400,200]];
const ball=(x,y)=>({x,y,vx:0,vy:0,in:false});
function rack(){
  const order=[1,9,2,10,8,3,11,4,12,5,13,6,14,7,15],b=[ball(100,100)];let k=0;
  for(let c=0;c<5;c++)for(let j=0;j<=c;j++)b[order[k++]]=ball(280+c*10.5,100+(j-c/2)*12.1);
  return b;
}
function simulate(balls,a,power,spin){
  const frames=[],potted=[],c=balls[0],dx=Math.cos(a),dy=Math.sin(a);let first=null;
  c.vx=dx*power*19;c.vy=dy*power*19;
  for(let step=0;step<1500;step++){
    for(let sub=0;sub<4;sub++){
      balls.forEach((b,i)=>{
        if(b.in)return;b.x+=b.vx/4;b.y+=b.vy/4;
        if(POCKETS.some(([x,y])=>Math.hypot(b.x-x,b.y-y)<12)){b.in=true;b.vx=b.vy=0;potted.push(i);return}
        if(b.x<R||b.x>400-R){b.vx*=-.9;b.vy*=.98;b.x=Math.min(400-R,Math.max(R,b.x))}
        if(b.y<R||b.y>200-R){b.vy*=-.9;b.vx*=.98;b.y=Math.min(200-R,Math.max(R,b.y))}
      });
      for(let i=0;i<16;i++)for(let j=i+1;j<16;j++){
        const p=balls[i],q=balls[j];if(p.in||q.in)continue;
        const x=q.x-p.x,y=q.y-p.y,d=Math.hypot(x,y);if(!d||d>=2*R)continue;
        const nx=x/d,ny=y/d,o=R-d/2,v=(p.vx-q.vx)*nx+(p.vy-q.vy)*ny;
        p.x-=nx*o;p.y-=ny*o;q.x+=nx*o;q.y+=ny*o;
        if(v<=0)continue;
        const m=v*.975;p.vx-=m*nx;p.vy-=m*ny;q.vx+=m*nx;q.vy+=m*ny;
        if(i===0&&first===null){first=j;p.vx+=dx*spin*v*.45;p.vy+=dy*spin*v*.45}
      }
    }
    let moving=false;
    for(const b of balls){
      const v=Math.hypot(b.vx,b.vy);if(!v)continue;
      const n=Math.max(0,v*.9945-.011)/v;b.vx*=n;b.vy*=n;if(n)moving=true;
    }
    frames.push(balls.map(b=>b.in?null:[+b.x.toFixed(1),+b.y.toFixed(1)]));
    if(!moving)break;
  }
  return {frames,potted,first};
}
const groupOf=n=>n<8?0:1;
const left=(r,i)=>r.balls.filter((b,n)=>n&&n!==8&&!b.in&&groupOf(n)===r.groups[i]).length;

// Telegram Stars
const PACKS={5:20,25:100,50:200,100:400};
const api=(m,d)=>fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${m}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)}).then(r=>r.json());
async function poll(offset=0){
  try{
    for(const u of (await api('getUpdates',{offset,timeout:30})).result||[]){
      offset=u.update_id+1;
      const q=u.pre_checkout_query,m=u.message,p=m?.successful_payment;
      if(q){const [id,st]=q.invoice_payload.split(':');
        await api('answerPreCheckoutQuery',{pre_checkout_query_id:q.id,ok:!!(users[id]&&PACKS[st]&&q.currency==='XTR'&&q.total_amount===+st),error_message:'Xatolik, qayta urinib ko‘ring'})}
      if(p){const [id,st]=p.invoice_payload.split(':'),x=users[id];
        if(x&&!(x.paid||[]).includes(p.telegram_payment_charge_id)){(x.paid=x.paid||[]).push(p.telegram_payment_charge_id);x.coins+=PACKS[st];if(+st>=50)x.pro=true;save();push(id)}}
      if(m?.text==='/paysupport'||m?.text==='/terms')await api('sendMessage',{chat_id:m.chat.id,text:'Coinlar faqat o‘yin ichida ishlatiladi, pulga qaytarilmaydi. To‘lov bo‘yicha savolingizni shu yerga yozing.'});
    }
  }catch(e){console.error(e.message);await new Promise(r=>setTimeout(r,3000))}
  poll(offset);
}
let botName=BOT_USERNAME;
if(BOT_TOKEN){poll();if(!botName)api('getMe').then(x=>botName=x.result?.username||'').catch(()=>{})}

const me=id=>({...users[id],id,channel:C.channel,admin:!!ADMIN_ID&&id===ADMIN_ID,cfg:C,skins:SKINS,bot:botName||'neogame1bot',online:Object.keys(online).filter(k=>!k.startsWith('bot')).length,paid:0});
const push=id=>online[id]?.emit('me',me(id));
function view(r,i){
  const s={game:r.game,bet:r.bet,side:i,turn:r.turnIdx(),left:r.deadline-Date.now(),players:r.ids.map(id=>({name:users[id].name,photo:users[id].photo,pro:!!users[id].pro}))};
  s.vsBot=r.ids.some(x=>x.startsWith('bot'));s.chain=r.chain;
  const W={p:1,n:3,b:3,r:5,q:9,k:0};
  if(r.game==='chess')s.stat=['w','b'].map(c=>r.chess.board().flat().reduce((t,p)=>t+(p&&p.color===c?W[p.type]:0),0));
  else if(r.game==='checkers')s.stat=['b','w'].map(c=>12-r.b.filter(p=>p.toLowerCase()===c).length);
  else if(r.game==='football'){s.stat=r.fb.goals;return s}
  else s.stat=[0,1].map(k=>r.groups[k]===null?0:7-left(r,k));
  if(r.game==='chess'){
    const sq=x=>'abcdefgh'.indexOf(x[0])+(8-x[1])*8;
    s.board=r.chess.board().flat().map(p=>p?(p.color==='w'?p.type.toUpperCase():p.type):'');
    s.moves=r.chess.moves({verbose:true}).map(m=>[sq(m.from),sq(m.to)]);
  }else if(r.game==='checkers'){s.board=r.b;s.moves=checkerMoves(r).map(m=>[m[0],m[1]]);}
  else{s.balls=r.balls.map(b=>b.in?null:[b.x,b.y]);s.groups=r.groups;s.hand=r.hand;}
  return s;
}
function send(r,extra){
  const pool=r.game==='billiards';
  clearTimeout(r.timer);r.deadline=Date.now()+(pool?30000:40000)+(extra?.frames?.length||0)*17;
  if(r.game==='football'){r.deadline=Date.now()+r.fb.time*33;return r.ids.forEach((id,i)=>online[id]?.emit('state',view(r,i)))}
  r.timer=setTimeout(()=>{
    const i=r.turnIdx();
    if(!pool||++r.miss[i]>=3)return finish(r,1-i,'Vaqt tugadi');
    r.shooter=1-i;r.hand=true;if(r.balls[0].in)Object.assign(r.balls[0],ball(100,100));send(r);
  },r.deadline-Date.now());
  r.ids.forEach((id,i)=>online[id]?.emit('state',{...view(r,i),...extra}));
}
function finish(r,win,reason){
  clearTimeout(r.timer);clearInterval(r.loop);
  r.ids.forEach((id,i)=>{
    const u=users[id],prize=win===null?r.bet:i===win?r.bet*1.5:0;
    u.coins+=prize;if(i===win)u.wins++;u.games++;delete rooms[id];
    online[id]?.emit('end',{result:win===null?'draw':i===win?'win':'lose',reason,prize});push(id);
  });
  r.ids.filter(x=>x.startsWith('bot')).forEach(x=>{delete users[x];delete online[x]});save();
}
// Futbol: maydon 200x320, 5 ga 5, server sekundiga 30 marta hisoblaydi
const HOME=[[100,308],[55,250],[145,250],[70,190],[130,190]];
function kickoff(f,t){
  f.p=[0,1].flatMap(s=>HOME.map(([x,y],i)=>({t:s,i,x:s?200-x:x,y:s?320-y:y,vx:0,vy:0,cd:0,st:100})));
  f.b={x:100,y:160,z:0,vx:0,vy:0,vz:0};f.own=f.p[t*5+3];Object.assign(f.own,{x:100,y:t?153:167});
}
function footballStart(r){
  const f=r.fb={goals:[0,0],time:120*30,freeze:45,in:[null,null],act:[3,3],ev:'whistle'};kickoff(f,0);
  r.loop=setInterval(()=>{try{tick(r)}catch(e){console.error(e.message)}},33);
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function kick(f,p,x,y,speed,vz){
  const d=Math.hypot(x-p.x,y-p.y)||1,b=f.b;
  b.vx=(x-p.x)/d*speed;b.vy=(y-p.y)/d*speed;b.vz=vz;b.s=0;f.own=null;p.cd=12;f.ev=f.ev||'kick';
}
const goalY=t=>t?320:0;
const shoot=(f,p,aim,pw)=>{const sup=pw>.92;if(sup)f.ev='super';kick(f,p,100+aim*44+(Math.random()-.5)*10,goalY(p.t),sup?10.5:4.5+pw*4.5,pw>.8?2.3:.5+pw);f.b.s=aim*(p.t?1:-1)*pw};
function pass(f,p,dx,dy){
  const m=f.p.filter(q=>q.t===p.t&&q!==p&&q.i).map(q=>{const d=dist(p,q)||1;return [((q.x-p.x)*dx+(q.y-p.y)*dy)/d-d/600,q]}).sort((a,b)=>b[0]-a[0])[0][1];
  kick(f,p,m.x+m.vx*8,m.y+m.vy*8,Math.min(6.5,2.2+dist(p,m)*.028),dist(p,m)>110?2:0);f.act[p.t]=m.i;
}
function tick(r){
  const f=r.fb,b=f.b;
  if(f.freeze>0){if(f.next!=null){b.x=Math.max(75,Math.min(125,b.x+b.vx));b.y=Math.max(-11,Math.min(331,b.y+b.vy));b.vx*=.8;b.vy*=.8;b.z=Math.max(0,b.z+b.vz);b.vz-=.3}if(--f.freeze===0&&f.next!=null){kickoff(f,f.next);f.next=null;f.ev='whistle'}return emitFb(r)}
  if(--f.time<=0){const [a,c]=f.goals;return finish(r,a===c?null:a>c?0:1,`Hisob ${a}:${c}`)}
  for(const t of [0,1]){
    const team=f.p.slice(t*5,t*5+5),cur=team[f.act[t]],near=team.slice(1).sort((a,c)=>dist(a,b)-dist(c,b))[0];
    if(f.own?.t===t)f.act[t]=f.own.i;else if(!cur.i||dist(cur,b)>dist(near,b)+25)f.act[t]=near.i;
  }
  for(const p of f.p){
    if(p.cd)p.cd--;if(p.dive)p.dive--;
    if(p.stun){p.stun--;p.vx*=.86;p.vy*=.86;p.x=Math.max(4,Math.min(196,p.x+p.vx));p.y=Math.max(4,Math.min(316,p.y+p.vy));continue}
    const dir=p.t?1:-1,h=r.ids[p.t].startsWith('bot')?null:f.in[p.t],human=h&&p.i===f.act[p.t];
    let dx=0,dy=0,sp=1.7;
    if(human){
      dx=h.x;dy=h.y;const run=h.run&&p.st>3;sp=run?2.7:2.2;p.st=Math.min(100,p.st+(run?-.7:.3));
      p.press=h.press&&p.st>3&&f.own?.t!==p.t;
      if(p.press){const ax=f.b.x-p.x,ay=f.b.y-p.y,d=Math.hypot(ax,ay)||1;dx=ax/d;dy=ay/d;sp=2.3;p.st=Math.max(0,p.st-1.3)}
      if(f.own===p){if(h.shot){shoot(f,p,h.x,h.shot)}else if(h.pass)pass(f,p,h.x,h.y||dir)}
      else if(h.shot&&!p.cd){p.vx=dx*5;p.vy=dy*5;p.slide=10;p.cd=25}
      h.shot=h.pass=0;
    }else{
      const home=HOME[p.i];let tx=(p.t?200-home[0]:home[0])+(b.x-100)*.3,ty=(p.t?320-home[1]:home[1])+(b.y-160)*.55;
      if(!p.i){tx=Math.max(76,Math.min(124,b.x));ty=goalY(1-p.t)+dir*9;if(Math.abs(b.y-goalY(1-p.t))<45&&Math.abs(b.x-100)<55){tx=b.x;ty=b.y}sp=2.6}
      else if(p.i===f.act[p.t]&&f.own?.t!==p.t){tx=b.x+b.vx*6;ty=b.y+b.vy*6;sp=1.75}
      if(f.own===p){
        tx=100;ty=goalY(p.t);const foe=f.p.some(q=>q.t!==p.t&&dist(p,q)<20);
        if(!p.i){if(Math.random()<.06)pass(f,p,0,dir)}
        else if(Math.abs(p.y-ty)<85&&Math.random()<.05)shoot(f,p,Math.random()*1.6-.8,.45+Math.random()*.45);
        else if(foe&&Math.random()<.05)pass(f,p,0,dir);
      }
      const d=Math.hypot(tx-p.x,ty-p.y);if(d>3){dx=(tx-p.x)/d;dy=(ty-p.y)/d}
    }
    if(p.slide)p.slide--;else{p.vx+=(dx*sp-p.vx)*.22;p.vy+=(dy*sp-p.vy)*.22}
    p.x=Math.max(4,Math.min(196,p.x+p.vx));p.y=Math.max(4,Math.min(316,p.y+p.vy));
  }
  for(let i=0;i<10;i++)for(let j=i+1;j<10;j++){const p=f.p[i],q=f.p[j],d=dist(p,q);if(d&&d<9){for(const [u,w] of [[p,q],[q,p]])if(u.slide&&u.t!==w.t&&!w.stun){w.stun=26;w.vx=u.vx*.9;w.vy=u.vy*.9;f.ev='tackle';if(f.own===w){f.own=null;f.b.vx=u.vx*1.2;f.b.vy=u.vy*1.2;f.b.vz=2}}const o=(9-d)/2/d,x=(q.x-p.x)*o,y=(q.y-p.y)*o;p.x-=x;p.y-=y;q.x+=x;q.y+=y}}
  if(!f.own&&Math.hypot(b.vx,b.vy)>7)for(const p of f.p){
    const d=dist(p,b);if(p.cd||p.stun||!d||d>(p.i?7:13)||b.z>(p.i?13:19))continue;
    const nx=(b.x-p.x)/d,ny=(b.y-p.y)/d,k=b.vx*nx+b.vy*ny;if(k>=0)continue;
    if(!p.i){p.dive=16;f.ev='save';if(Math.random()<.45){f.own=p;break}}else f.ev='hit';
    b.vx=(b.vx-2*k*nx)*.55;b.vy=(b.vy-2*k*ny)*.55;b.vz=1.8;b.s=0;p.cd=8;break;
  }
  for(const p of f.p){
    if(p.stun||p.cd>0&&!p.slide||b.z>(p.i?11:19)||dist(p,b)>(!p.i?13:p.slide?11:8))continue;
    if(!f.own||f.own.t!==p.t&&Math.random()<(p.slide?.6:p.press?.11:.07)){if(f.own){f.own.cd=15;if(p.press||p.slide)f.ev='steal'}f.own=p;p.press=false}
  }
  const o=f.own;
  if(o){const v=Math.hypot(o.vx,o.vy)||1;b.x+=(o.x+o.vx/v*7-b.x)*.5;b.y+=(o.y+(v<.3?(o.t?7:-7):o.vy/v*7)-b.y)*.5;b.z=b.vz=0;b.vx=o.vx;b.vy=o.vy}
  else{
    const k=(b.s||0)*(b.z>0?.012:.004),vx=b.vx;b.vx-=b.vy*k;b.vy+=vx*k;b.s=(b.s||0)*.975;
    for(let n=0;n<3;n++){
      b.x+=b.vx/3;b.y+=b.vy/3;
      for(const px of [73,127])for(const py of [0,320]){const d=Math.hypot(b.x-px,b.y-py);if(!d||d>=4.5||b.z>20)continue;
        const nx=(b.x-px)/d,ny=(b.y-py)/d,q=b.vx*nx+b.vy*ny;if(q<0){b.vx=(b.vx-2*q*nx)*.75;b.vy=(b.vy-2*q*ny)*.75;b.s=0;f.ev='post'}b.x=px+nx*4.5;b.y=py+ny*4.5}
    }
    b.z+=b.vz;b.vz-=.2;
    if(b.z<=0){b.z=0;if(b.vz<-1){b.vz*=-.62;b.vx*=.92;b.vy*=.92;f.ev=f.ev||'bounce'}else b.vz=0;b.vx*=.975;b.vy*=.975}
    else{const drag=.997-Math.hypot(b.vx,b.vy)*.0006;b.vx*=drag;b.vy*=drag}
  }
  const end=b.y<0?0:b.y>320?1:null;
  if(end!==null){
    const scorer=end===0?0:1,off=Math.abs(b.x-100);
    if(off<27&&b.z<18){f.goals[scorer]++;f.ev='goal';f.freeze=90;f.next=1-scorer;f.own=null}
    else if(off<31&&b.z<22){b.y=end?319:1;b.vy*=-.6;f.own=null;f.ev='post'}
    else restart(f,end===0?1:0,100,end?290:30,'out');
  }else if(b.x<0||b.x>200)restart(f,o?1-o.t:f.last?0:1,b.x<0?3:197,b.y,'out');
  if(f.own)f.last=f.own.t;
  emitFb(r);
}
function restart(f,t,x,y,ev){
  const p=f.p.slice(t*5+1,t*5+5).sort((a,c)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(c.x-x,c.y-y))[0];
  Object.assign(p,{x,y,vx:0,vy:0,cd:0});Object.assign(f.b,{x,y,s:0,z:0,vx:0,vy:0,vz:0});f.own=p;f.freeze=20;f.ev=ev;
}
function emitFb(r){
  const f=r.fb,n=v=>Math.round(v*10)/10;
  const d={m:f.p.map(p=>p.stun?2:p.slide?1:p.dive?3:0),p:f.p.map(p=>[n(p.x),n(p.y)]),b:[n(f.b.x),n(f.b.y),n(f.b.z)],g:f.goals,t:Math.ceil(f.time/30),a:f.act,st:[0,1].map(t=>Math.round(f.p[t*5+f.act[t]].st)),ev:f.ev,pr:[0,1].map(t=>f.p[t*5+f.act[t]].press?1:0)};
  f.ev=null;r.ids.forEach(id=>online[id]?.emit('fb',d));
}
let botN=0;const codes={};
function startBot(game,bet,human){
  const b='bot'+(++botN),f={bot:b,h:{},on(e,fn){f.h[e]=fn},emit(e,d){if(e==='state'&&d.side===d.turn)setTimeout(()=>{try{act(f,b)}catch(err){console.error(err.message)}},900+(d.frames?.length||0)*17)}};
  users[b]={name:'NeoBot',photo:'',coins:bet,wins:0,games:0,refs:0};connect(f);online[b]=f;start(game,bet,[human,b]);
}
// O'rtacha darajadagi bot
function search(c,d,a,beta){
  if(c.isCheckmate())return -1000-d;if(c.isDraw())return 0;
  if(!d){const V={p:1,n:3,b:3.2,r:5,q:9,k:0},me=c.turn();return c.board().flat().reduce((t,p)=>p?t+(p.color===me?1:-1)*V[p.type]:t,0)}
  for(const m of c.moves()){c.move(m);const v=-search(c,d-1,-beta,-a);c.undo();if(v>a)a=v;if(a>=beta)break}
  return a;
}
const best=(list,score)=>list.map(m=>[score(m),m]).sort((x,y)=>y[0]-x[0])[0]?.[1];
function act(f,b){
  const r=rooms[b];if(!r||r.ids[r.turnIdx()]!==b)return;
  if(r.game==='chess'){
    const c=r.chess,sq=x=>'abcdefgh'.indexOf(x[0])+(8-x[1])*8;
    const m=best(c.moves({verbose:true}),m=>{c.move({from:m.from,to:m.to,promotion:'q'});const v=-search(c,1,-1e4,1e4);c.undo();return v+Math.random()*.3});
    f.h.move({from:sq(m.from),to:sq(m.to)});
  }else if(r.game==='checkers'){
    const m=best(checkerMoves(r),m=>{
      const [from,to]=m,n=[...r.b],p=n[from];n[from]='';
      if(m.length>2)for(let t=to-m[2]*8-m[3];t!==from;t-=m[2]*8+m[3])n[t]='';
      n[to]=p;const danger=checkerMoves({b:n,turn:r.turn==='w'?'b':'w'}).some(x=>x.length>2);
      return (m.length>2?2:0)+(to<8||to>55?1:0)-(danger?2:0)+Math.random()*.6});
    f.h.move({from:m[0],to:m[1]});
  }else{
    const i=r.shooter,c=r.balls[0],g=r.groups[i],shots=[];
    r.balls.forEach((t,n)=>{
      if(!n||t.in||(g===null?n===8:left(r,i)?n===8||groupOf(n)!==g:n!==8))return;
      for(const [px,py] of POCKETS){
        const d=Math.hypot(px-t.x,py-t.y),ux=(px-t.x)/d,uy=(py-t.y)/d,x=t.x-ux*12-c.x,y=t.y-uy*12-c.y,l=Math.hypot(x,y);
        shots.push({a:Math.atan2(y,x),l:l+d,s:(x*ux+y*uy)/l-(l+d)/1200});
      }
    });
    const m=best(shots,x=>x.s)||{a:Math.random()*7,l:200};
    f.h.shot({a:m.a+(Math.random()-.5)*.03,p:Math.min(1,.35+m.l/700)});
  }
}
function start(game,bet,ids){
  const r={game,bet,ids,turn:'w',chain:null};
  if(game==='chess')r.chess=new Chess();
  if(game==='checkers')r.b=Array.from({length:64},(_,i)=>((i>>3)+i%8)%2===0?'':i<24?'b':i>=40?'w':'');
  if(game==='billiards'){r.balls=rack();r.groups=[null,null];r.miss=[0,0];r.broke=false;r.shooter=0;}
  if(game==='football'){r.turnIdx=()=>-1;footballStart(r)}
  else r.turnIdx=()=>game==='chess'?(r.chess.turn()==='w'?0:1):game==='checkers'?(r.turn==='w'?0:1):r.shooter;
  ids.forEach(id=>{users[id].coins-=bet;rooms[id]=r;push(id)});save();send(r);
}
const leaveQueue=id=>{for(const k in queue)if(queue[k]===id)delete queue[k]};

const EMO=['😂','😎','😡','😭','🔥','👏','🤯','😜','🐔','🦅','🎲','🏆','💣','🌹','👑','🤝'];
function connect(s){
  let id=s.bot;
  const on=(e,f)=>s.on(e,d=>{try{f(d||{})}catch(err){console.error(err.message)}});
  on('auth',({initData,guest})=>{
    let a=verify(initData||'');
    if(!a){
      const g='u_'+String(guest||'').replace(/\W/g,'');
      a={user:{id:g||'u_guest',first_name:'O‘yinchi'}};
    }
    id=String(a.user.id);
    const clean=t=>String(t||'').replace(/[<>&"']/g,'');
    const fresh=!users[id];
    users[id]={coins:0,wins:0,games:0,refs:0,pro:false,...users[id],name:clean(a.user.first_name),username:clean(a.user.username),photo:clean(a.user.photo_url)};
    const inviter=users[a.ref];
    if(fresh&&inviter&&a.ref!==id){if(++inviter.refs%5===0)inviter.coins+=50;push(a.ref)}
    online[id]=s;save();push(id);
    const r=rooms[id];if(r)s.emit('state',view(r,r.ids.indexOf(id)));
  });
  const can=(game,bet)=>id&&!rooms[id]&&GAMES.includes(game)&&BETS.includes(bet)&&(users[id].coins>=bet||(s.emit('toast','Coin yetarli emas'),false));
  const clear=()=>{clearTimeout(s.wait);leaveQueue(id);for(const c in codes)if(codes[c].id===id)delete codes[c]};
  on('find',({game,bet,bot})=>{
    if(!can(game,bet))return;clear();
    if(bot)return startBot(game,bet,id);
    const k=game+bet,op=queue[k];
    if(op&&online[op]?.connected&&users[op].coins>=bet){delete queue[k];return start(game,bet,[op,id])}
    queue[k]=id;s.emit('waiting');
    s.wait=setTimeout(()=>{if(queue[k]===id&&!rooms[id]&&users[id].coins>=bet){delete queue[k];startBot(game,bet,id)}},10000);
  });
  on('create',({game,bet})=>{
    if(!can(game,bet))return;clear();
    let c;do c=String(crypto.randomInt(100000,1000000));while(codes[c]);
    codes[c]={game,bet,id};s.emit('code',c);s.emit('toast','Kod yaratildi: '+c);
  });
  on('join',({code,ok})=>{
    if(!id||rooms[id])return;
    if(Date.now()<(s.lock||0))return s.emit('toast','Biroz kuting');
    const cleanCode=String(code||'').trim();
    const c=codes[cleanCode];
    if(!c||!online[c.id]||rooms[c.id]||users[c.id].coins<c.bet){s.lock=Date.now()+2000;return s.emit('toast','Bunday kod topilmadi')}
    if(c.id===id){
      if(!ok)return s.emit('offer',{code:cleanCode,game:c.game,bet:c.bet,name:users[c.id].name});
      if(users[id].coins<c.bet*2)return s.emit('toast','2 o‘yinchi uchun coin yetarli emas');
      const guestId='friend_'+cleanCode;
      users[guestId]={name:'Do‘st',photo:'',coins:c.bet,wins:0,games:0,refs:0};
      const guestSock={connected:true,h:{},on(e,f){guestSock.h[e]=f},emit(){}};
      online[guestId]=guestSock;
      clear();delete codes[cleanCode];start(c.game,c.bet,[c.id,guestId]);
      return;
    }
    if(!ok)return s.emit('offer',{code:cleanCode,game:c.game,bet:c.bet,name:users[c.id].name});
    if(!can(c.game,c.bet))return;clear();delete codes[cleanCode];start(c.game,c.bet,[c.id,id]);
  });
  on('cancel',clear);
  on('emo',({e})=>{const r=rooms[id];if(!r||!EMO.includes(e)||Date.now()-(s.lastEmo||0)<1200)return;s.lastEmo=Date.now();
    const from=r.ids.indexOf(id),out=(k,x)=>r.ids.forEach(p=>!p.startsWith('bot')&&online[p]?.emit('emo',{e:x,from:k}));out(from,e);
    if(r.ids.some(p=>p.startsWith('bot')))setTimeout(()=>rooms[id]===r&&out(1-from,EMO[Math.random()*EMO.length|0]),1500);
  });
  on('resign',()=>{const r=rooms[id];if(r)finish(r,1-r.ids.indexOf(id),'Taslim bo‘lindi')});
  on('move',({from,to,pro})=>{
    const r=rooms[id];if(!r||r.game==='billiards'||r.ids[r.turnIdx()]!==id)return;
    if(r.game==='chess'){
      const sq=i=>'abcdefgh'[i%8]+(8-(i>>3));
      r.chess.move({from:sq(from),to:sq(to),promotion:['q','r','b','n'].includes(pro)?pro:'q'});
      if(r.chess.isCheckmate())return send(r),finish(r,r.ids.indexOf(id),'Shoh urib olindi');
      if(r.chess.isDraw())return send(r),finish(r,null,'Durang');
    }else{
      const m=checkerMoves(r).find(m=>m[0]===from&&m[1]===to);if(!m)return;
      let p=r.b[from];r.b[from]='';
      const cap=m.length>2;
      if(cap)for(let t=to-m[2]*8-m[3];t!==from;t-=m[2]*8+m[3])r.b[t]='x';
      if(p==='w'&&to<8)p='W';if(p==='b'&&to>=56)p='B';r.b[to]=p;
      if(cap&&pieceMoves(r.b,to).caps.length)r.chain=to;
      else{r.chain=null;r.turn=r.turn==='w'?'b':'w';r.b=r.b.map(c=>c==='x'?'':c);
        r.quiet=!cap&&p===p.toUpperCase()?(r.quiet||0)+1:0;if(r.quiet>=30)return send(r),finish(r,null,'15 yurish qoidasi');}
      if(!checkerMoves(r).length)return send(r),finish(r,r.ids.indexOf(id),'Yurish qolmadi');
    }
    send(r);
  });
  on('shot',({a,p,spin,place})=>{
    const r=rooms[id];
    if(!r||r.game!=='billiards'||r.ids[r.shooter]!==id||Date.now()<(r.busy||0)||!Number.isFinite(a)||!Number.isFinite(p))return;
    const i=r.shooter,c=r.balls[0];
    if(r.hand&&Array.isArray(place)){const [x,y]=place;
      if(x>=R&&x<=400-R&&y>=R&&y<=200-R&&!r.balls.some((b,n)=>n&&!b.in&&Math.hypot(b.x-x,b.y-y)<2*R)){c.x=x;c.y=y}}
    const open=r.groups[i]===null,cleared=!open&&!left(r,i);
    const {frames,potted,first}=simulate(r.balls,a,Math.min(1,Math.max(.08,p)),Math.max(-1,Math.min(1,+spin||0)));
    r.busy=Date.now()+frames.length*16;r.miss[i]=0;
    const foul=potted.includes(0)||first===null||(!open&&(cleared?first!==8:first===8||groupOf(first)!==r.groups[i]))||(open&&r.broke&&first===8);
    const brk=!r.broke;r.broke=true;
    let over=null;
    if(potted.includes(8)){
      if(brk)Object.assign(r.balls[8],ball(290,100));
      else over=cleared&&!foul?i:1-i;
    }
    const obj=potted.filter(n=>n&&n!==8);
    if(open&&!brk&&!foul&&obj.length){r.groups[i]=groupOf(obj[0]);r.groups[1-i]=1-r.groups[i]}
    const keep=!foul&&(r.groups[i]===null?obj.length>0:obj.some(n=>groupOf(n)===r.groups[i]));
    r.hand=foul;if(potted.includes(0))Object.assign(c,ball(100,100));
    if(!keep)r.shooter=1-i;
    send(r,{frames});
    if(over!==null)finish(r,over,over===i?'8-shar tushirildi':'8-shar xato tushdi');
  });
  on('input',({x,y,run,shot,pass,press})=>{
    const r=rooms[id];if(!r?.fb)return;const i=r.ids.indexOf(id),o=r.fb.in[i],c=v=>Math.max(-1,Math.min(1,+v||0));
    r.fb.in[i]={x:c(x),y:c(y),run:!!run,press:!!press,shot:c(shot)>0?c(shot):o?.shot||0,pass:pass?1:o?.pass||0};
  });
  on('adreward',()=>{const u=users[id];if(!u)return;const day=new Date().toDateString();if(u.adDay!==day){u.adDay=day;u.ads=0}
    if(u.ads>=C.limit)return s.emit('toast','Bugungi reklama limiti tugadi');if(Date.now()-(u.lastAd||0)<15000)return;
    u.lastAd=Date.now();u.ads++;u.coins+=C.ad;save();push(id);s.emit('toast','+'+C.ad+' coin qo‘shildi')});
  on('sub',async()=>{const u=users[id];if(!u)return;if(u.subbed)return s.emit('toast','Bu bonus allaqachon olingan');
    let ok=false;
    const rawCh=String(C.channel||'').trim();
    const chatId=/^-?\d+$/.test(rawCh)?rawCh:rawCh?'@'+rawCh.replace(/^@/,'') :'';
    if(BOT_TOKEN&&chatId&&/^\d+$/.test(String(id))){const x=await api('getChatMember',{chat_id:chatId,user_id:+id}).catch(()=>null);ok=['member','administrator','creator'].includes(x?.result?.status)}
    if(!ok)return s.emit('toast','Avval kanalga obuna bo‘ling');if(u.subbed)return;u.subbed=1;u.coins+=C.sub;save();push(id);s.emit('toast','Obuna uchun +'+C.sub+' coin')});
  on('admin',d=>{
    if(!ADMIN_ID||id!==ADMIN_ID)return s.emit('toast','Ruxsat yo‘q');
    const n=(v,max)=>Math.max(0,Math.min(max,Math.floor(+v)||0));
    C.channel=String(d.channel||'').replace(/^.*t\.me\/|@/g,'').replace(/[^a-zA-Z0-9_-]/g,'');C.ad=n(d.ad,1000);C.sub=n(d.sub,1000);C.limit=n(d.limit,1000);
    const u=d.uid&&d.uid!=='_cfg'&&users[d.uid];
    if(d.uid&&!u)s.emit('toast','Bunday foydalanuvchi topilmadi');
    else{if(u){u.coins=Math.max(0,u.coins+(Math.floor(+d.coins)||0));push(d.uid)}s.emit('toast','Saqlandi')}
    save();push(id);
  });
  on('skin',({k})=>{
    const u=users[id];if(!u||!Object.hasOwn(SKINS,k))return;
    const [type,,price]=SKINS[k];u.owned=u.owned||[];u.skin={...u.skin};
    if(!u.owned.includes(k)){
      if(u.coins<price)return s.emit('toast','Coin yetarli emas');
      u.coins-=price;u.owned.push(k);u.skin[type]=k;s.emit('toast','Dizayn sotib olindi');
    }else u.skin[type]=u.skin[type]===k?'':k;
    save();push(id);
  });
  on('buy',({stars})=>{
    if(!id||!PACKS[stars])return;
    if(!BOT_TOKEN){s.emit('toast','Haqiqiy Stars to‘lovi uchun BOT_TOKEN va server ulanishi kerak');return}
    api('createInvoiceLink',{title:PACKS[stars]+' coin',description:'NeoGame o‘yin coinlari',payload:id+':'+stars,currency:'XTR',prices:[{label:'Coin',amount:+stars}]})
      .then(x=>x.ok&&s.emit('invoice',x.result)).catch(()=>s.emit('toast','To‘lov ochilmadi'));
  });
  on('disconnect',()=>{if(online[id]===s){delete online[id];clear()}});
}
io.on('connection',connect);
srv.listen(PORT,()=>console.log('NeoGame: http://localhost:'+PORT));
