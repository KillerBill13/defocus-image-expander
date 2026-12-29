const el=id=>document.getElementById(id);
export function metrics(stats,info){
  const root=el('metrics');
  root.replaceChildren();
  const n=x=>Number(x.toFixed(3));
  const row=(k,v)=>{
    const label=document.createElement('dt'),value=document.createElement('dd');
    label.textContent=k;value.textContent=v;root.append(label,value);
  };
  if(stats){
    row('光圈半径 R',n(stats.R)+' px');
    row('高斯 σ',n(stats.sigma)+' px');
    row('组合核单轴方差',n(stats.variance)+' px²');
    row('组合核单轴 σ',n(stats.effective)+' px');
    row('含 B 样条的估算 σ',n(stats.total)+' px');
    row('80% 能量半径',n(stats.ee80)+' px');
    row('离散核单轴支撑',stats.support+' px');
    if(info)row('离散核单轴方差',n(stats.discreteVariance)+' px²');
    row('像素积分',stats.combined?'联合积分':'圆盘面积积分');
  }else row('画布','尺寸不变，跳过散焦');
  if(info){
    const {memory,compression}=info;
    row('颜色解释',info.profile+(info.narrow?' · 窄范围':''));
    row('工作内存估算',Math.ceil(memory.peak/1048576)+' MiB');
    if(stats)row('分块边长上限',memory.tile+' px');
    row('PNG 编码',compression.format);
    row('无损试压',compression.formatCount+' 种格式，共 '+compression.trials+' 次');
  }
}
