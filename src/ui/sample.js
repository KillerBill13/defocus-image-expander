export function makeSample(){
  const s=document.createElement('canvas');s.width=900;s.height=1125;
  const t=s.getContext('2d',{willReadFrequently:true});let z=317;
  const rand=()=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return z/4294967296;};
  function grad(y,h,list){const g=t.createLinearGradient(0,y,0,y+h);list.forEach((c,i)=>g.addColorStop(i/(list.length-1),c));t.fillStyle=g;t.fillRect(0,y,900,h);}
  function circle(x,y,r,c){t.fillStyle=c;t.beginPath();t.arc(x,y,r,0,2*Math.PI);t.fill();}
  function line(x,y,X,Y,w,c){t.strokeStyle=c;t.lineWidth=w;t.beginPath();t.moveTo(x,y);t.lineTo(X,Y);t.stroke();}
  function fir(x,y,h,c){
    line(x,y,x,y-h,h*.018,c);t.fillStyle=c;
    for(let i=0;i<26;i++){
      const k=.03+.9*i/26,yy=y-h+k*h,r=(.035+.15*k)*h*(.6+rand()*.5);
      for(const d of [-1,1]){
        t.beginPath();t.moveTo(x,yy-h*.09);t.lineTo(x+d*r,yy+h*.044*rand());t.lineTo(x,yy-h*.013);t.fill();
      }
    }
  }
  function ridge(points,base,color,trees=0,rough=7){
    t.beginPath();t.moveTo(points[0][0],base);let noise=0;
    const coords=[];
    for(let i=0;i<points.length-1;i++){
      const [x,y]=points[i],[X,Y]=points[i+1];
      for(let j=x;j<X;j+=2){
        noise=noise*.92+rough*(rand()-.5);
        const v=y+(Y-y)*(j-x)/(X-x)+noise;
        t.lineTo(j,v);coords.push([j,v]);
      }
    }
    t.lineTo(points.at(-1)[0],base);t.closePath();t.fillStyle=color;t.fill();
    if(trees)for(const [x,y] of coords)if(rand()<.23)fir(x,y+3,(.2+rand())*trees,color);
  }
  grad(0,760,['#67aaa4','#bad0b6','#ffdc9e','#fbb579']);
  circle(592,310,108,'#ffedb3');
  for(let j=0;j<38;j++){
    const x=rand()*950-80,y=rand()*410+102;
    for(let i=0;i<8;i++)line(x+rand()*190,y+i*2,x+100+rand()*210,y+i*2,1+rand()*3,'#fff5cc21');
  }
  ridge([[-2,482],[170,388],[260,417],[382,363],[525,487],[755,356],[784,366],[904,284]],737,'#d6a778');
  ridge([[-2,443],[78,397],[188,462],[245,442],[370,519],[557,503],[705,445],[827,409],[904,450]],737,'#aa9980');
  ridge([[-2,308],[145,410],[211,455],[436,554],[547,573],[681,526],[795,554],[904,503]],737,'#75958a',8);
  ridge([[-2,438],[110,487],[243,554],[369,636],[486,641],[653,557],[904,387]],754,'#477b73',15);
  ridge([[-2,501],[125,536],[260,600],[330,617],[474,683],[534,695],[718,672],[904,602]],724,'#235e5b',21);
  grad(714,415,['#f7ce8f','#71b5a2','#2d7772','#185452']);
  for(let i=0;i<2400;i++){
    const x=900*rand(),y=715+rand()*410;
    const hot=Math.abs(x-598)<(rand()*170+8);
    line(x,y,x+(hot?8:4)+rand()*65,y,rand()*3+.5,hot?'#ffe3a183':rand()<.55?'#b8d9b849':'#256f6d25');
  }
  ridge([[292,723],[487,705],[564,686],[630,645],[730,622],[904,524]],730,'#154c49',49,3);
  ridge([[-3,572],[136,648],[176,703],[269,740],[394,761]],765,'#0c4141',64,2);
  ridge([[-2,900],[74,939],[170,967],[315,1047],[390,1094],[600,1130],[908,1130]],1130,'#0a3839',36);
  ridge([[460,1130],[710,1069],[843,999],[904,933]],1130,'#103f3b',42);
  for(let i=0;i<80;i++){
    let x=rand()*300;fir(x,920+x*.55,rand()*125+18,'#0b3736');
  }
  for(const [x,y,h] of [[27,1025,460],[115,1020,321],[184,1049,220],[264,1081,184],[821,1065,214],[889,1068,380],[734,1100,137]])fir(x,y,h,'#092f32');
  for(const [x,y,d] of [[218,222,19],[284,188,27],[343,231,14],[386,189,12],[156,198,11]]){
    t.beginPath();t.moveTo(x-d,y-d*.4);t.quadraticCurveTo(x-d*.24,y-d*.43,x,y+d*.13);
    t.quadraticCurveTo(x+d*.2,y-d*.39,x+d,y-d*.62);t.lineWidth=d*.13;t.strokeStyle='#23504b';t.stroke();
  }
  const im=t.getImageData(0,0,900,1125);
  for(let i=0;i<im.data.length;i+=4){const d=(rand()+rand()-1)*13;for(let k=0;k<3;k++)im.data[i+k]+=d;}
  t.putImageData(im,0,0);return s;
}
