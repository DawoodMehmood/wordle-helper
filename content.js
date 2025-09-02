// === content.js ===
// Always-visible Random 10 / Read & Suggest / Enter
// NEW: 3s delayed refresh after Enter + active-button highlighting

/* ----------------- tiny helpers ----------------- */
const q  = (sel, root=document) => root.querySelector(sel);
const qa = (sel, root=document) => Array.from(root.querySelectorAll(sel));
const isDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

/* ----------------- Wordle readers ---------------- */
function getRows() {
  return qa('#wordle-app-game [role="group"][aria-label^="Row"]');
}
function getTilesInRow(rowEl) {
  return qa('[data-testid="tile"]', rowEl);
}
function readTileEl(tileEl, rowIndex, idxInRow) {
  const letter = (tileEl.textContent || '').trim().toLowerCase();
  const state  = tileEl.getAttribute('data-state') || '';
  return { letter, state, idx: idxInRow, rowIndex };
}
function readBoard() {
  return getRows().map((rowEl, rIdx) =>
    getTilesInRow(rowEl).map((t, cIdx) => readTileEl(t, rIdx, cIdx))
  );
}
function isFinalizedRow(row) {
  return row.length === 5 && row.every(t => ['absent','present','correct'].includes(t.state));
}
function buildConstraints(rows) {
  const positions = [null, null, null, null, null];
  const notAt = [[], [], [], [], []];
  const minCounts = {};
  const maxCounts = {};
  const banned = [];
  const pushUnique = (arr, ch) => { if (!arr.includes(ch)) arr.push(ch); };

  rows.forEach(row => {
    if (row.length !== 5) return;
    if (!isFinalizedRow(row)) return;

    const rowPosCounts = {};
    row.forEach(({letter, state}) => {
      if (!letter) return;
      if (state === 'correct' || state === 'present') {
        rowPosCounts[letter] = (rowPosCounts[letter] || 0) + 1;
      }
    });

    row.forEach(({letter, state, idx}) => {
      if (!letter) return;
      if (state === 'correct') positions[idx] = letter;
      if (state === 'present') pushUnique(notAt[idx], letter);
    });

    Object.entries(rowPosCounts).forEach(([ch, cnt]) => {
      minCounts[ch] = Math.max(minCounts[ch] || 0, cnt);
    });

    row.forEach(({letter, state}) => {
      if (!letter || state !== 'absent') return;
      if ((minCounts[letter] || 0) === 0) {
        if (!banned.includes(letter)) banned.push(letter);
        maxCounts[letter] = 0;
      } else {
        maxCounts[letter] = Math.max(maxCounts[letter] || 0, minCounts[letter]);
      }
    });
  });

  return { positions, notAt, minCounts, maxCounts, banned };
}

/* ----------------- typing (NO Enter) ---------------- */
function pressKey(ch) {
  const key = ch.toLowerCase();
  const btn = q(`.Keyboard-module_keyboard__uYuqf [data-key="${key}"]`);
  if (btn && !btn.disabled) btn.click();
}
function pressBackspace() {
  const btn = q(`.Keyboard-module_keyboard__uYuqf [data-key="←"]`);
  if (btn && !btn.disabled) btn.click();
}
function pressEnter() {
  const btn = q(`.Keyboard-module_keyboard__uYuqf [data-key="↵"]`);
  if (btn && !btn.disabled) btn.click();
}
function clearCurrentRow() { for (let i = 0; i < 5; i++) pressBackspace(); }
function typeLettersReplacing(word) {
  clearCurrentRow();
  const letters = word.trim().toLowerCase().split('');
  let i = 0;
  const interval = setInterval(() => {
    if (i < letters.length) pressKey(letters[i++]);
    else clearInterval(interval);
  }, 35);
}

