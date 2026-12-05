const $ = (id) => document.getElementById(id);

let authToken = localStorage.getItem('mrlewi_token') || '';
let attachedFile = null;
let chatHistory = JSON.parse(
  localStorage.getItem('mrlewi_history') || '[]'
);

function saveHistory() {
  localStorage.setItem('mrlewi_history', JSON.stringify(chatHistory));
}

function showMessage(text, type = 'ai-msg') {
  const box = $('chat-box');
  const message = document.createElement('div');

  message.className = `message ${type}`;
  message.textContent = text;

  box.appendChild(message);
  box.scrollTop = box.scrollHeight;

  return message;
}

function showChatHistory() {
  chatHistory.forEach((item) => {
    showMessage(item.text, item.type);
  });
}

function setUnlocked() {
  $('auth-screen').style.display = 'none';
  $('input-area').style.visibility = 'visible';
  $('settings-open').style.display = 'inline-block';
  $('logout-btn').style.display = 'inline-block';
}

function setLocked() {
  $('auth-screen').style.display = 'flex';
  $('input-area').style.visibility = 'hidden';
  $('settings-open').style.display = 'none';
  $('logout-btn').style.display = 'none';
}

async function login(event) {
  event.preventDefault();

  const passcode = $('login-password').value;
  const errorBox = $('login-error');

  errorBox.textContent = 'Checking...';

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ passcode })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Login failed.');
    }

    authToken = data.token;
    localStorage.setItem('mrlewi_token', authToken);

    errorBox.textContent = '';
    $('login-password').value = '';

    setUnlocked();
    showChatHistory();
  } catch (error) {
    errorBox.textContent = error.message;
  }
}

async function sendMessage() {
  const input = $('user-input');
  const text = input.value.trim();

  if (!text && !attachedFile) return;

  const contents = [];

  if (chatHistory.length > 0) {
    const previous = chatHistory.slice(-12);

    previous.forEach((item) => {
      if (item.type === 'user-msg') {
        contents.push({
          role: 'user',
          parts: [{ text: item.text }]
        });
      } else {
        contents.push({
          role: 'model',
          parts: [{ text: item.text }]
        });
      }
    });
  }

  const parts = [];

  if (text) {
    parts.push({ text });
  }

  if (attachedFile) {
    const base64 = await fileToBase64(attachedFile);

    parts.push({
      inlineData: {
        mimeType: attachedFile.type,
        data: base64
      }
    });
  }

  contents.push({
    role: 'user',
    parts
  });

  const displayText = text || '📎 ' + attachedFile.name;

  showMessage(displayText, 'user-msg');

  chatHistory.push({
    text: displayText,
    type: 'user-msg'
  });

  saveHistory();

  input.value = '';
  removeAttachedFile();

  const loading = showMessage('Mr.Lewi is thinking...');

  $('send-btn').disabled = true;

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        model: 'gemini-2.5-flash',
        contents
      })
    });

    const data = await response.json();

    if (response.status === 401) {
      localStorage.removeItem('mrlewi_token');
      authToken = '';
      setLocked();
      throw new Error('Session expired. Please unlock again.');
    }

    if (!response.ok) {
      throw new Error(
        data.error?.message ||
        data.error ||
        'AI request failed.'
      );
    }

    const answer = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('\n')
      .trim();

    if (!answer) {
      throw new Error('The AI returned an empty response.');
    }

    loading.textContent = answer;

    chatHistory.push({
      text: answer,
      type: 'ai-msg'
    });

    saveHistory();

  } catch (error) {
    loading.textContent = 'Error: ' + error.message;
  } finally {
    $('send-btn').disabled = false;
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(reader.result.split(',')[1]);
    };

    reader.onerror = () => reject(
      new Error('Could not read the attached file.')
    );

    reader.readAsDataURL(file);
  });
}

function removeAttachedFile() {
  attachedFile = null;
  $('file-input').value = '';
  $('file-preview-bar').style.display = 'none';
}

function attachFile(event) {
  const file = event.target.files[0];

  if (!file) return;

  const allowed = [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp'
  ];

  if (!allowed.includes(file.type)) {
    alert('Please attach a PDF, JPG, PNG, or WEBP file.');
    return;
  }

  if (file.size > 12 * 1024 * 1024) {
    alert('File size must be less than 12 MB.');
    return;
  }

  attachedFile = file;

  $('file-name-display').textContent = '📎 ' + file.name;
  $('file-preview-bar').style.display = 'flex';
}

function openSettings() {
  $('settings-modal').style.display = 'flex';
  $('settings-modal').setAttribute('aria-hidden', 'false');
}

function closeSettings() {
  $('settings-modal').style.display = 'none';
  $('settings-modal').setAttribute('aria-hidden', 'true');
}

function exportHistory() {
  const backup = new Blob(
    [JSON.stringify(chatHistory, null, 2)],
    { type: 'application/json' }
  );

  const url = URL.createObjectURL(backup);
  const link = document.createElement('a');

  link.href = url;
  link.download = 'Mr-Lewi-Memory-Backup.json';
  link.click();

  URL.revokeObjectURL(url);
}

function clearHistory() {
  if (!confirm('Are you sure you want to delete chat history?')) {
    return;
  }

  chatHistory = [];
  saveHistory();

  $('chat-box').innerHTML = `
    <div class="message ai-msg">
      <h3>Hello Mr.Lewi!</h3>
      Welcome to your personal AI workspace.
    </div>
  `;

  closeSettings();
}

function logout() {
  authToken = '';
  localStorage.removeItem('mrlewi_token');
  setLocked();
}

$('login-form').addEventListener('submit', login);
$('send-btn').addEventListener('click', sendMessage);

$('user-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

$('attach-btn').addEventListener('click', () => {
  $('file-input').click();
});

$('file-input').addEventListener('change', attachFile);
$('remove-file').addEventListener('click', removeAttachedFile);

$('settings-open').addEventListener('click', openSettings);
$('settings-close').addEventListener('click', closeSettings);
$('logout-btn').addEventListener('click', logout);

$('export-btn').addEventListener('click', exportHistory);
$('clear-history-btn').addEventListener('click', clearHistory);

if (authToken) {
  setUnlocked();
  showChatHistory();
} else {
  setLocked();
}
