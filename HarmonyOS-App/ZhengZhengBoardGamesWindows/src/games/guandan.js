(function(C,G){
  'use strict'
  C.register('guandan',{title:'掼蛋',note:'双副牌 · 对家配合 · 红桃级牌逢人配',players:'4 人',accent:'#a34444',mount(root){
    let hands,turn=0,last=null,lastSeat=-1,passes=0,finished=[],selected=new Set(),over=false,level=2
    const status=C.status(root,''),summary=C.el('p'),table=C.el('p'),hand=C.el('div',{class:'row',style:'flex-wrap:wrap;gap:4px'})
    root.append(summary,table,hand)
    const names=['你（红队）','右家（蓝队）','对家（红队）','左家（蓝队）']
    function deal(){C.cancelPending();const deck=G.guandanShuffle(G.guandanDeck());hands=Array.from({length:4},(_,i)=>G.guandanSortHand(deck.slice(i*27,i*27+27),level));turn=0;last=null;lastSeat=-1;passes=0;finished=[];selected=new Set();over=false;table.textContent='新一局，自由出牌';draw()}
    function draw(){
      summary.textContent=`级牌 ${['2','3','4','5','6','7','8','9','10','J','Q','K','A'][level-2]} · ${hands.map((h,i)=>names[i]+' '+h.length+'张').join(' / ')}`
      if(!over)status.textContent=`轮到${names[turn]}${last?' · 跟牌或不出':' · 自由出牌'}`
      C.clear(hand);const visible=C.isLocal()?turn:0
      hands[visible].forEach((card,i)=>hand.appendChild(C.el('button',{text:card,onclick:()=>{if(over||visible!==turn||!C.isPlayer(turn))return;if(selected.has(i))selected.delete(i);else selected.add(i);draw()},style:`min-width:46px;min-height:64px;color:${card.startsWith('♥')||card.startsWith('♦')?'#b52835':'#25324c'};transform:translateY(${selected.has(i)?'-8px':'0'});background:${selected.has(i)?'#fff2a6':'white'}`})))
    }
    function next(){do{turn=(turn+1)%4}while(!hands[turn].length);selected.clear();draw();if(C.isAi()&&turn!==0)C.later(ai,450)}
    function end(){over=true;const first=finished[0],partner=(first+2)%4;let step=finished.indexOf(partner)===1?3:finished.indexOf(partner)===2?2:1;const victory=level===14;status.textContent=`${first%2===0?'红':'蓝'}队获胜 · ${finished.map(i=>names[i]).join(' → ')} · ${victory?'打过 A！🏆':`升 ${step} 级`}`;if(!victory)level=Math.min(14,level+step);draw()}
    function play(indices){
      if(over||!indices.length)return false
      const cards=indices.map(i=>hands[turn][i]);if(cards.some(v=>!v))return false
      const combo=G.guandanWithWilds(cards,level,last)
      if(!combo||!G.guandanBeats(combo,last)){status.textContent='所选牌型不合法，或不能压过上一手';return false}
      indices.slice().sort((a,b)=>b-a).forEach(i=>hands[turn].splice(i,1));last=combo;lastSeat=turn;passes=0
      table.textContent=`${names[turn]}：${cards.join(' ')}（${G.guandanComboName(combo.type)}）`
      if(!hands[turn].length)finished.push(turn)
      if(finished.length===3){finished.push(hands.findIndex(h=>h.length));end();return true}
      next();return true
    }
    function pass(){if(over||!last){status.textContent='自由出牌时不能不出';return}passes++;const active=hands.filter(h=>h.length).length;const needed=active-(hands[lastSeat].length?1:0)
      if(passes>=needed){const leader=lastSeat;last=null;passes=0;if(hands[leader].length){turn=leader;selected.clear();draw();if(C.isAi()&&turn!==0)C.later(ai,450)}else{const partner=(leader+2)%4;turn=hands[partner].length?partner:leader; if(hands[turn].length){draw();if(C.isAi()&&turn!==0)C.later(ai,450)}else next()}return}next()}
    function ai(){if(over||turn===0||!C.isAi())return;const choices=G.guandanCandidatePlays(hands[turn],level,last);if(!choices.length){pass();return}const cards=choices[0],used=new Set(),ids=cards.map(card=>{const i=hands[turn].findIndex((v,j)=>v===card&&!used.has(j));used.add(i);return i});play(ids)}
    const mode=C.modeToggle();root.appendChild(mode.node)
    C.on('mode',()=>{selected.clear();draw();if(C.isAi()&&turn!==0)C.later(ai,450)})
    root.appendChild(C.buttonRow([{text:'出牌',primary:true,onClick:()=>{if(C.isPlayer(turn))play([...selected])}},{text:'不出',onClick:()=>{if(C.isPlayer(turn))pass()}},{text:'提示',onClick:()=>{if(!C.isPlayer(turn)||over)return;const cards=G.guandanCandidatePlays(hands[turn],level,last)[0];selected.clear();if(cards){const used=new Set();cards.forEach(card=>{const i=hands[turn].findIndex((v,j)=>v===card&&!used.has(j));used.add(i);selected.add(i)});draw()}else status.textContent='没有合法跟牌，可以不出'}},{text:'下一局',onClick:deal}]))
    C.rules(root,'双副108张，四人每人27张，对家组队。红桃级牌可配除王外任意牌。顺子五张、木板三对、钢板两组三张；支持同花顺、4至8张炸弹和四王。此入口为单局升级练习，不含比赛进贡/还贡流程。线下多人模式轮流在同一设备操作。')
    deal()
  }})
})(window.ZZCore,window.ZZGuandan)
