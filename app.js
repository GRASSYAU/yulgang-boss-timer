// =====================================================================
// 提醒設定
// =====================================================================

// 提醒門檻表：由早到晚排列，倒數每「走進」新的一格就提醒一次。
//   ms       剩餘時間小於等於多少毫秒，算是走進這一格
//   sound    要播哪一種嗶聲（對應下面的 ALERT_SOUNDS）
//   message  語音要念的句子
const ALERT_STAGES = [
    { ms: 15 * 60 * 1000, sound: '15min', message: name => `${name}將於15分鐘後重生` },
    { ms: 10 * 60 * 1000, sound: '10min', message: name => `${name}將於10分鐘後重生` },
    { ms:  5 * 60 * 1000, sound: '5min',  message: name => `${name}將於5分鐘後重生` },
    { ms:  0,             sound: 'spawn', message: name => `${name}已經重生！請前往擊殺` }
];

// 嗶聲表：每一種提醒音由一到多個「音」組成。
//   at    提醒開始後第幾秒響
//   dur   響多久（秒）
//   vol   起始音量（0～1），之後會漸弱到幾乎聽不見
//   freq  音高（Hz）；有 freq2 的話，會在第 freq2At 秒換成 freq2
const ALERT_SOUNDS = {
    '15min': [{ at: 0,    dur: 0.3, vol: 0.2, freq: 784 }],
    '10min': [{ at: 0,    dur: 0.3, vol: 0.2, freq: 880 }],
    '5min':  [{ at: 0,    dur: 0.2, vol: 0.2, freq: 1046 },
              { at: 0.25, dur: 0.2, vol: 0.2, freq: 1046 }],
    'spawn': [{ at: 0,    dur: 1.2, vol: 0.3, freq: 659.25, freq2: 987.77, freq2At: 0.4 }]
};

// 固定王重生後，「已重生」保留顯示多久才自動換成下一場（毫秒）
const FIXED_SPAWN_HOLD_MS = 3 * 60 * 1000;

// 一則提醒（嗶聲＋語音）最多等多久（毫秒）；超過就當作卡住，強制換下一則
const ALERT_TIMEOUT_MS = 15 * 1000;

// =====================================================================
// 狀態
// =====================================================================

let state = initialBossData.map((boss, index) => {
    let item = {
        ...boss,
        originalIndex: index,
        visible: true,
        targetTimestamp: null,
        inputH: "00",
        inputM: "00",
        alertStage: 0   // 提醒已經進行到 ALERT_STAGES 的第幾格（0 = 都還沒提醒，4 = 連重生都提醒過了）
    };
    if (boss.type === 'fixed') {
        setTarget(item, getCurrentFixedTarget(item, Date.now()));
    }
    return item;
});

let lastSortedOrder = "";

function initFilterControls() {
    const filterContainer = document.getElementById('filter-controls');
    filterContainer.innerHTML = '';
    state.forEach(boss => {
        let label = document.createElement('label');
        label.className = 'checkbox-label';
        // 控制面板的勾選文字保留簡稱即可，避免過長
        let shortName = boss.name.split(' ')[0];
        label.innerHTML = `
            <input type="checkbox" checked onchange="toggleBossVisibility(${boss.originalIndex}, this.checked)">
            ${shortName}
        `;
        filterContainer.appendChild(label);
    });
}

function toggleBossVisibility(originalIndex, isVisible) {
    let boss = state.find(b => b.originalIndex === originalIndex);
    if (boss) {
        boss.visible = isVisible;
        // 隱藏期間不會提醒；重新顯示時把提醒進度對齊到現在，才不會補念已經過了的門檻
        if (isVisible) syncAlertStage(boss, Date.now());
        lastSortedOrder = ""; 
        render();
    }
}

function isFixedDayActive(activeDays) {
    let today = new Date().getDay();
    return activeDays.includes(today);
}

