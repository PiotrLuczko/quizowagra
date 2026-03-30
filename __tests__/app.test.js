import { describe, test, expect, vi, afterEach } from 'vitest';
import CryptoJS from 'crypto-js';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

var __dirname = path.dirname(fileURLToPath(import.meta.url));

var QUESTIONS_PLAIN = [
    { i: 1, q: 'Stolica Polski', a: 'Warszawa' },
    { i: 2, q: 'Kolor nieba', a: 'niebieski' },
    { i: 3, q: 'Dwa slowa', a: 'jan kowalski' }
];

var _k = [81,117,105,122,111,119,97,103,114,97];
function passphrase(id) {
    return CryptoJS.SHA256(String.fromCharCode.apply(null, _k) + id).toString();
}
function encrypt(text, id) {
    return CryptoJS.AES.encrypt(text, passphrase(id)).toString();
}

var QUESTIONS_ENC = QUESTIONS_PLAIN.map(function (q) {
    return { i: q.i, q: encrypt(q.q, q.i), a: encrypt(q.a, q.i) };
});

var HTML = [
    '<div id="loading"></div>',
    '<div id="game" class="hidden"></div>',
    '<span id="questionId"></span>',
    '<span id="score">0</span>',
    '<div id="timerBar" class="timer-bar h-full bg-blue-500 rounded-full" style="width:100%"></div>',
    '<p id="questionText"></p>',
    '<div id="answerArea"></div>',
    '<p id="hintText"></p>',
    '<input id="answerInput">',
    '<button id="submitBtn"></button>',
    '<div id="afkOverlay" class="hidden"></div>',
    '<button id="afkResume"></button>',
    '<button id="reportBtn"></button>',
    '<div id="reportOverlay" class="hidden"></div>',
    '<span id="reportQuestionId"></span>',
    '<button id="reportConfirm"></button>',
    '<button id="reportCancel"></button>'
].join('\n');

function setup() {
    document.body.innerHTML = HTML;
    localStorage.clear();

    global.CryptoJS = CryptoJS;

    // 0.999 in Fisher-Yates: j = floor(0.999*(i+1)) = i → no shuffle
    vi.spyOn(Math, 'random').mockReturnValue(0.999);

    // mock fetch for app.js
    global.fetch = vi.fn(function () {
        return Promise.resolve({
            json: function () { return Promise.resolve(JSON.parse(JSON.stringify(QUESTIONS_ENC))); }
        });
    });

    // mock XMLHttpRequest for app-old.js
    global.XMLHttpRequest = vi.fn(function () {
        var xhr = {
            open: vi.fn(),
            send: vi.fn(function () {
                xhr.readyState = 4;
                xhr.status = 200;
                xhr.responseText = JSON.stringify(QUESTIONS_ENC);
                if (xhr.onreadystatechange) xhr.onreadystatechange();
            }),
            onreadystatechange: null
        };
        return xhr;
    });
}

function loadApp(file, useFakeTimers) {
    if (useFakeTimers) vi.useFakeTimers();
    var filePath = path.join(__dirname, '..', 'public_html', file);
    var code = fs.readFileSync(filePath, 'utf8');
    vm.runInThisContext(code, { filename: filePath });
    // app.js uses fetch (async) — flush microtasks + setTimeout(0)
    // app-old.js uses XHR (sync in our mock) but still needs a tick
    if (useFakeTimers) return vi.advanceTimersByTimeAsync(1);
    return new Promise(function (r) { setTimeout(r, 0); });
}

function typeAndSubmit(text) {
    document.getElementById('answerInput').value = text;
    document.getElementById('submitBtn').click();
}

function letterBoxes() {
    return Array.from(document.querySelectorAll('.letter-box:not(.space)'));
}

// collect interval IDs so we can clear them between tests
var _origSetInterval = setInterval;
var activeIntervals = [];
global.setInterval = function () {
    var id = _origSetInterval.apply(this, arguments);
    activeIntervals.push(id);
    return id;
};

afterEach(function () {
    activeIntervals.forEach(clearInterval);
    activeIntervals = [];
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
    document.body.innerHTML = '';
});

var FILES = ['app.js', 'app-old.js'];

