'use strict';

// Rastreamento geométrico efêmero para contagem de cruzamentos; não grava IDs nem trajetórias.
function centro(d) {
  const b=d && d.caixa;
  if(!b) return null;
  const x=Number(b.x)+Number(b.largura)/2, y=Number(b.y)+Number(b.altura)/2;
  return Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=1000&&y>=0&&y<=1000?{x,y}:null;
}
function lado(p,a,b) { return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x); }
function noSegmento(p,a,b) {
  const dx=b.x-a.x,dy=b.y-a.y,den=dx*dx+dy*dy;
  if(!den) return false;
  const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/den;
  return t>=0&&t<=1;
}
class ContadorCruzamento {
  constructor(linhas=[],{distanciaMaxima=180,vidaMs=2500,maxTrilhas=256}={}) {
    if(!Array.isArray(linhas)||linhas.length>32) throw new Error('Informe até 32 linhas.');
    this.linhas=linhas.filter(l=>l&&typeof l.id==='string'&&l.id.length<=64&&l.a&&l.b)
      .map(l=>({id:l.id,a:{x:Number(l.a.x),y:Number(l.a.y)},b:{x:Number(l.b.x),y:Number(l.b.y)}}))
      .filter(l=>[l.a.x,l.a.y,l.b.x,l.b.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1000)&&
        (l.a.x!==l.b.x||l.a.y!==l.b.y));
    this.distanciaMaxima=distanciaMaxima; this.vidaMs=vidaMs; this.maxTrilhas=maxTrilhas;
    this.trilhas=new Map(); this.proximoId=1;
  }
  atualizar(deteccoes=[],agora=Date.now()) {
    if(!Array.isArray(deteccoes)) return [];
    for(const [id,t] of this.trilhas) if(agora-t.tempo>this.vidaMs) this.trilhas.delete(id);
    const usadas=new Set(), cruzamentos=[];
    for(const d of deteccoes.slice(0,100)) {
      const p=centro(d); if(!p) continue;
      const categoria=String(d.categoria||'outro').slice(0,30);
      let melhor=null,melhorDist=this.distanciaMaxima;
      for(const [id,t] of this.trilhas) {
        if(usadas.has(id)||t.categoria!==categoria) continue;
        const dist=Math.hypot(p.x-t.p.x,p.y-t.p.y);
        if(dist<melhorDist){melhor=id;melhorDist=dist;}
      }
      if(melhor===null) {
        if(this.trilhas.size>=this.maxTrilhas) {
          const primeiro=this.trilhas.keys().next().value;
          if(primeiro!==undefined)this.trilhas.delete(primeiro);
        }
        const id=this.proximoId++;
        this.trilhas.set(id,{p,categoria,tempo:agora,lados:this.linhas.map(l=>Math.sign(lado(p,l.a,l.b)))});
        usadas.add(id); continue;
      }
      const trilha=this.trilhas.get(melhor);
      this.linhas.forEach((linha,i)=>{
        const anterior=trilha.lados[i],atual=Math.sign(lado(p,linha.a,linha.b));
        if(anterior&&atual&&anterior!==atual&&noSegmento(trilha.p,linha.a,linha.b)&&noSegmento(p,linha.a,linha.b)) {
          cruzamentos.push({linhaId:linha.id,categoria,direcao:anterior>atual?'ida':'volta'});
        }
        if(atual) trilha.lados[i]=atual;
      });
      trilha.p=p; trilha.tempo=agora; usadas.add(melhor);
    }
    return cruzamentos;
  }
  limpar(){this.trilhas.clear();}
}
module.exports={ContadorCruzamento};
