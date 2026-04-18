// =============================================
// SPIDER-MAN: CITY SWING
// Visual: Realistic NYC — Spider-Man (Insomniac) inspired
// =============================================

const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');
const W = canvas.width;   // 800
const H = canvas.height;  // 520

// ── 물리 상수 ──────────────────────────────
const GRAVITY   = 0.45;
const JUMP_VY   = -14;
const RUN_SPD   = 7;
const SWING_DMP = 0.999;

// ── Spider-Man 정통 색상 팔레트 ─────────────
const SP = {
  r1: '#FF2A2A', r2: '#DF1F2D', r3: '#A01020', r4: '#620A14',
  b1: '#5A8ADE', b2: '#3060BE', b3: '#1A3A90', b4: '#0C1E58',
  eye: '#F0FAFF', eyeInner: '#D8F0FF',
  web: 'rgba(0,0,0,0.28)',
  lens: 'rgba(220,245,255,',
};

// ── NYC 환경 팔레트 ─────────────────────────
const NYC = {
  // 선셋 하늘
  skyTop:   '#0E1928', skyMid:  '#1B3560',
  skyLow:   '#4A7AB0', skyHor:  '#C96020',
  sunCore:  '#FFD060', sunGlow: '#FF8030',
  // 건물
  glassA:  '#1C3D58', glassB:  '#2A5A80', glassMull:'#6AA0C0',
  brickA:  '#8B4020', brickB:  '#6A3015', brickMort:'#C0A080',
  decoA:   '#C8B890', decoB:   '#A89870', decoAcc:  '#D4A840',
  modernA: '#242830', modernB: '#343840', modernGl: '#4A6070',
  residA:  '#8C7A58', residB:  '#6A5C40',
  // 도로
  street:  '#1A1A1E', asphalt: '#242428', laneLine:'#E8D060',
};

// ── 구름 ───────────────────────────────────
const CLOUDS = Array.from({length:8}, (_,i) => ({
  x: (i/8)*W*3 + Math.random()*200,
  y: 20 + Math.random()*80,
  w: 120 + Math.random()*180,
  h: 30  + Math.random()*40,
  spd: 0.05 + Math.random()*0.08,
}));

// ── 빗줄기 ─────────────────────────────────
const RAIN = Array.from({length:90}, () => ({
  x: Math.random()*W, y: Math.random()*H,
  len: 8+Math.random()*14, spd: 6+Math.random()*6,
}));

let lastTime=0, currentDt=1;

// ── SVG 캐릭터 이미지 ────────────────────────
const imgSwing = new Image();
imgSwing.src = '/static/img/spider_swing.svg';
const imgRunA = new Image();
imgRunA.src = '/static/img/spider_run_a.svg';
const imgRunB = new Image();
imgRunB.src = '/static/img/spider_run_b.svg';

// ── 오디오 ─────────────────────────────────
let audioCtx=null;
function initAudio(){if(!audioCtx)audioCtx=new(window.AudioContext||window.webkitAudioContext)();}
function tone(f,tp,d,v=0.12){
  if(!audioCtx)return;
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.connect(g);g.connect(audioCtx.destination);
  o.type=tp;
  o.frequency.setValueAtTime(f,audioCtx.currentTime);
  o.frequency.exponentialRampToValueAtTime(f*0.5,audioCtx.currentTime+d);
  g.gain.setValueAtTime(v,audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+d);
  o.start();o.stop(audioCtx.currentTime+d);
}
const sfxJump =()=>tone(440,'sine',0.15,0.1);
const sfxWeb  =()=>tone(800,'sawtooth',0.08,0.07);
const sfxLand =()=>tone(220,'sine',0.07,0.12);
const sfxDie  =()=>{tone(200,'sawtooth',0.35,0.2);setTimeout(()=>tone(140,'sawtooth',0.4,0.15),180);};
const sfxCombo=()=>tone(880,'sine',0.12,0.09);

// ── 게임 상태 ─────────────────────────────
let gState='MENU',score=0,best=parseInt(localStorage.getItem('spideyNYC')||'0');
let combo=0,comboTimer=0,gTime=0,deathTimer=0,menuTime=0;
let shake={x:0,y:0,p:0};
let cam={x:0};
const sx=wx=>wx-cam.x;
const sy=wy=>wy;

// ── 러너 ──────────────────────────────────
let sp={};
function resetSpider(){
  sp={x:200,y:0,vx:RUN_SPD,vy:0,state:'run',onRoof:null,angle:0,legPhase:0,
      webOn:false,anchor:null,webLen:0,swAngle:0,swVel:0,
      dead:false,dVx:0,dVy:0,dRot:0,dRotV:0};
}

// ── 건물 ──────────────────────────────────
let buildings=[],bgFar=[],bgMid=[];
let genHead=0,bldIdx=0;

// 건물 타입 0=glass 1=brick 2=artdeco 3=modern 4=residential
function genBuilding(x){
  const prog=Math.min(bldIdx/20,1);
  const minGap=100+prog*100,maxGap=180+prog*150;
  const gap=minGap+Math.random()*(maxGap-minGap);
  const w=130+Math.random()*170;
  const topY=H-420+Math.random()*220*prog+(1-prog)*50;
  const h=H-topY;
  const type=bldIdx%5;

  // 타입별 기본색
  const palettes=[
    {wall:NYC.glassA, acc:NYC.glassB},
    {wall:NYC.brickA, acc:NYC.brickB},
    {wall:NYC.decoA,  acc:NYC.decoB},
    {wall:NYC.modernA,acc:NYC.modernB},
    {wall:NYC.residA, acc:NYC.residB},
  ];
  const pal=palettes[type];

  // 창문 생성 (타입에 따라 다른 패턴)
  const wins=[];
  const winConfigs=[
    {ww:14,wh:22,px:8,py:8,gx:6,gy:5},   // glass: 큰 판유리
    {ww:10,wh:16,px:10,py:12,gx:8,gy:8}, // brick: 더블헝 창
    {ww:8, wh:24,px:12,py:14,gx:10,gy:6},// deco: 세로 긴 창
    {ww:16,wh:8, px:6, py:10,gx:4,gy:12},// modern: 가로 리본창
    {ww:10,wh:14,px:10,py:10,gx:8,gy:8}, // residential
  ];
  const wc=winConfigs[type];
  const cols=Math.floor((w-wc.px*2)/(wc.ww+wc.gx));
  const rows=Math.floor((h-wc.py*2)/(wc.wh+wc.gy));
  for(let r=0;r<rows;r++)
    for(let c=0;c<cols;c++)
      wins.push({cx:wc.px+c*(wc.ww+wc.gx)+wc.ww/2, cy:wc.py+r*(wc.wh+wc.gy)+wc.wh/2,
                 ww:wc.ww, wh:wc.wh,
                 lit:Math.random()>0.25, warmth:Math.random()});

  const hasWaterTower=(type===1||type===4)&&Math.random()>0.45&&h>150;
  const hasSpire=type===2&&Math.random()>0.4;
  const hasAntenna=Math.random()>0.55;

  buildings.push({x,topY,w,h,type,pal,wins,hasWaterTower,hasSpire,hasAntenna});
  bldIdx++;
  return w+gap;
}

function genBg(arr,x){
  const w=60+Math.random()*140,h=80+Math.random()*(H*0.5);
  arr.push({x,y:H-h,w,h,type:Math.floor(Math.random()*5)});
  return w+15+Math.random()*60;
}

function initWorld(){
  buildings=[];bgFar=[];bgMid=[];bldIdx=0;
  buildings.push({x:0,topY:H-320,w:350,h:320,type:0,
    pal:{wall:NYC.glassA,acc:NYC.glassB},wins:[],
    hasWaterTower:false,hasSpire:false,hasAntenna:true});
  genHead=350;
  while(genHead<W+6000)genHead+=genBuilding(genHead);
  let bx1=0,bx2=0;
  while(bx1<W+6000)bx1+=genBg(bgFar,bx1);
  while(bx2<W+6000)bx2+=genBg(bgMid,bx2);
}

