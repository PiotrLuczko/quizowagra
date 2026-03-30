(function () {
    "use strict";

    var REVEAL_INTERVAL = 15000;
    var WRONG_FLASH_MS = 2000;
    var NEXT_DELAY = 3000;
    var AFK_THRESHOLD = 5;

    // --- compat helpers (IE9+) ---

    function addClass(el, cls) {
        if (el.classList) el.classList.add(cls);
        else if ((' ' + el.className + ' ').indexOf(' ' + cls + ' ') === -1)
            el.className += ' ' + cls;
    }

    function removeClass(el, cls) {
        if (el.classList) el.classList.remove(cls);
        else el.className = el.className
            .replace(new RegExp('(^|\\s)' + cls + '(\\s|$)', 'g'), ' ')
            .replace(/^\s+|\s+$/g, '');
    }

    function eachBox(fn) {
        var boxes = document.querySelectorAll('.letter-box:not(.space)');
        for (var i = 0; i < boxes.length; i++) fn(boxes[i]);
    }

    // --- DOM refs ---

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

    // --- state ---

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

    // --- util ---

    var _k = [81,117,105,122,111,119,97,103,114,97];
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
        var out = [];
        for (var i = 0; i < chars.length; i++)
            if (chars[i].ch !== ' ') out.push(chars[i]);
        return out;
    }

    function countUnrevealed() {
        var n = 0;
        var letters = letterChars();
        for (var i = 0; i < letters.length; i++)
            if (!letters[i].revealed && !letters[i].guessed) n++;
        return n;
    }

    function allGuessedByUser() {
        var letters = letterChars();
        for (var i = 0; i < letters.length; i++)
            if (!letters[i].guessed) return false;
        return true;
    }

    // --- rendering ---

    function renderBoxes() {
        dom.answerArea.innerHTML = '';
        var letters = letterChars();
        var shown = 0;
        for (var j = 0; j < letters.length; j++)
            if (letters[j].revealed || letters[j].guessed) shown++;

        dom.hint.textContent = 'Odkryte litery: ' + shown + ' / ' + letters.length;

        for (var i = 0; i < chars.length; i++) {
            var c = chars[i];
            var box = document.createElement('div');
            box.className = 'letter-box';
            box.setAttribute('data-index', i);
            box.setAttribute('aria-hidden', 'true');

            if (c.ch === ' ')       addClass(box, 'space');
            else if (c.guessed)   { addClass(box, 'correct');  box.textContent = c.ch; }
            else if (c.revealed)  { addClass(box, 'revealed'); box.textContent = c.ch; }

            dom.answerArea.appendChild(box);
        }
    }

    function updateBar() {
        var total = letterChars().length;
        var left = countUnrevealed();
        var now = total ? (left / total) * 100 : 0;
        var next = total ? Math.max(0, (left - 1) / total) * 100 : 0;

        dom.timerBar.parentElement.setAttribute('aria-valuenow', Math.round(next));

        dom.timerBar.className = 'timer-bar h-full bg-blue-500 rounded-full no-transition';
        dom.timerBar.style.width = now + '%';
        dom.timerBar.offsetWidth;
        dom.timerBar.className = 'timer-bar h-full bg-blue-500 rounded-full';
        dom.timerBar.style.width = next + '%';
    }

    function flashInputError() {
        addClass(dom.input, 'border-red-500');
        addClass(dom.input, 'ring-1');
        addClass(dom.input, 'ring-red-500');
        setTimeout(function () {
            removeClass(dom.input, 'border-red-500');
            removeClass(dom.input, 'ring-1');
            removeClass(dom.input, 'ring-red-500');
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

        chars = [];
        var split = answer.split('');
        for (var i = 0; i < split.length; i++)
            chars.push({ ch: split[i], revealed: false, guessed: false });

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
        eachBox(function (b) { addClass(b, 'correct'); });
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
        for (var i = 0; i < chars.length; i++)
            if (chars[i].ch !== ' ' && !chars[i].revealed && !chars[i].guessed)
                hidden.push(i);

        if (!hidden.length) { timeUp(); return; }

        chars[hidden[Math.floor(Math.random() * hidden.length)]].revealed = true;
        renderBoxes();
        updateBar();

        if (countUnrevealed() === 0) timeUp();
    }

    function timeUp() {
        clearInterval(timer);
        locked = true;

        for (var i = 0; i < chars.length; i++)
            if (chars[i].ch !== ' ') chars[i].revealed = true;
        renderBoxes();

        eachBox(function (b) {
            removeClass(b, 'revealed');
            removeClass(b, 'correct');
            addClass(b, 'all-done');
        });

        dom.hint.textContent = 'Odpowiedź: ' + answer;
        missed++;

        setTimeout(function () {
            idx++;
            save();
            if (missed >= AFK_THRESHOLD) removeClass(dom.afk, 'hidden');
            else nextQuestion();
        }, NEXT_DELAY);
    }

    // --- input handling ---

    function checkInput(text) {
        if (locked) return;

        var norm = text.toLowerCase().replace(/^\s+|\s+$/g, '');
        if (norm === answer.toLowerCase().replace(/^\s+|\s+$/g, '')) {
            clearInterval(timer);
            locked = true;
            for (var i = 0; i < chars.length; i++)
                if (chars[i].ch !== ' ') chars[i].guessed = true;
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

        if (allGuessedByUser()) {
            clearInterval(timer);
            locked = true;
            awardPoint();
            advanceAfterDelay();
        }

        setTimeout(function () { dom.input.value = ''; }, wrong ? WRONG_FLASH_MS : 100);
    }

    // --- events ---

    dom.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.keyCode === 13) {
            e.preventDefault();
            checkInput(dom.input.value);
        }
    });
    dom.submit.addEventListener('click', function () {
        checkInput(dom.input.value);
        dom.input.focus();
    });
    dom.afkResume.addEventListener('click', function () {
        addClass(dom.afk, 'hidden');
        missed = 0;
        nextQuestion();
    });

    dom.reportBtn.addEventListener('click', function () {
        if (idx < questions.length) {
            dom.reportId.textContent = questions[idx].i;
            removeClass(dom.reportOverlay, 'hidden');
        }
    });
    dom.reportCancel.addEventListener('click', function () {
        addClass(dom.reportOverlay, 'hidden');
    });
    dom.reportOk.addEventListener('click', function () {
        var id = questions[idx].i;
        var reported = JSON.parse(localStorage.getItem('reportedQuestions') || '[]');
        var found = false;
        for (var i = 0; i < reported.length; i++)
            if (reported[i] === id) { found = true; break; }
        if (!found) {
            reported.push(id);
            localStorage.setItem('reportedQuestions', JSON.stringify(reported));
        }
        addClass(dom.reportOverlay, 'hidden');
        dom.hint.textContent = 'Pytanie zostało zgłoszone. Dziękujemy!';
    });

    // --- init ---

    var xhr = new XMLHttpRequest();
    xhr.open('GET', 'questions.json', true);
    xhr.onreadystatechange = function () {
        if (xhr.readyState === 4) {
            if (xhr.status === 200) {
                questions = JSON.parse(xhr.responseText);
                shuffle(questions);
                if (idx >= questions.length) idx = 0;
                addClass(dom.loading, 'hidden');
                removeClass(dom.game, 'hidden');
                dom.score.textContent = score;
                nextQuestion();
            } else {
                dom.hint.textContent = 'Nie udało się załadować pytań. Odśwież stronę.';
            }
        }
    };
    xhr.send();
})();