/* ----------------- cache ----------------- */
const CACHE_KEY = 'wordle_cache';
const UI_KEY    = 'wordle_ui_state';
const saveCache = (payload) => chrome.storage.session.set({ [CACHE_KEY]: payload });
const loadCache = () => new Promise(res => chrome.storage.session.get([CACHE_KEY], d => res(d[CACHE_KEY] || null)));
const saveUI    = (payload) => chrome.storage.session.set({ [UI_KEY]: payload });
const loadUI    = () => new Promise(res => chrome.storage.session.get([UI_KEY], d => res(d[UI_KEY] || null)));

/* ----------------- UI elements ----------------- */
let fab, panel, listEl, countEl, randomBtn, suggestBtn, enterBtn, closeBtn;
let lastWords = null;
let activeList = 'suggest'; // 'random' | 'suggest'
let enterRefreshTimer = null;

function styleBtnBase(btn) {
  Object.assign(btn.style, {
    padding: '6px 10px', borderRadius: '8px',
    cursor: 'pointer', fontSize: '12px', transition: 'background .15s,color .15s,border-color .15s'
  });
}
function styleBtnInactive(btn) {
  btn.style.background = isDark() ? '#26262a' : '#fff';
  btn.style.color = isDark() ? '#eaeaea' : '#111';
  btn.style.border = `1px solid ${isDark() ? '#333' : '#ddd'}`;
}
function styleBtnActive(btn) {
  btn.style.background = '#1b63c6';
  btn.style.color = '#fff';
  btn.style.border = '1px solid #1b63c6';
}
function updateActiveButtons() {
  // highlight which list is being shown
  if (activeList === 'random') {
    styleBtnActive(randomBtn); styleBtnInactive(suggestBtn);
  } else {
    styleBtnActive(suggestBtn); styleBtnInactive(randomBtn);
  }
  // Enter is never "active"
  styleBtnInactive(enterBtn);
}

function enableDrag(node, onStop) {
  let startX=0,startY=0,origRight=0,origTop=0, moving=false;
  node.addEventListener('mousedown', (e) => {
    moving = true; node.__dragging = false;
    startX = e.clientX; startY = e.clientY;
    const rect = node.getBoundingClientRect();
    origRight = window.innerWidth - rect.right;
    origTop   = rect.top;
    node.style.cursor = 'grabbing';
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!moving) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) node.__dragging = true;
    node.style.right = `${Math.max(0, origRight - dx)}px`;
    node.style.top   = `${Math.max(0, origTop   + dy)}px`;
  });
  window.addEventListener('mouseup', () => {
    if (!moving) return;
    moving = false; node.style.cursor = 'grab';
    const rect = node.getBoundingClientRect();
    const fabX = window.innerWidth - rect.right;
    const fabY = rect.top;
    onStop && onStop(fabX, fabY);
  });
}

