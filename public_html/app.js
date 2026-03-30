(function () {
    var REVEAL_INTERVAL = 15000;
    var WRONG_FLASH_MS = 2000;
    var NEXT_DELAY = 3000;
    var AFK_THRESHOLD = 5;

    var dom = {
        loading:      document.getElementById('loading'),
        game:         document.getElementById('game'),
        questionId:   document.getElementById('questionId'),
        score:        document.getElementById('score'),
        timerBar:     document.getElementById('timerBar'),
        questionText: document.getElementById('questionText'),
        answerArea:   document.getElementById('answerArea'),
        hint:         document.getElementById('hintText'),
        input:        document.getElementById('answerInput'),
        submit:       document.getElementById('submitBtn'),
        afk:          document.getElementById('afkOverlay'),
        afkResume:    document.getElementById('afkResume'),
        reportBtn:    document.getElementById('reportBtn'),
        reportOverlay:document.getElementById('reportOverlay'),
        reportId:     document.getElementById('reportQuestionId'),
        reportOk:     document.getElementById('reportConfirm'),
        reportCancel: document.getElementById('reportCancel')
    };

    var questions = [];
    var answer = '';
    var chars = [];
    var timer = null;
    var locked = false;
    var missed = 0;
    var idx = parseInt(localStorage.getItem('currentIndex'), 10) || 0;
    var score = parseInt(localStorage.getItem('score'), 10) || 0;

    function save() {
        localStorage.setItem('score', score);
        localStorage.setItem('currentIndex', idx);
    }

    var _k = [81,117,105,122,111,119,97,103,114,97]; // key parts
    function _p(id) {
        var s = '';
        for (var i = 0; i < _k.length; i++) s += String.fromCharCode(_k[i]);
        return CryptoJS.SHA256(s + id).toString();
    }
    function decrypt(cipher, id) {
        return CryptoJS.AES.decrypt(cipher, _p(id))
            .toString(CryptoJS.enc.Utf8);
    }

    function shuffle(arr) {
        for (var i = arr.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = arr[i];
            arr[i] = arr[j];
            arr[j] = tmp;
        }
    }

    function letterChars() {
        return chars.filter(function (c) { return c.ch !== ' '; });
    }

    function countUnrevealed() {
        return letterChars().filter(function (c) {
            return !c.revealed && !c.guessed;
        }).length;
    }

    // --- rendering ---

    function renderBoxes() {
        dom.answerArea.innerHTML = '';
        var letters = letterChars();
        var shown = letters.filter(function (c) { return c.revealed || c.guessed; }).length;
        dom.hint.textContent = 'Odkryte litery: ' + shown + ' / ' + letters.length;

        chars.forEach(function (c, i) {
            var box = document.createElement('div');
            box.className = 'letter-box';
            box.dataset.index = i;
            box.setAttribute('aria-hidden', 'true');

            if (c.ch === ' ')       box.classList.add('space');
            else if (c.guessed)   { box.classList.add('correct');  box.textContent = c.ch; }
            else if (c.revealed)  { box.classList.add('revealed'); box.textContent = c.ch; }

            dom.answerArea.appendChild(box);
        });
    }

    function updateBar() {
        var total = letterChars().length;
        var left = countUnrevealed();
        var now = total ? (left / total) * 100 : 0;
        var next = total ? Math.max(0, (left - 1) / total) * 100 : 0;

        dom.timerBar.parentElement.setAttribute('aria-valuenow', Math.round(next));

        dom.timerBar.classList.add('no-transition');
        dom.timerBar.style.width = now + '%';
        dom.timerBar.offsetWidth;              // force reflow
        dom.timerBar.classList.remove('no-transition');
        dom.timerBar.style.width = next + '%';
    }

    function flashBoxes(cls) {
        var boxes = document.querySelectorAll('.letter-box:not(.space)');
        for (var i = 0; i < boxes.length; i++) boxes[i].classList.add(cls);
    }

    function flashInputError() {
        dom.input.classList.add('border-red-500', 'ring-1', 'ring-red-500');
        setTimeout(function () {
            dom.input.classList.remove('border-red-500', 'ring-1', 'ring-red-500');
        }, WRONG_FLASH_MS);
    }

    // --- game flow ---

    function nextQuestion() {
        if (idx >= questions.length) {
            shuffle(questions);
            idx = 0;
            save();
        }

        locked = false;
        var q = questions[idx];
        answer = decrypt(q.a, q.i);

        chars = answer.split('').map(function (ch) {
            return { ch: ch, revealed: false, guessed: false };
        });

        dom.questionId.textContent = q.i;
        dom.questionText.textContent = decrypt(q.q, q.i);
        dom.input.value = '';
        dom.input.focus();

        renderBoxes();
        clearInterval(timer);
        updateBar();
        timer = setInterval(revealLetter, REVEAL_INTERVAL);
    }

    function awardPoint() {
        score++;
        missed = 0;
        dom.score.textContent = score;
        save();
        dom.hint.textContent = 'Brawo! Poprawna odpowiedź!';
        flashBoxes('correct');
    }

    function advanceAfterDelay() {
        setTimeout(function () {
            idx++;
            save();
            nextQuestion();
        }, NEXT_DELAY);
    }

    function revealLetter() {
        var hidden = [];
        chars.forEach(function (c, i) {
            if (c.ch !== ' ' && !c.revealed && !c.guessed) hidden.push(i);
        });

        if (!hidden.length) { timeUp(); return; }

        chars[hidden[Math.floor(Math.random() * hidden.length)]].revealed = true;
        renderBoxes();
        updateBar();

        if (countUnrevealed() === 0) timeUp();
    }

    function timeUp() {
        clearInterval(timer);
        locked = true;

        chars.forEach(function (c) { if (c.ch !== ' ') c.revealed = true; });
        renderBoxes();

        var boxes = document.querySelectorAll('.letter-box:not(.space)');
        for (var i = 0; i < boxes.length; i++) {
            boxes[i].classList.remove('revealed', 'correct');
            boxes[i].classList.add('all-done');
        }

        dom.hint.textContent = 'Odpowiedź: ' + answer;
        missed++;

        setTimeout(function () {
            idx++;
            save();
            if (missed >= AFK_THRESHOLD) dom.afk.classList.remove('hidden');
            else nextQuestion();
        }, NEXT_DELAY);
    }

    // --- input handling ---

    function checkInput(text) {
        if (locked) return;

        if (text.toLowerCase().trim() === answer.toLowerCase().trim()) {
            clearInterval(timer);
            locked = true;
            chars.forEach(function (c) { if (c.ch !== ' ') c.guessed = true; });
            renderBoxes();
            updateBar();
            awardPoint();
            advanceAfterDelay();
            return;
        }

        var input = text.split('');
        var matched = false;
        var wrong = false;
        var ii = 0;

        for (var ai = 0; ai < chars.length && ii < input.length; ai++) {
            if (chars[ai].ch === ' ') continue;
            while (ii < input.length && input[ii] === ' ') ii++;
            if (ii >= input.length) break;

            if (!chars[ai].guessed && !chars[ai].revealed) {
                if (input[ii].toLowerCase() === chars[ai].ch.toLowerCase()) {
                    chars[ai].guessed = true;
                    matched = true;
                } else {
                    wrong = true;
                }
            }
            ii++;
        }

        if (matched) { renderBoxes(); updateBar(); }
        if (wrong) flashInputError();

        var allDone = letterChars().every(function (c) { return c.guessed; });
        if (allDone) {
            clearInterval(timer);
            locked = true;
            awardPoint();
            advanceAfterDelay();
        }

        setTimeout(function () { dom.input.value = ''; }, wrong ? WRONG_FLASH_MS : 100);
    }

    // --- events ---

    dom.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); checkInput(dom.input.value); }
    });
    dom.submit.addEventListener('click', function () {
        checkInput(dom.input.value);
        dom.input.focus();
    });
    dom.afkResume.addEventListener('click', function () {
        dom.afk.classList.add('hidden');
        missed = 0;
        nextQuestion();
    });

    dom.reportBtn.addEventListener('click', function () {
        if (idx < questions.length) {
            dom.reportId.textContent = questions[idx].i;
            dom.reportOverlay.classList.remove('hidden');
        }
    });
    dom.reportCancel.addEventListener('click', function () {
        dom.reportOverlay.classList.add('hidden');
    });
    dom.reportOk.addEventListener('click', function () {
        var id = questions[idx].i;
        var reported = JSON.parse(localStorage.getItem('reportedQuestions') || '[]');
        if (reported.indexOf(id) === -1) {
            reported.push(id);
            localStorage.setItem('reportedQuestions', JSON.stringify(reported));
        }
        dom.reportOverlay.classList.add('hidden');
        dom.hint.textContent = 'Pytanie zostało zgłoszone. Dziękujemy!';
    });

    // --- init ---

    fetch('questions.json').then(function (r) { return r.json(); }).then(function (data) {
        questions = data;
        shuffle(questions);
        if (idx >= questions.length) idx = 0;
        dom.loading.classList.add('hidden');
        dom.game.classList.remove('hidden');
        dom.score.textContent = score;
        nextQuestion();
    }).catch(function () {
        dom.hint.textContent = 'Nie udało się załadować pytań. Odśwież stronę.';
    });
})();
