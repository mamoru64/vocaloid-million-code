// Run with Node and sharp. Keep the original JPEGs intact.
// Mask only neutral backdrop connected to the edge of each 512px pose.
const sharp = require('sharp')
async function mask(name) {
  const {data,info:{width:w,height:h}}=await sharp('dist/'+name+'.jpg').removeAlpha().raw().toBuffer({resolveWithObject:true})
  const size=w/3
  if(size!==h/2) throw Error('Expected 3x2 square poses')
  const alpha=Buffer.alloc(w*h,255)
  const queue=new Int32Array(size*size)
  for(let y=0;y<h;y+=size)for(let x=0;x<w;x+=size){
    let first=0,last=0
    function visit(i){
      if(alpha[i]!==255)return
      const j=3*i, r=data[j], g=data[j+1], b=data[j+2]
      const low=Math.min(r,g,b), high=Math.max(r,g,b)
      const strength=Math.max(241-low,2*(high-low-12))
      if(strength>=20)return
      alpha[i]=Math.max(0,Math.round(strength*12.75))
      if(strength<12)queue[last++]=i
    }
    for(let k=0;k<size;k++){
      visit(y*w+x+k);visit((y+size-1)*w+x+k)
      visit((y+k)*w+x);visit((y+k)*w+x+size-1)
    }
    // Enclosed background between hair and body, in sheet coordinates.
    const gaps=name==="miku"?[[393,306],[870,310],[389,833],[366,795],[846,338],[846,850],[400,820],[891,830]]:[[166,219],[415,249],[654,231],[669,270],[899,240],[1165,234],[1400,237],[1442,759]]
    for(const [cx,cy] of gaps)if(cx>=x&&cx<x+size&&cy>=y&&cy<y+size)visit(cy*w+cx)
    while(first<last){
      const i=queue[first++],col=i%w-x,row=Math.floor(i/w)-y
      if(col>0)visit(i-1)
      if(col<size-1)visit(i+1)
      if(row>0)visit(i-w)
      if(row<size-1)visit(i+w)
    }
    if(last<size*size*.15||last>size*size*.9)throw Error('Check pose '+x+','+y)
  }
  await sharp(Buffer.alloc(w*h,255),{raw:{width:w,height:h,channels:1}}).joinChannel(alpha,{raw:{width:w,height:h,channels:1}}).png({palette:true}).toFile('dist/'+name+'-mask.png')
}
Promise.all(['ichika','miku'].map(mask))