function injectUI() {
  if (q('#wordle-helper-fab')) return;

  // FAB (top-right, slightly down)
  fab = document.createElement('div');
  fab.id = 'wordle-helper-fab';
  fab.textContent = 'W';
  Object.assign(fab.style, {
    position: 'fixed', right: '20px', top: '120px', zIndex: '2147483647',
    width: '40px', height: '40px', borderRadius: '20px',
    background: '#1b63c6', color: 'white', display: 'flex',
    alignItems: 'center', justifyContent: 'center', fontWeight: '800',
    fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
    boxShadow: '0 6px 16px rgba(0,0,0,.25)', cursor: 'grab', userSelect: 'none'
  });

  // Panel
  panel = document.createElement('div');
  panel.id = 'wordle-helper-panel';
  Object.assign(panel.style, {
    position: 'fixed', right: '20px', top: '180px', width: '320px', height: '60vh',
    background: isDark() ? '#161618' : 'white', color: isDark() ? '#eaeaea' : '#111',
    zIndex: '2147483647', border: `1px solid ${isDark() ? '#333' : '#ddd'}`,
    borderRadius: '10px', boxShadow: '0 12px 30px rgba(0,0,0,.2)',
    display: 'none', overflow: 'hidden'
  });

  const wrap = document.createElement('div');
  Object.assign(wrap.style, { display: 'flex', flexDirection: 'column', height: '100%' });

  // Header (centered title + close)
  const header = document.createElement('div');
  Object.assign(header.style, {
    position: 'relative',
    padding: '10px 36px 4px',
    borderBottom: `1px solid ${isDark() ? '#333' : '#eee'}`,
    background: isDark() ? '#1e1e21' : '#fafafa',
    textAlign: 'center'
  });
  const title = document.createElement('div');
  title.textContent = 'Wordle Helper';
  Object.assign(title.style, { fontWeight: '800', fontSize: '14px' });
  closeBtn = document.createElement('button');
  closeBtn.textContent = 'X';
  styleBtnBase(closeBtn); styleBtnInactive(closeBtn);
  Object.assign(closeBtn.style, {
    position: 'absolute', top: '6px', right: '6px', width: '32px', padding: '0', fontWeight: '900'
  });

  // Buttons row (ALWAYS visible)
  const btnRow = document.createElement('div');
  Object.assign(btnRow.style, {
    display: 'flex', gap: '8px', justifyContent: 'center', alignItems: 'center',
    padding: '6px 8px', flexWrap: 'wrap'
  });
  randomBtn = document.createElement('button'); randomBtn.textContent = 'Random 10'; styleBtnBase(randomBtn);
  suggestBtn= document.createElement('button'); suggestBtn.textContent= 'Read & Suggest'; styleBtnBase(suggestBtn);
  enterBtn  = document.createElement('button'); enterBtn.textContent  = 'Enter'; styleBtnBase(enterBtn);
  // initial visual states
  styleBtnActive(suggestBtn);
  styleBtnInactive(randomBtn);
  styleBtnInactive(enterBtn);

  countEl   = document.createElement('span');
  Object.assign(countEl.style, { marginLeft: '8px', fontSize: '12px', color: isDark() ? '#aaa' : '#666' });

  const body = document.createElement('div');
  Object.assign(body.style, { flex: '1', overflow: 'auto', padding: '8px' });
  listEl = document.createElement('div');
  body.appendChild(listEl);

  header.append(title, closeBtn);
  btnRow.append(randomBtn, suggestBtn, enterBtn, countEl);
  wrap.append(header, btnRow, body);
  panel.appendChild(wrap);
  document.documentElement.append(fab, panel);

  // Interactions
  enableDrag(fab, (x,y)=>saveUI({open:panel.style.display!=='none',fabX:x,fabY:y}));
  fab.addEventListener('click', ()=>{
    if (fab.__dragging) return;
    const opening = panel.style.display === 'none';
    togglePanel();
    if (opening) {
        const hasAttempt = readBoard().some(row => isFinalizedRow(row));
        if (hasAttempt) {
            activeList = 'suggest';
            updateActiveButtons();
            computeAndRender().catch(()=>{});
        } else {
            activeList = 'random';
            updateActiveButtons();
            onRandomClick().catch(()=>{});
        }
    }
  });
  closeBtn.onclick = ()=>{ panel.style.display='none'; saveUIState(); };

  randomBtn.onclick = async () => {
    activeList = 'random';
    updateActiveButtons();
    await onRandomClick();
  };
  suggestBtn.onclick= async () => {
    activeList = 'suggest';
    updateActiveButtons();
    await computeAndRender();
  };
  enterBtn.onclick  = () => {
    pressEnter();
    // debounce: refresh suggestions 3s after Enter as a fallback (tiles flipping time)
    if (enterRefreshTimer) clearTimeout(enterRefreshTimer);
    enterRefreshTimer = setTimeout(() => {
      activeList = 'suggest';
      updateActiveButtons();
      computeAndRender().catch(()=>{});
    }, 2000);
  };
}

function togglePanel(open) {
  const willOpen = open==null ? panel.style.display==='none' : open;
  panel.style.display = willOpen ? 'block' : 'none';
  saveUIState();
}
function saveUIState() {
  const rect = fab.getBoundingClientRect();
  saveUI({ open: panel.style.display!=='none', fabX: window.innerWidth-rect.right, fabY: rect.top });
}