// ── 파티클 ────────────────────────────────
let particles=[];
function spawnParts(wx,wy,col,n,spd,life){
  for(let i=0;i<n;i++){
    const a=Math.random()*Math.PI*2,s=spd*(0.4+Math.random()*0.6);
    particles.push({wx,wy,vx:Math.cos(a)*s,vy:Math.sin(a)*s-1,life,maxLife:life,col,sz:2+Math.random()*3});
  }
}
function spawnText(wx,wy,txt,col){
  particles.push({wx,wy,vx:0,vy:-1.5,life:80,maxLife:80,col,txt,sz:18,isText:true});
}
function spawnTrail(wx,wy){
  particles.push({wx,wy,vx:(Math.random()-.5)*.3,vy:(Math.random()-.5)*.3,
                  life:14,maxLife:14,col:'rgba(255,255,255,0.5)',sz:1.2,isWeb:true});
}

// ── 입력 ──────────────────────────────────
let spDown=false,spJD=false,spJU=false;
document.addEventListener('keydown',e=>{
  if(e.code==='Space'||e.key===' '){
    e.preventDefault();
    if(!spDown){spJD=true;initAudio();}
    spDown=true;
    document.querySelector('.key-box')?.classList.add('pressed');
  }
});
document.addEventListener('keyup',e=>{
  if(e.code==='Space'||e.key===' '){
    spDown=false;spJU=true;
    document.querySelector('.key-box')?.classList.remove('pressed');
  }
});
canvas.addEventListener('touchstart',e=>{e.preventDefault();spJD=true;spDown=true;initAudio();},{passive:false});
canvas.addEventListener('touchend',  e=>{e.preventDefault();spDown=false;spJU=true;},{passive:false});

// ── 앵커 탐색 ────────────────────────────
function findAnchor(){
  let best=null,bestScore=Infinity;
  for(const b of buildings){
    if(b.x+b.w<sp.x-100)continue;
    if(b.x>sp.x+700)continue;
    const ax=Math.max(b.x,Math.min(b.x+b.w,sp.x));
    const dist=Math.hypot(sp.x-ax,sp.y-b.topY);
    const fwd=ax>=sp.x?1.0:1.4;
    const heightBias=b.topY<sp.y?0.65:1.35;
    const s=dist*fwd*heightBias;
    if(s<bestScore){bestScore=s;best={wx:ax,wy:b.topY,building:b};}
  }
  return best;
}

function attachWeb(anchor){
  sp.webOn=true;sp.anchor=anchor;
  const dx=sp.x-anchor.wx,dy=sp.y-anchor.wy;
  sp.webLen=Math.hypot(dx,dy);
  sp.swAngle=Math.atan2(dx,dy);
  const tX=Math.cos(sp.swAngle),tY=-Math.sin(sp.swAngle);
  sp.swVel=(sp.vx*tX+sp.vy*tY)/Math.max(sp.webLen,10);
  sp.state='swing';sfxWeb();
  spawnParts(anchor.wx,anchor.wy,'rgba(255,255,255,0.8)',6,2.5,20);
}

function releaseWeb(){
  if(!sp.webOn)return;
  sp.vx=sp.swVel*sp.webLen*Math.cos(sp.swAngle);
  sp.vy=-sp.swVel*sp.webLen*Math.sin(sp.swAngle);
  if(sp.vy<0)sp.vy*=1.15;
  sp.vx=Math.max(sp.vx,RUN_SPD*0.8);
  sp.webOn=false;sp.anchor=null;sp.state='air';
}

function killSpider(){
  if(sp.dead)return;
  sp.dead=true;sp.state='dead';
  sp.dVx=sp.vx;sp.dVy=sp.vy-4;
  sp.dRotV=(Math.random()-.5)*0.22;
  shake.p=22;sfxDie();
  spawnParts(sp.x,sp.y,'#DD1F2D',20,7,65);
  spawnParts(sp.x,sp.y,'rgba(255,255,255,0.9)',8,4,40);
  if(score>best){best=score;localStorage.setItem('spideyNYC',best);}
}

function checkLanding(){
  if(sp.vy<0)return;
  for(const b of buildings){
    if(sp.x>=b.x-5&&sp.x<=b.x+b.w+5&&sp.y>=b.topY-2&&sp.y<=b.topY+16){
      sp.y=b.topY;sp.vy=0;
      sp.vx=Math.max(Math.abs(sp.vx),RUN_SPD)*Math.sign(sp.vx)||RUN_SPD;
      sp.state='run';sp.onRoof=b;
      if(sp.webOn){sp.webOn=false;sp.anchor=null;}
      sfxLand();spawnParts(sp.x,sp.y+2,'rgba(200,200,200,0.7)',5,2.5,16);
      combo++;comboTimer=200;
      if(combo>=2){sfxCombo();spawnText(sp.x,sp.y-55,`${combo} COMBO!`,'#FFD700');}
      return true;
    }
  }
  return false;
}

// ── 물리 업데이트 ────────────────────────
function updateSpider(dt){
  if(sp.dead){
    sp.x+=sp.dVx*dt;sp.y+=sp.dVy*dt;sp.dVy+=GRAVITY*dt;sp.dRot+=sp.dRotV*dt;return;
  }
  if(sp.state==='run'){
    sp.x+=sp.vx*dt;sp.legPhase+=0.28*dt;sp.angle=0;
    const r=sp.onRoof;
    if(r&&sp.x>r.x+r.w+5){sp.state='air';sp.onRoof=null;}
    if(spJD){sp.vy=JUMP_VY;sp.state='air';sp.onRoof=null;sfxJump();spawnParts(sp.x,sp.y+5,'rgba(200,200,200,0.7)',5,3,20);}
  } else if(sp.state==='air'){
    sp.vy+=GRAVITY*dt;sp.x+=sp.vx*dt;sp.y+=sp.vy*dt;
    sp.angle=Math.atan2(sp.vy,sp.vx)*0.45;
    if(spJD){const a=findAnchor();if(a)attachWeb(a);else spawnParts(sp.x,sp.y,'#DD1F2D',3,2,14);}
    checkLanding();
    if(sp.y>H+120)killSpider();
  } else if(sp.state==='swing'){
    const aw=sp.anchor.wx,ah=sp.anchor.wy;
    const gravC=(GRAVITY/sp.webLen)*Math.sin(sp.swAngle);
    sp.swVel-=gravC*dt;
    sp.swVel*=Math.pow(SWING_DMP,dt);
    sp.swAngle+=sp.swVel*dt;
    if(spDown&&sp.webLen>50){
      const pullRate=3.2*Math.max(0,1-Math.abs(sp.swAngle)*1.2);
      const newLen=Math.max(50,sp.webLen-pullRate*dt);
      sp.swVel*=sp.webLen/newLen;
      sp.webLen=newLen;
    }
    sp.x=aw+Math.sin(sp.swAngle)*sp.webLen;
    sp.y=ah+Math.cos(sp.swAngle)*sp.webLen;
    sp.vx=sp.swVel*sp.webLen*Math.cos(sp.swAngle);
    sp.vy=sp.swVel*sp.webLen*-Math.sin(sp.swAngle);
    sp.angle=Math.atan2(sp.vy,sp.vx);
    if(Math.hypot(sp.vx,sp.vy)>5)spawnTrail(sp.x,sp.y);
    if(sp.vy>0){
      for(const b of buildings){
        if(b===sp.anchor?.building)continue;
        if(sp.x>=b.x-5&&sp.x<=b.x+b.w+5&&sp.y>=b.topY-2&&sp.y<=b.topY+18){
          sp.y=b.topY;sp.vy=0;sp.vx=Math.max(Math.abs(sp.vx),RUN_SPD);
          sp.state='run';sp.onRoof=b;sp.webOn=false;sp.anchor=null;
          sfxLand();spawnParts(sp.x,sp.y+2,'rgba(200,200,200,0.7)',5,3,18);
          combo++;comboTimer=200;
          if(combo>=2){sfxCombo();spawnText(sp.x,sp.y-55,`${combo} COMBO!`,'#FFD700');}
          break;
        }
      }
    }
    if(spJD)releaseWeb();
    if(sp.y>H+120)killSpider();
  }
  const dist=Math.floor((sp.x-200)/8);
  if(dist>score)score=dist;
  if(comboTimer>0)comboTimer-=dt;
  else if(combo>0)combo=0;
}

function updateCamera(){cam.x=sp.x-W*0.3;}

