// Виджет ИИ-помощника VARBUS.
// Общается только с серверной функцией /.netlify/functions/chat.
// История переписки хранится в памяти вкладки и никуда не сохраняется.

(function () {
  'use strict';

  if (window.__varbusAssistantLoaded) return;
  window.__varbusAssistantLoaded = true;

  var ENDPOINT = '/.netlify/functions/chat';
  var MAX_HISTORY = 8;
  var MAX_INPUT = 1000;

  var history = [];
  var busy = false;

  var root = document.createElement('div');
  root.className = 'vb-assistant';
  root.innerHTML = [
    '<button class="vb-launcher" type="button" aria-label="Відкрити помічника" aria-expanded="false" aria-controls="vbPanel">',
    '  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">',
    '    <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.6 9.6 0 0 1-3.8-.8L3 21l1.9-4.6A8.3 8.3 0 0 1 3 11.5 8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    '    <circle cx="8.5" cy="11.5" r="1" fill="currentColor"/><circle cx="12" cy="11.5" r="1" fill="currentColor"/><circle cx="15.5" cy="11.5" r="1" fill="currentColor"/>',
    '  </svg>',
    '</button>',
    '<section id="vbPanel" class="vb-panel" role="dialog" aria-modal="false" aria-labelledby="vbTitle" hidden>',
    '  <header class="vb-head">',
    '    <div class="vb-head-text">',
    '      <strong id="vbTitle">Помічник VARBUS</strong>',
    '      <span>Промислова вишивка · онлайн</span>',
    '    </div>',
    '    <button class="vb-close" type="button" aria-label="Закрити помічника">×</button>',
    '  </header>',
    '  <div class="vb-log" role="log" aria-live="polite" aria-relevant="additions">',
    '    <div class="vb-msg vb-bot">Вітаю! Я помічник VARBUS. Розкажу про вишивку, ціни, тиражі та доставку. Для 1–2 шт. оцифрування макета платне, від 3 шт. одного дизайну — безкоштовне. Що вас цікавить?</div>',
    '  </div>',
    '  <div class="vb-chips" aria-label="Швидкі питання">',
    '    <button type="button" class="vb-chip" data-q="Скільки коштує вишивка логотипа?">Ціни</button>',
    '    <button type="button" class="vb-chip" data-q="Яке мінімальне замовлення?">Тиражі</button>',
    '    <button type="button" class="vb-chip" data-q="Скільки часу займає виконання?">Терміни</button>',
    '    <button type="button" class="vb-chip" data-q="Як відбувається доставка по Україні?">Доставка</button>',
    '  </div>',
    '  <form class="vb-form">',
    '    <label class="vb-sr" for="vbInput">Ваше питання</label>',
    '    <textarea id="vbInput" rows="1" maxlength="' + MAX_INPUT + '" placeholder="Напишіть питання…" autocomplete="off"></textarea>',
    '    <button class="vb-send" type="submit" aria-label="Надіслати">',
    '      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">',
    '        <path d="M4 12 20 4l-4 16-4.5-6.5L4 12Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    '        <path d="m11.5 13.5 3-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    '      </svg>',
    '    </button>',
    '  </form>',
    '  <div class="vb-foot">',
    '    <span>ШІ-відповіді можуть бути неточними.</span>',
    '    <button type="button" class="vb-lead">Передати заявку</button>',
    '  </div>',
    '</section>'
  ].join('');

  document.body.appendChild(root);

  var launcher = root.querySelector('.vb-launcher');
  var panel = root.querySelector('.vb-panel');
  var closeBtn = root.querySelector('.vb-close');
  var log = root.querySelector('.vb-log');
  var form = root.querySelector('.vb-form');
  var input = root.querySelector('#vbInput');
  var sendBtn = root.querySelector('.vb-send');
  var leadBtn = root.querySelector('.vb-lead');
  var chips = root.querySelectorAll('.vb-chip');

  function scrollToBottom() {
    log.scrollTop = log.scrollHeight;
  }

  function addMessage(role, text) {
    var bubble = document.createElement('div');
    bubble.className = 'vb-msg ' + (role === 'user' ? 'vb-user' : 'vb-bot');
    bubble.textContent = text;
    log.appendChild(bubble);
    scrollToBottom();
    return bubble;
  }

  function addTyping() {
    var wrap = document.createElement('div');
    wrap.className = 'vb-msg vb-bot vb-typing';
    wrap.setAttribute('aria-label', 'Помічник друкує');
    wrap.innerHTML = '<span></span><span></span><span></span>';
    log.appendChild(wrap);
    scrollToBottom();
    return wrap;
  }

  function setBusy(state) {
    busy = state;
    sendBtn.disabled = state;
    input.disabled = state;
    form.classList.toggle('is-busy', state);
  }

  function trimHistory() {
    if (history.length > MAX_HISTORY) {
      history = history.slice(history.length - MAX_HISTORY);
    }
    while (history.length && history[0].role !== 'user') history.shift();
  }

  function openPanel() {
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    root.classList.add('is-open');
    window.requestAnimationFrame(function () {
      input.focus();
      scrollToBottom();
    });
  }

  function closePanel() {
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    root.classList.remove('is-open');
    launcher.focus();
  }

  function togglePanel() {
    if (panel.hidden) openPanel();
    else closePanel();
  }

  async function sendMessage(raw) {
    var text = String(raw == null ? '' : raw).trim().slice(0, MAX_INPUT);
    if (!text || busy) return;

    openPanel();
    addMessage('user', text);
    history.push({ role: 'user', content: text });
    trimHistory();

    input.value = '';
    input.style.height = 'auto';
    setBusy(true);

    var typing = addTyping();

    try {
      var response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-MAX_HISTORY) })
      });

      var data = {};
      try {
        data = await response.json();
      } catch (e) {
        data = {};
      }

      if (!response.ok || !data.ok || !data.reply) {
        throw new Error(data.error || 'Не вдалося отримати відповідь.');
      }

      addMessage('bot', data.reply);
      history.push({ role: 'assistant', content: data.reply });
      trimHistory();
    } catch (error) {
      var fallback = error && error.message && error.message !== 'Failed to fetch'
        ? error.message
        : 'Не вдалося зв’язатися з помічником. Напишіть у Telegram: t.me/Sv_rura або зателефонуйте +38(095)-528-98-73.';
      addMessage('bot', fallback);
    } finally {
      if (typing.parentNode) typing.parentNode.removeChild(typing);
      setBusy(false);
      input.focus();
    }
  }

  function goToLead() {
    closePanel();

    var contactForm = document.getElementById('contactForm');
    var messageField = document.getElementById('customerMessage');

    if (!contactForm) {
      window.location.href = 'index.html#contactForm';
      return;
    }

    if (messageField && !messageField.value.trim()) {
      var lastQuestion = '';
      for (var i = history.length - 1; i >= 0; i -= 1) {
        if (history[i].role === 'user') {
          lastQuestion = history[i].content;
          break;
        }
      }
      messageField.value = lastQuestion
        ? 'Питання з чату: ' + lastQuestion
        : 'Хочу консультацію щодо вишивки.';
      messageField.dispatchEvent(new Event('input', { bubbles: true }));
    }

    contactForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(function () {
      var nameField = document.getElementById('customerName');
      if (nameField) nameField.focus({ preventScroll: true });
    }, 500);
  }

  launcher.addEventListener('click', togglePanel);
  closeBtn.addEventListener('click', closePanel);
  leadBtn.addEventListener('click', goToLead);

  panel.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel();
    }
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    sendMessage(input.value);
  });

  input.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage(input.value);
    }
  });

  input.addEventListener('input', function () {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  });

  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      sendMessage(chip.getAttribute('data-q'));
    });
  });
})();