// 找出 fromTimestamp 之後最近的一場固定時間。不給 fromTimestamp 就從現在開始找。
function getNextFixedTimestamp(fixedTimes, activeDays, fromTimestamp = Date.now()) {
    let now = new Date(fromTimestamp);
    let targetDate = new Date(now);
    
    for (let i = 0; i < 7; i++) {
        let checkDay = targetDate.getDay();
        if (activeDays.includes(checkDay)) {
            let currentTimeStr = (i === 0) ? (String(now.getHours()).padStart(2, '0') + ":" + String(now.getMinutes()).padStart(2, '0') + ":" + String(now.getSeconds()).padStart(2, '0')) : "00:00:00";
            
            let targetTimeToday = null;
            for (let tStr of fixedTimes) {
                if (tStr + ":00" > currentTimeStr) {
                    targetTimeToday = tStr;
                    break;
                }
            }

            if (targetTimeToday) {
                let [h, m] = targetTimeToday.split(':');
                targetDate.setHours(parseInt(h), parseInt(m), 0, 0);
                return targetDate.getTime();
            }
        }
        targetDate.setDate(targetDate.getDate() + 1);
        targetDate.setHours(0, 0, 0, 0);
    }
    return null;
}

// 固定王「現在該顯示哪一場」。
// 做法是把時間往回推 3 分鐘再找下一場：剛重生不到 3 分鐘的那一場還找得到（畫面顯示「已重生」），
// 超過 3 分鐘就會找到真正的下一場。
function getCurrentFixedTarget(boss, now) {
    return getNextFixedTimestamp(boss.fixedTimes, boss.activeDays, now - FIXED_SPAWN_HOLD_MS);
}

// 剩餘 remainMs 毫秒時，已經走進提醒門檻表的第幾格。
// 例：剩 12 分鐘 → 1（只過了 15 分那格）；剩 3 分鐘 → 3；已重生 → 4。
function countReachedStages(remainMs) {
    return ALERT_STAGES.filter(stage => remainMs <= stage.ms).length;
}

// 把提醒進度對齊到現在：已經到了的門檻都當作提醒過，之後不會補念。
function syncAlertStage(boss, now) {
    boss.alertStage = boss.targetTimestamp ? countReachedStages(boss.targetTimestamp - now) : 0;
}

// 設定一隻王的倒數目標時間（null 代表清除）。
// 所有「改目標時間」的地方都走這裡，提醒進度才會跟著對齊。
function setTarget(boss, timestamp) {
    boss.targetTimestamp = timestamp;
    syncAlertStage(boss, Date.now());
}

// =====================================================================
// 聲音：嗶聲（Web Audio API）＋語音（Speech Synthesis API）
// =====================================================================

// 全站共用的一個音效引擎（AudioContext）。
// 瀏覽器規定「使用者點過網頁」才能出聲，所以它剛建立時通常是 suspended（暫停），
// 要等 unlockSound() 在使用者互動時把它喚醒，才會變成 running（運作中）。
const audioCtx = createAudioContext();

const speechSupported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let selectedVoice = null;     // 目前使用的語音（null = 交給瀏覽器自己挑）
let currentUtterance = null;  // 正在念的句子。留著是為了避免它還沒念完就被瀏覽器回收，收不到「念完」的通知

// 提醒佇列：一則提醒 = 一組嗶聲 + 一句語音。同一秒有好幾則時會排隊，一則播完才播下一則。
const alertQueue = [];
let alertPlaying = false;

// ---- 音效引擎 ----

function createAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
        return new AudioContextClass();
    } catch (e) {
        console.error('無法建立音效引擎：', e);
        return null;
    }
}

function isSoundEnabled() {
    return audioCtx !== null && audioCtx.state === 'running';
}

// 喚醒音效引擎。一定要在使用者點擊或按鍵的當下呼叫，瀏覽器才會放行。
function unlockSound() {
    if (audioCtx && audioCtx.state !== 'running') {
        audioCtx.resume().catch(() => {});
    }
}

// ---- 嗶聲 ----

