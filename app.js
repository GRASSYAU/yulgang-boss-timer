let state = initialBossData.map((boss, index) => {
    let initialTarget = null;
    if (boss.type === 'fixed') {
        initialTarget = getNextFixedTimestamp(boss.fixedTimes, boss.activeDays);
    }
    return {
        ...boss,
        originalIndex: index,
        visible: true,
        targetTimestamp: initialTarget,
        inputH: "00",
        inputM: "00",
        alert15Min: false,
        alert10Min: false, 
        alert5Min: false,  
        alertSpawn: false  
    };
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
        lastSortedOrder = ""; 
        render();
    }
}

function isFixedDayActive(activeDays) {
    let today = new Date().getDay();
    return activeDays.includes(today);
}

function getNextFixedTimestamp(fixedTimes, activeDays) {
    let now = new Date();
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

function speakMessage(text) {
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        let utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'zh-TW';
        
        // 抓取所有內建語音
        let voices = window.speechSynthesis.getVoices();
        
        // 嚴格篩選：必須是國語/中文（排除粵語 zh-HK 或 en 英文等），並且尋找男聲代號
        let mandarinMaleVoice = voices.find(v => 
            (v.lang === 'zh-CN' || v.lang === 'zh-TW' || v.lang === 'zh') && 
            !v.lang.includes('HK') && !v.name.includes('Cantonese') && 
            (v.name.includes('Yun') || v.name.includes('Male') || v.name.includes('Kangkang') || v.name.includes('Danny') || v.name.includes('David') || v.name.includes('Zhiwei'))
        );
        
        if (mandarinMaleVoice) {
            utterance.voice = mandarinMaleVoice;
        }

        utterance.rate = 0.8; 
        utterance.pitch = 0.7; // 男低音音調
        window.speechSynthesis.speak(utterance);
    }
}

// 確保語音清單載入完成
if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
    };
}

function playAlertSound(type, bossName) {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        oscillator.type = 'sine';
        let now = audioCtx.currentTime;

        if (type === '15min') {
            oscillator.frequency.setValueAtTime(784, now);
            gainNode.gain.setValueAtTime(0.2, now);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
            oscillator.start(now);
            oscillator.stop(now + 0.3);
            speakMessage(`${bossName}將於15分鐘後重生`);
        } else if (type === '10min') {
            oscillator.frequency.setValueAtTime(880, now);
            gainNode.gain.setValueAtTime(0.2, now);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
            oscillator.start(now);
            oscillator.stop(now + 0.3);
            speakMessage(`${bossName}將於10分鐘後重生`);
        } else if (type === '5min') {
            oscillator.frequency.setValueAtTime(1046, now);
            gainNode.gain.setValueAtTime(0.2, now);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
            setTimeout(() => {
                try {
                    const ctx2 = new (window.AudioContext || window.webkitAudioContext)();
                    const osc2 = ctx2.createOscillator();
                    const gain2 = ctx2.createGain();
                    osc2.type = 'sine';
                    osc2.frequency.setValueAtTime(1046, ctx2.currentTime);
                    gain2.gain.setValueAtTime(0.2, ctx2.currentTime);
                    gain2.gain.exponentialRampToValueAtTime(0.01, ctx2.currentTime + 0.2);
                    osc2.connect(gain2);
                    gain2.connect(ctx2.destination);
                    osc2.start();
                    osc2.stop(ctx2.currentTime + 0.2);
                } catch(err) {}
            }, 250);
            oscillator.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            oscillator.start(now);
            oscillator.stop(now + 0.2);
            speakMessage(`${bossName}將於5分鐘後重生`);
        } else if (type === 'spawn') {
            oscillator.frequency.setValueAtTime(659.25, now);
            oscillator.frequency.setValueAtTime(987.77, now + 0.4);
            gainNode.gain.setValueAtTime(0.3, now);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + 1.2);
            oscillator.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            oscillator.start(now);
            oscillator.stop(now + 1.2);
            speakMessage(`${bossName}已經重生！請前往擊殺`);
        }
    } catch (e) {
        console.log("音效或語音需要點擊網頁互動後才能啟用");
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
                            <input type="text" class="time-input" id="remain_h_${boss.originalIndex}" value="${boss.inputH}" maxlength="2" onchange="updateInputVal(${boss.originalIndex})">
                            <span class="time-separator">:</span>
                            <input type="text" class="time-input" id="remain_m_${boss.originalIndex}" value="${boss.inputM}" maxlength="2" onchange="updateInputVal(${boss.originalIndex})">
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
                <div class="boss-header" style="margin-bottom: 6px;">
                    <img src="${boss.img}" class="boss-avatar" alt="boss">
                    <div class="boss-info-container">
                        <div class="boss-title" style="margin-bottom: 3px;">
                            <span>${boss.name}</span>
                            <span class="badge fixed-spawn">${subText}</span>
                        </div>
                        <div style="font-size: 0.8em; color: #ffb74d;">📅 ${boss.fixedTimes.join(', ')}</div>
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
    boss.targetTimestamp = new Date().getTime() + remainMs;
    boss.alert15Min = false;
    boss.alert10Min = false;
    boss.alert5Min = false;
    boss.alertSpawn = false;
    lastSortedOrder = ""; 
    render(); 
}