function extendWorld(){
  const ahead=sp.x+7000;
  while(genHead<ahead)genHead+=genBuilding(genHead);
  const BUF=4000;
  const f1=bgFar.length?bgFar[bgFar.length-1].x+bgFar[bgFar.length-1].w:0;
  const f2=bgMid.length?bgMid[bgMid.length-1].x+bgMid[bgMid.length-1].w:0;
  const visF=cam.x*0.2,visM=cam.x*0.5;
  if(f1<visF+W+BUF){let x=f1;while(x<visF+W+BUF)x+=genBg(bgFar,x);}
  if(f2<visM+W+BUF){let x=f2;while(x<visM+W+BUF)x+=genBg(bgMid,x);}
  buildings=buildings.filter(b=>b.x+b.w>sp.x-500);
  bgFar=bgFar.filter(b=>b.x+b.w>visF-200);
  bgMid=bgMid.filter(b=>b.x+b.w>visM-200);
}

// ══════════════════════════════════════════
// 렌더링
// ══════════════════════════════════════════

function drawSky(){
  // 선셋 그라디언트
  const g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,   NYC.skyTop);
  g.addColorStop(0.35,NYC.skyMid);
  g.addColorStop(0.65,NYC.skyLow);
  g.addColorStop(0.85,NYC.skyHor);
  g.addColorStop(1,   '#E07030');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);

  // 태양 코어
  const sunY=H*0.72;
  const sunG=ctx.createRadialGradient(W*0.62,sunY,0,W*0.62,sunY,160);
  sunG.addColorStop(0,  'rgba(255,240,160,0.55)');
  sunG.addColorStop(0.3,'rgba(255,160,60,0.25)');
  sunG.addColorStop(1,  'rgba(200,60,0,0)');
  ctx.fillStyle=sunG;ctx.fillRect(0,0,W,H);

  // 구름
  for(const c of CLOUDS){
    c.x-=c.spd*currentDt;
    if(c.x+c.w<cam.x*0.05-100)c.x=cam.x*0.05+W+50;
    const cx=c.x-cam.x*0.05;
    if(cx+c.w<0||cx>W)continue;
    const cg=ctx.createRadialGradient(cx+c.w*0.4,c.y,0,cx+c.w*0.4,c.y+c.h*0.4,c.w*0.55);
    cg.addColorStop(0,'rgba(255,210,170,0.55)');
    cg.addColorStop(0.6,'rgba(230,160,100,0.22)');
    cg.addColorStop(1,'rgba(180,100,50,0)');
    ctx.fillStyle=cg;
    ctx.beginPath();ctx.ellipse(cx+c.w*0.4,c.y+c.h*0.4,c.w*0.5,c.h*0.45,0,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.ellipse(cx+c.w*0.65,c.y+c.h*0.5,c.w*0.35,c.h*0.35,0,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.ellipse(cx+c.w*0.2,c.y+c.h*0.55,c.w*0.28,c.h*0.3,0,0,Math.PI*2);ctx.fill();
  }

  // 빗줄기 (단일 패스)
  for(const r of RAIN){
    r.y+=r.spd*currentDt;
    if(r.y>H){r.y=-r.len;r.x=Math.random()*W;}
  }
  ctx.strokeStyle='rgba(180,210,240,1)';ctx.lineWidth=0.5;ctx.globalAlpha=0.08;
  ctx.beginPath();
  for(const r of RAIN){ctx.moveTo(r.x,r.y);ctx.lineTo(r.x-1.5,r.y+r.len);}
  ctx.stroke();ctx.globalAlpha=1;
}

// 배경 실루엣
function drawBgLayer(arr,parallax,alpha){
  ctx.globalAlpha=alpha;
  for(const b of arr){
    const bx=b.x-cam.x*parallax;
    if(bx+b.w<0||bx>W)continue;
    // 건물 실루엣 (따뜻한 백라이트)
    const sg=ctx.createLinearGradient(bx,sy(b.y),bx,sy(b.y+b.h));
    sg.addColorStop(0,'hsl(220,18%,10%)');
    sg.addColorStop(1,'hsl(215,14%,7%)');
    ctx.fillStyle=sg;ctx.fillRect(bx,sy(b.y),b.w,b.h);
    // 옥상 백라이트 (선셋 오렌지)
    ctx.fillStyle='rgba(220,130,60,0.18)';
    ctx.fillRect(bx,sy(b.y),b.w,2);
    // 창문 (희미하게)
    ctx.fillStyle='rgba(255,200,120,0.06)';
    for(let r=0;r<Math.floor(b.h/18);r++)
      for(let c=0;c<Math.floor(b.w/14);c++)
        if((r*5+c*3)%7!==0)ctx.fillRect(bx+5+c*14,sy(b.y)+6+r*18,8,10);
  }
  ctx.globalAlpha=1;
}

// ── 건물 타입별 렌더링 ─────────────────────

function drawGlassTower(b,bx,by){
  // 커튼월 베이스
  const fg=ctx.createLinearGradient(bx,by,bx+b.w,by+b.h);
  fg.addColorStop(0,NYC.glassA);fg.addColorStop(0.4,NYC.glassB);fg.addColorStop(1,NYC.glassA);
  ctx.fillStyle=fg;ctx.fillRect(bx,by,b.w,b.h);

  // 판유리 패널 (그라디언트 반사)
  const panW=Math.max(12,Math.floor(b.w/Math.round(b.w/20)));
  const panH=Math.max(18,Math.floor(b.h/Math.round(b.h/28)));
  const cols=Math.floor(b.w/panW), rows=Math.floor(b.h/panH);
  for(let r=0;r<rows;r++){
    for(let c=0;c<cols;c++){
      const px=bx+c*panW+1,py=by+r*panH+1;
      const lit=(r*7+c*4)%9!==0;
      if(lit){
        const pg=ctx.createLinearGradient(px,py,px+panW,py+panH);
        pg.addColorStop(0,'rgba(140,190,230,0.35)');
        pg.addColorStop(0.45,'rgba(80,140,190,0.15)');
        pg.addColorStop(1,'rgba(30,70,120,0.05)');
        ctx.fillStyle=pg;
      } else {
        ctx.fillStyle='rgba(10,25,50,0.75)';
      }
      ctx.fillRect(px,py,panW-2,panH-2);
    }
  }
  // 멀리언 격자
  ctx.strokeStyle=NYC.glassMull;ctx.lineWidth=0.8;ctx.globalAlpha=0.5;
  for(let c=0;c<=cols;c++){ctx.beginPath();ctx.moveTo(bx+c*panW,by);ctx.lineTo(bx+c*panW,by+b.h);ctx.stroke();}
  for(let r=0;r<=rows;r++){ctx.beginPath();ctx.moveTo(bx,by+r*panH);ctx.lineTo(bx+b.w,by+r*panH);ctx.stroke();}
  ctx.globalAlpha=1;
  // 옥상 코핑
  ctx.fillStyle='#8BBAC8';ctx.fillRect(bx-1,by,b.w+2,4);
  ctx.fillStyle='rgba(200,230,255,0.6)';ctx.fillRect(bx,by,b.w,1);
}

function drawBrickBuilding(b,bx,by){
  // 브릭 베이스
  const fg=ctx.createLinearGradient(bx,by,bx+b.w,by);
  fg.addColorStop(0,NYC.brickA);fg.addColorStop(0.5,'#7A3818');fg.addColorStop(1,NYC.brickB);
  ctx.fillStyle=fg;ctx.fillRect(bx,by,b.w,b.h);

  // 모르타르 수평선 (브릭 코스)
  ctx.strokeStyle=NYC.brickMort;ctx.lineWidth=0.6;ctx.globalAlpha=0.3;
  for(let y=by+8;y<by+b.h;y+=10){
    ctx.beginPath();ctx.moveTo(bx,y);ctx.lineTo(bx+b.w,y);ctx.stroke();
  }
  // 수직 조인트 (엇갈림)
  ctx.lineWidth=0.4;
  for(let row=0;row*10<b.h;row++){
    const off=(row%2===0)?15:0;
    for(let x=bx+off;x<bx+b.w;x+=28){
      const py=by+row*10;
      ctx.beginPath();ctx.moveTo(x,py);ctx.lineTo(x,py+10);ctx.stroke();
    }
  }
  ctx.globalAlpha=1;

  // 창문 (더블헝 스타일: 배치 렌더)
  const unlitW=[],litW=[];
  for(const win of b.wins){
    const wx2=bx+win.cx-win.ww/2, wy2=by+win.cy-win.wh/2;
    (win.lit?litW:unlitW).push([wx2,wy2,win.ww,win.wh,win.warmth]);
  }
  ctx.fillStyle='#1A1208';
  for(const [wx2,wy2,ww,wh] of unlitW)ctx.fillRect(wx2,wy2,ww,wh);
  // 켜진 창 (따뜻한 실내등)
  for(const [wx2,wy2,ww,wh,warm] of litW){
    const wg=ctx.createLinearGradient(wx2,wy2,wx2,wy2+wh);
    const r=Math.floor(220+warm*35),gn=Math.floor(160+warm*40),bl=Math.floor(80+warm*20);
    wg.addColorStop(0,`rgba(${r},${gn},${bl},0.9)`);
    wg.addColorStop(1,`rgba(${r-40},${gn-30},${bl},0.7)`);
    ctx.fillStyle=wg;ctx.fillRect(wx2,wy2,ww,wh);
    // 창틀
    ctx.strokeStyle='rgba(220,200,160,0.5)';ctx.lineWidth=1;
    ctx.strokeRect(wx2,wy2,ww,wh);
    ctx.beginPath();ctx.moveTo(wx2,wy2+wh/2);ctx.lineTo(wx2+ww,wy2+wh/2);ctx.stroke();
    ctx.beginPath();ctx.moveTo(wx2+ww/2,wy2);ctx.lineTo(wx2+ww/2,wy2+wh);ctx.stroke();
  }

  // 코니스 (처마 장식)
  ctx.fillStyle=NYC.brickMort;ctx.globalAlpha=0.6;
  ctx.fillRect(bx-2,by,b.w+4,6);
  ctx.globalAlpha=1;
  ctx.fillStyle='rgba(255,220,180,0.2)';ctx.fillRect(bx,by,b.w,1);
}

function drawArtDeco(b,bx,by){
  // 라임스톤 베이스
  const fg=ctx.createLinearGradient(bx,by,bx+b.w,by+b.h);
  fg.addColorStop(0,NYC.decoA);fg.addColorStop(0.6,NYC.decoB);fg.addColorStop(1,'#786850');
  ctx.fillStyle=fg;ctx.fillRect(bx,by,b.w,b.h);

  // 세로 필라스터 (수직 줄무늬)
  const pillarW=Math.max(4,Math.floor(b.w/12));
  ctx.fillStyle='rgba(220,200,160,0.12)';
  for(let i=1;i<Math.floor(b.w/pillarW);i+=2)
    ctx.fillRect(bx+i*pillarW,by,pillarW/2,b.h);

  // 창문 (세로 긴 아치 스타일)
  const unlitW=[],litW=[];
  for(const win of b.wins)(win.lit?litW:unlitW).push(win);
  ctx.fillStyle='#0E0C08';
  for(const win of unlitW){
    const wx2=bx+win.cx-win.ww/2,wy2=by+win.cy-win.wh/2;
    ctx.fillRect(wx2,wy2,win.ww,win.wh*0.75);
    // 아치 탑
    ctx.beginPath();ctx.arc(wx2+win.ww/2,wy2,win.ww/2,Math.PI,0);ctx.fill();
  }
  ctx.globalAlpha=0.85;
  for(const win of litW){
    const wx2=bx+win.cx-win.ww/2,wy2=by+win.cy-win.wh/2;
    const wg=ctx.createLinearGradient(wx2,wy2,wx2,wy2+win.wh);
    wg.addColorStop(0,`rgba(255,230,150,${0.7+win.warmth*0.25})`);
    wg.addColorStop(1,`rgba(200,150,80,0.5)`);
    ctx.fillStyle=wg;
    ctx.fillRect(wx2,wy2,win.ww,win.wh*0.75);
    ctx.beginPath();ctx.arc(wx2+win.ww/2,wy2,win.ww/2,Math.PI,0);ctx.fill();
  }
  ctx.globalAlpha=1;

  // 황금 장식 (아트데코 어센트)
  ctx.strokeStyle=NYC.decoAcc;ctx.lineWidth=1.2;ctx.globalAlpha=0.55;
  ctx.beginPath();ctx.moveTo(bx,by+8);ctx.lineTo(bx+b.w,by+8);ctx.stroke();
  ctx.beginPath();ctx.moveTo(bx,by+16);ctx.lineTo(bx+b.w,by+16);ctx.stroke();
  // 크라운 세팅백
  ctx.globalAlpha=1;
  ctx.fillStyle=NYC.decoA;ctx.fillRect(bx+b.w*0.08,by,b.w*0.84,8);
  ctx.fillStyle=NYC.decoAcc;ctx.globalAlpha=0.4;
  ctx.fillRect(bx+b.w*0.08,by,b.w*0.84,2);
  ctx.globalAlpha=1;
  // 첨탑
  if(b.hasSpire){
    ctx.fillStyle=NYC.decoA;
    ctx.beginPath();ctx.moveTo(bx+b.w*0.5,by-38);
    ctx.lineTo(bx+b.w*0.4,by);ctx.lineTo(bx+b.w*0.6,by);ctx.closePath();ctx.fill();
    ctx.strokeStyle=NYC.decoAcc;ctx.lineWidth=1;ctx.globalAlpha=0.5;
    ctx.beginPath();ctx.moveTo(bx+b.w*0.5,by-38);
    ctx.lineTo(bx+b.w*0.42,by);ctx.stroke();
    ctx.beginPath();ctx.moveTo(bx+b.w*0.5,by-38);
    ctx.lineTo(bx+b.w*0.58,by);ctx.stroke();
    ctx.globalAlpha=1;
  }
}

function drawModernOffice(b,bx,by){
  // 다크 스틸 바디
  ctx.fillStyle=NYC.modernA;ctx.fillRect(bx,by,b.w,b.h);

  // 가로 리본 창
  const ribH=10, gapH=16;
  for(let y=by+12;y<by+b.h-10;y+=ribH+gapH){
    const rg=ctx.createLinearGradient(bx,y,bx,y+ribH);
    rg.addColorStop(0,'rgba(80,120,160,0.7)');
    rg.addColorStop(0.4,'rgba(100,150,190,0.55)');
    rg.addColorStop(1,'rgba(40,80,130,0.4)');
    ctx.fillStyle=rg;ctx.fillRect(bx+4,y,b.w-8,ribH);
    // 반사광
    ctx.fillStyle='rgba(180,220,255,0.12)';ctx.fillRect(bx+4,y,b.w-8,2);
  }

  // 코너 강조
  ctx.strokeStyle=NYC.modernGl;ctx.lineWidth=1.5;ctx.globalAlpha=0.35;
  ctx.strokeRect(bx,by,b.w,b.h);
  ctx.globalAlpha=1;

  // 옥상 기계실
  ctx.fillStyle=NYC.modernB;ctx.fillRect(bx+b.w*0.25,by-12,b.w*0.5,12);
  ctx.fillStyle='rgba(80,120,160,0.4)';
  for(let i=0;i<3;i++)ctx.fillRect(bx+b.w*0.3+i*(b.w*0.12),by-10,b.w*0.1,10);
}

function drawResidential(b,bx,by){
  // 사암/베이지 베이스
  const fg=ctx.createLinearGradient(bx,by,bx+b.w,by+b.h);
  fg.addColorStop(0,NYC.residA);fg.addColorStop(1,NYC.residB);
  ctx.fillStyle=fg;ctx.fillRect(bx,by,b.w,b.h);

  // 수평 석재 줄눈
  ctx.strokeStyle='rgba(100,80,55,0.25)';ctx.lineWidth=0.6;
  for(let y=by+12;y<by+b.h;y+=14){
    ctx.beginPath();ctx.moveTo(bx,y);ctx.lineTo(bx+b.w,y);ctx.stroke();
  }

  // 창문 (배치 렌더)
  const unlitW=[],litW=[];
  for(const win of b.wins)(win.lit?litW:unlitW).push(win);
  ctx.fillStyle='#100E08';
  for(const win of unlitW)ctx.fillRect(bx+win.cx-win.ww/2,by+win.cy-win.wh/2,win.ww,win.wh);
  for(const win of litW){
    const wx2=bx+win.cx-win.ww/2,wy2=by+win.cy-win.wh/2;
    const wg=ctx.createLinearGradient(wx2,wy2,wx2+win.ww,wy2+win.wh);
    const r=Math.floor(230+win.warmth*25),gn=Math.floor(180+win.warmth*30),bl=Math.floor(100+win.warmth*20);
    wg.addColorStop(0,`rgba(${r},${gn},${bl},0.88)`);
    wg.addColorStop(1,`rgba(${r-30},${gn-20},${bl},0.65)`);
    ctx.fillStyle=wg;ctx.fillRect(wx2,wy2,win.ww,win.wh);
    ctx.strokeStyle='rgba(180,160,120,0.45)';ctx.lineWidth=0.8;
    ctx.strokeRect(wx2,wy2,win.ww,win.wh);
  }

  // 파이어 이스케이프 (철제 외부 계단)
  if(b.w>100&&b.h>120){
    const feX=bx+b.w*0.7;
    ctx.strokeStyle='rgba(50,40,30,0.7)';ctx.lineWidth=1.2;
    for(let fy=by+20;fy<by+b.h-20;fy+=24){
      ctx.beginPath();ctx.moveTo(feX-8,fy);ctx.lineTo(feX+8,fy);ctx.stroke();
      ctx.beginPath();ctx.moveTo(feX-8,fy);ctx.lineTo(feX-8,fy+24);ctx.stroke();
      ctx.beginPath();ctx.moveTo(feX+8,fy);ctx.lineTo(feX+8,fy+24);ctx.stroke();
    }
  }
  // 코니스
  ctx.fillStyle='rgba(200,180,140,0.5)';ctx.fillRect(bx-1,by,b.w+2,5);
}

// 물탱크 (NYC 옥상 아이콘)
function drawWaterTower(cx,by){
  const sc=0.9;
  const legH=16*sc,tankH=22*sc,tankW=20*sc;
  const legY=by, tankY=by-legH-tankH;
  // 다리
  ctx.strokeStyle='#3A3028';ctx.lineWidth=1.5*sc;
  [-7,-2,2,7].forEach(lx=>{
    ctx.beginPath();ctx.moveTo(cx+lx*sc,legY);ctx.lineTo(cx+lx*sc,legY-legH);ctx.stroke();
  });
  // 가로 브레이스
  ctx.beginPath();ctx.moveTo(cx-7*sc,legY-legH*0.5);ctx.lineTo(cx+7*sc,legY-legH*0.5);ctx.stroke();
  // 탱크 본체
  const tg=ctx.createLinearGradient(cx-tankW/2,tankY,cx+tankW/2,tankY);
  tg.addColorStop(0,'#5C3A1E');tg.addColorStop(0.4,'#7A4E28');tg.addColorStop(1,'#4A2E14');
  ctx.fillStyle=tg;
  ctx.fillRect(cx-tankW/2,tankY,tankW,tankH);
  // 바닥 타원
  ctx.beginPath();ctx.ellipse(cx,tankY+tankH,tankW/2,3*sc,0,0,Math.PI*2);
  ctx.fillStyle='#3A2410';ctx.fill();
  // 금속 밴드 (후프)
  ctx.strokeStyle='#7A6050';ctx.lineWidth=1.2*sc;
  [0.2,0.45,0.7,0.9].forEach(t=>{
    ctx.beginPath();ctx.ellipse(cx,tankY+tankH*t,tankW/2,2.5*sc,0,0,Math.PI*2);ctx.stroke();
  });
  // 돔 지붕
  ctx.beginPath();ctx.ellipse(cx,tankY,tankW/2*1.1,7*sc,0,Math.PI,0);
  ctx.fillStyle='#3E2810';ctx.fill();
  ctx.strokeStyle='#5A3C1C';ctx.lineWidth=0.8;
  ctx.beginPath();ctx.ellipse(cx,tankY,tankW/2*1.1,7*sc,0,Math.PI,0);ctx.stroke();
}

// 안테나
function drawAntenna(cx,by){
  ctx.strokeStyle='rgba(80,80,90,0.85)';ctx.lineWidth=1.8;
  ctx.beginPath();ctx.moveTo(cx,by);ctx.lineTo(cx,by-26);ctx.stroke();
  ctx.lineWidth=2.5;
  ctx.beginPath();ctx.moveTo(cx-8,by-18);ctx.lineTo(cx+8,by-18);ctx.stroke();
  ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(cx-5,by-10);ctx.lineTo(cx+5,by-10);ctx.stroke();
  const blink=Math.sin(gTime*0.06+cx*0.01)>0.2;
  if(blink){
    ctx.beginPath();ctx.arc(cx,by-26,2.5,0,Math.PI*2);
    ctx.fillStyle='rgba(255,80,80,0.85)';ctx.fill();
  }
}

function drawBuildings(){
  for(const b of buildings){
    const bx=sx(b.x),by=sy(b.topY);
    if(bx+b.w<0||bx>W)continue;
    // 타입별 렌더
    switch(b.type){
      case 0:drawGlassTower(b,bx,by);break;
      case 1:drawBrickBuilding(b,bx,by);break;
      case 2:drawArtDeco(b,bx,by);break;
      case 3:drawModernOffice(b,bx,by);break;
      default:drawResidential(b,bx,by);break;
    }
    // 물탱크
    if(b.hasWaterTower)drawWaterTower(bx+b.w*0.3,by);
    // 안테나
    if(b.hasAntenna)drawAntenna(bx+b.w*0.65,by);
  }
}

function drawGround(){
  const gy=sy(H);
  // 아스팔트
  const ag=ctx.createLinearGradient(0,gy,0,H);
  ag.addColorStop(0,NYC.street);ag.addColorStop(1,NYC.asphalt);
  ctx.fillStyle=ag;ctx.fillRect(0,gy,W,H-gy+10);
  // 선셋 반사 (젖은 아스팔트)
  const rg=ctx.createLinearGradient(0,gy,0,gy+40);
  rg.addColorStop(0,'rgba(200,100,40,0.12)');rg.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=rg;ctx.fillRect(0,gy,W,40);
  // 차선
  ctx.strokeStyle=NYC.laneLine;ctx.lineWidth=2.5;
  ctx.setLineDash([26,18]);ctx.lineDashOffset=-(sp.x%44);
  ctx.globalAlpha=0.18;
  ctx.beginPath();ctx.moveTo(0,gy+22);ctx.lineTo(W,gy+22);ctx.stroke();
  ctx.setLineDash([]);ctx.globalAlpha=1;
  // 연석
  ctx.fillStyle='rgba(160,160,170,0.25)';ctx.fillRect(0,gy,W,3);
}

// 거미줄 — 얇고 사실적인 실
function drawWeb(){
  if(!sp.webOn||!sp.anchor)return;
  const ax=sx(sp.anchor.wx),ay=sy(sp.anchor.wy);
  const spx=sx(sp.x),spy=sy(sp.y);
  ctx.save();
  // 외부 얇은 글로우
  ctx.strokeStyle='rgba(255,255,255,0.15)';ctx.lineWidth=2.5;
  ctx.beginPath();ctx.moveTo(spx,spy);
  for(let i=1;i<=12;i++){
    const t=i/12,sag=Math.sin(t*Math.PI)*4*Math.max(0,1-Math.abs(sp.swVel)*3);
    ctx.lineTo(spx+(ax-spx)*t,spy+(ay-spy)*t+sag);
  }
  ctx.stroke();
  // 메인 웹 (실제 거미줄 색: 흰색/은색)
  ctx.strokeStyle='rgba(240,245,255,0.88)';ctx.lineWidth=1.2;
  ctx.beginPath();ctx.moveTo(spx,spy);
  for(let i=1;i<=12;i++){
    const t=i/12,sag=Math.sin(t*Math.PI)*4*Math.max(0,1-Math.abs(sp.swVel)*3);
    ctx.lineTo(spx+(ax-spx)*t,spy+(ay-spy)*t+sag);
  }
  ctx.stroke();
  // 앵커 점
  ctx.beginPath();ctx.arc(ax,ay,3,0,Math.PI*2);
  ctx.fillStyle='rgba(240,248,255,0.85)';ctx.fill();
  ctx.restore();
}

// ══════════════════════════════════════════════════════
// SPIDER-MAN 캐릭터 — 베지어 + 외곽선 + 영웅 비례
// Flash game 전문가 수준 일러스트 스타일
// ══════════════════════════════════════════════════════
function drawSpider(wx2,wy2,angle,dead,dRot){
  const scx=sx(wx2),scy=sy(wy2);
  ctx.save();
  ctx.translate(scx,scy);
  ctx.rotate(dead?dRot:angle);

  // SVG 이미지 선택
  let img;
  if(sp.state==='swing'&&sp.anchor){ img=imgSwing; }
  else if(sp.state==='run'){
    img = (Math.floor(sp.legPhase/Math.PI)%2===0) ? imgRunA : imgRunB;
  } else { img=imgSwing; }

  const IW=78, IH=104; // 캔버스 렌더 크기
  if(img.complete && img.naturalWidth>0){
    if(dead) ctx.globalAlpha=0.7;
    ctx.drawImage(img, -IW/2, -IH/2, IW, IH);
    ctx.globalAlpha=1;
  }

  ctx.restore();
}

function _drawSpider_UNUSED(wx2,wy2,angle,dead,dRot){
  const scx=sx(wx2),scy=sy(wy2);
  ctx.save();
  ctx.translate(scx,scy);
  ctx.rotate(dead?dRot:angle);
  ctx.scale(2.1,2.1);

  const isSwing=sp.state==='swing'&&sp.anchor;
  const isRun=sp.state==='run';
  const ph=sp.legPhase;

  // 컬러 시스템
  const R1='#FF3030',R2='#D41018',R3='#8C080C';
  const B1='#3A6AE8',B2='#1C48CC',B3='#0C2480';
  const OL='#111116'; // 외곽선 색

  // ── 외곽선 있는 채움 헬퍼 ─────────────────
  function filled(pathFn,fillStyle,strokeW=0.6){
    ctx.beginPath(); pathFn();
    ctx.fillStyle=fillStyle; ctx.fill();
    ctx.strokeStyle=OL; ctx.lineWidth=strokeW; ctx.stroke();
  }

  // ── 유기적 사지 (베지어 곡선 + 외곽선) ─────
  function limb(x1,y1,x2,y2,r1,r2,col1,col2){
    const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1;
    const nx=-dy/len,ny=dx/len;
    const mx=(x1+x2)/2,my=(y1+y2)/2;
    const bow=0.2;
    const g=ctx.createLinearGradient(x1+nx*r1,y1,x1-nx*r1,y1);
    g.addColorStop(0,col1); g.addColorStop(0.45,col2); g.addColorStop(1,'rgba(0,0,0,0.35)');
    filled(()=>{
      ctx.moveTo(x1+nx*r1,y1+ny*r1);
      ctx.quadraticCurveTo(mx+nx*(r1+r2)*0.5+nx*bow*len,my+ny*(r1+r2)*0.5+ny*bow*len,x2+nx*r2,y2+ny*r2);
      ctx.lineTo(x2-nx*r2,y2-ny*r2);
      ctx.quadraticCurveTo(mx-nx*(r1+r2)*0.5-nx*bow*len,my-ny*(r1+r2)*0.5-ny*bow*len,x1-nx*r1,y1-ny*r1);
      ctx.closePath();
    },g,0.55);
    // 관절 원 (이음매 자연스럽게)
    filled(()=>ctx.arc(x2,y2,r2*0.9,0,Math.PI*2),col2,0.5);
  }

  // ── 웹 패턴 (클립 내부에 사용) ────────────
  function webLines(cx,cy,R,step=5.5,alpha=0.2){
    ctx.save();
    ctx.strokeStyle=`rgba(0,0,0,${alpha})`; ctx.lineWidth=0.45;
    for(let a=-Math.PI*0.78;a<=Math.PI*0.78;a+=Math.PI/5.8){
      ctx.beginPath();
      ctx.moveTo(cx,cy-R*1.15);
      ctx.lineTo(cx+Math.sin(a)*R*1.3,cy-R*1.15+Math.cos(a)*R*1.3);
      ctx.stroke();
    }
    for(let r=step;r<=R*1.1;r+=step){
      ctx.beginPath(); ctx.arc(cx,cy-R*1.15,r,0.12,Math.PI-0.12); ctx.stroke();
    }
    ctx.restore();
  }

  // 다리 애니메이션
  const lLA=isRun?Math.sin(ph)*0.54:(isSwing?0.40:0.24);
  const rLA=isRun?-Math.sin(ph)*0.54:(isSwing?-0.30:-0.24);
  const lKA=isRun?Math.max(0,Math.sin(ph+0.5))*0.58:0.30;
  const rKA=isRun?Math.max(0,-Math.sin(ph+0.5))*0.58:0.30;
  const lFx=-6+Math.sin(lLA)*20+Math.sin(lKA)*8, lFy=35+Math.cos(lLA)*7;
  const rFx= 6+Math.sin(rLA)*20+Math.sin(rKA)*8, rFy=35+Math.cos(rLA)*7;
  const m1x=-6+Math.sin(lLA)*11, m1y=21+Math.cos(lLA)*4;
  const m2x= 6+Math.sin(rLA)*11, m2y=21+Math.cos(rLA)*4;

  // ── 부츠 (빨강, 뾰족한 발끝) ─────────────
  function boot(bx,by){
    const bg=ctx.createLinearGradient(bx-7,by-2,bx+7,by+4);
    bg.addColorStop(0,R1); bg.addColorStop(0.5,R2); bg.addColorStop(1,R3);
    filled(()=>{
      ctx.moveTo(bx-7,by-2);
      ctx.bezierCurveTo(bx-7,by+4, bx+4,by+5, bx+9,by+2);
      ctx.bezierCurveTo(bx+10,by-1, bx+6,by-4, bx-2,by-4);
      ctx.bezierCurveTo(bx-5,by-4, bx-7,by-4, bx-7,by-2);
      ctx.closePath();
    },bg,0.55);
  }
  boot(lFx,lFy); boot(rFx,rFy);

  // ── 다리 (파랑) ─────────────────────────
  limb(-6,11,m1x,m1y,5,4.2,B1,B2);
  limb(m1x,m1y,lFx,lFy-1,4.2,3.4,B1,B2);
  limb(6,11,m2x,m2y,5,4.2,B1,B2);
  limb(m2x,m2y,rFx,rFy-1,4.2,3.4,B1,B2);

  // ── 허리 벨트 (파랑 → 빨강 경계) ─────────
  const hg=ctx.createLinearGradient(-11,11,11,11);
  hg.addColorStop(0,B2); hg.addColorStop(0.5,B3); hg.addColorStop(1,B2);
  filled(()=>{
    ctx.moveTo(-11,8);
    ctx.bezierCurveTo(-12,10,-12,14,-10,15);
    ctx.bezierCurveTo(-5,17,5,17,10,15);
    ctx.bezierCurveTo(12,14,12,10,11,8);
    ctx.bezierCurveTo(6,10,-6,10,-11,8);
    ctx.closePath();
  },hg,0.6);

  // ── 몸통 (영웅 V체형) ────────────────────
  const torsoG=ctx.createLinearGradient(-15,-20,15,12);
  torsoG.addColorStop(0,R1); torsoG.addColorStop(0.45,R2); torsoG.addColorStop(1,R3);

  const torsoPath=()=>{
    ctx.moveTo(-14,-17);               // 왼쪽 어깨
    ctx.bezierCurveTo(-17,-13,-14,-4,-11,4);
    ctx.bezierCurveTo(-9,9,-6,12,-4,13);
    ctx.bezierCurveTo(0,14,4,13,6,12);   // 허리 아래
    ctx.bezierCurveTo(8,11,11,8,11,4);
    ctx.bezierCurveTo(14,-4,17,-13,14,-17);
    ctx.bezierCurveTo(9,-22,-9,-22,-14,-17);
    ctx.closePath();
  };
  filled(torsoPath,torsoG,0.65);

  // 몸통 파란 옆면
  ctx.save();
  ctx.beginPath(); torsoPath(); ctx.clip();
  const sL=ctx.createLinearGradient(-17,0,-8,0);
  sL.addColorStop(0,B2+'CC'); sL.addColorStop(1,'rgba(28,72,204,0)');
  ctx.fillStyle=sL; ctx.fillRect(-18,-24,10,38);
  const sR=ctx.createLinearGradient(17,0,8,0);
  sR.addColorStop(0,B2+'CC'); sR.addColorStop(1,'rgba(28,72,204,0)');
  ctx.fillStyle=sR; ctx.fillRect(8,-24,10,38);
  // 웹 패턴
  webLines(0,17,17,5.5,0.2);
  // 거미 로고 (화이트+블랙 실루엣)
  ctx.save();
  ctx.shadowColor='rgba(0,0,0,0.4)'; ctx.shadowBlur=2;
  ctx.fillStyle='rgba(0,0,0,0.58)';
  // 거미 몸통
  ctx.beginPath(); ctx.ellipse(0,-1,3.4,5.2,0,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0,-8.5,2.8,3.4,0,0,Math.PI*2); ctx.fill();
  // 거미 다리 (4쌍)
  ctx.strokeStyle='rgba(0,0,0,0.52)'; ctx.lineWidth=1.1;
  const spLeg=[[[-14,0],[-10,4]],[[-12,4],[-8,9]],[[14,0],[10,4]],[[12,4],[8,9]]];
  spLeg.forEach(([a,b],i)=>{
    const side=i<2?-1:1;
    ctx.beginPath(); ctx.moveTo(0,-4+i%2*2);
    ctx.quadraticCurveTo(a[0]*0.6,a[1]*0.5,side*(Math.abs(a[0])+1),a[1]+1);
    ctx.quadraticCurveTo(a[0],a[1],b[0],b[1]);
    ctx.stroke();
  });
  ctx.restore();
  ctx.restore();

  // ── 팔 (빨강, 영웅 어깨) ─────────────────
  if(isSwing&&sp.anchor){
    const aax=sp.anchor.wx-wx2, aay=sp.anchor.wy-wy2;
    const aA=Math.atan2(aay,aax)-angle;
    const e1x=Math.cos(aA)*14-5, e1y=Math.sin(aA)*14-10;
    const e2x=Math.cos(aA)*28-5, e2y=Math.sin(aA)*28-10;
    limb(-5,-10,e1x,e1y,5.2,4.2,R1,R2);
    limb(e1x,e1y,e2x,e2y,4.2,3.2,R1,R2);
    // 웹슈터 장치
    const wsg=ctx.createRadialGradient(e2x,e2y,0,e2x,e2y,5);
    wsg.addColorStop(0,'#E8F0F8'); wsg.addColorStop(0.5,'#A8B8C4'); wsg.addColorStop(1,'#607080');
    filled(()=>ctx.arc(e2x,e2y,5,0,Math.PI*2),wsg,0.7);
    filled(()=>ctx.arc(e2x,e2y,2,0,Math.PI*2),'#D0E8F8',0.4);
    // 반대팔 (접힌 포즈)
    limb(5,-10,16,-4,5.2,4.2,R1,R2);
    limb(16,-4,18,8,4.2,3.2,R1,R2);
  } else if(isRun){
    const lAY=-7+Math.sin(ph+Math.PI)*11, rAY=-7+Math.sin(ph)*11;
    limb(-5,-10,-18,lAY,5.2,4,R1,R2);
    limb(-18,lAY,-22,lAY+10,4,3,R1,R2);
    limb(5,-10,18,rAY,5.2,4,R1,R2);
    limb(18,rAY,22,rAY+10,4,3,R1,R2);
  } else {
    limb(-5,-10,-21,0,5.2,4,R1,R2);
    limb(-21,0,-24,12,4,3,R1,R2);
    limb(5,-10,21,0,5.2,4,R1,R2);
    limb(21,0,24,12,4,3,R1,R2);
    // 공중 포즈: 손 펼침 (웹슈터 표시)
    const hg2=ctx.createRadialGradient(-24,12,0,-24,12,5);
    hg2.addColorStop(0,'#E0EEFF'); hg2.addColorStop(1,'#9AAABB');
    filled(()=>ctx.arc(-24,12,4.5,0,Math.PI*2),hg2,0.6);
    const hg3=ctx.createRadialGradient(24,12,0,24,12,5);
    hg3.addColorStop(0,'#E0EEFF'); hg3.addColorStop(1,'#9AAABB');
    filled(()=>ctx.arc(24,12,4.5,0,Math.PI*2),hg3,0.6);
  }

  // ── 목 ────────────────────────────────
  const ng=ctx.createLinearGradient(-4,-18,4,-18);
  ng.addColorStop(0,R1); ng.addColorStop(1,R2);
  filled(()=>{
    ctx.moveTo(-4,-16); ctx.bezierCurveTo(-5,-20,-5,-22,-4,-24);
    ctx.lineTo(4,-24); ctx.bezierCurveTo(5,-22,5,-20,4,-16);
    ctx.closePath();
  },ng,0.5);

  // ── 머리 (마스크 — 특유의 뾰족한 정수리) ──
  const hG=ctx.createRadialGradient(-5,-30,2,0,-24,16);
  hG.addColorStop(0,R1); hG.addColorStop(0.5,R2); hG.addColorStop(1,R3);

  const headPath=()=>{
    ctx.moveTo(0,-40);                          // 정수리 (뾰족하게)
    ctx.bezierCurveTo(-5,-40,-13,-36,-14,-29);  // 왼쪽 측면
    ctx.bezierCurveTo(-14,-22,-12,-16,-10,-13); // 왼쪽 아래
    ctx.bezierCurveTo(-6,-10,6,-10,10,-13);     // 턱
    ctx.bezierCurveTo(12,-16,14,-22,14,-29);    // 오른쪽 아래
    ctx.bezierCurveTo(13,-36,5,-40,0,-40);      // 오른쪽 정수리
    ctx.closePath();
  };
  filled(headPath,hG,0.7);

  // 머리 웹 패턴
  ctx.save();
  ctx.beginPath(); headPath(); ctx.clip();
  webLines(0,-6,15,5,0.19);
  ctx.restore();

  // ── 눈 (Flash game 스타일 아몬드형) ──────
  // 핵심: bezier로 정확한 Spider-Man 눈 모양
  function spiderEye(flip){
    const ex=flip?5.5:-5.5, ey=-27.5, tilt=flip?0.28:-0.28;
    ctx.save();
    ctx.translate(ex,ey); ctx.rotate(tilt);
    if(flip) ctx.scale(-1,1);

    // 검은 소켓 (눈보다 살짝 크게)
    filled(()=>{
      ctx.moveTo(-9.5,0);
      ctx.bezierCurveTo(-9.5,-6.5,-5,-9,0,-8.5);
      ctx.bezierCurveTo(5,-8,9,-4,9,0.5);
      ctx.bezierCurveTo(9,4,5.5,6,0,5.5);
      ctx.bezierCurveTo(-5,5,-9.5,4,-9.5,0);
      ctx.closePath();
    },'#0A0A14',0);

    // 흰 렌즈
    const lg=ctx.createRadialGradient(-3,-2.5,0.5,0,0,10);
    lg.addColorStop(0,'rgba(245,255,255,1)');
    lg.addColorStop(0.35,'rgba(210,242,255,0.97)');
    lg.addColorStop(0.7,'rgba(165,215,245,0.9)');
    lg.addColorStop(1,'rgba(110,175,225,0.75)');
    filled(()=>{
      ctx.moveTo(-8.2,0);
      ctx.bezierCurveTo(-8.2,-5.5,-4.5,-7.8,0,-7.3);
      ctx.bezierCurveTo(4.5,-6.8,7.8,-3.5,7.8,0.5);
      ctx.bezierCurveTo(7.8,3.5,4.5,5.2,0,4.8);
      ctx.bezierCurveTo(-4.5,4.4,-8.2,3.2,-8.2,0);
      ctx.closePath();
    },lg,0);

    // 주 반사광 (왼쪽 위)
    ctx.beginPath();
    ctx.ellipse(-3,-2.2,3.5,2,-0.4,0,Math.PI*2);
    ctx.fillStyle='rgba(255,255,255,0.85)'; ctx.fill();
    // 보조 반사광 (오른쪽 아래)
    ctx.beginPath(); ctx.arc(3,1.5,1.2,0,Math.PI*2);
    ctx.fillStyle='rgba(255,255,255,0.45)'; ctx.fill();

    ctx.restore();
  }
  spiderEye(false);  // 왼쪽 눈
  spiderEye(true);   // 오른쪽 눈 (대칭)

  ctx.restore();
} // end _drawSpider_UNUSED

// ── 파티클 ────────────────────────────────
function updateParticles(dt){
  for(const p of particles){
    p.wx+=p.vx*dt;p.wy+=p.vy*dt;
    if(!p.isWeb&&!p.isText)p.vy+=0.1*dt;
    p.life-=dt;
  }
  particles=particles.filter(p=>p.life>0);
}

function drawParticles(){
  for(const p of particles){
    const t=p.life/p.maxLife,px=sx(p.wx),py=sy(p.wy);
    ctx.globalAlpha=t;
    if(p.isText){
      ctx.font=`bold ${p.sz}px Arial Black`;ctx.textAlign='center';
      ctx.fillStyle=p.col;ctx.shadowColor=p.col;ctx.shadowBlur=8;
      ctx.fillText(p.txt,px,py);ctx.shadowBlur=0;
    } else {
      ctx.beginPath();ctx.arc(px,py,p.sz*t,0,Math.PI*2);
      ctx.fillStyle=p.col;ctx.fill();
    }
  }
  ctx.globalAlpha=1;ctx.textAlign='left';
}

// ── 메뉴 ──────────────────────────────────
function drawMenu(){
  ctx.fillStyle='rgba(10,20,40,0.72)';ctx.fillRect(0,0,W,H);
  const sw=Math.sin(menuTime*0.04)*52,hx=W/2+sw,hy=H*0.35;
  // 웹줄
  ctx.strokeStyle='rgba(240,248,255,0.55)';ctx.lineWidth=1.5;
  ctx.beginPath();ctx.moveTo(W/2,8);ctx.quadraticCurveTo(W/2+sw*0.5,hy-58,hx,hy);ctx.stroke();
  // 캐릭터
  const sv={...sp},sState=sp.state,sWebOn=sp.webOn;
  sp.x=hx+cam.x;sp.y=hy;sp.state='air';sp.webOn=false;
  drawSpider(sp.x,sp.y,Math.sin(menuTime*0.04)*0.25,false,0);
  Object.assign(sp,sv);sp.state=sState;sp.webOn=sWebOn;

  ctx.save();ctx.textAlign='center';
  // 타이틀
  ctx.font='bold 68px Arial Black';
  ctx.shadowColor='rgba(200,20,30,0.9)';ctx.shadowBlur=40;
  ctx.fillStyle='#DF1F2D';ctx.fillText('SPIDER-MAN',W/2,H*0.585);
  ctx.font='bold 26px Arial Black';
  ctx.shadowColor='rgba(40,80,200,0.7)';ctx.shadowBlur=20;
  ctx.fillStyle='#4A7ADE';ctx.fillText('CITY SWING',W/2,H*0.668);
  ctx.shadowBlur=0;
  ctx.font='13px Arial';ctx.fillStyle='rgba(220,230,255,0.45)';
  ctx.fillText('SPACE = 점프  ·  공중 SPACE = 웹  ·  매달려서 SPACE = 해제',W/2,H*0.745);
  const pulse=0.55+0.45*Math.abs(Math.sin(menuTime*0.05));
  ctx.globalAlpha=pulse;
  ctx.font='bold 17px Arial Black';ctx.fillStyle='#fff';
  ctx.shadowColor='rgba(200,200,255,0.5)';ctx.shadowBlur=10;
  ctx.fillText('── SPACE 키를 눌러 시작 ──',W/2,H*0.84);
  ctx.shadowBlur=0;ctx.globalAlpha=1;
  if(best>0){ctx.font='13px Arial';ctx.fillStyle='#FFD060';
    ctx.shadowColor='rgba(255,200,60,0.5)';ctx.shadowBlur=6;
    ctx.fillText(`최고 기록: ${best}m`,W/2,H*0.905);ctx.shadowBlur=0;}
  ctx.restore();
}

function drawGameOver(){
  ctx.fillStyle='rgba(8,14,28,0.82)';ctx.fillRect(0,0,W,H);
  ctx.save();ctx.textAlign='center';
  const ft=Math.min(deathTimer/60,1);ctx.globalAlpha=ft;
  ctx.font='bold 58px Arial Black';
  ctx.shadowColor='rgba(200,20,30,0.9)';ctx.shadowBlur=30;
  ctx.fillStyle='#CC1020';ctx.fillText('GAME OVER',W/2,H*0.33);ctx.shadowBlur=0;
  ctx.font='bold 46px Arial Black';ctx.fillStyle='#fff';ctx.fillText(`${score}m`,W/2,H*0.46);
  ctx.font='13px Arial';ctx.fillStyle='rgba(200,210,240,0.5)';ctx.fillText('이동 거리',W/2,H*0.525);
  if(score>=best){
    const gp=0.68+0.32*Math.abs(Math.sin(deathTimer*0.08));ctx.globalAlpha=ft*gp;
    ctx.font='bold 22px Arial Black';
    ctx.shadowColor='rgba(255,200,60,0.8)';ctx.shadowBlur=16;
    ctx.fillStyle='#FFD060';ctx.fillText('★ NEW BEST! ★',W/2,H*0.6);ctx.globalAlpha=ft;ctx.shadowBlur=0;
  } else {
    ctx.font='13px Arial';ctx.fillStyle='#FFD060';ctx.fillText(`최고 기록: ${best}m`,W/2,H*0.6);
  }
  if(deathTimer>90){
    const pulse=0.58+0.42*Math.abs(Math.sin(deathTimer*0.06));ctx.globalAlpha=ft*pulse;
    ctx.font='bold 17px Arial Black';ctx.fillStyle='#fff';
    ctx.fillText('── SPACE 키로 재시작 ──',W/2,H*0.73);
  }
  ctx.globalAlpha=1;ctx.restore();
}

// ── HUD ──────────────────────────────────
let _lastScore=-1,_lastBest=-1,_lastCombo=-1;
function updateUI(){
  if(score!==_lastScore){document.getElementById('scoreValue').textContent=`${score}m`;_lastScore=score;}
  if(best!==_lastBest){document.getElementById('highScoreValue').textContent=`${best}m`;_lastBest=best;}
  const ce=document.getElementById('comboDisplay');
  const active=combo>=2&&comboTimer>0;
  if(active!==(_lastCombo>=2)){ce.classList.toggle('active',active);}
  if(active&&combo!==_lastCombo){document.getElementById('comboValue').textContent=`x${combo}`;}
  _lastCombo=combo;
}

function startGame(){
  gState='PLAYING';resetSpider();initWorld();
  score=0;combo=0;comboTimer=0;gTime=0;
  cam.x=0;particles=[];
  sp.y=buildings[0].topY;sp.onRoof=buildings[0];sp.state='run';
}

function update(dt){
  if(gState==='MENU'){
    menuTime+=dt;if(spJD)startGame();
  } else if(gState==='PLAYING'){
    gTime+=dt;
    updateSpider(dt);updateCamera();extendWorld();updateParticles(dt);
    if(shake.p>0){shake.x=(Math.random()-.5)*shake.p;shake.y=(Math.random()-.5)*shake.p;shake.p*=Math.pow(0.8,dt);if(shake.p<0.5)shake.p=0;}
    else{shake.x=0;shake.y=0;}
    if(sp.dead){gState='DEAD';deathTimer=0;}
  } else if(gState==='DEAD'){
    deathTimer+=dt;updateParticles(dt);
    if(sp.dead){sp.x+=sp.dVx*dt;sp.y+=sp.dVy*dt;sp.dVy+=GRAVITY*dt;sp.dRot+=sp.dRotV*dt;}
    if(spJD&&deathTimer>90)startGame();
  }
  spJD=false;spJU=false;
}

function render(){
  ctx.save();
  ctx.translate(shake.x,shake.y);
  drawSky();
  if(gState!=='MENU'){
    drawBgLayer(bgFar,0.2,0.35);
    drawBgLayer(bgMid,0.5,0.6);
    drawGround();
    drawBuildings();
    drawWeb();
    drawParticles();
    drawSpider(sp.x,sp.y,sp.angle,sp.dead,sp.dRot);
  }
  if(gState==='MENU'){drawSky();drawMenu();}
  if(gState==='DEAD')drawGameOver();
  ctx.restore();
}

function loop(ts){
  currentDt=lastTime?Math.min((ts-lastTime)/16.667,3):1;
  lastTime=ts;
  update(currentDt);render();updateUI();
  requestAnimationFrame(loop);
}

resetSpider();initWorld();loop(0);