// 播放一個音。整個程式只有這裡會把聲音接到喇叭，所以不會再發生「忘了接」而沒聲音。
function playNote(startAt, note) {
    const oscillator = audioCtx.createOscillator();   // 振盪器：產生聲波
    const gainNode = audioCtx.createGain();           // 增益節點：控制音量
    const begin = startAt + note.at;
    const end = begin + note.dur;

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(note.freq, begin);
    if (note.freq2) {
        oscillator.frequency.setValueAtTime(note.freq2, begin + note.freq2At);
    }
    gainNode.gain.setValueAtTime(note.vol, begin);
    gainNode.gain.exponentialRampToValueAtTime(0.01, end);   // 漸弱

    oscillator.connect(gainNode);              // 振盪器 → 音量控制
    gainNode.connect(audioCtx.destination);    // 音量控制 → 喇叭
    oscillator.start(begin);
    oscillator.stop(end);
    return oscillator;
}

// 播放一種提醒音（由 ALERT_SOUNDS 裡的一到多個音組成），全部響完後呼叫 onEnded。
function playBeeps(soundName, onEnded) {
    const notes = ALERT_SOUNDS[soundName];
    if (!audioCtx || !notes) {
        onEnded();
        return;
    }

    const startAt = audioCtx.currentTime;
    let lastOscillator = null;
    let lastEnd = 0;
    notes.forEach(note => {
        const oscillator = playNote(startAt, note);
        if (note.at + note.dur >= lastEnd) {
            lastEnd = note.at + note.dur;
            lastOscillator = oscillator;
        }
    });
    lastOscillator.onended = onEnded;   // 最晚結束的那個音響完時通知
}

// ---- 語音 ----

// 挑選語音：固定用 Chrome 內建的女聲「Google 國語（臺灣）」。
// 其他瀏覽器（Edge、Firefox、Safari、手機）沒有這個語音，就依序退回系統的臺灣國語、其他國語，
// 至少還念得出來，不會整個沒有語音。
function pickVoice(voices) {
    const chinese = voices.filter(v => /^(zh|cmn|yue)/i.test(v.lang));
    const taiwan = chinese.filter(v => /^(zh|cmn)[-_](Hant[-_])?TW/i.test(v.lang));
    const mandarin = chinese.filter(v => !/HK|MO|yue/i.test(v.lang) && !/Cantonese|粵|粤/.test(v.name));
    return taiwan.find(v => v.name.startsWith('Google'))
        || taiwan[0]
        || mandarin[0]
        || chinese[0]
        || null;
}

// 讀取瀏覽器的語音清單、挑好要用的語音，並把名稱顯示在畫面上。
// 語音清單是非同步載入的，所以載好之後瀏覽器會再呼叫這個函式一次。
function refreshVoices() {
    selectedVoice = pickVoice(window.speechSynthesis.getVoices());
    document.getElementById('voice-name').textContent = '語音：' + (selectedVoice ? selectedVoice.name : '系統預設');
}

// 念一句話，念完（或失敗）後呼叫 onDone。
function speak(text, onDone) {
    if (!speechSupported) {
        onDone();
        return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
    } else {
        utterance.lang = 'zh-TW';
    }
    utterance.rate = 1;    // 語速（1 = 正常）
    utterance.pitch = 1;   // 音調（1 = 正常）
    utterance.onend = onDone;
    utterance.onerror = onDone;
    currentUtterance = utterance;
    window.speechSynthesis.speak(utterance);
}

// ---- 提醒佇列 ----

// 把一則提醒排進佇列。
function queueAlert(soundName, text) {
    alertQueue.push({ soundName, text });
    playNextAlert();
}

function playNextAlert() {
    if (alertPlaying || alertQueue.length === 0) return;
    alertPlaying = true;
    const current = alertQueue.shift();

    let beepDone = false;
    let speechDone = false;
    let finished = false;

    // 嗶聲和語音都結束，才算這一則播完，接著播下一則
    function finishIfBothDone() {
        if (finished || !beepDone || !speechDone) return;
        finished = true;
        clearTimeout(watchdog);
        alertPlaying = false;
        playNextAlert();
    }

    // 保險：萬一瀏覽器一直沒回報「播完了」（語音引擎偶爾會卡住），時間到就強制結束這一則，
    // 不然後面排隊的提醒會永遠等不到。
    const watchdog = setTimeout(() => {
        if (speechSupported) window.speechSynthesis.cancel();
        beepDone = true;
        speechDone = true;
        finishIfBothDone();
    }, ALERT_TIMEOUT_MS);

    try {
        playBeeps(current.soundName, () => { beepDone = true; finishIfBothDone(); });
    } catch (e) {
        console.error('嗶聲播放失敗：', e);
        beepDone = true;
    }
    try {
        speak(current.text, () => { speechDone = true; finishIfBothDone(); });
    } catch (e) {
        console.error('語音播放失敗：', e);
        speechDone = true;
    }
    finishIfBothDone();
}