function nextRound(originalIndex) {
    let boss = state.find(b => b.originalIndex === originalIndex);
    if (!boss) return;

    if (boss.type === 'fixed') {
        boss.targetTimestamp = getNextFixedTimestamp(boss.fixedTimes, boss.activeDays);
    } else {
        let intervalMs = (boss.hours * 3600 + boss.minutes * 60) * 1000;
        let baseTime = (boss.targetTimestamp && boss.targetTimestamp < new Date().getTime()) 
                     ? boss.targetTimestamp 
                     : new Date().getTime();

        boss.targetTimestamp = baseTime + intervalMs;
    }

    boss.alert15Min = false;
    boss.alert10Min = false;
    boss.alert5Min = false;
    boss.alertSpawn = false;
    lastSortedOrder = ""; 
    render();
}

function clearDeath(originalIndex) {
    let boss = state.find(b => b.originalIndex === originalIndex);
    if (boss) {
        if (boss.type === 'fixed') {
            boss.targetTimestamp = getNextFixedTimestamp(boss.fixedTimes, boss.activeDays);
        } else {
            boss.targetTimestamp = null;
        }
        boss.alert15Min = false;
        boss.alert10Min = false;
        boss.alert5Min = false;
        boss.alertSpawn = false;
        lastSortedOrder = ""; 
        render();
    }
}

function updateTimers() {
    let now = new Date().getTime();
    let needReorder = false;

    state.forEach((boss) => {
        if (!boss.visible) return;

        let timerEl = document.getElementById(`timer_${boss.originalIndex}`);
        let nextEl = document.getElementById(`next_${boss.originalIndex}`);
        let nextBtnEl = document.getElementById(`btn_next_${boss.originalIndex}`);
        if (!timerEl || !nextEl || !nextBtnEl) return;

        if (boss.type === 'fixed' && boss.id === 'b_shishima' && !isFixedDayActive(boss.activeDays)) {
            timerEl.innerText = "💤 今日非開放日";
            timerEl.className = "timer-display";
            nextEl.innerText = "";
            nextBtnEl.style.display = "none";
            return;
        }

        if (!boss.targetTimestamp && boss.type !== 'fixed') {
            timerEl.innerText = "狀態：等待輸入時間";
            timerEl.className = "timer-display";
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

        if (diff <= 0) {
            timerEl.innerText = "🔥 已重生！";
            timerEl.className = "timer-display warning";
            nextBtnEl.style.display = "block";

            if (!boss.alertSpawn) {
                boss.alertSpawn = true;
                playAlertSound('spawn', boss.name);
                needReorder = true;
            }
        } else {
            nextBtnEl.style.display = "none";
            let totalSec = Math.floor(diff / 1000);

            if (totalSec <= 900 && totalSec > 600 && !boss.alert15Min) {
                boss.alert15Min = true;
                playAlertSound('15min', boss.name);
            }
            if (totalSec <= 600 && totalSec > 300 && !boss.alert10Min) {
                boss.alert10Min = true;
                playAlertSound('10min', boss.name);
            }
            if (totalSec <= 300 && !boss.alert5Min) {
                boss.alert5Min = true;
                playAlertSound('5min', boss.name);
            }

            let h = Math.floor(totalSec / 3600);
            let m = Math.floor((totalSec % 3600) / 60);
            let s = totalSec % 60;

            let timeStr = h > 0 ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
            
            if (totalSec <= 600) {
                timerEl.innerText = `⚠️ 剩餘 ${timeStr}`;
                timerEl.className = "timer-display warning";
            } else {
                timerEl.innerText = `⏳ 倒數：${timeStr}`;
                timerEl.className = "timer-display";
            }
        }
    });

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

initFilterControls();
setInterval(updateTimers, 1000);
render();
