/* Faison the Day — Yay or Nay? v1.6
   Vanilla JavaScript. Demo mode: local browser storage. Live mode: Supabase.
   One vote per person per round. No second vote or scoring. */
(() => {
  'use strict';
  const qs = window.FAISON_QUESTIONS || [];
  const questionById = Object.fromEntries(qs.map(q => [String(q.id), q]));
  const config = window.FAISON_CONFIG || {};
  const configured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);
  const state = {
    mode: params.get('mode') || (params.has('room') ? 'player' : 'home'),
    demo: params.get('demo') === '1',
    room: null, players: [], votes: [], summary: null, playerId: null,
    code: (params.get('room') || '').trim().toUpperCase(),
    user: null, client: null, channel: null,
    busy: false, lastError: null, showSkipped: false
  };
  let pollId = null;
  let toastTimer = null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const attr = esc;
  const id = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
  const randCode = () => Array.from({length:6},()=> 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random()*32)]).join('');
  const qNow = () => state.room ? questionById[String(state.room.question_ids[state.room.question_index])] : null;
  const countVotes = () => state.demo ? state.votes.filter(v => v.round === state.room?.round).length : Number(state.summary?.total || 0);
  const currentVotes = () => state.votes.filter(v => v.round === state.room?.round);
  const myVote = () => currentVotes().find(v => v.player_id === state.playerId);
  const tallies = () => {
    if(!state.demo){
      const y=Number(state.summary?.yay || 0),n=Number(state.summary?.nay || 0),total=Number(state.summary?.total || 0);
      return {y,n,total,yp:total?Math.round(100*y/total):0,np:total?Math.round(100*n/total):0};
    }
    const v=currentVotes();const y=v.filter(x=>x.choice==='yay').length;const n=v.filter(x=>x.choice==='nay').length;const total=y+n;
    return {y,n,total,yp:total?Math.round(100*y/total):0,np:total?Math.round(100*n/total):0};
  };
  const saveUrl = (code, mode, demo) => {
    const u = new URL(location.href);
    u.search=''; u.hash='';
    u.searchParams.set('room', code);
    if(mode)u.searchParams.set('mode',mode);
    if(demo)u.searchParams.set('demo','1');
    return u.toString();
  };
  const toast = message => {
    const el=document.getElementById('toast'); el.textContent=message;el.classList.add('show');
    if(toastTimer)clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3500);
  };
  const header = (modeTag='GAME CENTER') => `<header class="site-header"><div class="wordmark"><div class="mark">✦</div><span>FAISON THE DAY</span></div><nav class="nav"><span class="pill">${esc(modeTag)}</span><button class="top-link" data-action="home">Home</button></nav></header>`;
  const shell = (html, cls='shell') => `<main class="${cls}">${html}</main>`;
  const htmlLoading = message => shell(`<div class="loading"><div class="center"><div class="spark">✦</div><h2>${esc(message)}</h2></div></div>`);
  const demoKey = 'faison_the_day_demo_rooms_v1';
  const readDemo = () => { try { return JSON.parse(localStorage.getItem(demoKey) || '{}') } catch { return {} } };
  const writeDemo = rooms => localStorage.setItem(demoKey, JSON.stringify(rooms));
  const demoRoom = code => readDemo()[code];
  const mutation = async (change) => {
    if(state.demo){
      const rooms=readDemo();const rec=rooms[state.code];
      if(!rec) throw new Error('This demo room no longer exists.');
      change(rec);rooms[state.code]=rec;writeDemo(rooms);await refresh();
    } else {
      throw new Error('Use a live database operation.');
    }
  };
  const ensureClient = async () => {
    if(state.client && state.user) return;
    if(!configured) throw new Error('Live multiplayer has not been configured yet. Open the demo or see README.md.');
    if(!window.supabase?.createClient) throw new Error('The Supabase library could not load. Please check your internet connection.');
    state.client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
    let {data:{session},error} = await state.client.auth.getSession();
    if(error) throw error;
    if(!session){
      const res=await state.client.auth.signInAnonymously();
      if(res.error) throw new Error(res.error.message + ' (Make sure Anonymous Sign-Ins are enabled in Supabase.)');
      session=res.data.session;
    }
    state.user=session.user;
  };
  const refresh = async (rerender=true) => {
    if(!state.code) return;
    if(state.demo){
      const rec=demoRoom(state.code);
      if(!rec){state.room=null;state.players=[];state.votes=[];}
      else {state.room=rec.room;state.players=rec.players;state.votes=rec.votes;}
    } else {
      await ensureClient();
      const [a,b,c]=await Promise.all([
        state.client.from('faison_rooms').select('*').eq('join_code',state.code).maybeSingle(),
        state.client.from('faison_players').select('*').eq('room_id',state.room?.id || '00000000-0000-0000-0000-000000000000'),
        state.client.from('faison_votes').select('*').eq('room_id',state.room?.id || '00000000-0000-0000-0000-000000000000')
      ]);
      if(a.error)throw a.error;
      state.room=a.data;
      if(!state.room){state.players=[];state.votes=[];state.summary=null;}
      else if(state.room.id !== (state.roomLoadedId || '')){
        state.roomLoadedId=state.room.id;
        const [bp,cv]=await Promise.all([
          state.client.from('faison_players').select('*').eq('room_id',state.room.id),
          state.client.from('faison_votes').select('*').eq('room_id',state.room.id).eq('round',state.room.round)
        ]);
        if(bp.error)throw bp.error;if(cv.error)throw cv.error;
        state.players=bp.data || [];state.votes=cv.data || [];
      } else {
        if(b.error)throw b.error;
        state.players=b.data || [];
        const v=await state.client.from('faison_votes').select('*').eq('room_id',state.room.id).eq('round',state.room.round);
        if(v.error)throw v.error;
        state.votes=v.data || [];
      }
      if(state.room){
        // Safe count for all clients; YAY/NAY totals remain zero until reveal.
        // The SQL function, not the browser, protects the hidden breakdown.
        const sum=await state.client.rpc('faison_vote_summary',{
          p_room_id:state.room.id,p_round:state.room.round
        });
        if(sum.error)throw sum.error;
        const val=sum.data?.[0] || {total:0,yay:0,nay:0};
        state.summary={total:Number(val.total || 0),yay:Number(val.yay || 0),nay:Number(val.nay || 0)};
      }
    }
    if(state.mode==='player' && state.room && !state.playerId){
      if(state.demo){const pid=sessionStorage.getItem('faison_demo_player_'+state.code);if(pid && state.players.some(p=>p.id===pid))state.playerId=pid;}
      else {const mine=state.players.find(p=>p.user_id===state.user?.id);if(mine)state.playerId=mine.id;}
    }
    if(rerender)render();
  };
  const updateLive = async fields => {
    const r=await state.client.from('faison_rooms').update(fields).eq('id',state.room.id).eq('host_user_id',state.user.id).select().single();
    if(r.error)throw r.error;
    state.room=r.data;
    await refresh();
  };
  const watch = () => {
    if(pollId)clearInterval(pollId);
    if(state.channel && state.client)state.client.removeChannel(state.channel);
    if(!state.code)return;
    if(!state.demo && state.room && state.client){
      const rid=state.room.id;
      state.channel=state.client.channel('faison-'+rid+'-'+Math.random().toString(36).slice(2))
        .on('postgres_changes',{event:'*',schema:'public',table:'faison_rooms',filter:'id=eq.'+rid},()=>refresh().catch(console.warn))
        .on('postgres_changes',{event:'*',schema:'public',table:'faison_players',filter:'room_id=eq.'+rid},()=>refresh().catch(console.warn))
        .on('postgres_changes',{event:'*',schema:'public',table:'faison_votes',filter:'room_id=eq.'+rid},()=>refresh().catch(console.warn))
        .subscribe();
    }
    pollId=setInterval(()=>refresh().catch(console.warn),6000);
  };
  const visit = async (code, mode, demo, replace=false) => {
    document.getElementById('faison-join-overlay')?.remove();
    state.code=code.toUpperCase();state.mode=mode;state.demo=demo;state.room=null;state.players=[];state.votes=[];state.summary=null;state.playerId=null;state.roomLoadedId='';state.showSkipped=false;
    const url=new URL(saveUrl(state.code,mode,demo));
    (replace?history.replaceState:history.pushState).call(history,{},'',url.pathname+url.search);
    render();await refresh();watch();
  };
  const createRoom = async (demo, length, shuffle) => {
    const ids=qs.map(q=>q.id);
    if(shuffle){for(let i=ids.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}}
    const selected=ids.slice(0,Math.min(length,ids.length));
    const code=randCode();
    const room={id:id(),join_code:code,host_user_id:'demo-host',question_ids:selected,skipped_ids:[],question_index:0,phase:'lobby',round:1,created_at:new Date().toISOString()};
    if(demo){const rooms=readDemo();rooms[code]={room,players:[],votes:[]};writeDemo(rooms);}
    else {
      await ensureClient();room.host_user_id=state.user.id;delete room.id;
      const ins=await state.client.from('faison_rooms').insert(room).select().single();if(ins.error)throw ins.error;
    }
    await visit(code,'host',demo);
  };
  const join = async nickname => {
    const name=nickname.trim().replace(/\s+/g,' ').slice(0,24);
    if(!name)throw new Error('Please enter a name or nickname.');
    if(state.demo){
      const pid=sessionStorage.getItem('faison_demo_player_'+state.code) || id();
      await mutation(rec=>{
        const existing=rec.players.find(p=>p.id===pid);
        if(existing)existing.display_name=name;
        else rec.players.push({id:pid,room_id:rec.room.id,display_name:name,user_id:pid,joined_at:new Date().toISOString()});
      });
      sessionStorage.setItem('faison_demo_player_'+state.code,pid);state.playerId=pid;
    } else {
      await ensureClient();
      const ins=await state.client.from('faison_players')
        .upsert({room_id:state.room.id,user_id:state.user.id,display_name:name},{onConflict:'room_id,user_id'})
        .select().single();if(ins.error)throw ins.error;
      state.playerId=ins.data.id;
      await refresh();
    }
    render();
  };
  const doVote = async choice => {
    if(!state.room || state.room.phase!=='voting' || !state.playerId || myVote())return;
    if(state.demo){
      await mutation(rec=>{
        if(rec.room.phase!=='voting')return;
        if(!rec.votes.some(v=>v.player_id===state.playerId && v.round===rec.room.round))
          rec.votes.push({id:id(),room_id:rec.room.id,round:rec.room.round,player_id:state.playerId,choice});
      });
    } else {
      const r=await state.client.from('faison_votes').insert({room_id:state.room.id,round:state.room.round,player_id:state.playerId,choice});
      if(r.error){if(r.error.code==='23505'){toast('You already voted in this round.');await refresh();return;}throw r.error;}
      await refresh();
    }
  };
  const hostChange = async (action, questionId=null) => {
    if(state.mode!=='host')return;
    const r=state.room;if(!r)return;
    if(!isAuthorizedHost())throw new Error('Only the original host can change this game. Please use the player link.');
    let changes={};
    if(action==='begin' && r.phase==='lobby')changes={phase:'voting'};
    if(action==='lock' && r.phase==='voting')changes={phase:'locked'};
    if(action==='reveal' && r.phase==='locked')changes={phase:'revealed'};
    if(action==='next' && r.phase==='revealed')changes=r.question_index+1>=r.question_ids.length?{phase:'ended',question_index:r.question_ids.length}:{phase:'voting',question_index:r.question_index+1,round:r.round+1};
    if(action==='end' && r.phase!=='ended')changes={phase:'ended'};
    if(action==='skip' && ['voting','locked'].includes(r.phase)){
      const votes=countVotes();
      // Ask before discarding votes, including votes hidden from the host by RLS.
      if(votes && !window.confirm(`Skip this question and discard ${votes} vote${votes===1?'':'s'} already cast?`))return;
      const removedId=r.question_ids[r.question_index];
      const remaining=r.question_ids.filter((_,i)=>i!==r.question_index);
      changes={question_ids:remaining,skipped_ids:[...(r.skipped_ids||[]),removedId],
        question_index:r.question_index,round:r.round+1,
        phase:r.question_index>=remaining.length?'ended':'voting'};
      if(state.demo){await mutation(rec=>{
        rec.votes=rec.votes.filter(v=>v.round!==r.round);
        Object.assign(rec.room,changes);
      });}
      else{
        await updateLive(changes);
        const del=await state.client.from('faison_votes').delete().eq('room_id',r.id).eq('round',r.round);
        if(del.error)throw del.error;
        await refresh();
      }
      toast('Question skipped. You can revisit it later.');
      return;
    }
    if(action==='restore-skipped' && (r.skipped_ids||[]).some(qid => String(qid)===String(questionId))){
      const selectedId=r.skipped_ids.find(qid => String(qid)===String(questionId));
      const wasEnded=r.phase==='ended';
      changes={question_ids:[...r.question_ids,selectedId],skipped_ids:r.skipped_ids.filter(qid=>String(qid)!==String(questionId))};
      if(wasEnded)Object.assign(changes,{question_index:r.question_ids.length,phase:'voting',round:r.round+1});
      if(state.demo){await mutation(rec=>Object.assign(rec.room,changes));}
      else{await updateLive(changes);}
      if(!changes.skipped_ids.length)state.showSkipped=false;
      toast(wasEnded?'Skipped question is ready to play!':'Question added to the end of your game.');
      return;
    }
    if(action==='revisit' && (r.skipped_ids||[]).length){
      if(!window.confirm(`Add all ${r.skipped_ids.length} skipped questions to the end of the game?`))return;
      const n=r.skipped_ids.length;
      const wasEnded=r.phase==='ended';
      changes={question_ids:[...r.question_ids,...r.skipped_ids],skipped_ids:[]};
      if(wasEnded)Object.assign(changes,{question_index:r.question_ids.length,phase:'voting',round:r.round+1});
      if(state.demo){await mutation(rec=>Object.assign(rec.room,changes));}
      else{await updateLive(changes);}
      state.showSkipped=false;
      toast(`${n} skipped question${n===1?'':'s'} ${wasEnded?'ready to play':'added to the end of the game'}.`);
      return;
    }
    if(!Object.keys(changes).length)return;
    if(state.demo){await mutation(rec=>Object.assign(rec.room,changes));}
    else{await updateLive(changes);}
  };
  const fakeVotes = async () => {
    if(!state.demo || state.room?.phase!=='voting')return;
    const sample=['Auntie Joy','Cousin Lee','Uncle Ray','Jaz','Morgan','Tee','Chris','Dani','Pat','Sam','Alex','Dee'];
    await mutation(rec=>{
      sample.forEach((name,i)=>{
        const pid='sample-'+(i+1);
        if(!rec.players.some(p=>p.id===pid))rec.players.push({id:pid,room_id:rec.room.id,display_name:name,user_id:pid});
        if(!rec.votes.some(v=>v.round===rec.room.round&&v.player_id===pid))
          rec.votes.push({id:id(),room_id:rec.room.id,round:rec.room.round,player_id:pid,choice:i%5===0?'yay':(i%3===0?'yay':'nay')});
      });
    });
    toast('12 sample votes added. Close voting to reveal!');
  };
  const results = () => {
    const s=tallies();
    return `<div class="results" aria-label="Voting results">
      <div class="result"><div>👍</div><strong>${s.yp}%</strong><small>YAY</small><div class="bar"><span style="width:${s.yp}%"></span></div><span class="vote-count">${s.y} vote${s.y===1?'':'s'}</span></div>
      <div class="result nay"><div>👎</div><strong>${s.np}%</strong><small>NAY</small><div class="bar"><span style="width:${s.np}%"></span></div><span class="vote-count">${s.n} vote${s.n===1?'':'s'}</span></div>
    </div><div class="center muted small">${s.total} total vote${s.total===1?'':'s'} · No right answers, just opinions!</div>`;
  };
  const questionFrame = () => {
    const q=qNow();if(!q)return '';
    return `<div class="question-frame"><div class="category">${esc(q.category)}</div><h2>${esc(q.text)}</h2><div class="num">QUESTION ${state.room.question_index+1} OF ${state.room.question_ids.length}</div></div>`;
  };
  const progress = () => {
    const total=state.players.length,v=countVotes(),p=total?Math.min(100,Math.round(v/total*100)):0;
    return `<div class="flex between"><span class="small muted">${state.room.phase==='lobby'?'Waiting for players…':'Votes received'}</span><strong>${v} / ${total}</strong></div><div class="progress"><div style="width:${p}%"></div></div>`;
  };
  const renderHome = () => {
    const cards=[
      {emoji:'👍',title:'Yay or Nay?',desc:'Vote, debate, and reveal the family opinions.',ready:true},
      {emoji:'⏱️',title:'The Name Game',desc:'60 seconds. One big family challenge.',ready:true},
      {emoji:'🧀',title:'Grazing & Gloating',desc:'Your charcuterie showdown awards.'},
      {emoji:'🎁',title:'Christmas Hunt',desc:'Mystery prizes and holiday surprises.'}
    ];
    app.innerHTML=shell(`${header()}<section class="hero"><div class="spark">✦</div><div class="eyebrow">Welcome to the family game center</div><h1>Faison <span class="accent">the Day</span></h1><p class="subhead">Good times. Great laughs. Family bragging rights.<br>Made for Christmas Eve and every get-together after.</p></section>
      <section class="tiles">${cards.map((c,i)=>i===1?`<a href="name-game.html" class="tile ready" style="display:block;text-decoration:none;color:inherit"><span class="tile-icon">${c.emoji}</span><h3>${esc(c.title)}</h3><p>${esc(c.desc)}</p><span class="foot">✦ NOW PLAYING · OPEN GAME ↗</span></a>`:`<div class="tile ${c.ready?'ready':'disabled-tile'}"><span class="tile-icon">${c.emoji}</span><h3>${esc(c.title)}</h3><p>${esc(c.desc)}</p><span class="foot">${c.ready?'✦ NOW PLAYING':'COMING LATER'}</span></div>`).join('')}</section>
      <div class="twocol"><section class="panel light"><div class="section-label" style="color:#9f4042">YAY OR NAY · HOST A GAME</div><h2>Make some memories.</h2><p class="small muted">Choose how many questions to play, then start a room. You'll control the questions and reveal the results.</p>
        <div class="tiny-label mt">QUESTIONS TO PLAY</div><div class="setupgrid"><button data-action="length" data-count="15" class="segment">15</button><button data-action="length" data-count="20" class="segment chosen">20</button><button data-action="length" data-count="51" class="segment">All 51</button></div><label class="checkbox-line"><input type="checkbox" id="shuffle" checked> Shuffle the questions</label>
        <div class="stack mt"><button class="btn primary block" data-action="create-demo">✦ Try the interactive demo</button><button class="btn ghost block" data-action="create-live" ${configured?'':'disabled'}>🌐 Host a live multiplayer game</button></div>
        <p class="note">${configured?'Live hosting is configured. Guests can join from their own phones.':'Live hosting will unlock after adding your Supabase project settings. The demo works right now in this browser.'}</p></section>
      <section class="panel"><div class="section-label">JOIN YAY OR NAY</div><h2>Got a room code?</h2><p class="small muted">Enter the code the host shares. No account or app download needed.</p>
        <form id="join-code-form" class="stack mt"><div class="field"><label for="join-code">6-character code</label><input class="input" id="join-code" type="text" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="ABC123" required style="letter-spacing:.2em;text-transform:uppercase"></div><button class="btn lightbtn block" type="submit">Join game</button></form><p class="note">In demo mode, open additional tabs in the same browser to test multiple players. For phones in the same room, activate live hosting.</p></section></div>
      <div class="footer">FAISON THE DAY · FAMILY FIRST, ALWAYS ✦</div>`);
  };
  const isAuthorizedHost = () => state.demo || Boolean(state.room && state.user && state.room.host_user_id === state.user.id);
  const renderHost = () => {
    const room=state.room;if(!room){app.innerHTML=shell(header('HOST')+`<section class="panel narrow center"><h2>Room not found</h2><p>It may have been closed or the code was entered incorrectly.</p><button class="btn primary" data-action="home">Return home</button></section>`);return;}
    // `mode=host` is only a display hint. The authenticated owner of the room
    // must match before rendering any host controls. Database RLS still enforces this.
    if(!isAuthorizedHost()){
      const playerUrl=saveUrl(state.code,'player',state.demo);
      app.innerHTML=shell(`${header('GUEST')}<section class="panel narrow center"><div class="eyebrow">FAISON THE DAY</div><h2>Host controls are protected</h2><p class="muted">This room is already hosted from another device. Only the person who created it can control questions and results.</p><p class="muted small">If you want to vote, open the player screen instead.</p><a class="btn primary block" href="${attr(playerUrl)}">Join as a player →</a><button class="btn ghost block mt" data-action="home">Return to Game Center</button></section>`);
      return;
    }
    const joinUrl=saveUrl(state.code,'player',state.demo);
    const isDemo=state.demo;
    const phase=room.phase;
    const joined=state.players.length;
    const roundCaption=phase==='lobby'?'LOBBY':phase==='ended'?'GAME COMPLETE':`QUESTION ${room.question_index+1} / ${room.question_ids.length}`;
    const sampleButton=isDemo&&phase==='voting'?`<button class="btn ghost" data-action="fake-votes">🧪 Add 12 sample votes</button>`:'';
    const skipButton=['voting','locked'].includes(phase)?`<button class="btn outline-warning block" data-action="skip">⏭ Skip question</button>`:'';
    const showJoinButton=`<button class="btn ghost block" data-action="show-join-qr" aria-haspopup="dialog">▦ Show Join QR Code</button>`;
    const skippedCount=(room.skipped_ids||[]).length;
    const revisitButton=skippedCount?`<button class="btn ghost block" data-action="view-skipped" aria-expanded="${state.showSkipped}">${state.showSkipped?'▾ Hide':'▸ Review'} ${skippedCount} skipped question${skippedCount===1?'':'s'}</button>`:'';
    // Keep the review visible through the automatic 6-second live refresh.
    const skippedReview=skippedCount&&state.showSkipped?`<div class="panel light" style="padding:16px;margin-top:12px;text-align:left">
      <div class="section-label" style="color:#9f4042">SKIPPED QUESTIONS</div>
      <p class="small muted">Choose which questions to return to the end of the game.</p>
      <div class="stack mt">${room.skipped_ids.map((qid,i)=>{
        const q=questionById[String(qid)];
        return `<div style="padding:12px;border:1px solid #d9dedc;border-radius:10px"><div class="small muted">${i+1}. ${esc(q?.category||'Question')}</div><p style="margin:7px 0 10px;font-weight:600">${esc(q?.text||'Question unavailable')}</p><button class="btn ghost" data-action="restore-skipped" data-qid="${attr(qid)}">↩ Add this question back</button></div>`;
      }).join('')}</div>
      <button class="btn primary block mt" data-action="revisit">↩ Add all ${skippedCount} back to the game</button>
    </div>`:'';
    const lobby=`<div class="twocol"><section class="panel"><div class="section-label">GUESTS JOIN HERE</div><p class="muted small">Share this room code. Guests enter their nicknames on their own phones.</p><div class="code">${esc(state.code)}</div><div class="qr" id="qr"></div><div class="tiny center muted mt">${isDemo?'Demo QR is for preview only':'Scan on a phone to join'}</div><button class="click-copy mt" style="width:100%" data-action="copy-join">${esc(joinUrl)}</button><div class="action-row"><button class="btn ghost" data-action="copy-code">Copy code</button><button class="btn ghost" data-action="open-tv">Open TV screen ↗</button><button class="btn ghost" data-action="open-player">Open player test ↗</button></div></section>
      <section class="panel"><div class="flex between"><div><div class="section-label">THE FAMILY IS HERE</div><h2>${joined} joined</h2></div><span style="font-size:32px">🎉</span></div><div class="chips mt">${state.players.length?state.players.map(p=>`<span class="chip">✦ ${esc(p.display_name)}</span>`).join(''):'<span class="muted small">No players yet. Share the code!</span>'}</div><div class="divider"></div><p class="muted small">${room.question_ids.length} questions · ${isDemo?'Same-browser demo':'Live multiplayer'} · One vote per person · You control the reveal</p><button class="btn primary block mt" data-action="begin">Start Yay or Nay? →</button></section></div>`;
    const gameplay=`<div class="twocol"><section class="panel"><div class="flex between mb"><span class="status">${phase==='voting'?'● VOTING OPEN':phase==='locked'?'● VOTING CLOSED':'✦ RESULTS REVEALED'}</span><span class="muted tiny">${roundCaption}</span></div>${questionFrame()}${phase==='revealed'?results():`<div class="mt">${progress()}</div>`}</section>
      <section class="panel"><div class="section-label">HOST CONTROL ROOM</div><h2>You're running the show.</h2><p class="muted small">Only the host can stop voting, reveal results, or change the question.</p>
      <div class="stats mt"><div class="stat"><strong>${joined}</strong><span>Joined</span></div><div class="stat"><strong>${countVotes()}</strong><span>Voted</span></div><div class="stat"><strong>${room.question_index+1}</strong><span>Question</span></div></div>
      <div class="stack mt">${phase==='voting'?`<button class="btn red block" data-action="lock">Close voting</button>`:phase==='locked'?`<button class="btn primary block" data-action="reveal">✦ Reveal the results</button>`:`<button class="btn primary block" data-action="next">${room.question_index+1>=room.question_ids.length?'Finish game':'Next question →'}</button>`}${skipButton}${revisitButton}${skippedReview}${sampleButton}${showJoinButton}<button class="btn ghost block" data-action="open-tv">Open TV display ↗</button><button class="btn ghost block" data-action="copy-code">Copy joining code: ${esc(state.code)}</button></div><div class="divider"></div><p class="note">${phase==='voting'?'Voting is open. Votes stay hidden until you close and reveal them.':phase==='locked'?'All voting is closed. Build up that suspense before the reveal!':'Now let the debate begin! When you’re ready, advance to the next scenario.'}</p></section></div>`;
    const ended=`<div class="panel center narrow"><div class="spark">🎉</div><div class="eyebrow">That’s a wrap</div><h1>The family has spoken!</h1><p class="muted">${room.question_ids.length} questions played or reached, and plenty of friendly debate. Who knew the family could disagree so much?</p>${skippedCount?`<p class="muted">You have ${skippedCount} skipped question${skippedCount===1?'':'s'} saved for later.</p>${revisitButton}${skippedReview}`:''}${showJoinButton}<div class="action-row" style="justify-content:center"><button class="btn ghost" data-action="home">Return to Game Center</button></div></div>`;
    app.innerHTML=shell(`${header('HOST · '+(isDemo?'DEMO':'LIVE'))}<div class="modebar"><div><div class="eyebrow">FAISON THE DAY · YAY OR NAY?</div><h2>${phase==='lobby'?'Get everybody together.':phase==='ended'?'Game complete!':'Let the debate begin.'}</h2></div><div class="status">${esc(roundCaption)}</div></div>${isDemo?`<div class="warning mb">🧪 <strong>Demo mode:</strong> Everything works in this browser, including multiple tabs. To let family members vote on separate phones, the live version needs Supabase hosting setup.</div>`:''}${phase==='lobby'?lobby:phase==='ended'?ended:gameplay}<div class="footer">The host is in control · No second vote · No scoring</div>`);
    if(phase==='lobby')createQr(joinUrl);
  };
  const createQr = (url, containerId='qr') => {
    const el=document.getElementById(containerId);if(!el)return;
    if(window.QRCode && location.protocol.startsWith('http') && !state.demo){
      el.innerHTML='';new window.QRCode(el,{text:url,width:142,height:142,colorDark:'#0b2540',colorLight:'#ffffff',correctLevel:window.QRCode.CorrectLevel?.M});
    } else {
      el.innerHTML=state.demo?'<span class="qr-placeholder">Demo room<br>🧪<br>Same browser only</span>':'<span class="qr-placeholder">QR appears when hosted online<br>🔗<br>Use the join link below</span>';
    }
  };
  // Keep the join QR popup outside #app, so 6-second live refreshes do not close it.
  // The popup only displays the public PLAYER URL, never the host link.
  let joinQrPreviousFocus = null;
  const closeJoinQr = () => {
    const overlay=document.getElementById('faison-join-overlay');
    if(overlay)overlay.remove();
    if(joinQrPreviousFocus?.isConnected)joinQrPreviousFocus.focus();
    joinQrPreviousFocus=null;
  };
  const showJoinQr = () => {
    if(state.mode!=='host' || !state.room || !isAuthorizedHost())return;
    closeJoinQr();
    const joinUrl=saveUrl(state.code,'player',state.demo);
    joinQrPreviousFocus=document.activeElement;
    const overlay=document.createElement('div');
    overlay.id='faison-join-overlay';
    overlay.style.cssText='position:fixed;inset:0;z-index:1500;background:rgba(5,19,31,.88);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="faison-join-title" aria-describedby="faison-join-description" style="width:min(100%,440px);max-height:90vh;overflow-y:auto;position:relative;background:#fffaf0;color:#193449;border:2px solid #efcc80;border-radius:20px;padding:24px;text-align:center;box-shadow:0 18px 70px rgba(0,0,0,.4)">
      <button data-action="close-join-qr" aria-label="Close join QR code" style="position:absolute;right:12px;top:10px;min-width:42px;min-height:42px;background:transparent;color:#193449;border:0;border-radius:8px;font-size:26px;cursor:pointer">×</button>
      <div class="eyebrow" style="color:#a53b43;margin-top:8px">FAISON THE DAY · YAY OR NAY?</div>
      <h2 id="faison-join-title" style="font-size:28px;margin:10px 0">Join the game!</h2>
      <p id="faison-join-description" style="color:#536878;font-size:14px;margin:0 0 14px">Scan with your phone camera, or enter the room code on the Game Center website.</p>
      <div class="qr" id="faison-join-popup-qr" style="width:174px;min-height:174px;border:1px solid #e1ddd1"></div>
      <div class="code" style="font-size:36px;color:#123e5d;letter-spacing:.12em;margin:12px 0">${esc(state.code)}</div>
      <p style="font-size:12px;color:#50677a;overflow-wrap:anywhere;margin:0 0 16px">${esc(joinUrl)}</p>
      <div class="stack" style="gap:9px">
        <button class="btn primary block" data-action="copy-join">Copy joining link</button>
        <button class="btn ghost block" data-action="copy-code" style="color:#193449;border-color:#b4b9bc">Copy room code</button>
        <button class="btn ghost block" data-action="close-join-qr" style="color:#193449;border-color:#b4b9bc">Close</button>
      </div>
      <p style="color:#536878;font-size:12px;margin:14px 0 0">Current question and votes continue in the background.</p>
    </section>`;
    overlay.addEventListener('click',e=>{if(e.target===overlay)closeJoinQr();});
    document.body.appendChild(overlay);
    createQr(joinUrl,'faison-join-popup-qr');
    overlay.querySelector('[data-action="close-join-qr"]')?.focus();
  };
  const renderPlayer = () => {
    const room=state.room;if(!room){app.innerHTML=shell(`${header('PLAYER')}<section class="panel narrow center"><h2>Room not found</h2><p>Check the six-character code and try again.</p><button class="btn primary" data-action="home">Return home</button></section>`);return;}
    // Keep the nickname input mounted during realtime updates and polling.
    // Rebuilding the form while someone types clears the field on mobile.
    if(!state.playerId && document.getElementById('nickname-form'))return;
    if(!state.playerId){app.innerHTML=shell(`${header('PLAYER')}<section class="panel light narrow"><div class="eyebrow" style="color:#a54248">FAISON THE DAY</div><h1 style="font-size:41px">You're invited!</h1><p class="muted">Welcome to <strong>Yay or Nay?</strong> Enter your first name or nickname so the host knows you're here.</p><form id="nickname-form" class="stack mt"><div class="field"><label for="nickname">Your name or nickname</label><input class="input" id="nickname" maxlength="24" autocomplete="nickname" placeholder="e.g. Auntie Joy" required></div><button class="btn primary block" type="submit">Join the family fun →</button></form><p class="note mt">ROOM ${esc(state.code)} · You don't need to download an app.</p></section>`);return;}
    const me=state.players.find(p=>p.id===state.playerId);
    const phase=room.phase;const my=myVote();
    let content='';
    if(phase==='lobby')content=`<section class="panel center narrow"><div class="spark">🎉</div><div class="eyebrow">YOU'RE IN!</div><h1 style="font-size:42px">Hey, ${esc(me?.display_name||'family')}!</h1><p class="muted">The host is getting everybody together.</p><div class="status mt">Waiting for game to begin…</div><p class="note mt">Keep this page open. Your first question will appear automatically.</p></section>`;
    else if(phase==='ended')content=`<section class="panel center narrow"><div class="spark">🎊</div><h1 style="font-size:42px">Thanks for playing!</h1><p>See you at the next Faison the Day!</p></section>`;
    else content=`<section class="panel narrow"><div class="flex between mb"><div class="section-label">QUESTION ${room.question_index+1} OF ${room.question_ids.length}</div><span class="status">${phase==='voting'?'● VOTING OPEN':phase==='locked'?'● VOTING CLOSED':'✦ REVEALED'}</span></div>${questionFrame()}${phase==='revealed'?results():phase==='voting'&&!my?`<div class="votebuttons"><button class="vote yay" data-action="yay"><span class="thumb">👍</span>YAY!</button><button class="vote nay" data-action="nay"><span class="thumb">👎</span>NAY!</button></div><p class="small muted center mt">Pick a side! You get one vote.</p>`:my?`<div class="vote-receipt"><div class="icon">${my.choice==='yay'?'👍':'👎'}</div><h3>You're on team ${my.choice.toUpperCase()}!</h3><p class="muted small">Your vote is locked in. Waiting for the host to reveal the results.</p></div>`:`<div class="vote-receipt"><div class="icon">🔒</div><h3>Voting has closed.</h3><p class="muted small">Get ready for the big reveal!</p></div>`}</section>`;
    app.innerHTML=shell(`${header('PLAYER · '+(state.demo?'DEMO':'LIVE'))}<div class="flex between mb"><span class="muted small">Playing as <strong>${esc(me?.display_name||'Guest')}</strong></span><span class="pill">ROOM ${esc(state.code)}</span></div>${content}<div class="footer">One vote, one opinion · Let the family decide</div>`);
  };
  const renderTv = () => {
    const r=state.room;
    const centerHead=`<div class="center"><div class="eyebrow">FAISON THE DAY PRESENTS</div><h1>Yay <span style="color:#d8dfb4">or</span> Nay?</h1><p class="subhead">Everybody has an opinion.</p></div>`;
    if(!r){app.innerHTML=shell(`${centerHead}<section class="panel center narrow"><h2>Room not found</h2><p>Check the link and try again.</p></section>`,'display-container');return;}
    if(r.phase==='lobby'){
      app.innerHTML=shell(`${centerHead}<section class="panel center mt"><div class="eyebrow">JOIN THE GAME</div><div class="code">${esc(state.code)}</div><div class="qr" id="qr"></div><p class="subhead">Open the joining link on your phone. ${state.players.length} ${state.players.length===1?'person has':'people have'} joined.</p><div class="chips mt" style="justify-content:center">${state.players.map(p=>`<span class="chip">${esc(p.display_name)}</span>`).join('')}</div><p class="muted small mt">Waiting for the host to start...</p></section>`,'display-container');createQr(saveUrl(state.code,'player',state.demo));return;
    }
    if(r.phase==='ended'){app.innerHTML=shell(`${centerHead}<section class="panel center mt"><div class="spark">🎉</div><h1>The family has spoken!</h1><p class="subhead">See you at the next game night.</p></section>`,'display-container');return;}
    app.innerHTML=shell(`${centerHead}<div class="flex between mb"><span class="pill">QUESTION ${r.question_index+1} / ${r.question_ids.length}</span><span class="status">${r.phase==='voting'?'● VOTING OPEN':r.phase==='locked'?'🔒 VOTING CLOSED':'✦ THE BIG REVEAL'}</span></div>${questionFrame()}<section class="panel mt">${r.phase==='revealed'?`<div class="eyebrow center">THE FAMILY HAS SPOKEN!</div>${results()}<h3 class="center">Now, who wants to defend that vote? 😂</h3>`:`<div class="center"><h2>${r.phase==='voting'?'Cast your votes!':'The results are locked in!'}</h2><p class="muted">${r.phase==='voting'?'Pick YAY or NAY on your phone.':'Get ready for the host to reveal the family verdict.'}</p></div>${progress()}`}</section><div class="footer">Faison the Day · It's all fun and games until someone says YAY</div>`,'display-container');
  };
  const render = () => {
    if(state.mode==='home')renderHome();
    else if(state.mode==='host')renderHost();
    else if(state.mode==='tv')renderTv();
    else renderPlayer();
  };
  const action = async (name, target) => {
    if(name==='home'){closeJoinQr();state.mode='home';state.code='';state.room=null;state.players=[];state.votes=[];state.playerId=null;state.showSkipped=false;history.pushState({},'','./');if(pollId)clearInterval(pollId);if(state.channel&&state.client)state.client.removeChannel(state.channel);render();return;}
    if(name==='length'){document.querySelectorAll('[data-action="length"]').forEach(el=>el.classList.toggle('chosen',el===target));return;}
    if(name==='create-demo'||name==='create-live'){
      const chosen=document.querySelector('.segment.chosen');const length=Number(chosen?.dataset.count||20);const shuffle=document.getElementById('shuffle')?.checked??true;
      if(name==='create-live'&&!configured)throw new Error('Set up Supabase first to activate live play.');
      await createRoom(name==='create-demo',length,shuffle);return;
    }
    if(name==='show-join-qr'){showJoinQr();return;}
    if(name==='close-join-qr'){closeJoinQr();return;}
    if(name==='copy-code'){await navigator.clipboard.writeText(state.code);toast('Room code copied!');return;}
    if(name==='copy-join'){await navigator.clipboard.writeText(saveUrl(state.code,'player',state.demo));toast('Joining link copied!');return;}
    if(name==='open-tv'||name==='open-player'){
      window.open(saveUrl(state.code,name==='open-tv'?'tv':'player',state.demo),'_blank','noopener');return;
    }
    if(name==='yay'||name==='nay'){await doVote(name);return;}
    if(name==='fake-votes'){await fakeVotes();return;}
    if(name==='view-skipped') {state.showSkipped=!state.showSkipped;render();return;}
    if(['begin','lock','reveal','next','skip','revisit','restore-skipped','end'].includes(name)){
      if(['skip','revisit','restore-skipped'].includes(name))await refresh(false);
      await hostChange(name,target?.dataset.qid);
      return;
    }
  };
  document.addEventListener('click', async event => {
    const target=event.target.closest('[data-action]');if(!target || state.busy)return;
    event.preventDefault();state.busy=true;
    try{await action(target.dataset.action,target);}catch(e){console.error(e);toast(e.message||'Something went wrong.');}
    finally{state.busy=false;}
  });
  document.addEventListener('submit',async event => {
    if(!['join-code-form','nickname-form'].includes(event.target.id))return;
    event.preventDefault();if(state.busy)return;state.busy=true;
    try{
      if(event.target.id==='join-code-form'){
        const code=document.getElementById('join-code').value.trim().toUpperCase();
        if(!/^[A-Z2-9]{6}$/.test(code))throw new Error('Enter a valid six-character room code.');
        const demo=Boolean(demoRoom(code));
        await visit(code,'player',demo);
      } else {await join(document.getElementById('nickname').value);}
    }catch(e){console.error(e);toast(e.message||'Something went wrong.');}
    finally{state.busy=false;}
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && document.getElementById('faison-join-overlay'))closeJoinQr();});
  window.addEventListener('storage', e => {
    if(e.key===demoKey&&state.demo&&state.code)refresh().catch(console.error);
  });
  window.addEventListener('popstate',()=>location.reload());
  (async()=>{
    try{
      if(state.code){app.innerHTML=htmlLoading('Connecting to your family game…');await refresh();watch();}
      else render();
    }catch(e){console.error(e);app.innerHTML=shell(header()+`<div class="panel narrow center"><h2>Couldn't connect</h2><p>${esc(e.message)}</p><button class="btn primary" data-action="home">Back to the Game Center</button></div>`);}
  })();
})();