// 倒數計時觸發的提醒都走這裡。
// 聲音還沒啟用就直接略過，不會留到啟用之後才補播一堆過期的提醒。
function announce(stage, bossName) {
    if (!isSoundEnabled()) return;
    queueAlert(stage.sound, stage.message(bossName));
}

// ---- 聲音設定面板 ----

function updateSoundStatus() {
    const statusEl = document.getElementById('sound-status');
    const buttonEl = document.getElementById('sound-button');

    if (!audioCtx) {
        statusEl.textContent = '🔇 聲音：此瀏覽器不支援';
        statusEl.className = 'sound-status off';
        buttonEl.disabled = true;
        return;
    }

    const enabled = isSoundEnabled();
    statusEl.textContent = enabled ? '🔊 聲音：已啟用' : '🔇 聲音：尚未啟用（請按「啟用聲音」）';
    statusEl.className = 'sound-status ' + (enabled ? 'on' : 'off');
    buttonEl.textContent = enabled ? '🔔 測試聲音' : '🔊 啟用聲音';

    // 手機版頁首的聲音開關
    const chipEl = document.getElementById('sound-chip');
    chipEl.textContent = enabled ? '🔊 聲音已開' : '🔇 啟用聲音';
    chipEl.className = 'sound-chip ' + (enabled ? 'on' : 'off');
}

// 「啟用聲音／測試聲音」按鈕：喚醒音效引擎，並實際播一次讓使用者確認聽得到。
function onSoundButtonClick() {
    unlockSound();
    if (speechSupported && !selectedVoice) refreshVoices();   // 語音清單可能還沒載好，再讀一次
    // 直接排進佇列，不經過 announce() 的檢查：這時引擎正在喚醒，馬上就會開始出聲
    queueAlert('5min', '聲音提醒已啟用');
}

function initSoundPanel() {
    document.getElementById('sound-button').addEventListener('click', onSoundButtonClick);
    document.getElementById('sound-chip').addEventListener('click', onSoundButtonClick);

    // 使用者只要點過網頁或按過鍵盤，就順便喚醒音效引擎（不一定要按「啟用聲音」按鈕）
    ['pointerup', 'touchend', 'click', 'keydown'].forEach(type => {
        document.addEventListener(type, unlockSound);
    });

    // 音效引擎的狀態一有變化（暫停 ↔ 運作中）就更新畫面
    if (audioCtx) audioCtx.addEventListener('statechange', updateSoundStatus);
    updateSoundStatus();

    if (speechSupported) {
        window.speechSynthesis.cancel();   // 清掉上次瀏覽殘留、還沒念完的語音
        window.speechSynthesis.onvoiceschanged = refreshVoices;
        refreshVoices();
    } else {
        document.getElementById('voice-name').textContent = '語音：此瀏覽器不支援（只有嗶聲）';
    }
}

