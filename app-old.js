(function() {
    "use strict";

    var questions = [];
    var currentIndex = parseInt(localStorage.getItem('currentIndex')) || 0;
    var currentAnswer = '';
    var answerChars = [];
    var revealTimer = null;
    var revealCount = 0;
    var score = parseInt(localStorage.getItem('score')) || 0;
    var locked = false;
    var unansweredCount = 0;
    var AFK_THRESHOLD = 5;

    var REVEAL_INTERVAL = 15000;
    var WRONG_DISPLAY_MS = 2000;
    var NEXT_QUESTION_DELAY = 3000;

    function saveProgress() {
        localStorage.setItem('score', score);
        localStorage.setItem('currentIndex', currentIndex);
    }

    var loadingEl = document.getElementById('loading');
    var gameEl = document.getElementById('game');
    var questionIdEl = document.getElementById('questionId');
    var scoreEl = document.getElementById('score');
    var timerBarEl = document.getElementById('timerBar');
    var questionTextEl = document.getElementById('questionText');
    var answerAreaEl = document.getElementById('answerArea');
    var hintTextEl = document.getElementById('hintText');
    var answerInputEl = document.getElementById('answerInput');
    var submitBtnEl = document.getElementById('submitBtn');
    var afkOverlayEl = document.getElementById('afkOverlay');
    var afkResumeEl = document.getElementById('afkResume');
    var reportBtnEl = document.getElementById('reportBtn');
    var reportOverlayEl = document.getElementById('reportOverlay');
    var reportQuestionIdEl = document.getElementById('reportQuestionId');
    var reportConfirmEl = document.getElementById('reportConfirm');
    var reportCancelEl = document.getElementById('reportCancel');

    function decrypt(ciphertext, questionId) {
        var passphrase = 'Quizowagra' + questionId;
        var decrypted = CryptoJS.AES.decrypt(ciphertext, passphrase);
        return decrypted.toString(CryptoJS.enc.Utf8);
    }

    function shuffle(arr) {
        var i, j, tmp;
        for (i = arr.length - 1; i > 0; i--) {
            j = Math.floor(Math.random() * (i + 1));
            tmp = arr[i];
            arr[i] = arr[j];
            arr[j] = tmp;
        }
        return arr;
    }

    function normalize(s) {
        return s.toLowerCase().replace(/^\s+|\s+$/g, '');
    }

    function addClass(el, cls) {
        if (el.classList) {
            el.classList.add(cls);
        } else if ((' ' + el.className + ' ').indexOf(' ' + cls + ' ') === -1) {
            el.className += ' ' + cls;
        }
    }

    function removeClass(el, cls) {
        if (el.classList) {
            el.classList.remove(cls);
        } else {
            el.className = el.className.replace(new RegExp('(^|\\s)' + cls + '(\\s|$)', 'g'), ' ').replace(/^\s+|\s+$/g, '');
        }
    }

    function forEachSelector(selector, fn) {
        var els = document.querySelectorAll(selector);
        for (var i = 0; i < els.length; i++) {
            fn(els[i], i);
        }
    }

    function loadQuestions() {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', 'questions.json', true);
        xhr.onreadystatechange = function() {
            if (xhr.readyState === 4 && xhr.status === 200) {
                questions = JSON.parse(xhr.responseText);
                shuffle(questions);
                addClass(loadingEl, 'hidden');
                removeClass(gameEl, 'hidden');
                scoreEl.textContent = score;
                startQuestion();
            }
        };
        xhr.send();
    }

    function renderBoxes() {
        answerAreaEl.innerHTML = '';
        var i, item, box;
        for (i = 0; i < answerChars.length; i++) {
            item = answerChars[i];
            box = document.createElement('div');
            box.className = 'letter-box';
            box.setAttribute('data-index', i);

            if (item.char === ' ') {
                addClass(box, 'space');
            } else if (item.guessed) {
                addClass(box, 'correct');
                box.textContent = item.char;
            } else if (item.revealed) {
                addClass(box, 'revealed');
                box.textContent = item.char;
            } else {
                box.textContent = '';
            }

            answerAreaEl.appendChild(box);
        }

        var totalLetters = 0;
        var revealedOrGuessed = 0;
        for (i = 0; i < answerChars.length; i++) {
            if (answerChars[i].char !== ' ') {
                totalLetters++;
                if (answerChars[i].revealed || answerChars[i].guessed) {
                    revealedOrGuessed++;
                }
            }
        }
        hintTextEl.textContent = 'Odkryte litery: ' + revealedOrGuessed + ' / ' + totalLetters;
    }

    function startQuestion() {
        if (currentIndex >= questions.length) {
            shuffle(questions);
            currentIndex = 0;
            saveProgress();
        }

        locked = false;
        var q = questions[currentIndex];
        currentAnswer = decrypt(q.a, q.i);

        answerChars = [];
        var chars = currentAnswer.split('');
        for (var i = 0; i < chars.length; i++) {
            answerChars.push({
                char: chars[i],
                revealed: false,
                guessed: false
            });
        }

        questionIdEl.textContent = q.i;
        questionTextEl.textContent = decrypt(q.q, q.i);
        answerInputEl.value = '';
        answerInputEl.focus();

        revealCount = 0;
        renderBoxes();
        startRevealTimer();
    }

    function startRevealTimer() {
        clearInterval(revealTimer);
        updateTimerBar();

        revealTimer = setInterval(function() {
            revealRandomLetter();
        }, REVEAL_INTERVAL);
    }

    function updateTimerBar() {
        var totalLetters = 0;
        var unrevealed = 0;
        for (var i = 0; i < answerChars.length; i++) {
            if (answerChars[i].char !== ' ') {
                totalLetters++;
                if (!answerChars[i].revealed && !answerChars[i].guessed) {
                    unrevealed++;
                }
            }
        }
        var currentPct = totalLetters > 0 ? (unrevealed / totalLetters) * 100 : 0;
        var nextPct = totalLetters > 0 ? Math.max(0, (unrevealed - 1) / totalLetters) * 100 : 0;

        timerBarEl.className = 'timer-bar h-full bg-blue-500 rounded-full no-transition';
        timerBarEl.style.width = currentPct + '%';
        timerBarEl.offsetWidth;
        timerBarEl.className = 'timer-bar h-full bg-blue-500 rounded-full';
        timerBarEl.style.width = nextPct + '%';
    }

    function revealRandomLetter() {
        var unrevealed = [];
        var i;
        for (i = 0; i < answerChars.length; i++) {
            if (answerChars[i].char !== ' ' && !answerChars[i].revealed && !answerChars[i].guessed) {
                unrevealed.push(i);
            }
        }

        if (unrevealed.length === 0) {
            allRevealed();
            return;
        }

        var randIdx = unrevealed[Math.floor(Math.random() * unrevealed.length)];
        answerChars[randIdx].revealed = true;
        renderBoxes();
        updateTimerBar();

        var stillUnrevealed = 0;
        for (i = 0; i < answerChars.length; i++) {
            if (answerChars[i].char !== ' ' && !answerChars[i].revealed && !answerChars[i].guessed) {
                stillUnrevealed++;
            }
        }
        if (stillUnrevealed === 0) {
            allRevealed();
        }
    }

    function allRevealed() {
        clearInterval(revealTimer);
        locked = true;

        var i;
        for (i = 0; i < answerChars.length; i++) {
            if (answerChars[i].char !== ' ') {
                answerChars[i].revealed = true;
            }
        }
        renderBoxes();

        forEachSelector('.letter-box:not(.space)', function(box) {
            removeClass(box, 'revealed');
            removeClass(box, 'correct');
            addClass(box, 'all-done');
        });

        hintTextEl.textContent = 'Odpowiedź: ' + currentAnswer;
        unansweredCount++;

        setTimeout(function() {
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
        removeClass(afkOverlayEl, 'hidden');
    }

    function resumeFromAfk() {
        addClass(afkOverlayEl, 'hidden');
        unansweredCount = 0;
        startQuestion();
    }

    function checkInput(userText) {
        if (locked) return;

        var normalizedInput = normalize(userText);
        var normalizedAnswer = normalize(currentAnswer);

        if (normalizedInput === normalizedAnswer) {
            clearInterval(revealTimer);
            locked = true;
            score++;
            unansweredCount = 0;
            scoreEl.textContent = score;
            saveProgress();

            var i;
            for (i = 0; i < answerChars.length; i++) {
                if (answerChars[i].char !== ' ') {
                    answerChars[i].guessed = true;
                }
            }
            renderBoxes();
            updateTimerBar();

            forEachSelector('.letter-box:not(.space)', function(box) {
                addClass(box, 'correct');
            });
            hintTextEl.textContent = 'Brawo! Poprawna odpowiedź!';

            setTimeout(function() {
                currentIndex++;
                saveProgress();
                startQuestion();
            }, NEXT_QUESTION_DELAY);
            return;
        }

        var inputChars = userText.split('');
        var anyCorrectNew = false;
        var anyWrong = false;

        var inputIdx = 0;
        for (var j = 0; j < answerChars.length && inputIdx < inputChars.length; j++) {
            if (answerChars[j].char === ' ') continue;

            // Skip spaces in user input
            while (inputIdx < inputChars.length && inputChars[inputIdx] === ' ') {
                inputIdx++;
            }
            if (inputIdx >= inputChars.length) break;

            if (!answerChars[j].guessed && !answerChars[j].revealed) {
                if (inputChars[inputIdx].toLowerCase() === answerChars[j].char.toLowerCase()) {
                    answerChars[j].guessed = true;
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
            addClass(answerInputEl, 'border-red-500');
            addClass(answerInputEl, 'ring-1');
            addClass(answerInputEl, 'ring-red-500');
            setTimeout(function() {
                removeClass(answerInputEl, 'border-red-500');
                removeClass(answerInputEl, 'ring-1');
                removeClass(answerInputEl, 'ring-red-500');
            }, WRONG_DISPLAY_MS);
        }

        var allGuessedOrRevealed = true;
        var allUserGuessed = true;
        for (var k = 0; k < answerChars.length; k++) {
            if (answerChars[k].char !== ' ') {
                if (!answerChars[k].guessed && !answerChars[k].revealed) {
                    allGuessedOrRevealed = false;
                    allUserGuessed = false;
                    break;
                }
                if (!answerChars[k].guessed) {
                    allUserGuessed = false;
                }
            }
        }

        if (allGuessedOrRevealed && allUserGuessed) {
            clearInterval(revealTimer);
            locked = true;
            score++;
            unansweredCount = 0;
            scoreEl.textContent = score;
            saveProgress();
            forEachSelector('.letter-box:not(.space)', function(box) {
                addClass(box, 'correct');
            });
            hintTextEl.textContent = 'Brawo! Poprawna odpowiedź!';
            setTimeout(function() {
                currentIndex++;
                saveProgress();
                startQuestion();
            }, NEXT_QUESTION_DELAY);
        }

        setTimeout(function() {
            answerInputEl.value = '';
        }, anyWrong ? WRONG_DISPLAY_MS : 100);
    }

    answerInputEl.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.keyCode === 13) {
            e.preventDefault();
            checkInput(answerInputEl.value);
        }
    });

    submitBtnEl.addEventListener('click', function() {
        checkInput(answerInputEl.value);
        answerInputEl.focus();
    });

    afkResumeEl.addEventListener('click', function() {
        resumeFromAfk();
    });

    reportBtnEl.addEventListener('click', function() {
        if (currentIndex < questions.length) {
            reportQuestionIdEl.textContent = questions[currentIndex].i;
            removeClass(reportOverlayEl, 'hidden');
        }
    });

    reportCancelEl.addEventListener('click', function() {
        addClass(reportOverlayEl, 'hidden');
    });

    reportConfirmEl.addEventListener('click', function() {
        var qId = questions[currentIndex].i;
        var reported = JSON.parse(localStorage.getItem('reportedQuestions') || '[]');
        var found = false;
        for (var i = 0; i < reported.length; i++) {
            if (reported[i] === qId) { found = true; break; }
        }
        if (!found) {
            reported.push(qId);
            localStorage.setItem('reportedQuestions', JSON.stringify(reported));
        }
        addClass(reportOverlayEl, 'hidden');
        hintTextEl.textContent = 'Pytanie zostalo zgloszone. Dziekujemy!';
    });

    loadQuestions();
})();
