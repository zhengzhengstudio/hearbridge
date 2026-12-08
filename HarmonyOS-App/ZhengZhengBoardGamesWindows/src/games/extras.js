(function (global) {
  'use strict'
  const R = {}
  R.slide2048 = function (board, direction) {
    const out = board.slice(); let score = 0
    for (let line = 0; line < 4; line++) {
      const ids = Array.from({ length: 4 }, (_, i) => direction === 'left' ? line * 4 + i : direction === 'right' ? line * 4 + 3 - i : direction === 'up' ? i * 4 + line : (3 - i) * 4 + line)
      const values = ids.map(i => board[i]).filter(Boolean), merged = []
      for (let i = 0; i < values.length; i++) {
        if (values[i] === values[i + 1]) { merged.push(values[i] * 2); score += values[i] * 2; i++ } else merged.push(values[i])
      }
      ids.forEach((id, i) => { out[id] = merged[i] || 0 })
    }
    return { board: out, score, changed: out.some((v, i) => v !== board[i]) }
  }
  R.sudokuValid = (b, at, value) => b.every((v, i) => i === at || v !== value || !(Math.floor(i / 9) === Math.floor(at / 9) || i % 9 === at % 9 || (Math.floor(i / 27) === Math.floor(at / 27) && Math.floor(i % 9 / 3) === Math.floor(at % 9 / 3))))
  const water = i => [3, 4, 5].includes(Math.floor(i / 7)) && [1, 2, 4, 5].includes(i % 7)
  const den = [3, 59], traps = [[2, 4, 10], [52, 58, 60]]
  R.animalInitial = () => {
    const b = Array(63).fill(null)
    ;[[0,7],[6,6],[8,3],[12,2],[14,1],[16,5],[18,4],[20,8]].forEach(([i, rank]) => { b[i] = { side: 0, rank }; b[62 - i] = { side: 1, rank } })
    return b
  }
  R.animalMoves = (b, from) => {
    const p = b[from]; if (!p) return []
    const out = []
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      let r = Math.floor(from / 7) + dr, c = from % 7 + dc
      if (r < 0 || r > 8 || c < 0 || c > 6) continue
      let to = r * 7 + c
      if (water(to) && [6,7].includes(p.rank)) {
        let blocked = false
        while (water(to)) {
          if (b[to]) blocked = true
          r += dr; c += dc; to = r * 7 + c
        }
        if (blocked) continue
      }
      if (to === den[p.side] || (water(to) && p.rank !== 1)) continue
      const q = b[to]
      if (q) {
        if (q.side === p.side || water(from) !== water(to)) continue
        const weakened = traps[p.side].includes(to)
        if (!weakened && ((p.rank === 8 && q.rank === 1) || (p.rank < q.rank && !(p.rank === 1 && q.rank === 8)))) continue
      }
      out.push(to)
    }
    return out
  }
  global.ZZExtraRules = R
  if (typeof module === 'object' && module.exports) module.exports = R
  const C = global.ZZCore; if (!C) return
  const el = C.el
  function grid(root, cols) {
    const board = el('div', { style: `display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:4px;max-width:520px;margin:16px auto;width:100%` })
    root.appendChild(board); return board
  }
  function button(board, text, fn, style) { return board.appendChild(el('button', { text, onclick: fn, style: 'min-width:0;min-height:42px;font-size:20px;padding:4px;' + (style || '') })) }
  function keys(root, fn) {
    const handler = e => { if (!root.isConnected || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if (fn(e.key)) e.preventDefault() }
    document.addEventListener('keydown', handler)
    C.on('dispose', () => document.removeEventListener('keydown', handler))
  }
  C.register('2048', { title: '2048', note: '滑动合并 · 方向键或按钮', players: '1 人', accent: '#b7791f', mount(root) {
    let b = Array(16).fill(0), score = 0
    const status = C.status(root, ''), board = grid(root, 4)
    function spawn() { const empty = b.map((v,i) => v ? -1 : i).filter(i => i >= 0); if (empty.length) b[empty[Math.floor(Math.random()*empty.length)]] = Math.random() < .9 ? 2 : 4 }
    function draw() {
      C.clear(board); b.forEach(v => button(board, v || '·', () => {}, `height:80px;background:${v ? '#f0cf8d' : '#eee7dc'};color:#302419`))
      const over = !['left','right','up','down'].some(d => R.slide2048(b,d).changed)
      status.textContent = `得分 ${score}${over ? ' · 无路可走，游戏结束' : b.includes(2048) ? ' · 已合成 2048！可继续挑战' : ' · 相同数字合并'} `
      C.save('2048', { board:b, score })
    }
    function move(d) { const next = R.slide2048(b,d); if (next.changed) { b=next.board; score+=next.score; spawn(); draw() } }
    const saved = C.load('2048', null)
    if (saved && Array.isArray(saved.board) && saved.board.length===16 && saved.board.every(n=>Number.isInteger(n)&&n>=0)) { b=saved.board; score=Number(saved.score)||0 } else { spawn(); spawn() }
    root.appendChild(C.buttonRow(['left','up','down','right'].map((d,i)=>({text:['←','↑','↓','→'][i],onClick:()=>move(d)}))))
    root.appendChild(C.buttonRow([{text:'新开一局',onClick:()=>{b.fill(0);score=0;spawn();spawn();draw()}}]))
    keys(root, k => { const d = {ArrowLeft:'left',ArrowUp:'up',ArrowDown:'down',ArrowRight:'right'}[k]; if(d)move(d);return !!d })
    let touch = null
    board.ontouchstart=e=>{touch=[e.touches[0].clientX,e.touches[0].clientY]}
    board.ontouchend=e=>{if(!touch)return;const dx=e.changedTouches[0].clientX-touch[0],dy=e.changedTouches[0].clientY-touch[1];if(Math.max(Math.abs(dx),Math.abs(dy))>20)move(Math.abs(dx)>Math.abs(dy)?dx>0?'right':'left':dy>0?'down':'up');touch=null}
    board.style.touchAction='none';draw()
  }})
  C.register('sudoku', { title:'数独',note:'九宫格 · 冲突检查',players:'1 人',accent:'#426c91',mount(root){
    const puzzle='530070000600195000098000060800060003400803001700020006060000280000419005000080079'
    const map = C.shuffle([1,2,3,4,5,6,7,8,9]), fixed=puzzle.split('').map(n=>n==='0'?0:map[Number(n)-1]);let b=fixed.slice(),selected=-1
    const status=C.status(root,'选择空格，再选择数字。题目具有唯一解。'),board=grid(root,9)
    function draw(){C.clear(board);b.forEach((v,i)=>button(board,v||' ',()=>{selected=i;draw()},`font-size:19px;min-height:34px;background:${selected===i?'#ffe6a0':fixed[i]?'#e3e7ed':'white'};color:${fixed[i]?'#243048':'#1767b0'};border-right:${i%3===2?'2px solid #333':'1px solid #bbb'};border-bottom:${Math.floor(i/9)%3===2?'2px solid #333':'1px solid #bbb'}`))}
    function enter(v){if(selected<0||fixed[selected])return;if(v && !R.sudokuValid(b,selected,v)){status.textContent='这个数字与行、列或九宫格冲突';return}b[selected]=v;status.textContent=b.every(Boolean)?'数独完成！🏆':'继续填写';draw()}
    root.appendChild(C.buttonRow(Array.from({length:9},(_,i)=>({text:String(i+1),onClick:()=>enter(i+1)}))))
    root.appendChild(C.buttonRow([{text:'清除',onClick:()=>enter(0)},{text:'重开',onClick:()=>{b=fixed.slice();selected=-1;draw()}}]))
    keys(root,k=>{if(/^[1-9]$/.test(k)){enter(Number(k));return true}if(k==='Backspace'||k==='Delete'){enter(0);return true}return false});draw()
  }})
  C.register('memory',{title:'记忆翻牌',note:'配对消除 · 统计步数',players:'1 人',accent:'#7957a6',mount(root){
    let deck=[],matched=new Set(),open=[],steps=0,locked=false
    const status=C.status(root,''),board=grid(root,4)
    function draw(){C.clear(board);deck.forEach((v,i)=>button(board,matched.has(i)||open.includes(i)?v:'？',()=>flip(i),'height:72px'));status.textContent=`${steps} 步 · 已配对 ${matched.size/2}/8${matched.size===16?' · 全部完成！🏆':''}`}
    function flip(i){if(locked||matched.has(i)||open.includes(i))return;open.push(i);if(open.length===2){steps++;if(deck[open[0]]===deck[open[1]]){open.forEach(j=>matched.add(j));open=[]}else{locked=true;C.later(()=>{open=[];locked=false;draw()},750)}}draw()}
    function reset(){C.cancelPending();deck=C.shuffle(['🐼','🐯','🐲','🦊','🐸','🐧','🐻','🐰'].flatMap(v=>[v,v]));matched=new Set();open=[];steps=0;locked=false;draw()}
    root.appendChild(C.buttonRow([{text:'重新洗牌',onClick:reset}]));reset()
  }})
  C.register('snake',{title:'贪吃蛇',note:'方向控制 · 撞墙结束',players:'1 人',accent:'#39804e',mount(root){
    const canvas=el('canvas',{width:400,height:400,style:'width:100%;max-width:500px;touch-action:none'}),ctx=canvas.getContext('2d'),status=C.status(root,'')
    root.appendChild(canvas);let snake,dir,next,food,over,paused,score,pending=false
    function newFood(){const empty=[];for(let i=0;i<400;i++)if(!snake.includes(i))empty.push(i);food=empty.length?empty[Math.floor(Math.random()*empty.length)]:-1}
    function draw(){ctx.fillStyle='#10271c';ctx.fillRect(0,0,400,400);snake.forEach((v,i)=>{ctx.fillStyle=i?'#6ac88b':'#d8ff98';ctx.fillRect(v%20*20+1,Math.floor(v/20)*20+1,18,18)});if(food>=0){ctx.fillStyle='#ff8976';ctx.fillRect(food%20*20+3,Math.floor(food/20)*20+3,14,14)}status.textContent=`得分 ${score}${over?' · 游戏结束':paused?' · 已暂停':''}`}
    function tick(){if(over||paused)return;dir=next;pending=false;const h=snake[0],r=Math.floor(h/20)+dir[0],c=h%20+dir[1],n=r*20+c,eat=n===food;const body=eat?snake:snake.slice(0,-1);if(r<0||r>=20||c<0||c>=20||body.includes(n)){over=true;draw();return}snake.unshift(n);if(eat){score++;newFood();if(food<0)over=true}else snake.pop();draw();if(!over)C.later(tick,150)}
    function turn(d){if(pending||d[0]===-dir[0]&&d[1]===-dir[1])return;next=d;pending=true}
    function reset(){C.cancelPending();snake=[210,209,208];dir=[0,1];next=dir;over=false;paused=false;score=0;pending=false;newFood();draw();C.later(tick,150)}
    const dirs=[[0,-1],[-1,0],[1,0],[0,1]]
    root.appendChild(C.buttonRow(dirs.map((d,i)=>({text:['←','↑','↓','→'][i],onClick:()=>turn(d)}))))
    root.appendChild(C.buttonRow([{text:'暂停 / 继续',onClick:()=>{if(over)return;paused=!paused;draw();if(!paused)C.later(tick,150);else C.cancelPending()}},{text:'重新开始',onClick:reset}]))
    keys(root,k=>{const i=['ArrowLeft','ArrowUp','ArrowDown','ArrowRight'].indexOf(k);if(i>=0)turn(dirs[i]);return i>=0});reset()
  }})
  C.register('animal-chess',{title:'斗兽棋',note:'河流 · 陷阱 · 虎狮跳河',players:'2 人',accent:'#927446',mount(root){
    let b=R.animalInitial(),side=0,selected=-1,over=false
    const status=C.status(root,''),board=grid(root,7),names=['','鼠','猫','狗','狼','豹','虎','狮','象']
    function draw(){C.clear(board);const moves=selected<0?[]:R.animalMoves(b,selected);b.forEach((p,i)=>button(board,p?names[p.rank]:den.includes(i)?'穴':traps.flat().includes(i)?'陷':water(i)?'≈':'·',()=>click(i),`color:${p&&p.side===0?'#c52e33':'#2456a2'};background:${moves.includes(i)?'#d6eda6':selected===i?'#ffe596':water(i)?'#d3ebff':'#f6ecda'}`));if(!over)status.textContent=`轮到${side===0?'红':'蓝'}方`}
    function move(from,to){b[to]=b[from];b[from]=null;selected=-1;if(to===den[1-side]||!b.some(p=>p&&p.side===1-side)){over=true;status.textContent=`${side===0?'红':'蓝'}方获胜！🏆`;draw();return}side=1-side;if(!b.some((p,i)=>p&&p.side===side&&R.animalMoves(b,i).length)){over=true;status.textContent=`${side===0?'红':'蓝'}方无合法着，对方获胜`;draw();return}draw();if(C.isAi()&&side===1)C.later(ai,350)}
    function ai(){if(over||side!==1||!C.isAi())return;const choices=[];b.forEach((p,i)=>{if(p&&p.side===1)R.animalMoves(b,i).forEach(t=>choices.push({i,t,score:t===den[0]?1000:b[t]?100+b[t].rank:20-Math.floor(t/7)}))});choices.sort((a,z)=>z.score-a.score);if(choices[0])move(choices[0].i,choices[0].t)}
    function click(i){if(over||!C.isPlayer(side))return;if(selected>=0&&R.animalMoves(b,selected).includes(i)){move(selected,i);return}selected=b[i]&&b[i].side===side?i:-1;draw()}
    const mode=C.modeToggle();root.appendChild(mode.node);C.on('mode',()=>{draw();if(C.isAi()&&side===1)C.later(ai,350)})
    root.appendChild(C.buttonRow([{text:'重开',onClick:()=>{C.cancelPending();b=R.animalInitial();side=0;over=false;selected=-1;draw()}}]))
    C.rules(root,'象狮虎豹狼狗猫鼠依次吃小，鼠可吃象而象不可吃鼠。只有鼠可入河，水陆不可互吃；虎狮跳河，河中有鼠阻挡不能跳。进入对方陷阱失去战力，进入对方兽穴获胜。');draw()
  }})
})(typeof globalThis !== 'undefined' ? globalThis : this)
