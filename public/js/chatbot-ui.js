import {
  apiJson,
  copyText,
  escapeHtml,
  formatTimeOnly,
  renderMarkdownLite,
  statusBadge,
  showToast,
} from './utils.js';

const STORAGE_KEY = 'sipemandu_chat_state_v1';

export function initChatbot({ defaultChips, onTicketCreated, onTrackTicket }) {
  const widgetWindow = document.getElementById('chatWidgetWindow');
  const fab = document.getElementById('chatFab');
  const widgetCloseBtn = document.getElementById('widgetCloseBtn');
  const widgetResetBtn = document.getElementById('widgetResetBtn');
  const pageResetBtn = document.getElementById('pageChatResetBtn');
  const heroOpenChatBtn = document.getElementById('heroOpenChatBtn');

  const containers = [
    document.getElementById('widgetChatMessages'),
    document.getElementById('pageChatMessages'),
  ].filter(Boolean);

  const forms = [
    { form: document.getElementById('widgetChatForm'), input: document.getElementById('widgetChatInput') },
    { form: document.getElementById('pageChatForm'), input: document.getElementById('pageChatInput') },
  ].filter((x) => x.form && x.input);

  let state = loadState(defaultChips);
  let sending = false;

  function makeWelcomeMessage(chips) {
    return {
      role: 'bot',
      text:
        'Halo! Saya **Si Mandu**, asisten layanan otomatis **Kecamatan Mlandingan**.\n\n' +
        'Saya dapat membantu Anda **melapor pengaduan lewat chat**, **mengecek status tiket**, atau menjawab info layanan seperti **KTP-el, KK, SKTM, bansos, dan jam operasional**.\n\n' +
        'Ada yang bisa saya bantu hari ini?',
      chips: chips || defaultChips,
      at: new Date().toISOString(),
    };
  }

  function loadState(chips) {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && Array.isArray(saved.messages) && saved.messages.length) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return {
      messages: [makeWelcomeMessage(chips)],
      draft: null,
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }

  function renderMessageHtml(msg, isLast) {
    const cls = msg.role === 'user' ? 'user' : 'bot';
    const bubbleHtml = msg.role === 'user' ? escapeHtml(msg.text) : renderMarkdownLite(msg.text);

    let ticketCardHtml = '';
    if (msg.ticketCard) {
      const t = msg.ticketCard;
      ticketCardHtml = `
        <div class="chat-ticket-card">
          <div class="chat-ticket-card-top">
            <span class="ticket-mono">${escapeHtml(t.ticketCode)}</span>
            ${statusBadge(t.status)}
          </div>
          <div><strong>${escapeHtml(t.title)}</strong></div>
          <div class="muted">${escapeHtml(t.category)} • Desa ${escapeHtml(t.village)}</div>
          <div class="chat-ticket-actions">
            <button type="button" class="btn btn-outline btn-sm" data-chat-copy="${escapeHtml(t.ticketCode)}">Salin Kode</button>
            <button type="button" class="btn btn-primary btn-sm" data-chat-track="${escapeHtml(t.ticketCode)}">Lihat Timeline</button>
          </div>
        </div>
      `;
    }

    let chipsHtml = '';
    if (isLast && Array.isArray(msg.chips) && msg.chips.length) {
      chipsHtml = `<div class="chat-chips">${msg.chips
        .map(
          (c) =>
            `<button type="button" class="chat-chip" data-chip-val="${escapeHtml(c.value)}">${escapeHtml(c.label)}</button>`
        )
        .join('')}</div>`;
    }

    return `
      <div class="msg-row ${cls}">
        <div class="msg-bubble">${bubbleHtml}${ticketCardHtml}</div>
        ${chipsHtml}
        <span class="msg-time">${formatTimeOnly(msg.at)}</span>
      </div>
    `;
  }

  function renderAll() {
    const html =
      state.messages.map((m, idx) => renderMessageHtml(m, idx === state.messages.length - 1 && !sending)).join('') +
      (sending
        ? `<div class="msg-row bot"><div class="msg-bubble"><div class="typing-dots"><span></span><span></span><span></span></div></div></div>`
        : '');

    for (const box of containers) {
      box.innerHTML = html;
      box.scrollTop = box.scrollHeight;
    }
  }

  async function sendMessage(rawText) {
    const text = String(rawText || '').trim();
    if (!text || sending) return;

    state.messages.push({
      role: 'user',
      text,
      at: new Date().toISOString(),
    });
    sending = true;
    saveState();
    renderAll();

    try {
      const res = await apiJson('/api/chat', {
        method: 'POST',
        body: { message: text, draft: state.draft },
      });

      // Brief natural typing pause
      await new Promise((r) => setTimeout(r, 260));

      state.draft = res.draft || null;
      state.messages.push({
        role: 'bot',
        text: res.reply || 'Baik, pesan diterima.',
        chips: res.chips || defaultChips,
        ticketCard: res.ticketCard || null,
        at: new Date().toISOString(),
      });

      if (res.intent === 'lapor_sukses' && res.ticketCard && typeof onTicketCreated === 'function') {
        showToast(`Tiket ${res.ticketCard.ticketCode} berhasil dibuat lewat Si Mandu!`);
        onTicketCreated(res.ticketCard);
      }
    } catch (err) {
      state.messages.push({
        role: 'bot',
        text: `Maaf, terjadi kendala koneksi: ${err.message}`,
        chips: defaultChips,
        at: new Date().toISOString(),
      });
    } finally {
      sending = false;
      saveState();
      renderAll();
    }
  }

  function resetChat() {
    state = { messages: [makeWelcomeMessage(defaultChips)], draft: null };
    saveState();
    renderAll();
    showToast('Percakapan Si Mandu dimulai ulang.');
  }

  function openWidget() {
    widgetWindow.hidden = false;
    fab.style.display = 'none';
    renderAll();
    setTimeout(() => {
      const inp = document.getElementById('widgetChatInput');
      if (inp) inp.focus();
    }, 60);
  }

  function closeWidget() {
    widgetWindow.hidden = true;
    fab.style.display = 'inline-flex';
  }

  fab?.addEventListener('click', openWidget);
  widgetCloseBtn?.addEventListener('click', closeWidget);
  heroOpenChatBtn?.addEventListener('click', openWidget);
  widgetResetBtn?.addEventListener('click', resetChat);
  pageResetBtn?.addEventListener('click', resetChat);

  for (const { form, input } of forms) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      input.value = '';
      sendMessage(val);
    });
  }

  // Event delegation for chips & ticket cards inside both chat panels
  for (const box of containers) {
    box.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chip-val]');
      if (chip) {
        sendMessage(chip.getAttribute('data-chip-val'));
        return;
      }
      const copyBtn = e.target.closest('[data-chat-copy]');
      if (copyBtn) {
        copyText(copyBtn.getAttribute('data-chat-copy'));
        return;
      }
      const trackBtn = e.target.closest('[data-chat-track]');
      if (trackBtn && typeof onTrackTicket === 'function') {
        const code = trackBtn.getAttribute('data-chat-track');
        closeWidget();
        onTrackTicket(code);
      }
    });
  }

  // Quick topic buttons on Chatbot page sidebar
  document.querySelectorAll('[data-chat-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sendMessage(btn.getAttribute('data-chat-prompt'));
    });
  });

  renderAll();

  return {
    openWidget,
    closeWidget,
    sendMessage,
    resetChat,
  };
}
