// Sky rewind engine, shared by the landing page and the studio.
const Sky=(()=>{
const STARS=/*STARS*/,CONS=/*CONS*/;
const CITIES=[["Jakarta",-6.2,106.82,7],["Bandung",-6.92,107.61,7],["Bogor",-6.6,106.8,7],["Semarang",-6.97,110.42,7],["Yogyakarta",-7.8,110.37,7],["Solo",-7.57,110.82,7],["Malang",-7.98,112.63,7],["Surabaya",-7.26,112.75,7],["Medan",3.6,98.67,7],["Padang",-.95,100.35,7],["Palembang",-2.98,104.76,7],["Bandar Lampung",-5.45,105.27,7],["Pontianak",-.03,109.33,7],["Denpasar",-8.65,115.22,8],["Mataram",-8.58,116.12,8],["Banjarmasin",-3.32,114.59,8],["Balikpapan",-1.27,116.83,8],["Makassar",-5.15,119.43,8],["Manado",1.49,124.84,8],["Kupang",-10.18,123.6,8],["Ambon",-3.7,128.18,9],["Jayapura",-2.53,140.72,9]];
const RASI={Ari:"Aries",Tau:"Taurus",Gem:"Gemini",Cnc:"Cancer",Leo:"Leo",Vir:"Virgo",Lib:"Libra",Sco:"Scorpio (Klopo Doyong)",Sgr:"Sagitarius",Cap:"Capricorn",Aqr:"Aquarius",Psc:"Pisces",Ori:"Orion (Waluku)",Cru:"Salib Selatan (Gubug Penceng)",Cen:"Centaurus",CMa:"Canis Major",Peg:"Pegasus",And:"Andromeda",Cas:"Cassiopeia",Per:"Perseus",Aur:"Auriga",Cyg:"Cygnus",Lyr:"Lyra",Aql:"Aquila",UMa:"Ursa Major",Car:"Carina",Cet:"Cetus",Eri:"Eridanus"};
const FAV=["Ori","Sco","Cru","Leo","Tau","Gem","Peg","Sgr","Cen"];
const MOMEN={Jadian:"malam kita jadian","Ulang tahun":"malam kamu lahir","Pertama ketemu":"malam pertama kita ketemu",Nikah:"malam kita nikah","Malam favorit 2026":"malam favorit kita di 2026"};
const PLANETS={Mercury:"Merkurius",Venus:"Venus",Mars:"Mars",Jupiter:"Jupiter",Saturn:"Saturnus"};
const A=Astronomy,D=Math.PI/180,W=1080,H=1920,CX=540,CY=715,R=480,END=14,T0=1.3,T1=9.3;
const INK="#eef0ff",SOFT="#aab0dc",WARM="#ffc48c",NIGHT="#080e26",F='"Young Serif",Georgia,serif',B='"Instrument Sans",system-ui,sans-serif';
const unit=(ra,de)=>[Math.cos(de*D)*Math.cos(ra*D),Math.cos(de*D)*Math.sin(ra*D),Math.sin(de*D)];
const SV=STARS.map(s=>unit(s[0],s[1])),SR=STARS.map(s=>Math.max(.9,7.4*Math.pow(10,-.115*(s[2]+1.4)))),SA=STARS.map(s=>Math.min(1,Math.max(.35,1.15-s[2]*.13))),SC=STARS.map(s=>s[3]<0?"#cfdcff":s[3]<.5?"#f5f7ff":s[3]<1?"#fff1dc":"#ffd2a8");
const CV=CONS.map(([id,ls])=>{const l=ls.map(s=>s.map(p=>unit(...p))),f=l.flat();return{id,l,mid:[0,1,2].map(i=>f.reduce((a,v)=>a+v[i],0)/f.length)}});
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),ease=p=>p*p*p*(p*(p*6-15)+10),fade=(t,a,b)=>ease(clamp((t-a)/(b-a)));
const proj=h=>[CX+R*h[1]/(1+h[2]),CY-R*h[0]/(1+h[2])]; // looking up: north at the top, east on the LEFT
function model(o){
  const[y,m,d]=(o.date||"").split("-").map(Number),[hh,mm]=(o.time||"20:00").split(":").map(Number),c=CITIES.find(c=>c[0]===o.city)||CITIES[0];
  if(!(y>=1920&&y<=2100&&m&&d))return null;
  const[name,lat,lon,tz]=c,utc=new Date(Date.UTC(y,m-1,d,hh-tz,mm)),t=A.MakeTime(utc),now=new Date(),obs=new A.Observer(lat,lon,10),rot=A.Rotation_EQJ_HOR(t,obs);
  const col=[[1,0,0],[0,1,0],[0,0,1]].map(v=>{const r=A.RotateVector(rot,new A.Vector(...v,t));return[r.x,r.y,r.z]});
  const hor=(v,a=0)=>{const c=Math.cos(a),s=Math.sin(a),x=v[0]*c+v[1]*s,q=v[1]*c-v[0]*s,z=v[2];return[col[0][0]*x+col[1][0]*q+col[2][0]*z,col[0][1]*x+col[1][1]*q+col[2][1]*z,col[0][2]*x+col[1][2]*q+col[2][2]*z]};
  const body=b=>{const e=A.Equator(b,t,obs,false,true);return hor(unit(e.ra*15,e.dec))};
  const gap=((A.SiderealTime(A.MakeTime(now))-A.SiderealTime(t))%24+24)%24,up=Object.keys(RASI).filter(i=>CV.find(c=>c.id===i).l.flat().every(v=>hor(v)[2]>.03));
  return{hor,name,utc,now,up,pick:o.rasi==="-"||up.includes(o.rasi)?o.rasi:FAV.find(i=>up.includes(i))||up[0]||"-",zone:{7:"WIB",8:"WITA",9:"WIT"}[tz],spin:(1+gap/24)*2*Math.PI,moon:body("Moon"),sun:body("Sun"),ill:A.Illumination("Moon",t).phase_fraction,planets:Object.keys(PLANETS).map(b=>[PLANETS[b],body(b)]),
    date:new Intl.DateTimeFormat("id-ID",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(Date.UTC(y,m-1,d)),names:o.names,msg:o.msg,momen:MOMEN[o.momen]||MOMEN.Jadian,time:(o.time||"20:00").replace(":",".")};
}
function create(canvas,{mark=false}={}){
  canvas.width=W;canvas.height=H;const g=canvas.getContext("2d"),bg=g.createLinearGradient(0,0,0,H);
  [[0,"#0a1130"],[.62,"#161d4a"],[.86,"#3a2f62"],[1,"#7a4c6c"]].forEach(s=>bg.addColorStop(...s));
  let M=null,prev=[],last=-1,raf=0;
  const text=(s,y,size,fam,color,a=1,max=930)=>{if(a<=0||!s)return;g.globalAlpha=a;g.fillStyle=color;g.textAlign="center";do g.font=`${size}px ${fam}`;while(g.measureText(s).width>max&&(size-=2)>20);g.fillText(s,CX,y);g.globalAlpha=1};
  const circle=(x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,7);g.fill()};
  const halo=(s,x,y,c,w=9)=>{g.strokeStyle=NIGHT;g.lineWidth=w;g.strokeText(s,x,y);g.fillStyle=c;g.fillText(s,x,y)};
  const trace=(l,a)=>{let o=false;g.beginPath();for(const v of l){const h=M.hor(v,a);if(h[2]<-.5){o=false;continue}const p=proj(h);o?g.lineTo(...p):g.moveTo(...p);o=true}};
  function names(on){
    g.globalAlpha=on;g.textAlign="center";
    const used=[M.moon,...M.planets.map(q=>q[1])].filter(q=>q[2]>.02).map(q=>{const[x,y]=proj(q);return[x+(x>CX+R*.5?-55:55),y,85,26]}),c0=CV.find(c=>c.id===M.pick);
    if(c0)for(const v of c0.l.flat())circle(...proj(M.hor(v)),6,"#fff3e2");
    for(const id of[M.pick,...Object.keys(RASI).filter(i=>i!==M.pick)]){const c=CV.find(c=>c.id===id);if(!c)continue;
      const n=M.hor(c.mid),len=Math.hypot(...n),h=n.map(v=>v/len),hot=id===M.pick;if(h[2]<.12)continue;
      g.font=hot?`35px ${F}`:`22px ${B}`;const s=hot?RASI[id]:RASI[id].split(" (")[0],w=g.measureText(s).width/2+8,k=hot?25:15,[x0,y0]=proj(h);let spot;
      for(const dy of hot?[95,-95,125,-125,0]:[0,30,-30,58,-58]){const y=y0+dy,lim=Math.sqrt(Math.max(0,(R-14)**2-(y-CY)**2))-w;if(lim<0)continue;const x=CX+clamp(x0-CX,-lim,lim);
        if(Math.abs(x-x0)>(hot?200:40)||used.some(u=>Math.abs(u[0]-x)<u[2]+w&&Math.abs(u[1]-y)<u[3]+k))continue;spot=[x,y];break}
      if(!spot)continue;used.push([...spot,w,k]);halo(s,...spot,hot?WARM:SOFT)}
  }
  function bodies(on){
    g.globalAlpha=on;g.font=`29px ${F}`;const side=x=>x>CX+R*.5?-1:1,lab=(s,x,y,off,c)=>{g.textAlign=side(x)<0?"right":"left";halo(s,x+side(x)*off,y,c)};
    for(const[n,h]of M.planets)if(h[2]>.02){const[x,y]=proj(h);circle(x,y,7,WARM);lab(n,x,y,18,WARM)}
    const m=M.moon,s=M.sun;if(m[2]<=.02)return;
    const[x,y]=proj(m),k=m[0]*s[0]+m[1]*s[1]+m[2]*s[2],q=proj(m.map((v,i)=>v+.01*(s[i]-k*v))),r=22;
    g.save();g.translate(x,y);g.rotate(Math.atan2(q[1]-y,q[0]-x));circle(0,0,r,"#2b3466");g.fillStyle="#fff6e6";g.beginPath();g.arc(0,0,r,-Math.PI/2,Math.PI/2);g.ellipse(0,0,Math.abs(2*M.ill-1)*r,r,0,Math.PI/2,-Math.PI/2,M.ill<.5);g.fill();g.restore();lab("Bulan",x,y,35,"#fff6e6");
  }
  function frame(t){
    const e=ease(clamp((t-T0)/(T1-T0))),a=M.spin*(1-e),moving=t>T0&&t<T1,step=moving&&last>=0?Math.abs(a-last):0,on=fade(t,T1-.5,T1+1.1);last=a;
    g.fillStyle=bg;g.beginPath();g.rect(0,0,W,H);g.arc(CX,CY,R,0,7,true);g.fill();
    g.save();g.beginPath();g.arc(CX,CY,R,0,7);g.clip();g.textBaseline="middle";g.lineCap=g.lineJoin="round";
    g.fillStyle=NIGHT;g.globalAlpha=moving?clamp(1-step*24,.1,1):1;g.fillRect(CX-R,CY-R,2*R,2*R);g.globalAlpha=1;
    const la=Math.max(1-fade(t,T0-.6,T0+.5),on);
    if(la>0)for(const c of CV)for(const l of c.l){trace(l,a);g.strokeStyle=`rgba(170,176,220,${(RASI[c.id]?.5:.24)*la})`;g.lineWidth=1.6;g.stroke();
      if(c.id===M.pick&&on>0){g.save();g.globalAlpha=on;g.shadowColor=WARM;g.shadowBlur=24;g.strokeStyle=WARM;g.lineWidth=4;g.stroke();g.restore()}}
    for(let i=0;i<SV.length;i++){const h=M.hor(SV[i],a);if(h[2]<=-.02){prev[i]=null;continue}const p=proj(h),q=prev[i];g.globalAlpha=SA[i];
      if(step>.002&&q&&STARS[i][2]<5.2){g.strokeStyle=SC[i];g.lineWidth=SR[i]*1.3;g.beginPath();g.moveTo(...q);g.lineTo(...p);g.stroke()}else circle(...p,SR[i],SC[i]);prev[i]=p}
    if(on>0){bodies(on);names(on)}
    g.restore();g.globalAlpha=1;g.strokeStyle=INK;g.lineWidth=2.5;g.beginPath();g.arc(CX,CY,R,0,7);g.stroke();
    text("malam ini",1420,84,F,INK,1-fade(t,T0-.6,T0));
    const at=new Date(M.now-(M.now-M.utc)*e),near=M.now-M.utc<9e10;
    text(near?at.toLocaleDateString("id-ID",{month:"long",year:"numeric"}):String(at.getFullYear()),1420,near?112:168,F,INK,fade(t,T0-.3,T0+.3)*(1-fade(t,T1-.6,T1)));
    text(M.momen,1300,38,B,SOFT,fade(t,T1,T1+.9));text(M.names,1415,96,F,INK,fade(t,T1,T1+.9));
    text(M.date,1525,44,B,INK,fade(t,T1+.5,T1+1.4));text(`${M.name}, jam ${M.time} ${M.zone}`,1585,32,B,SOFT,fade(t,T1+.5,T1+1.4));text(M.msg,1735,44,F,WARM,fade(t,T1+1.4,T1+2.4));
    if(mark){g.save();g.translate(CX,CY);g.rotate(-.42);g.globalAlpha=.15;g.fillStyle="#fff";g.textAlign="center";g.font=`600 110px ${B}`;[-250,0,250].forEach(y=>g.fillText("contoh",0,y));g.restore();g.globalAlpha=1}
  }
  const reset=()=>{cancelAnimationFrame(raf);prev=[];last=-1};
  return{canvas,END,
    set(o){const m=model(o);if(m)M=m;return m},still(){reset();frame(END)},first(){reset();frame(0)},spot(){const c=CV.find(c=>c.id===M.pick);if(!c)return[CX,CY];const n=M.hor(c.mid),l=Math.hypot(...n);return proj(n.map(v=>v/l))},
    play(done){reset();let s=0;const tick=n=>{s||=n;const t=(n-s)/1000;frame(Math.min(t,END));t<END?raf=requestAnimationFrame(tick):done&&done()};raf=requestAnimationFrame(tick)}};
}
return{create,CITIES,RASI,MOMEN,ready:()=>Promise.all([document.fonts.load('40px "Young Serif"'),document.fonts.load('40px "Instrument Sans"')]).catch(()=>{})};
})();