function render() {
    const normalContainer = document.getElementById('normal-container');
    const fixedContainer = document.getElementById('fixed-container');

    let visibleState = state.filter(b => b.visible);

    let normalBosses = visibleState.filter(b => b.type !== 'fixed');
    let fixedBosses = visibleState.filter(b => b.type === 'fixed');

    const sortFunc = (a, b) => {
        let now = new Date().getTime();
        let diffA = a.targetTimestamp ? a.targetTimestamp - now : Infinity;
        let diffB = b.targetTimestamp ? b.targetTimestamp - now : Infinity;
        if (diffA !== diffB) return diffA - diffB;
        return a.originalIndex - b.originalIndex;
    };

    normalBosses.sort(sortFunc);
    fixedBosses.sort(sortFunc);

    let currentOrderStr = visibleState.map(b => `${b.originalIndex}_${b.targetTimestamp}`).join(',');
    
    if (currentOrderStr !== lastSortedOrder) {
        lastSortedOrder = currentOrderStr;
        normalContainer.innerHTML = '';
        fixedContainer.innerHTML = '';

        // 渲染左側循環王（雙欄）
        normalBosses.forEach((boss) => {
            let card = document.createElement('div');
            card.className = 'boss-card';
            card.id = `card_${boss.originalIndex}`;

            let timeDesc = boss.hours > 0 ? `${boss.hours}小時` : `${boss.minutes}分鐘`;
            if (boss.hours > 0 && boss.minutes > 0) timeDesc = `${boss.hours}小時${boss.minutes}分`;

            card.innerHTML = `
                <div class="boss-header">
                    <img src="${boss.img}" class="boss-avatar" alt="boss">
                    <div class="boss-info-container">
                        <div class="boss-title">
                            <span>${boss.name}</span>
                            <span class="badge small4s">1-4線 (${timeDesc})</span>
                        </div>
                    </div>
                </div>
                <div class="action-box">
                    <div class="row-line">
                        <span>⏱️ 剩餘：</span>
                        <div class="time-input-group">
                            <input type="text" class="time-input" id="remain_h_${boss.originalIndex}" value="${boss.inputH}" maxlength="2" inputmode="numeric" onchange="updateInputVal(${boss.originalIndex})">
                            <span class="time-separator">:</span>
                            <input type="text" class="time-input" id="remain_m_${boss.originalIndex}" value="${boss.inputM}" maxlength="2" inputmode="numeric" onchange="updateInputVal(${boss.originalIndex})">
                            <button onclick="setRemain(${boss.originalIndex})">帶入</button>
                            <button class="clear" onclick="clearDeath(${boss.originalIndex})">重置</button>
                        </div>
                    </div>
                </div>
                <div id="timer_${boss.originalIndex}" class="timer-display">等待狀態</div>
                <div id="next_${boss.originalIndex}" class="next-time"></div>
                <button id="btn_next_${boss.originalIndex}" class="next-round" onclick="nextRound(${boss.originalIndex})">⚔️ 王已死！進入下一輪</button>
            `;
            normalContainer.appendChild(card);
        });

        // 渲染右側固定王（單欄、較小）
        fixedBosses.forEach((boss) => {
            let card = document.createElement('div');
            card.className = 'boss-card fixed-card';
            card.id = `card_${boss.originalIndex}`;

            let subText = (boss.id === 'b_shishima') ? '四~日' : '每日';

            card.innerHTML = `
                <div class="boss-header">
                    <img src="${boss.img}" class="boss-avatar" alt="boss">
                    <div class="boss-info-container">
                        <div class="boss-title">
                            <span>${boss.name}</span>
                            <span class="badge fixed-spawn">${subText}</span>
                        </div>
                        <div class="boss-schedule">📅 ${boss.fixedTimes.join(', ')}</div>
                    </div>
                </div>
                <div id="timer_${boss.originalIndex}" class="timer-display">等待狀態</div>
                <div id="next_${boss.originalIndex}" class="next-time"></div>
                <button id="btn_next_${boss.originalIndex}" class="next-round" onclick="nextRound(${boss.originalIndex})">⚔️ 下一輪</button>
            `;
            fixedContainer.appendChild(card);
        });
    }

    updateTimers();
}

function updateInputVal(originalIndex) {
    let boss = state.find(b => b.originalIndex === originalIndex);
    if (boss) {
        let hEl = document.getElementById(`remain_h_${originalIndex}`);
        let mEl = document.getElementById(`remain_m_${originalIndex}`);
        if (hEl) boss.inputH = hEl.value.trim();
        if (mEl) boss.inputM = mEl.value.trim();
    }
}

function setRemain(originalIndex) {
    let boss = state.find(b => b.originalIndex === originalIndex);
    if (!boss) return;

    updateInputVal(originalIndex);

    let h = parseInt(boss.inputH) || 0;
    let m = parseInt(boss.inputM) || 0;

    let remainMs = (h * 3600 + m * 60) * 1000;
    setTarget(boss, new Date().getTime() + remainMs);
    lastSortedOrder = ""; 
    render(); 
}

