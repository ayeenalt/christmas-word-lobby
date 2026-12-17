(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');
  const words = [
    {word:'angels',image:'angel.jpg'}, {word:'bells',image:'bells.jpg'},
    {word:'candy cane',image:'candy-cane.jpg'}, {word:'christmas',image:'christmas.jpg'},
    {word:'christmas tree',image:'christmas-tree.jpg'}, {word:'church',image:'church.jpg'},
    {word:'cookies',image:'cookies.jpg'}, {word:'milk',image:'milk.jpg'},
    {word:'elf',image:'elf.jpg'}, {word:'ornament',image:'ornament.jpg'},
    {word:'present',image:'present.jpg'}, {word:'reindeer',image:'reindeer.jpg'},
    {word:'santa claus',image:'santa-claus.jpg'}, {word:'snowman',image:'snowman.jpg'},
    {word:'star',image:'star.jpg'}
  ];
  const demo = Array.from({length:35},()=>({}));
  let latestRooms=demo;
  let rtdb=null, connected=false, session=null, roomUnsub=null, playerId=crypto.randomUUID(), currentStage=null, myGuest=1, gameRef=null, gameUnsub=null, gameData=null, mode='missing', scores=[0,0], round=1, toastTimer, advanceTimer=null, scheduledAdvance=0;
  let playerState=[];
  const query = new URLSearchParams(location.search);
  const token = query.get('session');
  const demoGuest = Number(query.get('guest'))===2 ? 2 : 1;
  function showToast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('visible'),2200)}
  function renderRooms(rooms=latestRooms){latestRooms=rooms;const grid=$('#stage-grid');grid.innerHTML='';let open=0,waiting=0,full=0;rooms.forEach((room,i)=>{const n=[room?.guest1,room?.guest2].filter(Boolean).length,el=document.createElement('button');el.className='stage-card '+(connected?(n===1?'waiting':n>=2?'full':''):'demo-mode');el.disabled=!connected||(connected&&n>=2)||(!session&&token);el.innerHTML=`<i class="status-dot"></i><span class="stage-name">Stage ${i+1}</span><span class="stage-status">${connected?`<strong>${Math.min(n,2)} / 2</strong> ${n===0?'Ready':n===1?'Waiting':'Full'}`:'Preview · room status offline'}</span>`;el.onclick=()=>joinStage(i+1);grid.append(el);if(n>=2)full++;else if(n===1)waiting++;else open++});$('#room-summary').textContent=connected?`${open} ready · ${waiting} waiting · ${full} full`:'Demo preview · Firebase required for live seat locks';document.getElementById('room-legend').classList.toggle('hidden',!connected);const banner=document.getElementById('connection-banner');if(banner)banner.classList.toggle('hidden',connected)}
  function renderResets(){const el=$('#reset-list');el.innerHTML='';for(let i=1;i<=35;i++){const b=document.createElement('button');b.className='reset-stage';b.textContent=`Stage ${i}`;b.onclick=()=>resetStage(i);el.append(b)}}
  async function initFirebase(){const c=window.FIREBASE_CONFIG||{};if(!window.firebase||!c.projectId||c.projectId==='YOUR_PROJECT'){connected=false;checkDemoSession();renderRooms();$('#connection-note').textContent='Demo mode · each screen is a local preview. Firebase is required to assign Guest 1/2, lock full rooms, and sync the race.';return}try{firebase.initializeApp(c);rtdb=firebase.database();connected=false;$('#connection-note').textContent='Connected · Guest 1/2 seats, scores, and room locks sync live.';listenRooms();await checkSession()}catch(e){console.error(e);connected=false;checkDemoSession();$('#connection-note').textContent='Firebase connection needs attention. Room seats and race progress require Firebase.';renderRooms()}}
  function listenRooms(){if(!rtdb)return;if(roomUnsub)roomUnsub();roomUnsub=rtdb.ref('rooms').on('value',snap=>{connected=true;const data=snap.val()||{}, rooms=Array.from({length:35},(_,i)=>data[i+1]||{});renderRooms(rooms)},error=>{connected=false;const banner=document.getElementById('connection-banner');if(banner)banner.textContent='Firebase denied room access. Publish the Realtime Database rules before guests join.';const note=document.getElementById('connection-note');if(note)note.textContent='Firebase denied room access. Publish the Realtime Database rules before guests join.';renderRooms()})}
  async function checkSession(){
    if(!token)return;
    if(!rtdb){expire();return}
    const sessionRef=rtdb.ref(`games/sessions/${token}`);
    try{
      const snap=await sessionRef.once('value'),data=snap.val();
      if(!data||data.active!==true||Number(data.expiresAt)<=Date.now()){expire();return}
      session={id:token,...data};
      renderRooms(latestRooms);
      setTimeout(()=>expire(),Math.min(Number(data.expiresAt)-Date.now()+100,2147483647));
      sessionRef.on('value',live=>{const current=live.val();if(!current||current.active!==true||Number(current.expiresAt)<=Date.now())expire()},()=>expire());
    }catch(error){expire()}
  }
  function checkDemoSession(){if(!token)return;const expires=Number(new URLSearchParams(location.search).get('expires'));if(!Number.isFinite(expires)||expires<=Date.now()){expire();return}session={id:token,active:true,demo:true,expiresAt:{toMillis:()=>expires}};setTimeout(()=>{if(session?.id===token)expire()},Math.min(expires-Date.now()+100,2147483647))}
  function expire(){session=null;$('#lobby-view').classList.add('hidden');$('#game-view').classList.add('hidden');$('#expired-view').classList.remove('hidden')}
  function wordsForStage(stage,roundNumber){const first=((stage-1)*2+(roundNumber-1)*2)%words.length;return [words[first],words[(first+1)%words.length]]}
  function makeHints(word,stage,roundNumber,idx,gameMode){if(gameMode!=='missing')return[];const alphabetic=word.split('').map((c,i)=>/[a-z]/.test(c)?i:-1).filter(i=>i>=0),seed=stage*17+roundNumber*31+idx*7;return alphabetic.slice().sort((a,b)=>((a*31+seed*17+a*seed)%97)-((b*31+seed*17+b*seed)%97)).slice(0,Math.ceil(alphabetic.length/2))}
  function makePlayerRound(stage,roundNumber,gameMode,idx){return{guessed:[],hints:makeHints(wordsForStage(stage,roundNumber)[idx].word,stage,roundNumber,idx,gameMode),wrong:0,done:false}}
  function makeGame(stage,roundNumber,gameMode,points=[0,0]){return{stage,round:roundNumber,mode:gameMode,scores:points.slice(),players:[makePlayerRound(stage,roundNumber,gameMode,0),makePlayerRound(stage,roundNumber,gameMode,1)]}}
  function drawPlayer(side,n,wordData,data){const {word,image}=wordData,idx=n-1,panel=$(`#player-${side}`),hints=new Set(data.hints||[]),guessed=new Set(data.guessed||[]),canPlay=myGuest===n&&!data.done;
    playerState[idx]={word,image,guessed,hints,wrong:data.wrong||0,done:Boolean(data.done)};panel.classList.toggle('view-only',myGuest!==n);
    panel.innerHTML=`<div class="player-head"><div class="player-label">Player ${n} <small>GUEST ${n}${myGuest===n?' · YOUR SIDE':' · LIVE OPPONENT'}</small></div><span class="score-pill">★ <b class="player-score">${scores[idx]||0}</b> points</span></div><div class="track"><span class="track-penguin">🐧</span><span class="track-count">${Math.max(0,6-(data.wrong||0))} tries</span><span class="track-fish">🐟</span></div><div class="clue-card"><img class="clue-image" src="assets/${image}" alt="Picture clue for ${word}"></div><div class="word-slots"></div><div class="answer-message"></div><div class="keyboard"></div>`;
    const slots=panel.querySelector('.word-slots');if(word.length>9)slots.classList.add('long-word');[...word].forEach((ch,i)=>{const el=document.createElement('span');el.className='letter-slot'+(ch===' '?' space':'')+(hints.has(i)?' hint':'');el.dataset.index=i;el.textContent=ch===' '?'':hints.has(i)||guessed.has(ch)?ch:'';slots.append(el)});
    const track=panel.querySelector('.track');track.style.setProperty('--chase',`${Math.min(data.wrong||0,6)*12}%`);if(mode==='missing')track.classList.add('hidden');
    const keyboard=panel.querySelector('.keyboard');letters.forEach(letter=>{const b=document.createElement('button');b.className='key';b.textContent=letter;b.setAttribute('aria-label',`Guess ${letter}`);const occurrences=[...word].map((c,i)=>c===letter?i:-1).filter(i=>i>=0);const fullyRevealed=occurrences.length>0&&occurrences.every(i=>hints.has(i)||guessed.has(letter));b.disabled=!canPlay||guessed.has(letter)||fullyRevealed;b.onclick=()=>guess(side,letter,b);keyboard.append(b)});
    const message=panel.querySelector('.answer-message');if(data.done){const won=[...word].every((c,i)=>c===' '||hints.has(i)||guessed.has(c));message.textContent=won?'🏁 Word solved! +1 point':`🐟 Out of chances · ${word}`;message.classList.toggle('missed',!won)}
  }
  function applyGame(data){if(!data||!currentStage)return;gameData=data;round=Number(data.round)||1;mode=data.mode||'missing';scores=Array.isArray(data.scores)?data.scores:[0,0];const pair=wordsForStage(currentStage,round);drawPlayer('one',1,pair[0],data.players?.[0]||makePlayerRound(currentStage,round,mode,0));drawPlayer('two',2,pair[1],data.players?.[1]||makePlayerRound(currentStage,round,mode,1));$('#game-stage-title').textContent=`Stage ${currentStage}`;$('#round-number').textContent=round;$('#team-score').textContent=`${scores[0]||0} – ${scores[1]||0}`;$('#competition-instructions').textContent=`Race! Guest ${myGuest} answers on the ${myGuest===1?'left':'right'}; first to solve earns a point.`;$$('.mode-button').forEach(x=>x.classList.toggle('selected',x.dataset.mode===mode));if(data.players?.length===2&&data.players.every(p=>p.done))scheduleRoundAdvance(round)}
  function startRound(){if(!currentStage)return;const data=makeGame(currentStage,round,mode,scores);gameData=data;applyGame(data)}
  function scheduleRoundAdvance(doneRound){if(scheduledAdvance===doneRound)return;scheduledAdvance=doneRound;clearTimeout(advanceTimer);advanceTimer=setTimeout(()=>{if(connected&&gameRef){gameRef.transaction(game=>{if(!game||game.round!==doneRound||!game.players?.every(p=>p.done))return;return makeGame(currentStage,doneRound%35+1,game.mode,game.scores||[0,0])})}else if(gameData?.round===doneRound&&gameData.players.every(p=>p.done)){round=doneRound%35+1;startRound()}},1800)}
  function guess(side,letter,button){const idx=side==='one'?0:1,s=playerState[idx];if(myGuest!==idx+1||!s||s.done)return;button.disabled=true;const matched=[...s.word].some((c,i)=>c===letter&&!s.hints.has(i));matched?button.classList.add('correct-flash'):button.classList.add('wrong-flash');playTone(matched);if(connected&&gameRef){gameRef.transaction(game=>{if(!game||game.round!==round||game.players[idx]?.done)return;const p=game.players[idx],word=wordsForStage(currentStage,game.round)[idx].word,guessed=new Set(p.guessed||[]),hints=new Set(p.hints||[]);if(guessed.has(letter)||[...word].every((c,i)=>c!==letter||hints.has(i)))return;p.guessed=[...guessed,letter];if(![...word].some((c,i)=>c===letter&&!hints.has(i))&&game.mode==='penguin')p.wrong=(p.wrong||0)+1;const solved=[...word].every((c,i)=>c===' '||hints.has(i)||(p.guessed||[]).includes(c));if(solved){p.done=true;game.scores=game.scores||[0,0];game.scores[idx]=(game.scores[idx]||0)+1}else if(game.mode==='penguin'&&p.wrong>=6)p.done=true;return game})}else{const next=JSON.parse(JSON.stringify(gameData)),p=next.players[idx],word=s.word,guessed=new Set(p.guessed||[]),hints=new Set(p.hints||[]);if(guessed.has(letter)||[...word].every((c,i)=>c!==letter||hints.has(i)))return;p.guessed=[...guessed,letter];if(![...word].some((c,i)=>c===letter&&!hints.has(i))&&next.mode==='penguin')p.wrong=(p.wrong||0)+1;const solved=[...word].every((c,i)=>c===' '||hints.has(i)||(p.guessed||[]).includes(c));if(solved){p.done=true;next.scores[idx]=(next.scores[idx]||0)+1}else if(next.mode==='penguin'&&p.wrong>=6)p.done=true;applyGame(next)}}
  function playTone(right){try{const ctx=new(window.AudioContext||window.webkitAudioContext)(),o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.type=right?'sine':'square';o.frequency.setValueAtTime(right?880:180,ctx.currentTime);if(right)o.frequency.exponentialRampToValueAtTime(1320,ctx.currentTime+.14);g.gain.setValueAtTime(.08,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.2);o.start();o.stop(ctx.currentTime+.2);o.onended=()=>ctx.close()}catch{}}
  async function joinStage(n){
    if(!connected||!rtdb){showToast("Live play is offline. Ask the host to finish Firebase setup.");return}
    if(token&&!session){expire();return}
    currentStage=n;round=1;mode='missing';scores=[0,0];scheduledAdvance=0;
    const roomRef=rtdb.ref(`rooms/${n}`);
    try{
      const result=await roomRef.transaction(room=>{
        room=room||{};
        let slot;
        if(room.guest1?.playerId===playerId)slot='guest1';
        else if(room.guest2?.playerId===playerId)slot='guest2';
        else if(!room.guest1)slot='guest1';
        else if(!room.guest2)slot='guest2';
        if(!slot)return;
        room[slot]={playerId,guest:slot==='guest1'?1:2,joinedAt:firebase.database.ServerValue.TIMESTAMP};
        return room;
      },undefined,false);
      if(!result.committed){currentStage=null;showToast('This stage is full (2/2). Choose another stage.');return}
      const room=result.snapshot.val()||{};
      myGuest=room.guest1?.playerId===playerId?1:2;
      const seatRef=roomRef.child(`guest${myGuest}`);
      try{await seatRef.onDisconnect().remove()}catch(error){await seatRef.remove();throw error}
      gameRef=rtdb.ref(`games/${n}`);
      await gameRef.transaction(game=>myGuest===1?makeGame(n,1,'missing',[0,0]):game||makeGame(n,1,'missing',[0,0]));
      if(gameUnsub)gameRef.off('value',gameUnsub);
      gameUnsub=gameRef.on('value',snap=>applyGame(snap.val()));
    }catch(error){currentStage=null;console.error('Stage join failed:',error);showToast(error?.code==='PERMISSION_DENIED'?'Firebase blocked the seat reservation. Publish the Realtime Database rules.':`Could not join stage: ${error?.message||'connection error'}`);return}
    $('#lobby-view').classList.add('hidden');$('#game-view').classList.remove('hidden');document.documentElement.requestFullscreen?.().catch(()=>{});
  }
  async function leaveGame(){if(gameRef&&gameUnsub)gameRef.off('value',gameUnsub);gameUnsub=null;gameRef=null;gameData=null;if(connected&&currentStage)await rtdb.ref(`rooms/${currentStage}/guest${myGuest}`).remove().catch(()=>{});currentStage=null;$('#game-view').classList.add('hidden');$('#lobby-view').classList.remove('hidden');if(document.fullscreenElement)document.exitFullscreen?.()}
  async function changeMode(nextMode){if(connected&&gameRef){await gameRef.transaction(game=>{if(!game)return;return makeGame(currentStage,game.round,nextMode,game.scores||[0,0])})}else if(gameData){applyGame(makeGame(currentStage,round,nextMode,scores))}}
  function defaultExpiry(){const d=new Date(Date.now()+60*60*1000);d.setMinutes(Math.ceil(d.getMinutes()/5)*5,0,0);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
  async function createSession(){
    const raw=$('#duration').value,expiresAt=new Date(raw);
    if(!raw||Number.isNaN(+expiresAt)||expiresAt<=new Date()){showToast('Choose an end time in the future.');return}
    if(!connected||!rtdb){showToast('Firebase is not connected. The host cannot create a live session yet.');return}
    const id=crypto.randomUUID(),expiresMs=+expiresAt;
    try{
      await rtdb.ref(`games/sessions/${id}`).set({active:true,createdAt:firebase.database.ServerValue.TIMESTAMP,expiresAt:expiresMs});
      session={id,active:true,expiresAt:{toMillis:()=>expiresMs}};
      showActiveSession(expiresAt);
    }catch(error){console.error(error);showToast('Could not create session. Check Realtime Database rules.');}
  }
  function showActiveSession(expiry){$('#host-setup').classList.add('hidden');$('#session-active').classList.remove('hidden');$('#session-expiry').textContent=`Ends ${expiry.toLocaleString()}`;const url=new URL(location.href);url.search='';url.searchParams.set('session',session.id);if(session.demo)url.searchParams.set('expires',String(+expiry));$('#session-link').value=url.href;$('#qr-code').innerHTML='';if(window.QRCode)new QRCode($('#qr-code'),{text:url.href,width:100,height:100,colorDark:'#352a26',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});}
  async function openHost(){
    renderResets();$('#host-modal').classList.remove('hidden');
    if(!connected||!rtdb)return;
    try{
      const snap=await rtdb.ref('games/sessions').once('value'),all=snap.val()||{};
      const active=Object.entries(all).filter(([,value])=>value?.active===true&&Number(value.expiresAt)>Date.now()).sort((a,b)=>Number(b[1].createdAt||0)-Number(a[1].createdAt||0));
      if(active.length){const[id,data]=active[0];session={id,...data,expiresAt:{toMillis:()=>Number(data.expiresAt)}};showActiveSession(new Date(Number(data.expiresAt)))}
    }catch(error){showToast('Cannot read sessions. Check Realtime Database rules.')}
  }
  async function endSession(){
    if(!session)return;
    try{if(rtdb)await rtdb.ref(`games/sessions/${session.id}`).update({active:false,endedAt:firebase.database.ServerValue.TIMESTAMP})}
    catch(error){showToast('Could not end session. Check Realtime Database rules.');return}
    session=null;$('#session-active').classList.add('hidden');$('#host-setup').classList.remove('hidden');showToast('Session ended. Guest links are now expired.')
  }
  async function resetStage(n){if(connected){await rtdb.ref(`rooms/${n}`).remove();await rtdb.ref(`games/${n}`).remove()}else demo[n-1]={};if(currentStage===n)await leaveGame();showToast(`Stage ${n} cleared.`)}
async function resetAll(){if(connected){await rtdb.ref('rooms').remove();await Promise.all(Array.from({length:35},(_,i)=>rtdb.ref(`games/${i+1}`).remove()))}renderRooms();showToast('All stages cleared.')}
  $('#host-open').onclick=openHost;$('#host-close').onclick=()=>$('#host-modal').classList.add('hidden');$('#host-modal').onclick=e=>{if(e.target.id==='host-modal')$('#host-modal').classList.add('hidden')};$('#duration').value=defaultExpiry();$('#start-session').onclick=createSession;$('#end-session').onclick=endSession;$('#copy-link').onclick=async()=>{await navigator.clipboard.writeText($('#session-link').value);showToast('Student link copied.')};$('#reset-all').onclick=resetAll;$('#leave-game').onclick=leaveGame;$('#fullscreen-button').onclick=()=>document.fullscreenElement?document.exitFullscreen?.():document.documentElement.requestFullscreen?.();$$('.mode-button').forEach(b=>b.onclick=()=>changeMode(b.dataset.mode));
  initFirebase();
})();