FILES.forEach(function (file) {
    describe(file, function () {

        describe('game init', function () {
            test('loads questions and shows first question', async function () {
                setup();
                await loadApp(file);

                expect(document.getElementById('loading').classList.contains('hidden')).toBe(true);
                expect(document.getElementById('game').classList.contains('hidden')).toBe(false);
                expect(document.getElementById('questionText').textContent).toBe('Stolica Polski');
                expect(letterBoxes().length).toBe(8);
            });

            test('restores score from localStorage', async function () {
                setup();
                localStorage.setItem('score', '5');
                localStorage.setItem('currentIndex', '0');
                await loadApp(file);

                expect(document.getElementById('score').textContent).toBe('5');
            });

            test('restores currentIndex from localStorage', async function () {
                setup();
                localStorage.setItem('currentIndex', '1');
                await loadApp(file);

                expect(document.getElementById('questionText').textContent).toBe('Kolor nieba');
            });
        });

        describe('exact answer', function () {
            test('correct answer increments score', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('Warszawa');

                expect(document.getElementById('score').textContent).toBe('1');
                expect(document.getElementById('hintText').textContent).toContain('Brawo');
            });

            test('correct answer is case-insensitive', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('warszawa');

                expect(document.getElementById('score').textContent).toBe('1');
            });

            test('correct answer with extra spaces still works', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('  Warszawa  ');

                expect(document.getElementById('score').textContent).toBe('1');
            });

            test('wrong answer does not increment score', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('Krakow');

                expect(document.getElementById('score').textContent).toBe('0');
            });

            test('score is saved to localStorage', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('Warszawa');

                expect(localStorage.getItem('score')).toBe('1');
            });
        });

        describe('partial letter matching', function () {
            test('matching letters are marked as correct', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('Warzzzzz');

                var boxes = letterBoxes();
                expect(boxes[0].classList.contains('correct')).toBe(true);  // W
                expect(boxes[1].classList.contains('correct')).toBe(true);  // a
                expect(boxes[2].classList.contains('correct')).toBe(true);  // r
                expect(boxes[3].classList.contains('correct')).toBe(false); // s != z
            });

            test('wrong partial shows red flash on input', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('Xarszawa');

                expect(document.getElementById('answerInput').classList.contains('border-red-500')).toBe(true);
            });

            test('exact match with spaces in answer works', async function () {
                setup();
                localStorage.setItem('currentIndex', '2');
                await loadApp(file);

                typeAndSubmit('jan kowalski');

                expect(document.getElementById('score').textContent).toBe('1');
            });

            test('spaces in input are skipped during partial matching', async function () {
                setup();
                localStorage.setItem('currentIndex', '2');
                await loadApp(file);

                // "jan kowalski" - last char wrong
                typeAndSubmit('jan kowalskx');

                var boxes = letterBoxes();
                for (var i = 0; i < 10; i++) {
                    expect(boxes[i].classList.contains('correct')).toBe(true);
                }
                expect(boxes[10].classList.contains('correct')).toBe(false);
            });
        });

        describe('timer reveals letters', function () {
            test('letter is revealed after interval', async function () {
                setup();
                await loadApp(file, true);

                expect(letterBoxes().filter(function (b) {
                    return b.classList.contains('revealed');
                }).length).toBe(0);

                vi.advanceTimersByTime(15000);

                expect(letterBoxes().filter(function (b) {
                    return b.classList.contains('revealed');
                }).length).toBe(1);
            });

            test('all letters revealed triggers time up', async function () {
                setup();
                await loadApp(file, true);

                for (var i = 0; i < 8; i++) {
                    vi.advanceTimersByTime(15000);
                }

                expect(document.getElementById('hintText').textContent).toContain('Odpowiedź');
                expect(document.getElementById('score').textContent).toBe('0');
            });
        });

        describe('AFK detection', function () {
            test('shows AFK overlay after 5 missed questions', async function () {
                setup();
                await loadApp(file, true);

                for (var q = 0; q < 5; q++) {
                    for (var i = 0; i < 20; i++) vi.advanceTimersByTime(15000);
                    vi.advanceTimersByTime(3000);
                }

                expect(document.getElementById('afkOverlay').classList.contains('hidden')).toBe(false);
            });

            test('resume button hides AFK overlay and continues', async function () {
                setup();
                await loadApp(file, true);

                for (var q = 0; q < 5; q++) {
                    for (var i = 0; i < 20; i++) vi.advanceTimersByTime(15000);
                    vi.advanceTimersByTime(3000);
                }

                document.getElementById('afkResume').click();

                expect(document.getElementById('afkOverlay').classList.contains('hidden')).toBe(true);
            });
        });

        describe('report question', function () {
            test('opens report overlay with question id', async function () {
                setup();
                await loadApp(file);

                document.getElementById('reportBtn').click();

                expect(document.getElementById('reportOverlay').classList.contains('hidden')).toBe(false);
                expect(document.getElementById('reportQuestionId').textContent).toBe('1');
            });

            test('confirm saves to localStorage', async function () {
                setup();
                await loadApp(file);

                document.getElementById('reportBtn').click();
                document.getElementById('reportConfirm').click();

                var reported = JSON.parse(localStorage.getItem('reportedQuestions'));
                expect(reported).toContain(1);
                expect(document.getElementById('reportOverlay').classList.contains('hidden')).toBe(true);
            });

            test('cancel closes overlay without saving', async function () {
                setup();
                await loadApp(file);

                document.getElementById('reportBtn').click();
                document.getElementById('reportCancel').click();

                expect(document.getElementById('reportOverlay').classList.contains('hidden')).toBe(true);
                expect(localStorage.getItem('reportedQuestions')).toBeNull();
            });
        });

        describe('input locked during transitions', function () {
            test('input is ignored after correct answer', async function () {
                setup();
                await loadApp(file);

                typeAndSubmit('Warszawa');
                expect(document.getElementById('score').textContent).toBe('1');

                typeAndSubmit('Warszawa');
                expect(document.getElementById('score').textContent).toBe('1');
            });
        });

        describe('advances to next question', function () {
            test('moves to next question after correct answer + delay', async function () {
                setup();
                await loadApp(file, true);

                typeAndSubmit('Warszawa');
                vi.advanceTimersByTime(3000);

                expect(document.getElementById('questionText').textContent).toBe('Kolor nieba');
                expect(localStorage.getItem('currentIndex')).toBe('1');
            });
        });
    });
});
