import type {PaintCell} from './glyphRenderer';
import type {Frame} from './scenes';

export const cyberModes = ['COBALT SPECTRUM','DIGITAL PULSE','ORBITAL SIGNAL'] as const;
export type CyberMode = typeof cyberModes[number];
export const isCyberMode = (mode:string):mode is CyberMode => cyberModes.some(item=>item===mode);

export const cyberInks = {
  'COBALT SPECTRUM': ['#3266d2','#569aff','#91e4ff','#dcf6ff'],
  'DIGITAL PULSE': ['#3873be','#54aff0','#91e4ff','#d7f8ff'],
  'ORBITAL SIGNAL': ['#5276c4','#739de6','#b0c9ed','#eff8ff'],
};
export const cyberGlyphs = {'COBALT SPECTRUM':'─=■━','DIGITAL PULSE':'·:+*=','ORBITAL SIGNAL':'·:o+*'};

const clamp=(value:number)=>Math.max(0,Math.min(1,value));
const spectrumLevel=(value:number)=>Math.sqrt(clamp(value));
const cobaltBassEdges=[0,6,10,14,16,18,20,22] as const;

function canonicalCount(totalBands:number) {
  return totalBands<24 ? totalBands : cobaltBassEdges.length-1+Math.ceil((totalBands-22)/2);
}

function canonicalStart(index:number,totalBands:number) {
  const bassCount=cobaltBassEdges.length-1;
  if(totalBands<24)return index;
  return index<bassCount ? cobaltBassEdges[index] : 22+(index-bassCount)*2;
}

function canonicalEnd(index:number,totalBands:number) {
  const bassCount=cobaltBassEdges.length-1;
  if(totalBands<24)return index+1;
  return index<bassCount ? cobaltBassEdges[index+1] : Math.min(totalBands,22+(index-bassCount+1)*2);
}

/** Merge unresolvable narrow low-frequency bands into FFT-resolvable COBALT bars. */
export function cobaltBarCount(columns:number,totalBands:number) {
  return Math.min(canonicalCount(totalBands),Math.max(1,Math.floor(columns/3)));
}

export function cobaltBandRange(bar:number,bars:number,totalBands:number):[number,number] {
  const total=canonicalCount(totalBands);
  const first=Math.floor(bar*total/bars);
  const last=Math.max(first,Math.floor((bar+1)*total/bars)-1);
  return [canonicalStart(first,totalBands),canonicalEnd(last,totalBands)];
}

export function updateCobaltPeaks(peaks:Float32Array,bands:readonly number[],elapsed:number) {
  for(let i=0;i<peaks.length;i++){
    peaks[i]=Math.max(spectrumLevel(bands[i]),peaks[i]-elapsed*1.35);
  }
}

export function cyberScene(mode:CyberMode,columns:number,rows:number,frame:Frame,peaks:Float32Array,phase:number,paint:PaintCell) {
  if(mode==='COBALT SPECTRUM'){
    const bands=frame.spectrum;
    const bars=cobaltBarCount(columns,bands.length);
    for(let i=0;i<bars;i++){
      const [start,end]=cobaltBandRange(i,bars,bands.length);
      let level=0,peak=0;
      for(let j=start;j<end;j++){
        level=Math.max(level,spectrumLevel(bands[j]));
        peak=Math.max(peak,peaks[j]??0);
      }
      const left=Math.floor(i*columns/bars);
      const width=Math.max(1,Math.floor((i+1)*columns/bars)-left-1);
      const lit=Math.ceil(level*rows);
      const cap=Math.ceil(peak*rows);
      for(let x=left;x<left+width;x++){
        for(let segment=0;segment<lit;segment++){
          const height=segment/rows;
          paint(x,rows-1-segment,.78,.62,.25+height*.68);
        }
        if(cap>lit)paint(x,rows-cap,.35+peak*.65,.05,.92);
      }
    }
    return;
  }

  const center=(rows-1)/2;
  if(mode==='DIGITAL PULSE'){
    const position=(amplitude:number)=>Math.round(center-clamp(Math.sqrt(Math.abs(amplitude)))*
      Math.sign(amplitude)*center*.94);
    for(let x=0;x<columns;x++){
      const start=Math.floor(x*frame.wave.length/columns);
      const end=Math.max(start+1,Math.floor((x+1)*frame.wave.length/columns));
      let [low,high]=frame.wave[start];
      for(let i=start+1;i<end;i++){
        low=Math.min(low,frame.wave[i][0]);
        high=Math.max(high,frame.wave[i][1]);
      }
      const top=position(high),bottom=position(low);
      if(Math.max(Math.abs(low),Math.abs(high))<.00015){
        if(x%3===0)paint(x,Math.round(center),.2,0,.1);
        continue;
      }
      paint(x,top,.88,.84,.83);
      if(top!==bottom)paint(x,bottom,.74,.72,.72);
      for(let row=top+1;row<bottom;row++)paint(x,row,.24,.28,.32);
    }
    return;
  }

  const bands=frame.spectrum;
  const rx=Math.min(columns*.46,rows*4.8);
  const ry=center*.84;
  const t=phase*.22;
  const dots=Math.min(100,Math.max(24,columns));
  for(let i=0;i<dots;i++){
    const angle=i*2*Math.PI/dots;
    const band=spectrumLevel(bands[Math.floor(i*bands.length/dots)]);
    const x=Math.cos(angle), y=Math.sin(angle);
    for(const direction of [-1,1]){
      const tilt=direction*.36;
      const col=Math.round((columns-1)/2+rx*x*(.75+band*.22));
      const row=Math.round(center+ry*(y*.64+tilt*x)*(1+band*.16));
      paint(col,row,.45+.52*band,.24+band*.70,.3+band*.67);
    }
    const col=Math.round((columns-1)/2+rx*.36*Math.cos(angle+t));
    const row=Math.round(center+ry*.95*Math.sin(angle));
    paint(col,row,.32+band*.60,.18+band*.70,.33+band*.64);
  }
  paint(Math.floor(columns/2),Math.round(center),.65,.72,.85);
}
