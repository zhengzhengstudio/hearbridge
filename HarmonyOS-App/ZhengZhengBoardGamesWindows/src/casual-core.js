(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.ZZCasual=api})(globalThis,function(){
  'use strict';
  const neighbors=(i,n)=>{const out=[];for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){const r=Math.floor(i/n)+dr,c=i%n+dc;if((dr||dc)&&r>=0&&r<n&&c>=0&&c<n)out.push(r*n+c)}return out};
  const shuffled=(a,random)=>{const b=a.slice();for(let i=b.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b};
  const Mines={
    create(size=9,mines=10){return{version:1,size,mines,cells:Array(size*size).fill(0),shown:Array(size*size).fill(false),flags:Array(size*size).fill(false),started:false,ended:false,won:false,elapsed:0}},
    seed(s,first,random=Math.random){const safe=new Set([first,...neighbors(first,s.size)]),spots=shuffled(s.cells.map((_,i)=>i).filter(i=>!safe.has(i)),random);s.cells.fill(0);spots.slice(0,s.mines).forEach(i=>s.cells[i]=-1);s.cells.forEach((v,i)=>{if(v!==-1)s.cells[i]=neighbors(i,s.size).filter(j=>s.cells[j]===-1).length});s.started=true},
    flag(s,i){if(Number.isInteger(i)&&i>=0&&i<s.cells.length&&!s.ended&&!s.shown[i]){s.flags[i]=!s.flags[i];return true}return false},
    reveal(s,i,random=Math.random){
      if(s.ended||i<0||i>=s.cells.length||s.flags[i])return false;
      if(!s.started)this.seed(s,i,random);
      const queue=[i],seen=new Set();
      if(s.shown[i]){const near=neighbors(i,s.size);if(s.cells[i]===0||near.filter(j=>s.flags[j]).length!==s.cells[i])return false;queue.splice(0,1,...near.filter(j=>!s.flags[j]&&!s.shown[j]))}
      while(queue.length){const at=queue.pop();if(seen.has(at)||s.flags[at]||s.shown[at])continue;seen.add(at);s.shown[at]=true;if(s.cells[at]===-1){s.ended=true;s.won=false;s.cells.forEach((v,j)=>{if(v===-1)s.shown[j]=true});return true}if(!s.cells[at])queue.push(...neighbors(at,s.size))}
      if(s.cells.every((v,j)=>v===-1||s.shown[j])){s.ended=true;s.won=true;s.cells.forEach((v,j)=>{if(v===-1)s.flags[j]=true})}return true;
    },
    valid(s){return s&&s.version===1&&[9,12,16].includes(s.size)&&s.mines>0&&['cells','shown','flags'].every(k=>Array.isArray(s[k])&&s[k].length===s.size*s.size)&&s.cells.every(v=>Number.isInteger(v)&&v>=-1&&v<=8)&&s.shown.every(v=>typeof v==='boolean')&&s.flags.every(v=>typeof v==='boolean')&&(!s.started||s.cells.filter(v=>v===-1).length===s.mines)}
  };
  const Sudoku={
    valid(b,i,n){return n===0||b.every((v,j)=>j===i||v!==n||!(Math.floor(i/9)===Math.floor(j/9)||i%9===j%9||Math.floor(i/27)===Math.floor(j/27)&&Math.floor(i%9/3)===Math.floor(j%9/3)))},
    solve(b){const copy=b.slice();function fill(){let at=-1,options=[];for(let i=0;i<81;i++){if(copy[i])continue;const values=[1,2,3,4,5,6,7,8,9].filter(v=>Sudoku.valid(copy,i,v));if(!values.length)return false;if(at<0||values.length<options.length){at=i;options=values}}if(at<0)return true;for(const n of options){copy[at]=n;if(fill())return true}copy[at]=0;return false}return fill()?copy:null},
    create(difficulty='normal',random=Math.random){const base='530070000600195000098000060800060003400803001700020006060000280000419005000080079'.split('').map(Number),digits=shuffled([1,2,3,4,5,6,7,8,9],random),flip=random()<.5;let givens=base.map(n=>n?digits[n-1]:0);if(flip)givens=givens.map((_,i)=>givens[i%9*9+Math.floor(i/9)]);const solution=this.solve(givens);if(difficulty==='easy'){const extra=shuffled(givens.map((v,i)=>v?-1:i).filter(i=>i>=0),random).slice(0,12);extra.forEach(i=>givens[i]=solution[i])}return{version:1,difficulty,givens,solution,cells:givens.slice(),notes:Array.from({length:81},()=>[]),history:[],elapsed:0,hints:0}},
    enter(s,i,n,note=false){if(s.givens[i]||!Number.isInteger(n)||n<0||n>9)return false;s.history.push({i,value:s.cells[i],notes:s.notes[i].slice()});if(s.history.length>200)s.history.shift();if(note&&n){if(s.cells[i])s.cells[i]=0;const at=s.notes[i].indexOf(n);if(at<0)s.notes[i].push(n);else s.notes[i].splice(at,1)}else{s.cells[i]=n;s.notes[i]=[]}return true},
    undo(s){const last=s.history.pop();if(!last)return false;s.cells[last.i]=last.value;s.notes[last.i]=last.notes;return true},
    hint(s,i){if(s.givens[i])return false;if(this.enter(s,i,s.solution[i])){s.hints++;return true}return false},
    won(s){return s.cells.every((v,i)=>v>0&&this.valid(s.cells,i,v))},
    validSave(s){return s&&s.version===1&&['givens','solution','cells','notes'].every(k=>Array.isArray(s[k])&&s[k].length===81)&&s.cells.every(v=>Number.isInteger(v)&&v>=0&&v<=9)&&s.solution.every((v,i)=>v>=1&&v<=9&&this.valid(s.solution,i,v))&&s.givens.every((v,i)=>!v||v===s.solution[i])&&s.notes.every(a=>Array.isArray(a)&&a.every(v=>Number.isInteger(v)&&v>=1&&v<=9))&&Array.isArray(s.history)}
  };
  const names=['起点','北京','机会','上海','所得税','广州','监狱','深圳','命运','杭州','火车站','南京','免费停车','成都','机会','重庆','奢侈税','武汉','去监狱','西安','命运','天津','火车站','青岛'];
  const prices=[0,1200,0,1400,0,1600,0,1800,0,2000,0,2200,0,2400,0,2600,0,2800,0,3000,0,3200,0,3600];
  const Monopoly={names,prices,
    create(players=4){return{version:2,players,cash:Array(players).fill(15000),pos:Array(players).fill(0),owner:Array(24).fill(-1),houses:Array(24).fill(0),mortgaged:Array(24).fill(false),jailed:Array(players).fill(false),bankrupt:Array(players).fill(false),turn:0,phase:'roll',pending:-1,dice:0,round:1,log:['新开一局，每人 ¥15000'],winner:-1}},
    note(s,message){s.log.push(message);if(s.log.length>30)s.log.shift()},
    rent(s,i){if(s.owner[i]<0||s.mortgaged[i])return 0;const count=s.owner.filter((p,k)=>p===s.owner[i]&&prices[k]>0).length;return Math.round(prices[i]*.18*(1+(count-1)*.4)*(1+s.houses[i]*.8))},
    pay(s,from,amount,to=-1){
      if(amount<0||!Number.isFinite(amount))return false;
      if(s.cash[from]<amount){for(let i=0;i<24&&s.cash[from]<amount;i++)while(s.owner[i]===from&&s.houses[i]>0&&s.cash[from]<amount){s.houses[i]--;s.cash[from]+=Math.round(prices[i]*.25);this.note(s,`P${from+1}出售${names[i]}房屋筹款`)}for(let i=0;i<24&&s.cash[from]<amount;i++)if(s.owner[i]===from&&!s.mortgaged[i]){s.mortgaged[i]=true;s.cash[from]+=Math.round(prices[i]*.5);this.note(s,`P${from+1}抵押${names[i]}筹款`)}}
      const paid=Math.min(s.cash[from],amount);s.cash[from]-=paid;if(to>=0)s.cash[to]+=paid;
      if(paid<amount){s.bankrupt[from]=true;this.note(s,`P${from+1}破产退出`);s.owner.forEach((p,i)=>{if(p===from){s.owner[i]=to;s.houses[i]=0;if(to<0)s.mortgaged[i]=false}});const alive=s.bankrupt.map((b,i)=>b?-1:i).filter(i=>i>=0);if(alive.length===1){s.winner=alive[0];s.phase='over';this.note(s,`P${alive[0]+1}获得最终胜利！`)}}
      return paid===amount;
    },
    roll(s,dice,random=Math.random){
      if(s.phase!=='roll'||!Number.isInteger(dice)||dice<1||dice>6)return false;
      const p=s.turn;s.dice=dice;s.phase='manage';
      if(s.jailed[p]){s.jailed[p]=false;this.note(s,`P${p+1}在监狱停一回合，下一回合出狱`);return true}
      const prev=s.pos[p];s.pos[p]=(prev+dice)%24;const i=s.pos[p];this.note(s,`P${p+1}掷出 ${dice}，到达${names[i]}`);
      if(prev+dice>=24){s.cash[p]+=2000;this.note(s,`P${p+1}经过起点领取 ¥2000`)}
      if(prices[i]){if(s.owner[i]<0){s.pending=i;s.phase='buy'}else if(s.owner[i]!==p){const rent=this.rent(s,i);this.pay(s,p,rent,s.owner[i]);this.note(s,`支付租金 ¥${rent}`)}}
      else if(i===4||i===16){const tax=i===4?1200:800;this.pay(s,p,tax);this.note(s,`缴税 ¥${tax}`)}
      else if(i===18){s.pos[p]=6;s.jailed[p]=true;this.note(s,'直接送往监狱，不领取起点奖励；下回合停一次')}
      else if([2,8,14,20].includes(i)){const delta=[1500,1000,500,-500,-800,2000][Math.min(5,Math.floor(random()*6))];if(delta>=0)s.cash[p]+=delta;else this.pay(s,p,-delta);this.note(s,`${names[i]}：${delta>=0?'获得':'支付'} ¥${Math.abs(delta)}`)}
      return true;
    },
    buy(s,yes){if(s.phase!=='buy'||s.pending<0)return false;const i=s.pending,p=s.turn;if(yes){if(s.cash[p]<prices[i])return false;s.cash[p]-=prices[i];s.owner[i]=p;this.note(s,`P${p+1}买下${names[i]}`)}else this.note(s,`P${p+1}放弃购买${names[i]}`);s.pending=-1;s.phase='manage';return true},
    build(s,i){const p=s.turn,cost=Math.round(prices[i]*.5);if(s.phase!=='manage'||s.bankrupt[p]||s.owner[i]!==p||s.mortgaged[i]||s.houses[i]>=3||s.cash[p]<cost)return false;s.cash[p]-=cost;s.houses[i]++;this.note(s,`${names[i]}升级到 ${s.houses[i]} 级`);return true},
    mortgage(s,i){const p=s.turn;if(!['roll','manage'].includes(s.phase)||s.owner[i]!==p||s.houses[i]||s.bankrupt[p])return false;const amount=Math.round(prices[i]*(s.mortgaged[i]?.55:.5));if(s.mortgaged[i]){if(s.cash[p]<amount)return false;s.cash[p]-=amount}else s.cash[p]+=amount;s.mortgaged[i]=!s.mortgaged[i];this.note(s,`${names[i]}${s.mortgaged[i]?'已抵押，不收租':'已赎回'}`);return true},
    sell(s,i){if(s.phase!=='manage'||s.owner[i]!==s.turn||!s.houses[i])return false;s.houses[i]--;s.cash[s.turn]+=Math.round(prices[i]*.25);return true},
    end(s){if(s.phase!=='manage')return false;const prev=s.turn;do{s.turn=(s.turn+1)%s.players}while(s.bankrupt[s.turn]);if(s.turn<=prev)s.round++;s.phase='roll';return true},
    valid(s){return s&&s.version===2&&[2,3,4].includes(s.players)&&s.turn>=0&&s.turn<s.players&&['roll','manage','buy','over'].includes(s.phase)&&['cash','pos','jailed','bankrupt'].every(k=>Array.isArray(s[k])&&s[k].length===s.players)&&['owner','houses','mortgaged'].every(k=>Array.isArray(s[k])&&s[k].length===24)&&s.cash.every(v=>Number.isFinite(v)&&v>=0)&&s.pos.every(v=>Number.isInteger(v)&&v>=0&&v<24)&&s.owner.every(v=>Number.isInteger(v)&&v>=-1&&v<s.players)&&s.houses.every(v=>Number.isInteger(v)&&v>=0&&v<=3)&&Array.isArray(s.log)}
  };
  return{neighbors,Mines,Sudoku,Monopoly};
});
