import {ocean} from './ocean';
export const modes=['Ocean','Аэросферы','Водная рябь','Отблески','Spectrum','Waveform','Torus','Terrain','Fluid','Sphere','Particles','Galaxy','Matrix','Album ASCII','Выкл'] as const;
export type Mode=typeof modes[number];
export type Frame={spectrum:number[];wave:[number,number][]};
export type Bitmap={width:number;height:number;data:Uint8ClampedArray};
const tau=2*Math.PI;

export function scene(ctx:CanvasRenderingContext2D,mode:Mode,columns:number,rows:number,frame:Frame,phase:number,glyphs:string,cover:Bitmap|null,cell:number,colors:readonly string[]=[String(ctx.fillStyle)]){
  const bands=frame.spectrum;
  const bass=Math.max(...bands.slice(0,20));
  const middle=Math.max(...bands.slice(20,44));
  const high=Math.max(...bands.slice(44));
  const grid=new Float32Array(columns*rows);
  function point(x:number,y:number,light:number){
    const col=Math.floor(x),row=Math.floor(y);
    if(col<0||row<0||col>=columns||row>=rows)return;
    const i=row*columns+col;
    grid[i]=Math.max(grid[i],Math.min(1,light));
  }
  if(mode==='Ocean'){ocean(columns,rows,phase,bass,high,point)}
  else if(mode==='Torus'||mode==='Sphere'){
    const depth=new Float32Array(grid.length).fill(-Infinity);
    const size=Math.min(columns*0.42,rows*0.68);
    const angle=phase*0.35;
    for(let a=0;a<tau;a+=0.055){
      for(let b=0;b<tau;b+=0.085){
        const minor=0.30+bass*0.12;
        const radius=mode==='Torus'?0.65+minor*Math.cos(b):Math.cos(b)*(0.82+0.12*bass);
        const x=radius*Math.cos(a),y=radius*Math.sin(a),z=Math.sin(b)*(mode==='Torus'?minor:0.85);
        const tilt=0.85+Math.sin(angle)*0.48;
        const py=y*Math.cos(tilt)-z*Math.sin(tilt),pz=y*Math.sin(tilt)+z*Math.cos(tilt);
        const col=Math.floor(columns/2+size*(x*Math.cos(angle)-py*Math.sin(angle)));
        const row=Math.floor(rows/2+size*0.64*(x*Math.sin(angle)+py*Math.cos(angle)));
        if(col<0||col>=columns||row<0||row>=rows)continue;
        const i=row*columns+col;
        if(pz>depth[i]){
          depth[i]=pz;
          grid[i]=Math.max(0.05,Math.min(1,0.42+0.4*Math.cos(a)*Math.cos(b)+0.34*Math.sin(b)+0.1*middle));
        }
      }
    }
  }else if(mode==='Terrain'){
    for(let z=15;z>=0;z--){
      const perspective=1/(1+z*0.11);
      for(let x=0;x<columns;x++){
        const band=bands[Math.min(63,Math.floor(x*64/columns))];
        const hill=(0.3+band)*Math.sin(x/columns*11+z*0.56+phase)*0.22;
        point(x,rows*(0.24+perspective*(0.64-hill)),0.22+0.76*perspective);
      }
    }
  }else if(mode==='Particles'||mode==='Galaxy'){
    for(let i=0;i<150;i++){
      const radius=Math.sqrt((i+1)/150);
      const angle=i*2.39996+phase*(mode==='Galaxy'?0.22:0.48)+radius*(mode==='Galaxy'?5:0);
      const band=bands[i%64];
      point(columns*(0.5+0.44*radius*Math.cos(angle)*(0.7+0.3*band)),rows*(0.5+0.42*radius*Math.sin(angle)*(0.6+0.4*middle)),0.14+0.85*band);
    }
  }else{
    for(let x=0;x<columns;x++)for(let y=0;y<rows;y++){
      const u=(x+0.5)/columns,v=(y+0.5)/rows;
      const band=bands[Math.floor(u*bands.length)];
      if(mode==='Аэросферы'){
        for(let n=0;n<5;n++){const cx=.15+((n*.231+.03*Math.sin(phase*.3+n))%.72),cy=1.15-((n*.29+phase*.035)%1.3);
          const dx=(u-cx)*columns/(rows*1.6),dy=v-cy,r=.07+.02*(n%3)+.015*bass,d=Math.hypot(dx,dy)/r;
          if(d<=1)point(x,y,.08+Math.pow(d,5)*.65+.6*Math.exp(-65*((dx/r+.38)**2+(dy/r+.45)**2)));}
      }else if(mode==='Водная рябь'||mode==='Отблески'){
        const a=Math.hypot((u-.4)*columns/(rows*1.6),v-.5);
        const crest=mode==='Водная рябь'?Math.cos(55*a-phase*2+band):Math.cos(u*16+Math.sin(v*10+phase)+phase)*Math.sin(v*18+Math.cos(u*13-phase));
        point(x,y,Math.max(0,crest)**4*(.4+.6*band));
      }else if(mode==='Fluid'){
        const r=Math.hypot((u-0.5)*1.5,v-0.5);
        point(x,y,Math.max(0,Math.cos(r*33-phase*3+middle*Math.sin(u*8)))*(bass*0.65+band*0.35));
      }else if(mode==='Matrix'){
        const trail=Math.max(2,rows*.22);
        const progress=(phase*(3+(x*13%9))/48+x*.360625)%1;
        const distance=progress*(rows+trail)-y;
        if(distance>=0&&distance<trail)point(x,y,(1-distance/trail)*(0.45+0.45*band+0.1*high));
      }else if(mode==='Album ASCII' && cover){
        const fit=Math.min(columns/cover.width,rows*1.6/cover.height);
        const px=Math.floor((x-columns/2)/fit+cover.width/2),py=Math.floor((y-rows/2)*1.6/fit+cover.height/2);
        if(px>=0&&py>=0&&px<cover.width&&py<cover.height){
          const i=(py*cover.width+px)*4;
          point(x,y,(cover.data[i]*0.2126+cover.data[i+1]*0.7152+cover.data[i+2]*0.0722)/255*(0.86+0.14*middle));
        }
      }
    }
  }
  const chars=symbols(glyphs);
  for(let y=0;y<rows;y++) for(let x=0;x<columns;x++){
    const light=grid[y*columns+x];
    if(light<=0.025)continue;
    ctx.fillStyle=colors[Math.min(colors.length-1,Math.floor(light*colors.length))];
    ctx.fillText(chars[Math.min(chars.length-1,Math.floor(light*chars.length))],x*cell,(y+1)*cell*1.6,cell);
  }
}
const segmenter=new Intl.Segmenter(undefined,{granularity:"grapheme"});
export function symbols(value:string){return Array.from(segmenter.segment(value||"·:+*#"),s=>s.segment)}
