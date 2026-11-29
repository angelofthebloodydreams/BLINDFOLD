export function ocean(cols:number,rows:number,phase:number,bass:number,high:number,point:(x:number,y:number,l:number)=>void){
  const w=Math.min(cols,rows*2), h=w/2;
  const plot=(x:number,y:number,l:number)=>point((cols-w)/2+x*(w-1),(rows-h)/2+y*(h-1),l);
  function bez(t:number,a:number,b:number,c:number,d:number){
    const u=1-t;return u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d;
  }
  const lift=bass*.035+.014*Math.sin(phase);
  for(let strand=0;strand<25;strand++){
    const k=strand/24;
    for(let j=0;j<=140;j++){
      const t=j/140;
      if(strand%4===1 && t<.72)continue;
      plot(bez(t,-.12+.43*k,.10+.30*k,.31,.56),bez(t,.88+.10*k,.87,.17+.09*k,.22+.09*k)-lift*t,
        .48+.29*Math.cos(k*27+t*5+phase*.5)+.17*t);
    }
    // The lip rolls back into the hollow face; outer fibres travel farther.
    const radius=.105-.048*k;
    const centerY=.22+.09*k+radius;
    for(let j=0;j<=76;j++){
      const turn=j/76;
      const angle=turn*(4.18+.18*Math.sin(phase*.65));
      const curl=radius*(1-.66*turn*turn);
      plot(.56+curl*Math.sin(angle),centerY-curl*Math.cos(angle)-lift,
        .49+.45*Math.cos(k*20+turn*7)**2);
    }
  }
  // Staggered spray follows short ballistic arcs above the breaking crest.
  for(let i=0;i<48;i++){
    const age=(phase*.23+i*.61803399)%1;
    const spread=.5+.5*Math.sin(i*19.73);
    plot(.48+.12*spread+age*(.03+.09*spread),
      .24-lift-4*age*(1-age)*(.025+.055*spread+.065*high)+age*age*.07,
      .32+.59*(1-age)*spread);
  }
  for(let x=0;x<w;x++){
    const u=x/w;
    for(let y=0;y<h;y++){
      const v=y/h,r=Math.hypot(u-.84,(v-.24)*.8);
      if(r<.082)plot(u,v,.58+.40*(1-r/.082));
    }
    for(let line=0;line<3;line++){
      const distant=.71+line*.023-.047*Math.cos(u*7+line*.5+phase*.2);
      if(u>.55)plot(u,distant,.28+.14*Math.cos(u*13));
      if(u<.34||u>.62)plot(u,.09+.013*line+.018*Math.sin(u*12+line*.4),.13+.18*Math.cos(u*16+line));
    }
    for(let line=0;line<9;line++){
      const ripple=Math.sin(u*13+phase+line)*.014+Math.sin(u*31-phase)*high*.009;
      const depth=line/8;
      const glint=Math.cos(u*21+line+phase*.3);
      if(Math.sin(u*(31-15*depth)+line*2.6+phase)>-.3)
        plot(u,.76+.21*depth*depth+ripple*(.4+depth),.25+.26*depth+.20*glint);
    }
  }
}
