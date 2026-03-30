(function() {
    let questions = [];
    let currentIndex = parseInt(localStorage.getItem('currentIndex')) || 0;
    let currentAnswer = '';
    let answerChars = [];   // array of {char, revealed, guessed}
    let revealTimer = null;
    let revealCount = 0;
    let score = parseInt(localStorage.getItem('score')) || 0;
    let locked = false;     // prevent input during transitions
    let unansweredCount = 0;
    const AFK_THRESHOLD = 5;

    const REVEAL_INTERVAL = 15000; // 15 seconds
    const WRONG_DISPLAY_MS = 2000;
    const NEXT_QUESTION_DELAY = 3000;

    function saveProgress() {
        localStorage.setItem('score', score);
        localStorage.setItem('currentIndex', currentIndex);
    }

    // DOM elements
    const loadingEl = document.getElementById('loading');
    const gameEl = document.getElementById('game');
    const questionIdEl = document.getElementById('questionId');
    const scoreEl = document.getElementById('score');
    const timerBarEl = document.getElementById('timerBar');
    const questionTextEl = document.getElementById('questionText');
    const answerAreaEl = document.getElementById('answerArea');
    const hintTextEl = document.getElementById('hintText');
    const answerInputEl = document.getElementById('answerInput');
    const submitBtnEl = document.getElementById('submitBtn');
    const afkOverlayEl = document.getElementById('afkOverlay');
    const afkResumeEl = document.getElementById('afkResume');
    const reportBtnEl = document.getElementById('reportBtn');
    const reportOverlayEl = document.getElementById('reportOverlay');
    const reportQuestionIdEl = document.getElementById('reportQuestionId');
    const reportConfirmEl = document.getElementById('reportConfirm');
    const reportCancelEl = document.getElementById('reportCancel');

    // Decrypt AES (OpenSSL-compatible, CryptoJS default)
    function decrypt(ciphertext, questionId) {
        const passphrase = 'Quizowagra' + questionId;
        const decrypted = CryptoJS.AES.decrypt(ciphertext, passphrase);
        return decrypted.toString(CryptoJS.enc.Utf8);
    }

    // Shuffle array (Fisher-Yates)
    function shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    // Normalize string for comparison (lowercase, trim)
    function normalize(s) {
        return s.toLowerCase().trim();
    }

    // Load questions
    async function loadQuestions() {
        const resp = await fetch('questions.json');
        questions = await resp.json();
        shuffle(questions);
        loadingEl.classList.add('hidden');
        gameEl.classList.remove('hidden');
        scoreEl.textContent = score;
        startQuestion();
    }

    // Render boxes
    function renderBoxes() {
        answerAreaEl.innerHTML = '';
        answerChars.forEach((item, idx) => {
            const box = document.createElement('div');
            box.className = 'letter-box';
            box.dataset.index = idx;

            if (item.char === ' ') {
                box.classList.add('space');
            } else if (item.guessed) {
                box.classList.add('correct');
                box.textContent = item.char;
            } else if (item.revealed) {
                box.classList.add('revealed');
                box.textContent = item.char;
            } else {
                box.textContent = '';
            }

            answerAreaEl.appendChild(box);
        });

        const totalLetters = answerChars.filter(c => c.char !== ' ').length;
        const revealedOrGuessed = answerChars.filter(c => c.char !== ' ' && (c.revealed || c.guessed)).length;
        hintTextEl.textContent = `Odkryte litery: ${revealedOrGuessed} / ${totalLetters}`;
    }

    // Start a new question
    function startQuestion() {
        if (currentIndex >= questions.length) {
            // Reshuffle and restart
            shuffle(questions);
            currentIndex = 0;
            saveProgress();
        }

        locked = false;
        const q = questions[currentIndex];
        currentAnswer = decrypt(q.a, q.i);

        answerChars = currentAnswer.split('').map(ch => ({
            char: ch,
            revealed: false,
            guessed: false
        }));

        questionIdEl.textContent = q.i;
        questionTextEl.textContent = decrypt(q.q, q.i);
        answerInputEl.value = '';
        answerInputEl.focus();

        revealCount = 0;
        renderBoxes();
        startRevealTimer();
    }

    // Timer to reveal letters
    function startRevealTimer() {
        clearInterval(revealTimer);
        updateTimerBar();

        revealTimer = setInterval(() => {
            revealRandomLetter();
        }, REVEAL_INTERVAL);
    }

    function updateTimerBar(animate) {
        const totalLetters = answerChars.filter(c => c.char !== ' ').length;
        const unrevealed = answerChars.filter(c => c.char !== ' ' && !c.revealed && !c.guessed).length;
        const currentPct = totalLetters > 0 ? (unrevealed / totalLetters) * 100 : 0;
        const nextPct = totalLetters > 0 ? Math.max(0, (unrevealed - 1) / totalLetters) * 100 : 0;

        // Snap to current value instantly, then animate toward the next step
        timerBarEl.classList.add('no-transition');
        timerBarEl.style.width = currentPct + '%';
        // Force reflow so the snap takes effect before we animate
        timerBarEl.offsetWidth;
        timerBarEl.classList.remove('no-transition');
        timerBarEl.style.width = nextPct + '%';
    }

    // Reveal one random unrevealed letter
    function revealRandomLetter() {
        const unrevealed = [];
        answerChars.forEach((item, idx) => {
            if (item.char !== ' ' && !item.revealed && !item.guessed) {
                unrevealed.push(idx);
            }
        });

        if (unrevealed.length === 0) {
            // All revealed - mark as done, move to next
            allRevealed();
            return;
        }

        const randIdx = unrevealed[Math.floor(Math.random() * unrevealed.length)];
        answerChars[randIdx].revealed = true;
        renderBoxes();
        updateTimerBar();

        // Check if all now revealed
        const stillUnrevealed = answerChars.filter(c => c.char !== ' ' && !c.revealed && !c.guessed);
        if (stillUnrevealed.length === 0) {
            allRevealed();
        }
    }

    // All letters revealed (by timer)
    function allRevealed() {
        clearInterval(revealTimer);
        locked = true;

        // Mark all as "all-done"
        answerChars.forEach(item => {
            if (item.char !== ' ') {
                item.revealed = true;
            }
        });
        renderBoxes();

        // Add all-done animation
        document.querySelectorAll('.letter-box:not(.space)').forEach(box => {
            box.classList.remove('revealed', 'correct');
            box.classList.add('all-done');
        });

        hintTextEl.textContent = `Odpowiedź: ${currentAnswer}`;
        unansweredCount++;

        setTimeout(() => {
            currentIndex++;
            saveProgress();
            if (unansweredCount >= AFK_THRESHOLD) {
                showAfk();
            } else {
                startQuestion();
            }
        }, NEXT_QUESTION_DELAY);
    }

    function showAfk() {
        afkOverlayEl.classList.remove('hidden');
    }

    function resumeFromAfk() {
        afkOverlayEl.classList.add('hidden');
        unansweredCount = 0;
        startQuestion();
    }

    // Check user input against answer
    function checkInput(userText) {
        if (locked) return;

        const normalizedInput = normalize(userText);
        const normalizedAnswer = normalize(currentAnswer);

        // Full match
        if (normalizedInput === normalizedAnswer) {
            clearInterval(revealTimer);
            locked = true;
            score++;
            unansweredCount = 0;
            scoreEl.textContent = score;
            saveProgress();

            // Mark all as correct
            answerChars.forEach(item => {
                if (item.char !== ' ') {
                    item.guessed = true;
                }
            });
            renderBoxes();
            updateTimerBar();

            document.querySelectorAll('.letter-box:not(.space)').forEach(box => {
                box.classList.add('correct');
            });
            hintTextEl.textContent = 'Brawo! Poprawna odpowiedź!';

            setTimeout(() => {
                currentIndex++;
                saveProgress();
                startQuestion();
            }, NEXT_QUESTION_DELAY);
            return;
        }

        // Partial matching: check each character the user typed
        // Compare character by character, mark correct ones
        let inputChars = userText.split('');
        let anyCorrectNew = false;
        let anyWrong = false;

        // For each position in the answer, check if user's char matches
        // Only check up to the length of user input
        let inputIdx = 0;
        for (let i = 0; i < answerChars.length && inputIdx < inputChars.length; i++) {
            if (answerChars[i].char === ' ') continue; // skip spaces in answer

            // Skip spaces in user input
            while (inputIdx < inputChars.length && inputChars[inputIdx] === ' ') {
                inputIdx++;
            }
            if (inputIdx >= inputChars.length) break;

            if (!answerChars[i].guessed && !answerChars[i].revealed) {
                if (inputChars[inputIdx].toLowerCase() === answerChars[i].char.toLowerCase()) {
                    answerChars[i].guessed = true;
                    anyCorrectNew = true;
                } else {
                    anyWrong = true;
                }
            }
            inputIdx++;
        }

        if (anyCorrectNew) {
            renderBoxes();
            updateTimerBar();
        }

        if (anyWrong) {
            // Flash wrong on input
            answerInputEl.classList.add('border-red-500', 'ring-1', 'ring-red-500');
            setTimeout(() => {
                answerInputEl.classList.remove('border-red-500', 'ring-1', 'ring-red-500');
            }, WRONG_DISPLAY_MS);
        }

        // Check if all letters are now guessed
        const allGuessed = answerChars.filter(c => c.char !== ' ').every(c => c.guessed || c.revealed);
        if (allGuessed) {
            // Check if user guessed all (not just revealed)
            const allUserGuessed = answerChars.filter(c => c.char !== ' ').every(c => c.guessed);
            if (allUserGuessed) {
                clearInterval(revealTimer);
                locked = true;
                score++;
                unansweredCount = 0;
                scoreEl.textContent = score;
                saveProgress();
                document.querySelectorAll('.letter-box:not(.space)').forEach(box => {
                    box.classList.add('correct');
                });
                hintTextEl.textContent = 'Brawo! Poprawna odpowiedź!';
                setTimeout(() => {
                    currentIndex++;
                    saveProgress();
                    startQuestion();
                }, NEXT_QUESTION_DELAY);
            }
        }

        // Clear input after checking
        setTimeout(() => {
            answerInputEl.value = '';
        }, anyWrong ? WRONG_DISPLAY_MS : 100);
    }

    // Input handlers
    answerInputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            checkInput(answerInputEl.value);
        }
    });

    submitBtnEl.addEventListener('click', () => {
        checkInput(answerInputEl.value);
        answerInputEl.focus();
    });

    afkResumeEl.addEventListener('click', () => {
        resumeFromAfk();
    });

    // Report question
    reportBtnEl.addEventListener('click', () => {
        if (currentIndex < questions.length) {
            reportQuestionIdEl.textContent = questions[currentIndex].i;
            reportOverlayEl.classList.remove('hidden');
        }
    });

    reportCancelEl.addEventListener('click', () => {
        reportOverlayEl.classList.add('hidden');
    });

    reportConfirmEl.addEventListener('click', () => {
        const qId = questions[currentIndex].i;
        let reported = JSON.parse(localStorage.getItem('reportedQuestions') || '[]');
        if (reported.indexOf(qId) === -1) {
            reported.push(qId);
            localStorage.setItem('reportedQuestions', JSON.stringify(reported));
        }
        reportOverlayEl.classList.add('hidden');
        hintTextEl.textContent = 'Pytanie zostało zgłoszone. Dziękujemy!';
    });

    // Start
    loadQuestions();
})();