function nextRound(originalIndex) {
    let boss = state.find(b => b.originalIndex === originalIndex);
    if (!boss) return;

    if (boss.type === 'fixed') {
        setTarget(boss, getNextFixedTimestamp(boss.fixedTimes, boss.activeDays));
    } else {
        // 循環王要 1-4 線全部打完才開始倒數，所以從「按下按鈕的這一刻」起算，
        // 而不是從上一次重生的時間起算。
        let intervalMs = (boss.hours * 3600 + boss.minutes * 60) * 1000;
        setTarget(boss, new Date().getTime() + intervalMs);
    }

    lastSortedOrder = ""; 
    render();
}

function clearDeath(originalIndex) {
    let boss = state.find(b => b.originalIndex === originalIndex);
    if (boss) {
        if (boss.type === 'fixed') {
            setTarget(boss, getNextFixedTimestamp(boss.fixedTimes, boss.activeDays));
        } else {
            setTarget(boss, null);
        }
        lastSortedOrder = ""; 
        render();
    }
}

function updateTimers() {
    let now = new Date().getTime();
    let needReorder = false;
    let dueAlerts = [];   // 這一輪要播的提醒。先收集起來，最後依緊急程度排好再播

    state.forEach((boss) => {
        if (!boss.visible) return;

        let timerEl = document.getElementById(`timer_${boss.originalIndex}`);
        let nextEl = document.getElementById(`next_${boss.originalIndex}`);
        let nextBtnEl = document.getElementById(`btn_next_${boss.originalIndex}`);
        if (!timerEl || !nextEl || !nextBtnEl) return;

        // 固定王：「已重生」顯示滿 3 分鐘後，自動換成下一場（不用再手動按「下一輪」）
        if (boss.type === 'fixed' && boss.targetTimestamp && now - boss.targetTimestamp >= FIXED_SPAWN_HOLD_MS) {
            setTarget(boss, getCurrentFixedTarget(boss, now));
        }

        if (boss.type === 'fixed' && boss.id === 'b_shishima' && !isFixedDayActive(boss.activeDays)) {
            timerEl.innerText = "💤 今日非開放日";
            timerEl.className = "timer-display idle";
            nextEl.innerText = "";
            nextBtnEl.style.display = "none";
            return;
        }

        if (!boss.targetTimestamp && boss.type !== 'fixed') {
            timerEl.innerHTML = '<span class="timer-label">狀態：</span>等待輸入時間';
            timerEl.className = "timer-display idle";
            nextEl.innerText = "";
            nextBtnEl.style.display = "none";
            return;
        }

        let targetDate = new Date(boss.targetTimestamp);
        let targetH = String(targetDate.getHours()).padStart(2, '0');
        let targetM = String(targetDate.getMinutes()).padStart(2, '0');
        let targetS = String(targetDate.getSeconds()).padStart(2, '0');
        nextEl.innerText = `📅 預計：${targetH}:${targetM}:${targetS}`;

        let diff = boss.targetTimestamp - now;

        // 倒數走進新的一格（15 分 → 10 分 → 5 分 → 重生）就提醒一次。
        // 如果一次跨過好幾格（例如電腦睡眠後醒來），只提醒最新的那一格。
        let reached = countReachedStages(diff);
        if (reached > boss.alertStage) {
            boss.alertStage = reached;
            dueAlerts.push({ stageIndex: reached - 1, bossName: boss.name });
            if (reached === ALERT_STAGES.length) needReorder = true;
        }

        if (diff <= 0) {
            timerEl.innerText = "🔥 已重生！";
            timerEl.className = "timer-display warning";
            nextBtnEl.style.display = "block";
        } else {
            nextBtnEl.style.display = "none";
            let totalSec = Math.floor(diff / 1000);

            let h = Math.floor(totalSec / 3600);
            let m = Math.floor((totalSec % 3600) / 60);
            let s = totalSec % 60;

            let timeStr = h > 0 ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
            
            if (totalSec <= 600) {
                timerEl.innerHTML = `<span class="timer-label">⚠️ 剩餘 </span>${timeStr}`;
                timerEl.className = "timer-display warning";
            } else {
                timerEl.innerHTML = `<span class="timer-label">⏳ 倒數：</span>${timeStr}`;
                timerEl.className = "timer-display";
            }
        }
    });

    // 同一秒有好幾隻王要提醒時，越接近重生的越先播（已重生 → 5 分 → 10 分 → 15 分）
    dueAlerts.sort((a, b) => b.stageIndex - a.stageIndex);
    dueAlerts.forEach(due => announce(ALERT_STAGES[due.stageIndex], due.bossName));

    // 定期檢查是否需要依照倒數時間重新排序
    let currentVisible = state.filter(b => b.visible);
    let normalBosses = currentVisible.filter(b => b.type !== 'fixed');
    const sortFunc = (a, b) => {
        let diffA = a.targetTimestamp ? a.targetTimestamp - now : Infinity;
        let diffB = b.targetTimestamp ? b.targetTimestamp - now : Infinity;
        if (diffA !== diffB) return diffA - diffB;
        return a.originalIndex - b.originalIndex;
    };
    let sortedNormal = [...normalBosses].sort(sortFunc);
    
    // 如果排序有變動，觸發重新渲染
    let newOrderStr = currentVisible.map(b => `${b.originalIndex}_${b.targetTimestamp}`).join(',');
    if (newOrderStr !== lastSortedOrder || needReorder) {
        render();
    }
}

