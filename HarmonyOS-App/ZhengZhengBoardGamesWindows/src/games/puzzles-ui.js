(function(C,R){
  'use strict';const el=C.el;
  C.register('minesweeper',{title:'扫雷',note:'首步邻域安全 · 触屏插旗 · 自动续局',players:'1 人',accent:'#477b70',mount(root){
    const M=R.Mines,saved=C.load('mines-v1',null);let s=M.valid(saved)?saved:M.create(),flagMode=false;
    const status=C.status(root,''),tools=el('div'),board=el('div',{style:'display:grid;gap:2px;margin:16px auto;width:max-content;max-width:none'}),wrap=el('div',{style:'overflow:auto;max-width:100%'});wrap.appendChild(board);root.append(tools,wrap);
    function persist(){C.save('mines-v1',s)}
    function render(){
      status.textContent=`${s.ended?(s.won?'扫雷成功！🏆':'踩到地雷，本局结束'):'剩余雷 '+(s.mines-s.flags.filter(Boolean).length)} · ${Math.floor(s.elapsed)} 秒 · ${flagMode?'插旗模式':'揭开模式'}`;
      C.clear(tools);tools.appendChild(C.buttonRow([{text:flagMode?'🚩 插旗中，点击切换揭开':'点击切换 🚩 插旗',primary:flagMode,onClick:()=>{flagMode=!flagMode;render()}},{text:'重新开局',onClick:()=>reset(s.size,s.mines)}]));
      tools.appendChild(C.buttonRow([{text:'初级 9×9 / 10雷',onClick:()=>reset(9,10)},{text:'中级 12×12 / 24雷',onClick:()=>reset(12,24)},{text:'高级 16×16 / 40雷',onClick:()=>reset(16,40)}]));
      C.clear(board);board.style.gridTemplateColumns=`repeat(${s.size},32px)`;
      s.cells.forEach((value,i)=>{
        const shown=s.shown[i],text=shown?(value<0?'💥':value||'·'):s.flags[i]?'🚩':'';
        const cell=el('button',{text:String(text),'aria-label':`${Math.floor(i/s.size)+1}行${i%s.size+1}列 ${shown?value<0?'地雷':value+'个相邻雷':s.flags[i]?'已插旗':'未揭开'}`,onclick:()=>action(i,false),oncontextmenu:e=>{e.preventDefault();action(i,true)},style:`width:32px;height:32px;min-height:32px;padding:0;font-size:17px;border:1px solid #c0b7a7;border-radius:3px;font-weight:bold;background:${shown?'#f4eddf':'#d9e3e8'};color:${['#999','#2562ad','#23754d','#c23b39','#7a41a6','#98631e','#218e91','#333','#888'][value]||'#b33'}`});
        let longPress=null,suppress=false;
        cell.onpointerdown=e=>{if(e.pointerType==='touch')longPress=C.later(()=>{suppress=true;action(i,true)},450)};
        cell.onpointerup=cell.onpointercancel=()=>clearTimeout(longPress);
        cell.addEventListener('click',e=>{if(suppress){e.stopImmediatePropagation();suppress=false}},true);
        board.appendChild(cell);
      });persist();
    }
    function action(i,flag){if(s.ended)return;if(flag||flagMode)M.flag(s,i);else M.reveal(s,i);C.feedback(s.ended?(s.won?'win':'error'):'move');render()}
    function reset(size,mines){C.cancelPending();s=M.create(size,mines);render();clock()}
    let stamp=Date.now();function clock(){const now=Date.now();if(s.started&&!s.ended){s.elapsed+=(now-stamp)/1000;status.textContent=`${s.ended?'对局结束':'剩余雷 '+(s.mines-s.flags.filter(Boolean).length)} · ${Math.floor(s.elapsed)} 秒 · ${flagMode?'插旗模式':'揭开模式'}`;persist()}stamp=now;C.later(clock,1000)}
    C.rules(root,'首步及周围八格保证无雷。点击揭开；手机可切换插旗模式或长按，电脑右键插旗。已揭开的数字周围旗数匹配时，再点数字可展开其他邻格（错旗会踩雷）。自动保存难度、棋盘、标旗和时间。');render();clock();
  }});
  C.register('sudoku',{title:'数独',note:'唯一解 · 草稿 · 撤销与提示 · 自动存档',players:'1 人',accent:'#426c91',mount(root){
    const S=R.Sudoku,saved=C.load('sudoku-v1',null);let s=S.validSave(saved)?saved:S.create(),selected=-1,noteMode=false,message='选择一个格子，再填数字。';
    const status=C.status(root,''),board=el('div',{role:'grid','aria-label':'数独棋盘',style:'display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:0;max-width:480px;width:100%;margin:16px auto;border:2px solid #3d4e66'}),controls=el('div');root.append(board,controls);
    function render(){
      C.clear(board);const digit=selected>=0?s.cells[selected]:0;
      s.cells.forEach((v,i)=>{const row=Math.floor(i/9),col=i%9,related=selected>=0&&(row===Math.floor(selected/9)||col===selected%9||Math.floor(i/27)===Math.floor(selected/27)&&Math.floor(col/3)===Math.floor(selected%9/3)),conflict=v&&!S.valid(s.cells,i,v);
        const cell=el('button',{text:v?String(v):s.notes[i].join(' '),role:'gridcell','aria-selected':i===selected?'true':'false','aria-label':`${row+1}行${col+1}列 ${v||'空'}${s.givens[i]?' 题目数字':''}${conflict?' 冲突':''}`,onclick:()=>{selected=i;render()},style:`aspect-ratio:1;min-height:28px;min-width:0;padding:1px;border-radius:0;border:1px solid #ccd4de;border-right:${col%3===2?'2px solid #3d4e66':'1px solid #ccd4de'};border-bottom:${row%3===2?'2px solid #3d4e66':'1px solid #ccd4de'};font-size:${v?22:10}px;color:${conflict?'#c92939':s.givens[i]?'#283b51':'#246fbd'};background:${i===selected?'#ffe08b':digit&&v===digit?'#d8e5ff':related?'#eef3fa':'white'};font-weight:${s.givens[i]?700:400}`});board.appendChild(cell)});
      updateStatus();
      C.clear(controls);const counts=Array(10).fill(0);s.cells.forEach(v=>counts[v]++);
      controls.appendChild(C.buttonRow(Array.from({length:9},(_,i)=>({text:`${i+1}${counts[i+1]===9?' ✓':''}`,disabled:selected<0||!!s.givens[selected],onClick:()=>enter(i+1)}))));
      controls.appendChild(C.buttonRow([{text:'擦除',disabled:selected<0||!!s.givens[selected],onClick:()=>enter(0)},{text:noteMode?'草稿：开':'草稿：关',primary:noteMode,onClick:()=>{noteMode=!noteMode;render()}},{text:'撤销',disabled:!s.history.length,onClick:()=>{S.undo(s);message='已撤销上一步';render()}},{text:'提示一格',disabled:selected<0||!!s.givens[selected],onClick:()=>{if(S.hint(s,selected)){message='已提示所选格';render()}}}]));
      const more=el('details');more.appendChild(el('summary',{text:'选择难度 / 新题'}));more.appendChild(C.buttonRow([{text:'初级新题',onClick:()=>reset('easy')},{text:'标准新题',onClick:()=>reset('normal')}]));controls.appendChild(more);C.save('sudoku-v1',s);
    }
    function enter(n){if(selected<0)return;S.enter(s,selected,n,noteMode);const conflict=n&&!noteMode&&!S.valid(s.cells,selected,n);message=conflict?'数字有冲突，红色格可修改':'已填写';if(S.won(s))C.feedback('win');else if(conflict)C.feedback('error');render()}
    function updateStatus(){status.textContent=S.won(s)?`数独完成！🏆 · ${Math.floor(s.elapsed)}秒 · 使用${s.hints}次提示`:`${message} · ${Math.floor(s.elapsed)}秒 · 提示${s.hints}次${noteMode?' · 草稿模式':''}`}
    function reset(difficulty){s=S.create(difficulty);selected=-1;message='新题已生成';stamp=Date.now();render();clock()}
    const handler=e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;if(/^[1-9]$/.test(e.key)){enter(Number(e.key));e.preventDefault()}else if(e.key==='Backspace'||e.key==='Delete'){enter(0);e.preventDefault()}else if(e.key.startsWith('Arrow')){selected=selected<0?0:Math.min(80,Math.max(0,selected+({ArrowLeft:-1,ArrowRight:1,ArrowUp:-9,ArrowDown:9}[e.key]||0)));render();e.preventDefault()}};
    document.addEventListener('keydown',handler);C.on('dispose',()=>document.removeEventListener('keydown',handler));let stamp=Date.now();function clock(){const now=Date.now();if(!S.won(s))s.elapsed+=(now-stamp)/1000;stamp=now;updateStatus();C.save('sudoku-v1',s);C.later(clock,1000)}
    C.rules(root,'每行、每列、每个九宫格填入1至9。题目由唯一解底题进行数字置换与转置生成。支持草稿、撤销、提示一格、键盘方向键与自动续局；红色表示重复冲突，提示次数保留在结果中。');render();clock();
  }});
})(window.ZZCore,window.ZZCasual);
