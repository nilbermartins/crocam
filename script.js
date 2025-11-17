// Variáveis Globais (Definidas no escopo global para serem acessíveis após o carregamento)
let interval;
let totalSegundos = 0;
let isRunning = false;
let isCountdown = true;
let lastTimestamp = 0; // Para correção de tempo no lado do Display

const database = firebase.database();
const timerRef = database.ref('timerState');

// Elementos do DOM (inicializados dentro da função para garantir que existem)
let display, startStopBtn, resetBtn, modeBtn, setTimerBtn, minutosInput, segundosInput, configPanel;

// --- Funções Auxiliares ---

/** Formata um total de segundos para MM:SS. */
function formatTime(totalSegs) {
    const total = Math.abs(Math.round(totalSegs));
    const minutos = String(Math.floor(total / 60)).padStart(2, '0');
    const segundos = String(total % 60).padStart(2, '0');
    return `${minutos}:${segundos}`;
}

/** Atualiza o display no HTML. */
function updateDisplay(time) {
    if (display) {
        display.textContent = formatTime(time);
    }
}

/** Configura o tempo inicial para o modo Regressivo. */
function setInitialTime() {
    if (minutosInput && segundosInput) {
        const min = parseInt(minutosInput.value) || 0;
        const sec = parseInt(segundosInput.value) || 0;
        totalSegundos = (min * 60) + sec;
    } else if (isCountdown) {
        // Padrão de 5 minutos se não tiver inputs (no Display)
        totalSegundos = 300; 
    } else {
        totalSegundos = 0;
    }
}

// --- Funções de Sincronização Firebase ---

/** * Envia o estado atual do timer para o Firebase (Apenas no Controller).
 * @param {boolean} forceRun - Força o estado running (para Start/Stop)
 */
function sendStateToFirebase(forceRun = isRunning) {
    if (!window.isController) return;

    timerRef.set({
        time: totalSegundos,
        running: forceRun,
        countdown: isCountdown,
        timestamp: new Date().getTime() // Marca o tempo do envio
    });
}

/** Inicia a escuta por mudanças no Firebase (Apenas no Display). */
function listenForFirebaseChanges() {
    if (window.isController) return;

    timerRef.on('value', (snapshot) => {
        const data = snapshot.val();
        if (!data) return;

        // Limpa qualquer timer local existente
        clearInterval(interval);
        isRunning = false; 

        // Atualiza o estado local
        isCountdown = data.countdown;
        lastTimestamp = data.timestamp;
        
        // Corrige o tempo de início para sincronizar
        let startTime = data.time;
        
        if (data.running) {
            // Se o timer estava rodando, calcula o tempo decorrido desde o envio
            const elapsedSeconds = (new Date().getTime() - lastTimestamp) / 1000;
            
            if (isCountdown) {
                // Diminui o tempo decorrido para o timer regressivo
                startTime -= elapsedSeconds;
                if (startTime < 0) startTime = 0; // Evita valores negativos
            } else {
                // Adiciona o tempo decorrido para o cronômetro progressivo
                startTime += elapsedSeconds;
            }

            // Inicia o timer localmente com o tempo corrigido
            startLocalTimer(startTime, isCountdown);
        } else {
            // Se não está rodando, apenas atualiza o tempo
            totalSegundos = startTime;
        }

        updateDisplay(totalSegundos);
    });
}

// --- Funções de Controle Local e Sincronização ---

/** Inicia a contagem localmente. */
function startLocalTimer(initialTime, isDown) {
    clearInterval(interval); // Garante que não há dois intervals rodando
    isRunning = true;
    totalSegundos = initialTime;

    interval = setInterval(() => {
        if (isDown) {
            totalSegundos -= 0.1; // Atualiza a cada 100ms
            if (totalSegundos <= 0) {
                totalSegundos = 0;
                clearInterval(interval);
                isRunning = false;
                // Se é controlador, pausa no Firebase. Se é Display, apenas para.
                if (window.isController) {
                    sendStateToFirebase(false); 
                }
            }
        } else {
            totalSegundos += 0.1;
        }
        updateDisplay(totalSegundos);
    }, 100);
}

/** Ação de Iniciar/Pausar (Apenas no Controller). */
function startStop() {
    if (!window.isController) return;

    if (isRunning) {
        // Pausar: Envia o tempo atual e o estado `false`
        clearInterval(interval);
        isRunning = false;
        startStopBtn.textContent = 'Continuar';
        startStopBtn.classList.add('paused');
        sendStateToFirebase(false); 
    } else {
        // Iniciar: Envia o tempo atual e o estado `true`
        if (isCountdown && totalSegundos <= 0) {
            setInitialTime(); // Define o tempo inicial se estiver zerado
        }
        startLocalTimer(totalSegundos, isCountdown);
        startStopBtn.textContent = 'Pausar';
        startStopBtn.classList.remove('paused');
        sendStateToFirebase(true); 
    }
}

/** Ação de Resetar (Apenas no Controller). */
function resetTimer() {
    if (!window.isController) return;
    
    clearInterval(interval);
    isRunning = false;
    startStopBtn.textContent = 'Iniciar';
    startStopBtn.classList.remove('paused');
    
    // Retorna ao tempo inicial configurado ou zera
    setInitialTime(); 
    updateDisplay(totalSegundos);
    
    sendStateToFirebase(false); // Envia o tempo resetado e o estado `false`
}

/** Define o tempo Regressivo (Apenas no Controller). */
function setTimer() {
    if (!window.isController) return;
    
    setInitialTime();
    updateDisplay(totalSegundos);
    
    // Se não estiver rodando, envia o novo tempo inicial
    if (!isRunning) {
        sendStateToFirebase(false);
    }
}

/** Alterna os modos (Apenas no Controller). */
function toggleMode() {
    if (!window.isController) return;
    
    isCountdown = !isCountdown;
    
    if (isCountdown) {
        modeBtn.textContent = 'Mudar para Cronômetro';
        configPanel.style.display = 'flex'; 
    } else {
        modeBtn.textContent = 'Mudar para Regressivo';
        configPanel.style.display = 'none'; 
    }
    
    resetTimer(); // Reseta para o novo modo e envia para o Firebase
}

// --- Função Principal de Inicialização ---

/** Inicializa os elementos e listeners dependendo da página. */
function initializeTimer() {
    display = document.getElementById('display');
    startStopBtn = document.getElementById('startStopBtn');
    resetBtn = document.getElementById('resetBtn');
    modeBtn = document.getElementById('modeBtn');
    setTimerBtn = document.getElementById('setTimerBtn');
    minutosInput = document.getElementById('minutosInput');
    segundosInput = document.getElementById('segundosInput');
    configPanel = document.getElementById('config-panel');
    
    if (window.isController) {
        // Se for a página de controle, configura os listeners de clique
        startStopBtn.addEventListener('click', startStop);
        resetBtn.addEventListener('click', resetTimer);
        modeBtn.addEventListener('click', toggleMode);
        setTimerBtn.addEventListener('click', setTimer);
        
        // Define o estado inicial e envia para o Firebase
        setInitialTime();
        toggleMode(); // Define como Regressivo e configura os botões
        sendStateToFirebase(false);

    } else {
        // Se for a página de display, apenas escuta o Firebase
        listenForFirebaseChanges();
    }
}

// A função 'initializeTimer' é chamada no final de cada arquivo HTML
// para garantir que a página está totalmente carregada.