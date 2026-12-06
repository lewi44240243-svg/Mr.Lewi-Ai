
let chatHistory = [];
let attachedFile = null;
let authToken = localStorage.getItem('mrlewi_token') || '';

const $ = id => document.getElementById(id);

const elements = {
  loginForm: $('login-form'),
  loginPassword: $('login-password'),
  loginError: $('login-error'),
  authScreen: $('auth-screen'),
  inputArea: $('input-area'),
  chatBox: $('chat-box'),
  userInput: $('user-input'),
  sendBtn: $('send-btn'),
  fileInput: $('file-input'),
  filePreviewBar: $('file-preview-bar'),
  fileNameDisplay: $('file-name-display'),
  removeFile: $('remove-file'),
  attachBtn: $('attach-btn'),
  settingsOpen: $('settings-open'),
  settingsModal: $('settings-modal'),
  settingsClose: $('settings-close'),
  logoutBtn: $('logout-btn'),
  serverStatus: $('server-status'),
  exportBtn: $('export-btn'),
  clearHistoryBtn: $('clear-history-btn')
};

function apiHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${authToken}`
  };
}

function showStatus(message) {
  if (elements.serverStatus) {
    elements.serverStatus.textContent = message;
  }
}

function showLogin() {
  // Keep the login overlay visible until the user successfully signs in.
  if (elements.authScreen) elements.authScreen.style.display = 'flex';
  if (elements.inputArea) elements.inputArea.style.display = 'none';
}

function showApp() {
  // Reveal the authenticated chat UI and its controls.
  if (elements.authScreen) elements.authScreen.style.display = 'none';
  if (elements.inputArea) {
    elements.inputArea.style.display = 'flex';
    elements.inputArea.style.visibility = 'visible';
  }
  if (elements.settingsOpen) elements.settingsOpen.style.display = 'inline-flex';
  if (elements.logoutBtn) elements.logoutBtn.style.display = 'inline-flex';
}

function appendLinkedText(container, text) {
  const value = String(text || '');
  const urlPattern = /https?:\/\/[^\s<>()]+/gi;
  let lastIndex = 0;
  for (const match of value.matchAll(urlPattern)) {
    const start = match.index;
    const rawUrl = match[0];
    container.appendChild(document.createTextNode(value.slice(lastIndex, start)));
    const cleanUrl = rawUrl.replace(/[.,!?;:]+$/g, '');
    const trailing = rawUrl.slice(cleanUrl.length);
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const link = document.createElement('a');
        link.href = parsed.href;
        link.textContent = cleanUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        container.appendChild(link);
      } else {
        container.appendChild(document.createTextNode(cleanUrl));
      }
    } catch {
      container.appendChild(document.createTextNode(cleanUrl));
    }
    if (trailing) container.appendChild(document.createTextNode(trailing));
    lastIndex = start + rawUrl.length;
  }
  container.appendChild(document.createTextNode(value.slice(lastIndex)));
}

function addMessage(role, text, sources = [], searchEntryPoint = '') {
  if (!elements.chatBox) return;

  const message = document.createElement('div');
  message.className = `message ${role === 'user' ? 'user-msg' : 'ai-msg'}`;
  const content = document.createElement('div');
  appendLinkedText(content, text);
  message.appendChild(content);

  if (Array.isArray(sources) && sources.length) {
    const sourceBox = document.createElement('div');
    sourceBox.className = 'message-sources';
    const heading = document.createElement('strong');
    heading.textContent = 'ምንጮች / Sources';
    sourceBox.appendChild(heading);
    sources.forEach(source => {
      if (!source || typeof source.uri !== 'string' || !/^https?:\/\//i.test(source.uri)) return;
      const link = document.createElement('a');
      link.href = source.uri;
      link.textContent = source.title || source.uri;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      sourceBox.appendChild(link);
    });
    message.appendChild(sourceBox);
  }

  if (searchEntryPoint) {
    const searchFrame = document.createElement('iframe');
    searchFrame.className = 'google-search-suggestions';
    searchFrame.title = 'Google Search suggestions';
    searchFrame.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
    searchFrame.setAttribute('referrerpolicy', 'no-referrer');
    searchFrame.style.width = '100%';
    searchFrame.style.height = '110px';
    searchFrame.style.border = '0';
    searchFrame.srcdoc = searchEntryPoint;
    message.appendChild(searchFrame);
  }

  elements.chatBox.appendChild(message);
  elements.chatBox.scrollTop = elements.chatBox.scrollHeight;
}

function showChatHistory() {
  if (!elements.chatBox) return;

  elements.chatBox.innerHTML = '';

  chatHistory.forEach(item => {
    addMessage(item.role, item.text, item.sources || [], item.searchEntryPoint || '');
  });
}

async function loadCloudHistory() {
  showStatus('የውይይት ታሪክ በመጫን ላይ...');

  try {
    const response = await fetch('/api/history', {
      headers: apiHeaders()
    });

    if (response.status === 401) {
      logout();
      return false;
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'History loading failed');
    }

    chatHistory = Array.isArray(data.history) ? data.history : [];

    showChatHistory();
    localStorage.setItem('mrlewi_history', JSON.stringify(chatHistory));

    showStatus('Cloud Memory ተገናኝቷል ✓');
    return true;
  } catch (error) {
    console.error(error);
    showStatus('የCloud Memory ግንኙነት አልተሳካም።');
    alert('የውይይት ታሪክን ከCloud Memory ማምጣት አልተቻለም።');
    return false;
  }
}

async function saveCloudMessage(role, text, sources = [], searchEntryPoint = '') {
  const response = await fetch('/api/history', {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify({ role, text, sources, searchEntryPoint })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Message could not be saved');
  }

  return data;
}

function saveLocalHistory() {
  localStorage.setItem('mrlewi_history', JSON.stringify(chatHistory));
}

async function login(password) {
  try {
    showStatus('በመግባት ላይ...');

    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Login failed');
    }

    authToken = data.token;
    localStorage.setItem('mrlewi_token', authToken);

    showApp();

    const loaded = await loadCloudHistory();

    if (!loaded) return;

    if (elements.loginPassword) {
      elements.loginPassword.value = '';
    }

  } catch (error) {
    console.error(error);

    if (elements.loginError) {
      elements.loginError.textContent = error.message;
    } else {
      alert(error.message);
    }

    showLogin();
  }
}

function logout() {
  authToken = '';
  localStorage.removeItem('mrlewi_token');
  chatHistory = [];
  showLogin();
  showStatus('Logged out');
}

async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;
      resolve(result.split(',')[1]);
    };

    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function displayFile(file) {
  attachedFile = file;

  if (elements.fileNameDisplay) {
    elements.fileNameDisplay.textContent = file.name;
  }

  if (elements.filePreviewBar) {
    elements.filePreviewBar.style.display = '';
  }
}

function removeAttachedFile() {
  attachedFile = null;

  if (elements.fileInput) {
    elements.fileInput.value = '';
  }

  if (elements.filePreviewBar) {
    elements.filePreviewBar.style.display = 'none';
  }
}

async function sendMessage() {
  if (!elements.userInput || !elements.sendBtn) return;

  const message = elements.userInput.value.trim();

  if (!message && !attachedFile) return;

  if (!authToken) {
    alert('እባክህ መጀመሪያ Login አድርግ።');
    return;
  }

  elements.sendBtn.disabled = true;

  const displayText = attachedFile
    ? `${message}${message ? '\n' : ''}[Attachment: ${attachedFile.name}]`
    : message;

  try {
    addMessage('user', displayText);

    elements.userInput.value = '';

    await saveCloudMessage('user', displayText);

    chatHistory.push({
      role: 'user',
      text: displayText
    });

    saveLocalHistory();

    let attachment = null;

    if (attachedFile) {
      attachment = {
        data: await fileToBase64(attachedFile),
        mimeType: attachedFile.type || 'application/octet-stream'
      };
    }

    const fileToSend = attachedFile;
    removeAttachedFile();

    showStatus('AI በመመለስ ላይ...');

    const pdfAnalysis = fileToSend?.type === 'application/pdf';
    const response = await fetch(pdfAnalysis ? '/api/pdf/analyze' : '/api/chat', {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify({
        message,
        attachment
      })
    });

    const data = await response.json();

    if (response.status === 401) {
      logout();
      throw new Error('Login ጊዜው አልቋል። እንደገና Login አድርግ።');
    }

    if (!response.ok) {
      throw new Error(data.error || 'AI request failed');
    }

    const answer = data.reply || 'ምንም መልስ አልተገኘም።';

    const sources = Array.isArray(data.sources) ? data.sources : [];
    const searchEntryPoint = data.searchEntryPoint || '';
    addMessage('model', answer, sources, searchEntryPoint);

    await saveCloudMessage('model', answer, sources, searchEntryPoint);

    chatHistory.push({
      role: 'model',
      text: answer,
      sources,
      searchEntryPoint
    });

    saveLocalHistory();

    showStatus('Cloud Memory ተቀምጧል ✓');

  } catch (error) {
    console.error(error);
    addMessage('model', `ስህተት: ${error.message}`);
    showStatus('ማስቀመጥ ወይም መልስ ማግኘት አልተሳካም።');
  } finally {
    elements.sendBtn.disabled = false;
  }
}

function exportHistory() {
  const content = chatHistory.map(item => {
    const role = item.role === 'user' ? 'You' : 'Mr.Lewi AI';
    return `${role}:\n${item.text}`;
  }).join('\n\n');

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = 'mr-lewi-chat-history.txt';
  link.click();

  URL.revokeObjectURL(url);
}

function clearHistory() {
  alert('የCloud Memory ታሪክ እንዳይጠፋ ይህ ቁልፍ ለጊዜው ተዘግቷል።');
}

if (elements.loginForm) {
  elements.loginForm.addEventListener('submit', event => {
    event.preventDefault();

    const password = elements.loginPassword?.value || '';
    login(password);
  });
}

if (elements.sendBtn) {
  elements.sendBtn.addEventListener('click', sendMessage);
}

if (elements.userInput) {
  elements.userInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });
}

if (elements.attachBtn && elements.fileInput) {
  elements.attachBtn.addEventListener('click', () => {
    elements.fileInput.click();
  });
}

if (elements.fileInput) {
  elements.fileInput.addEventListener('change', event => {
    const file = event.target.files?.[0];
    if (file) displayFile(file);
  });
}

if (elements.removeFile) {
  elements.removeFile.addEventListener('click', removeAttachedFile);
}

if (elements.settingsOpen && elements.settingsModal) {
  elements.settingsOpen.addEventListener('click', () => {
    elements.settingsModal.style.display = 'flex';
  });
}

if (elements.settingsClose && elements.settingsModal) {
  elements.settingsClose.addEventListener('click', () => {
    elements.settingsModal.style.display = 'none';
  });
}

if (elements.logoutBtn) {
  elements.logoutBtn.addEventListener('click', logout);
}

if (elements.exportBtn) {
  elements.exportBtn.addEventListener('click', exportHistory);
}

if (elements.clearHistoryBtn) {
  elements.clearHistoryBtn.addEventListener('click', clearHistory);
}

// Always show the lock screen when the app is opened.
// The saved token remains available and is reused after the passcode is verified.
showLogin();