// =====================================================================
// 手機版：底部分頁列、螢幕恆亮
// =====================================================================

// 底部分頁列：切換「計時」和「設定」。
// 做法是改 <body> 上的 data-tab，要顯示哪一區交給 style.css 決定。
function initTabs() {
    const buttons = document.querySelectorAll('.tab-button');
    buttons.forEach(button => {
        button.addEventListener('click', () => {
            document.body.dataset.tab = button.dataset.tab;
            buttons.forEach(b => b.classList.toggle('active', b === button));
            window.scrollTo(0, 0);
        });
    });
}

// ---- 螢幕恆亮（Screen Wake Lock API）----

let wakeLock = null;           // 瀏覽器給的「恆亮鎖」，拿著它螢幕就不會自動熄滅
let keepAwakeWanted = false;   // 使用者有沒有勾選螢幕恆亮

// 向瀏覽器申請恆亮鎖。成功回傳 true；被拒絕（例如手機開了省電模式）回傳 false。
// 申請需要一點時間，所以用 async／await 等它的結果。
async function requestWakeLock() {
    try {
        wakeLock = await navigator.wakeLock.request('screen');
        return true;
    } catch (e) {
        wakeLock = null;
        return false;
    }
}

function initWakeLock() {
    if (!('wakeLock' in navigator)) return;   // 瀏覽器不支援，就不顯示這個選項

    const toggle = document.getElementById('wake-toggle');
    const hint = document.getElementById('wake-hint');
    const defaultHint = hint.textContent;
    document.getElementById('wake-panel').classList.add('supported');

    toggle.addEventListener('change', async () => {
        keepAwakeWanted = toggle.checked;
        hint.textContent = defaultHint;

        if (!keepAwakeWanted) {
            if (wakeLock) wakeLock.release();
            wakeLock = null;
            return;
        }

        const ok = await requestWakeLock();
        if (!ok) {
            keepAwakeWanted = false;
            toggle.checked = false;
            hint.textContent = '無法啟用螢幕恆亮，可能是手機開了省電模式。';
        }
    });

    // 切到別的 App 或鎖定螢幕時，瀏覽器會自動收回恆亮鎖；回到這個畫面時要重新申請一次
    document.addEventListener('visibilitychange', () => {
        if (keepAwakeWanted && document.visibilityState === 'visible') {
            requestWakeLock();
        }
    });
}

// =====================================================================
// 啟動
// =====================================================================

initSoundPanel();
initTabs();
initWakeLock();
initFilterControls();
setInterval(updateTimers, 1000);
render();
