/* Faison the Day — The Family Name Game 2.0 (host + same-browser TV).
   Runs independently of the existing Yay or Nay database and its security rules.
   Saved to localStorage and synchronized with other tabs under the same website origin.
*/
(() => {
  'use strict';
  const cards = window.FAISON_NAME_CARDS || [];
  const byId = Object.fromEntries(cards.map(c => [c.id, c]));
  const key = 'faison_name_game_v2_session';
  const isTv = new URLSearchParams(location.search).get('view') === 'tv';
  const app = document.getElementById('name-app');
  document.body.classList.toggle('ng-tv',isTv);
  const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
  const empty = () => ({version:2,phase:'setup',players:[],turnLimit:3,deck:[],cardIndex:0,played:0,lastPlayerIndex:-1,
    playerId:null,cardId:null,stealerId:null,timer:{duration:60,remainingMs:60000,endAt:0,running:false},events:[],undo:null,shuffle:true,shufflePlayers:true});
  const load = () => {try{const s=JSON.parse(localStorage.getItem(key)||'null');return s?.version===2?s:empty();}catch{return empty();}};
  let game=load();
  let clockInterval, flashTimer;
  const broadcast= ('BroadcastChannel' in window) ? new BroadcastChannel('faison_name_game_v2') : null;
  const persist = () => {
    localStorage.setItem(key,JSON.stringify(game));
    broadcast?.postMessage({type:'changed'});
    render();
  };
  const toast = text => {const el=document.getElementById('ng-toast');if(!el)return;el.textContent=text;el.classList.add('show');clearTimeout(flashTimer);flashTimer=setTimeout(()=>el.classList.remove('show'),3200)};
  const current = () => byId[game.cardId]||null;
  const player = id => game.players.find(p=>p.id===id);
  const human = id => player(id)?.name || 'Player';
  const timerMs = () => game.timer.running ? Math.max(0,game.timer.endAt - Date.now()) : Math.max(0,game.timer.remainingMs);
  const mmss = ms => {const sec=Math.ceil(Math.max(0,ms)/1000);return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');};
  const points = () => current()?.points || 0;
  const eligible = () => game.players.filter(p=>p.turns<game.turnLimit);
  const order = () => [...game.players].sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
  const possible = () => eligible().length>0 && game.cardIndex<game.deck.length;
  const resetTimer = seconds => {game.timer={duration:seconds,remainingMs:seconds*1000,endAt:0,running:false};};
  const pauseTimer = () => {if(game.timer.running){game.timer.remainingMs=timerMs();game.timer.endAt=0;game.timer.running=false;}};
  const fullCount = () => game.players.reduce((n,p)=>n+p.turns,0);
  const header = () => `<div class="ng-header"><a class="ng-brand" href="./"><span class="spark">✦</span> FAISON THE DAY</a><div class="ng-links"><a href="./">Game Center</a>${!isTv?'<button data-act="open-tv">↗ TV display</button>':''}<span class="ng-step">${isTv?'TV DISPLAY':'HOST CONTROL'}</span></div></div>`;
  const title = () => `<div class="ng-title"><div class="ng-eyebrow">THE FAMILY GAME CENTER PRESENTS</div><h1>The Name Game</h1><p>60 seconds. No passing. Family bragging rights.</p></div>`;
  const layout = content => `<main class="name-shell">${header()}${title()}${content}<div class="ng-footer">FAISON THE DAY · FAMILY FIRST, ALWAYS ✦</div></main>`;
  const ranked = (compact=false) => {
    if(!game.players.length)return '<p class="ng-muted">Add your players to begin.</p>';
    return `<div>${order().map((p,i)=>`<div class="ng-scoreline"><div class="place">${i===0?'★':i+1}</div><div class="who"><strong>${safe(p.name)}</strong><div class="detail">${p.turns} of ${game.turnLimit} turns · ${p.steals||0} steals</div></div><div class="points">${p.score}</div></div>`).join('')}</div>`;
  };
  const setup = () => layout(`<div class="ng-setup-grid"><section class="ng-panel ng-panel-light"><div class="ng-overline" style="color:#a3444e">NEW GAME · 77 CHALLENGES</div><h2>Who's playing?</h2><p class="ng-muted">Enter one name per line. The host handles the timer and scores—players answer out loud.</p><form id="ng-setup-form" class="ng-stack ng-space">
      <div><label class="ng-label" for="ng-players">Players (up to 20)</label><textarea id="ng-players" class="ng-textarea" placeholder="Auntie Joy\nCousin Lee\nUncle Ray" required></textarea></div>
      <div><label class="ng-label" for="ng-turn-limit">Turns per player</label><select id="ng-turn-limit" class="ng-select"><option value="1">1 turn (quick test)</option><option value="2">2 turns</option><option value="3" selected>3 turns (matches the score sheet)</option><option value="4">4 turns</option><option value="5">5 turns</option></select></div>
      <label class="ng-check"><input type="checkbox" id="ng-shuffle-players" checked> 🎲 Shuffle player order (recommended)</label>
      <p class="ng-muted ng-mini" style="margin:0">The game reveals everyone's place in line before the first question. The order stays the same every round.</p>
      <label class="ng-check"><input type="checkbox" id="ng-shuffle" checked> Shuffle the 77 cards</label>
      <button type="button" class="ng-btn ng-btn-soft" data-act="samples">🧪 Fill in sample names</button><button class="ng-btn ng-btn-primary ng-full" type="submit">Start The Name Game →</button>
      </form></section>
      <section class="ng-panel"><div class="ng-overline">HOW IT WORKS</div><h2>The house rules</h2><ul class="ng-simple-bullet"><li>One player gets <strong>60 seconds</strong> to complete the challenge.</li><li>No passing and no partial points for the original player.</li><li>Full challenge: <strong>1, 5, or 10</strong> points.</li><li>Missed challenge: another player can try the missing answers in a <strong>15-second steal</strong>.</li><li>Steal values: <strong>1, 2, or 5</strong> points.</li><li>Host decides whether answers count.</li></ul><div class="ng-callout ng-space">Your game saves automatically in this browser. Open the TV display in another tab on the <strong>same Dell/browser profile</strong> (or move that tab to a connected TV). No new Supabase setup is needed for this first Name Game version.</div></section></div>`);
  // The players array is in fixed turn order; the leaderboard sorts a copy by score.
  // Show the lineup before drawing the first card, including on the TV screen.
  const lineup = () => `<div class="ng-lineup" aria-label="Player turn order">
    <div class="ng-overline">✦ ${game.shufflePlayers===true?'THE SHUFFLED LINEUP':'PLAYER LINEUP'} ✦</div>
    <h2>Who's up first?</h2>
    <p class="ng-lineup-description">${game.shufflePlayers===true?'Randomly shuffled once':'In the order entered'} · This order stays the same every round</p>
    <ol class="ng-lineup-list">${game.players.map((p,i)=>`<li class="${i===0?'ng-lineup-first':''}"><span class="ng-lineup-number">${i+1}</span><span class="ng-lineup-name">${safe(p.name)}</span>${i===0?'<span class="ng-lineup-crown">FIRST UP!</span>':''}</li>`).join('')}</ol>
    <div class="ng-lineup-foot">🎤 First challenge: <strong>${safe(game.players[0]?.name||'Player')}</strong>!</div>
  </div>`;
  const gameCard = () => {
    const c=current();
    if(!c) return `<div class="ng-card"><div class="tag">NEXT CHALLENGE</div><h2>Who's ready to name some names?</h2><span class="badge-points">77 cards in the deck</span></div>`;
    return `<div class="ng-card"><div class="tag">${safe(c.category)} · CARD ${c.number}</div><h2>${safe(c.text)}</h2><div class="badge-points">${c.points} ${c.points===1?'POINT':'POINTS'} · ${c.steal}-POINT STEAL</div></div>`;
  };
  const timerDisplay = () => `<div class="ng-timer"><div class="ng-timer-value" id="ng-clock" data-clock>${mmss(timerMs())}</div><div class="ng-timer-label" id="ng-timer-kind">${['steal','steal-select'].includes(game.phase)?'15-SECOND STEAL':'60-SECOND CHALLENGE'}</div><div class="ng-timeout" id="ng-timeout" style="${timerMs()===0?'':'visibility:hidden'}">TIME'S UP!</div></div>`;
  const setupRound = () => {
    if(!possible()){game.phase='finished';persist();return;}
    let index=-1;
    for(let k=1;k<=game.players.length;k++){
      const pos=(game.lastPlayerIndex+k)%game.players.length;
      if(game.players[pos].turns<game.turnLimit){index=pos;break;}
    }
    if(index<0){game.phase='finished';persist();return;}
    game.playerId=game.players[index].id;
    game.cardId=game.deck[game.cardIndex++];
    game.stealerId=null;game.phase='card-ready';game.undo=null;
    resetTimer(60);persist();
  };
  const finishRound = (type,stealSuccessful=false) => {
    if(!game.playerId || !current())return;
    pauseTimer();
    const snapshot=structuredClone(game);snapshot.undo=null;
    const p=player(game.playerId);if(!p)return;
    p.turns+=1;
    game.lastPlayerIndex=game.players.findIndex(x=>x.id===p.id);
    const score=type==='complete'?points():0;
    if(score)p.score+=score;
    let stealer=null,bonus=0;
    if(type==='miss'&&stealSuccessful&&game.stealerId){stealer=player(game.stealerId);bonus=current().steal;if(stealer){stealer.score+=bonus;stealer.steals=(stealer.steals||0)+1;}}
    game.played++;
    game.events.push({cardId:game.cardId,playerId:p.id,points:score,stealerId:stealer?.id||null,stealPoints:bonus,at:Date.now()});
    game.phase='round-end';game.undo=snapshot;persist();
  };
  const status = () => {
    if(game.phase==='finished')return 'GAME COMPLETE';
    if(game.phase==='ready')return 'READY FOR THE FIRST CARD';
    if(game.phase==='round-end')return 'ROUND COMPLETE';
    if(game.phase==='steal-select')return 'CHOOSE A PLAYER TO STEAL';
    if(game.phase==='steal')return 'STEAL IN PROGRESS';
    if(game.phase==='challenge')return 'CHALLENGE IN PROGRESS';
    return 'READY TO START THE CLOCK';
  };
  const actions = () => {
    if(game.phase==='ready')return `<button class="ng-btn ng-btn-primary ng-full" data-act="draw">Draw the first challenge →</button>`;
    if(game.phase==='card-ready'||game.phase==='challenge')return `<div class="ng-stack">
      <div class="ng-row"><button class="ng-btn ng-btn-primary" data-act="${game.timer.running?'pause':'start'}">${game.timer.running?'⏸ Pause timer':'▶ Start / resume 60s'}</button><button class="ng-btn" data-act="reset-clock">↺ Reset 60s</button></div>
      <div class="ng-callout">Count valid, different answers out loud. Only a fully completed challenge earns the original player points.</div>
      <button class="ng-btn ng-btn-success ng-full" data-act="complete">✓ Completed — Award ${points()} ${points()===1?'point':'points'}</button>
      <button class="ng-btn ng-btn-outline ng-full" data-act="miss">Didn't finish — Offer 15-second steal →</button></div>`;
    if(game.phase==='steal-select')return `<div class="ng-stack"><p class="ng-muted ng-mini">Select another player. They'll have 15 seconds to give the missing answers.</p><label class="ng-label" for="ng-stealer">Who wants to steal?</label><select class="ng-select" id="ng-stealer"><option value="">Choose a player…</option>${game.players.filter(p=>p.id!==game.playerId).map(p=>`<option value="${safe(p.id)}">${safe(p.name)}</option>`).join('')}</select><button class="ng-btn ng-btn-primary ng-full" data-act="start-steal">Start 15-second steal →</button><button class="ng-btn ng-btn-outline ng-full" data-act="no-steal">No steal — Award 0 points</button></div>`;
    if(game.phase==='steal')return `<div class="ng-stack"><div class="ng-row"><button class="ng-btn ng-btn-primary" data-act="${game.timer.running?'pause':'start'}">${game.timer.running?'⏸ Pause timer':'▶ Start / resume 15s'}</button><button class="ng-btn" data-act="reset-clock">↺ Reset 15s</button></div><button class="ng-btn ng-btn-success ng-full" data-act="steal-won">✓ Steal completed — Award ${current().steal} ${current().steal===1?'point':'points'} to ${safe(human(game.stealerId))}</button><button class="ng-btn ng-btn-outline ng-full" data-act="steal-lost">Steal unsuccessful — Award 0 points</button></div>`;
    if(game.phase==='round-end'){
      const ev=game.events[game.events.length-1],base=ev?.points||0;
      const message=ev?.stealerId?`${safe(human(ev.stealerId))} stole ${ev.stealPoints} ${ev.stealPoints===1?'point':'points'}!`:(base?`${safe(human(ev.playerId))} earned ${base} ${base===1?'point':'points'}!`:'No points awarded this round.');
      return `<div class="ng-stack"><div class="ng-callout">${message}</div><button class="ng-btn ng-btn-primary ng-full" data-act="next">${possible()?"Next player\'s challenge →":'Show final leaderboard →'}</button><button class="ng-btn" data-act="undo" ${game.undo?'':'disabled'}>↶ Undo last scoring decision</button></div>`;
    }
    if(game.phase==='finished')return `<div class="ng-stack"><div class="ng-callout">The game is complete! See the final leaderboard. Congratulations to everyone who played.</div><button class="ng-btn ng-btn-outline ng-full" data-act="new">Start a new game</button></div>`;
    return '';
  };
  const hostScreen = () => {
    if(game.phase==='setup')return setup();
    const c=current();
    const who = game.phase==='ready'?'The playing order is set!':(['finished'].includes(game.phase)?'The family has spoken!':`Now playing: <span>${safe(human(game.playerId))}</span>`);
    const steal = game.phase==='steal'&&game.stealerId?`<p class="ng-mini ng-muted">Steal attempt: <strong>${safe(human(game.stealerId))}</strong></p>`:'';
    const last=game.events.slice(-3).reverse();
    return layout(`<div class="ng-grid"><div class="ng-stack"><section class="ng-panel"><div class="ng-row ng-between"><span class="ng-step">${status()}</span><span class="ng-muted ng-mini">${game.played} played · ${game.deck.length-game.cardIndex} in deck</span></div><div class="ng-player-banner">${who}</div>${steal}${game.phase==='finished'?finalPanel():game.phase==='ready'?lineup():gameCard()}${!['finished','ready','round-end'].includes(game.phase)?timerDisplay():''}<hr class="ng-sep"/>${actions()}</section><div class="ng-row"><button class="ng-btn ng-btn-small" data-act="open-tv">↗ Open TV display</button>${game.phase!=='finished'?'<button class="ng-btn ng-btn-small" data-act="finish">Finish game now</button>':''}<button class="ng-btn ng-btn-small" data-act="new">↺ New game</button></div></div><aside class="ng-stack"><section class="ng-panel"><div class="ng-overline">LIVE LEADERBOARD</div><h2>Family bragging rights</h2>${ranked()}</section><section class="ng-panel"><div class="ng-overline">RECENT ROUNDS</div><ul class="ng-history">${last.length?last.map(e=>`<li><span>${safe(human(e.playerId))}${e.stealerId?' · steal: '+safe(human(e.stealerId)):''}</span><strong>+${e.points+e.stealPoints}</strong></li>`).join(''):'<li>No scores yet.</li>'}</ul></section><section class="ng-panel ng-ordered-roster"><details><summary>🎲 View fixed player order</summary><ol>${game.players.map((p,i)=>`<li><span>${i+1}. ${safe(p.name)}</span>${p.id===game.playerId?'<strong>Playing</strong>':''}</li>`).join('')}</ol></details></section></aside></div>`);
  };
  const finalPanel = () => {
    const sorted=order();const top=sorted[0]?.score||0;
    const winners=sorted.filter(p=>p.score===top).map(p=>p.name);
    return `<div class="ng-end"><div class="ng-overline" style="color:#9d414e">✦ FAMILY GAME COMPLETE ✦</div><h2>${winners.length>1?'We have a tie!':'The winner is…'}</h2><strong>${safe(winners.join(' & '))}</strong><p>${top} ${top===1?'point':'points'} · ${game.played} challenges played</p></div>`;
  };
  const tvScreen = () => {
    if(game.phase==='setup')return layout(`<section class="ng-panel center"><div class="ng-overline">THE NAME GAME</div><h2>Waiting for the host…</h2><p class="ng-muted">On the host's Dell, enter the players and start the game. This screen will update automatically in the same browser profile.</p></section>`);
    if(game.phase==='finished')return layout(`<div class="ng-grid"><div>${finalPanel()}</div><aside class="ng-panel"><div class="ng-overline">FINAL SCORES</div>${ranked()}</aside></div>`);
    if(game.phase==='ready')return layout(`<div class="ng-lineup-tv-layout"><section class="ng-panel">${lineup()}</section><aside class="ng-panel ng-ready-aside"><div class="ng-overline">GET READY!</div><h2>60 seconds. No passing.</h2><p>Each player gets their turn in the order shown. Play your challenge, score points, and try to steal if someone runs out of time!</p><div class="ng-callout">The host will reveal the first challenge shortly.</div></aside></div>`);
    const stateLabel=game.phase==='steal-select'?'STEAL OPPORTUNITY':game.phase==='steal'?'15-SECOND STEAL':game.phase==='round-end'?'ROUND COMPLETE':game.phase==='ready'?'GET READY':'60-SECOND CHALLENGE';
    return layout(`<div class="ng-grid"><div class="ng-stack"><div class="ng-panel"><div class="ng-row ng-between"><span class="ng-step">${stateLabel}</span><span class="ng-mini ng-muted">${game.played} challenges played</span></div><p class="ng-player-banner">${game.phase==='ready'?'Who will go first?':safe(human(game.phase==='steal'&&game.stealerId?game.stealerId:game.playerId))}</p>${gameCard()}${['challenge','card-ready','steal','steal-select'].includes(game.phase)?timerDisplay():''}${game.phase==='round-end'?'<h2 class="center">Nice round! Who’s next?</h2>':''}${game.phase==='steal-select'?'<p class="ng-timeout">Someone can steal the missing answers!</p>':''}</div></div><aside class="ng-panel"><div class="ng-overline">FAMILY SCOREBOARD</div><h2>The leaderboard</h2>${ranked()}</aside></div>`);
  };
  const render = () => {app.innerHTML=isTv?tvScreen():hostScreen();paintClock();};
  const paintClock = () => {
    const el=document.getElementById('ng-clock');if(!el)return;
    const left=timerMs();el.textContent=mmss(left);el.classList.toggle('ng-urgent',left<=10000);
    const timeout=document.getElementById('ng-timeout');if(timeout)timeout.style.visibility=left===0?'visible':'hidden';
  };
  const shuffleInPlace = (items) => {
    for(let i=items.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [items[i],items[j]]=[items[j],items[i]];
    }
    return items;
  };
  const startGame = (names,turnLimit,shuffle,shufflePlayers) => {
    const arr=names.split(/[\n,]+/).map(n=>n.trim().replace(/\s+/g,' ')).filter(Boolean).slice(0,20);
    const seen=new Set();const clean=arr.filter(n=>{const k=n.toLowerCase();if(seen.has(k))return false;seen.add(k);return true;});
    if(!clean.length)throw new Error('Please add at least one player.');
    if(!Number.isInteger(turnLimit)||turnLimit<1||turnLimit>5)throw new Error('Choose 1 to 5 turns per player.');
    const deck=cards.map(c=>c.id);
    if(shuffle)shuffleInPlace(deck);
    const people=clean.map(n=>({id:uid(),name:n.slice(0,36),score:0,turns:0,steals:0}));
    if(shufflePlayers)shuffleInPlace(people);
    game=empty();game.phase='ready';game.players=people;game.turnLimit=turnLimit;game.deck=deck;game.shuffle=shuffle;game.shufflePlayers=shufflePlayers;persist();
  };
  const act = (name) => {
    if(isTv)return;
    if(name==='samples'){document.getElementById('ng-players').value='Auntie Joy\nCousin Lee\nUncle Ray\nJaz';document.getElementById('ng-turn-limit').value='1';toast('Sample players added.');return;}
    if(name==='open-tv'){window.open('name-game.html?view=tv','_blank','noopener');return;}
    if(name==='new'){if(confirm('Start over? This will clear the current Name Game scores and progress.')){game=empty();persist();}return;}
    if(name==='finish'){if(confirm('End the Name Game and show final scores?')){pauseTimer();game.phase='finished';persist();}return;}
    if(name==='draw'||name==='next'){if(['ready','round-end'].includes(game.phase))setupRound();return;}
    if(name==='start'&&['card-ready','challenge','steal'].includes(game.phase)){
      if(timerMs()<=0){toast('Reset the clock to run it again.');return;}
      game.timer.endAt=Date.now()+timerMs();game.timer.running=true;
      if(game.phase==='card-ready')game.phase='challenge';persist();return;
    }
    if(name==='pause'){pauseTimer();persist();return;}
    if(name==='reset-clock'){
      if(!['card-ready','challenge','steal'].includes(game.phase))return;
      if(game.timer.running && !confirm('Restart the clock?'))return;
      resetTimer(game.phase==='steal'?15:60);persist();return;
    }
    if(name==='complete'&&['card-ready','challenge'].includes(game.phase)){finishRound('complete');return;}
    if(name==='miss'&&['card-ready','challenge'].includes(game.phase)){
      pauseTimer();game.phase='steal-select';resetTimer(15);persist();return;
    }
    if(name==='start-steal'&&game.phase==='steal-select'){
      const pid=document.getElementById('ng-stealer')?.value;
      if(!pid||pid===game.playerId||!player(pid)){toast('Choose another player to attempt the steal.');return;}
      game.stealerId=pid;game.phase='steal';resetTimer(15);persist();return;
    }
    if(name==='no-steal'&&game.phase==='steal-select'){finishRound('miss',false);return;}
    if(name==='steal-won'&&game.phase==='steal'){finishRound('miss',true);return;}
    if(name==='steal-lost'&&game.phase==='steal'){finishRound('miss',false);return;}
    if(name==='undo'&&game.phase==='round-end'&&game.undo){const old=game.undo;old.timer.running=false;old.timer.endAt=0;old.undo=null;game=old;persist();toast('Last score undone.');return;}
  };
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-act]');if(!el)return;e.preventDefault();try{act(el.dataset.act);}catch(err){console.error(err);toast(err.message||'Something went wrong.');}
  });
  document.addEventListener('submit',e=>{
    if(e.target.id!=='ng-setup-form'||isTv)return;e.preventDefault();
    try{startGame(document.getElementById('ng-players').value,Number(document.getElementById('ng-turn-limit').value),document.getElementById('ng-shuffle').checked,document.getElementById('ng-shuffle-players').checked);}catch(err){toast(err.message||'Could not start game.');}
  });
  window.addEventListener('storage',e=>{if(e.key===key){game=load();render();}});
  broadcast?.addEventListener('message',e=>{if(e.data?.type==='changed'){game=load();render();}});
  clockInterval=setInterval(()=>{
    paintClock();
    if(!isTv&&game.timer.running&&Date.now()>=game.timer.endAt){game.timer.running=false;game.timer.endAt=0;game.timer.remainingMs=0;persist();}
  },250);
  render();
})();