/* ----------------- rendering ----------------- */
function setCount(total, showing) {
  countEl.textContent = total ? `(${showing}/${total})` : '';
}
function render(words, meta={}) {
  lastWords = words.slice();
  listEl.innerHTML = '';
  setCount(meta.total ?? words.length, meta.showing ?? words.length);

  if (!words.length) {
    const p = document.createElement('div');
    p.textContent = meta.emptyMsg || 'No matches yet — try a different guess.';
    p.style.fontSize = '13px';
    listEl.appendChild(p);
    return;
  }
  for (const w of words) {
    const row = document.createElement('div');
    Object.assign(row.style, {
      display:'flex', justifyContent:'space-between', alignItems:'center',
      padding:'6px 8px', border:`1px solid ${isDark() ? '#333' : '#eee'}`, borderRadius:'8px', marginBottom:'6px',
      fontFamily:'system-ui,-apple-system,Segoe UI,Roboto,sans-serif'
    });
    const word = document.createElement('span');
    word.textContent = w.toUpperCase();
    word.style.fontWeight = '800';
    word.style.letterSpacing = '.08em';

    const fill = document.createElement('a');
    fill.href = '#';
    fill.textContent = 'fill ▶';
    fill.style.fontSize = '12px';
    fill.style.color = '#1b63c6';
    fill.onclick = (e)=>{ e.preventDefault(); typeLettersReplacing(w); };

    row.append(word, fill);
    listEl.appendChild(row);
  }
}

/* ----------------- compute ----------------- */
async function computeAndRender() {
  const rows = readBoard();
  const constraints = buildConstraints(rows);
  const words = await window.wordleSuggest(constraints);
  render(words, { total: words.length, showing: words.length });
  saveCache({ words, constraints, ts: Date.now(), url: location.href, mode: 'suggest' });
}
async function onRandomClick() {
  const words = await window.wordleSuggest({
    positions:[null,null,null,null,null], notAt:[[],[],[],[],[]], minCounts:{}, maxCounts:{}, banned:[]
  });
  const ten = sample(words, 10);
  render(ten, { total: words.length, showing: ten.length, emptyMsg: 'Click Random 10 for ideas.' });
  saveCache({ words: ten, constraints: null, ts: Date.now(), url: location.href, mode: 'random' });
}
function sample(arr,n){ const a=arr.slice(); for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]];} return a.slice(0,n); }

/* ----------------- observe flips: auto-refresh suggestions ----------------- */
let lastFinalizedCount = 0;
function onBoardMutate() {
  const rows = readBoard();
  const finalized = rows.filter(isFinalizedRow).length;
  if (finalized !== lastFinalizedCount) {
    lastFinalizedCount = finalized;
    // Row submitted/judged → refresh suggestions automatically
    if (panel.style.display !== 'none') {
      activeList = 'suggest';
      updateActiveButtons();
      computeAndRender().catch(()=>{});
    }
  }
}

/* ----------------- boot ----------------- */
(async function boot(){
  injectUI();

  // restore placement / open state
  const ui = await loadUI();
  if (ui) {
    if (typeof ui.fabX === 'number') fab.style.right = `${ui.fabX}px`;
    if (typeof ui.fabY === 'number') fab.style.top   = `${ui.fabY}px`;
    if (ui.open) {
        togglePanel(true);
        const hasAttempt = readBoard().some(row => isFinalizedRow(row));
        if (hasAttempt) {
            activeList = 'suggest';
            updateActiveButtons();
            computeAndRender().catch(()=>{});
        } else {
            activeList = 'random';
            updateActiveButtons();
            onRandomClick().catch(()=>{});
        }
    }
  }

  // Observe board for flips (to auto-refresh suggestions after submissions)
  const board = q('#wordle-app-game .Board-module_board__jeoPS') || q('#wordle-app-game');
  if (board) {
    new MutationObserver(onBoardMutate)
      .observe(board, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['data-state'] });
    // seed count
    lastFinalizedCount = readBoard().filter(isFinalizedRow).length;
  }
})();
