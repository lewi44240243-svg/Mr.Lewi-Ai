import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  deleteDoc,
  doc,
  query,
  orderBy,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ==========================================
// 1. የግል ቅንብሮችህን እዚህ ሙላ (CONFIG)
// ==========================================
const CONFIG = {
  SECRET_PASSCODE: "36963", 
  GEMINI_API_KEY: "AQ.Ab8RN6Iw7hptzU4c6Tg4d1eSutzgfqNiUxfkZj6uN1RvrKCvuQ", 
  GEMINI_MODEL: "gemini-2.5-flash", 
  TELEGRAM_BOT_TOKEN: "9262034667:AAEbLvopjo-LMwnJZEb-OfwtCIU0kc_kzic", 
  TELEGRAM_CHAT_ID: "6103313006",  
  FIREBASE_CONFIG: {
    apiKey: "AIzaSyDyJ66129roin7K_YtFufTUSkqWnrw_zWY",
        authDomain: "mr-lewi-ai.firebaseapp.com",
    projectId: "mr-lewi-ai",
    storageBucket: "mr-lewi-ai.firebasestorage.app",
    messagingSenderId: "52234519293",
    appId: "1:52234519293:web:15b13c468dcc8725593494",
    measurementId: "G-HSHQ5J9HJR"
  }
};


// ==========================================
// 2. FIREBASE CLOUD MEMORY INITIALIZATION
// ==========================================
const fbApp = initializeApp(CONFIG.FIREBASE_CONFIG);
const db = getFirestore(fbApp);
const messagesRef = collection(db, "mrlewi_chats");

let isUnlocked = sessionStorage.getItem("mrlewi_unlocked") === "true";
let attachedFile = null;
let conversationHistory = [];

const $ = id => document.getElementById(id);
const chatBox = $("chat-box");

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function formatAIText(raw) {
  let text = escapeHTML(raw);
  text = text.replace(/```([\s\S]*?)```/g, (_m, code) => `<pre><code>${code.trim()}</code></pre>`);
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/^###\s+(.+)$/gm, "<h3>$1</h3>");
  text = text.replace(/^##\s+(.+)$/gm, "<h2>$1</h2>");
  text = text.replace(/\n/g, "<br>");
  return text;
}

function addMessage(text, role, sources = [], isLoading = false) {
  const item = document.createElement("div");
  item.className = `message ${role === "user" ? "user-msg" : "ai-msg"}`;
  if (isLoading) item.id = "loading-message";

  const content = document.createElement("div");
  if (role === "user") content.textContent = text;
  else content.innerHTML = formatAIText(text);
  item.appendChild(content);

  if (role === "model" && sources && sources.length) {
    const sourceBox = document.createElement("section");
    sourceBox.className = "ai-sources";
    const heading = document.createElement("h4");
    heading.textContent = "🔎 Sources & References";
    sourceBox.appendChild(heading);

    const list = document.createElement("ul");
    const seen = new Set();
    sources.forEach(source => {
      try {
        const url = new URL(source.uri);
        if (url.protocol !== "https:" || seen.has(url.href)) return;
        seen.add(url.href);
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = url.href;
        a.textContent = source.title || url.hostname;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        li.appendChild(a);
        list.appendChild(li);
      } catch {
        // Ignore invalid URLs
      }
    });
    if (list.children.length) {
      sourceBox.appendChild(list);
      item.appendChild(sourceBox);
    }
  }

  if (role === "model" && !isLoading) {
    const actions = document.createElement("div");
    actions.className = "action-row";

    const copy = document.createElement("button");
    copy.className = "small-action";
    copy.textContent = "📋 Copy";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text);
        copy.textContent = "✓ Copied";
      } catch {
        alert("Copy is not available in this browser.");
      }
    });

    const telegram = document.createElement("button");
    telegram.className = "tg-post-btn";
    telegram.textContent = "Post to Telegram";
    telegram.addEventListener("click", () => postToTelegram(text));

    actions.append(copy, telegram);
    item.appendChild(actions);
  }

  chatBox.appendChild(item);
  chatBox.scrollTop = chatBox.scrollHeight;
  return item;
}

function setSignedIn(signedIn) {
  $("auth-screen").style.display = signedIn ? "none" : "flex";
  $("input-area").style.visibility = signedIn ? "visible" : "hidden";
  $("logout-btn").style.display = signedIn ? "inline-block" : "none";
  $("settings-open").style.display = signedIn ? "inline-block" : "none";
}

async function signIn(event) {
  event.preventDefault();
  $("login-error").textContent = "";
  const entered = $("login-password").value;

  if (entered === CONFIG.SECRET_PASSCODE) {
    isUnlocked = true;
    sessionStorage.setItem("mrlewi_unlocked", "true");
    $("login-password").value = "";
    setSignedIn(true);
    await loadHistory();
  } else {
    $("login-error").textContent = "Incorrect passcode. Try again.";
  }
}

async function loadHistory() {
  chatBox.innerHTML = "";
  conversationHistory = [];
  const loadingNotice = addMessage("Loading cloud memory…", "model", [], true);

  try {
    const q = query(messagesRef, orderBy("createdAt", "asc"), limit(100));
    const snapshot = await getDocs(q);
    loadingNotice.remove();

    if (snapshot.empty) {
      addMessage(
        "Hello Mr.Lewi! Welcome to your personal AI workspace. Send text, images, or PDF files. Current web answers can include source links.",
        "model"
      );
      return;
    }

    snapshot.forEach(docSnap => {
      const m = docSnap.data();
      addMessage(m.text, m.role, m.sources || []);
      conversationHistory.push({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.text }]
      });
    });
  } catch (error) {
    loadingNotice.remove();
    addMessage(`Cloud Memory Error: ${error.message}. Check your Firebase config and rules.`, "model");
  }
}

async function saveMessageToCloud(role, text, sources = []) {
  try {
    await addDoc(messagesRef, {
      role,
      text,
      sources,
      createdAt: serverTimestamp()
    });
  } catch (err) {
    console.error("Failed to save message to Firestore:", err);
  }
}

function handleFile(file) {
  if (!file) return;
  const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) {
    return alert("Please select a PDF, JPG, PNG, or WEBP file.");
  }
  if (file.size > 18 * 1024 * 1024) {
    return alert("File size must be 18 MB or less.");
  }
  const reader = new FileReader();
  reader.onload = () => {
    attachedFile = {
      name: file.name,
      mimeType: file.type,
      data: String(reader.result).split(",")[1]
    };
    $("file-name-display").textContent = `📎 ${file.name}`;
    $("file-preview-bar").style.display = "flex";
  };
  reader.onerror = () => alert("Could not read this file.");
  reader.readAsDataURL(file);
}

function clearFile() {
  attachedFile = null;
  $("file-input").value = "";
  $("file-preview-bar").style.display = "none";
}

async function sendMessage() {
  const field = $("user-input");
  const message = field.value.trim();
  if ((!message && !attachedFile) || $("send-btn").disabled) return;
  if (!isUnlocked) return setSignedIn(false);

  const file = attachedFile;
  const display = file ? `${file.name}\n${message}` : message;
  addMessage(display, "user");
  field.value = "";
  clearFile();
  $("send-btn").disabled = true;

  await saveMessageToCloud("user", display);

  const loading = addMessage("Analyzing & searching the web…", "model", [], true);

  try {
    const userParts = [];
    if (file) {
      userParts.push({
        inlineData: {
          mimeType: file.mimeType,
          data: file.data
        }
      });
    }
    if (message) {
      userParts.push({ text: message });
    }

    const recentContext = conversationHistory.slice(-16);
    const contents = [...recentContext, { role: "user", parts: userParts }];

    const endpoint = "https://" + "generativelanguage" + ".googleapis" + ".com/v1beta/models/" + CONFIG.GEMINI_MODEL + ":generateContent";
    
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": CONFIG.GEMINI_API_KEY
      },

      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text: "You are Mr.Lewi's elite Personal AI assistant. Provide deep, structured, accurate analysis and up-to-date daily news. Use Google Search when needed for current events, facts, and verification. Always respond clearly in the language the user asks in (Amharic or English)."
          }]
        },
        contents,
        tools: [{ googleSearch: {} }]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || "Gemini API request failed.");
    }

    const candidate = data.candidates?.[0];
    const answerText = candidate?.content?.parts?.map(p => p.text || "").join("") || "No response generated.";

    // Extract Google Search Grounding Source Links
    const chunks = candidate?.groundingMetadata?.groundingChunks || [];
    const sources = chunks
      .filter(c => c.web && c.web.uri)
      .map(c => ({ uri: c.web.uri, title: c.web.title || c.web.uri }));

    loading.remove();
    addMessage(answerText, "model", sources);

    conversationHistory.push({ role: "user", parts: [{ text: display }] });
    conversationHistory.push({ role: "model", parts: [{ text: answerText }] });

    await saveMessageToCloud("model", answerText, sources);
  } catch (error) {
    loading.remove();
    addMessage(`Error: ${error.message}`, "model");
  } finally {
    $("send-btn").disabled = false;
    field.focus();
  }
}

async function postToTelegram(text) {
  if (!CONFIG.TELEGRAM_BOT_TOKEN || !CONFIG.TELEGRAM_CHAT_ID) {
    return alert("Telegram Bot Token and Chat ID are not set in app.js CONFIG.");
  }
  if (!confirm("Post this answer to your Telegram channel?")) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${CONFIG.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: CONFIG.TELEGRAM_CHAT_ID,
        text: text.slice(0, 4000)
      })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.description || "Telegram error");
    alert("Posted to Telegram successfully.");
  } catch (error) {
    alert(error.message);
  }
}

async function exportBackup() {
  try {
    const q = query(messagesRef, orderBy("createdAt", "asc"));
    const snapshot = await getDocs(q);
    const messages = snapshot.docs.map(d => d.data());
    const blob = new Blob([JSON.stringify(messages, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "MrLewi_AI_Backup.json";
    a.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    alert(`Export failed: ${error.message}`);
  }
}

async function clearHistory() {
  if (!confirm("Permanently delete all saved chat history from cloud?")) return;
  try {
    const snapshot = await getDocs(messagesRef);
    const deletes = snapshot.docs.map(d => deleteDoc(doc(db, "mrlewi_chats", d.id)));
    await Promise.all(deletes);
    conversationHistory = [];
    chatBox.innerHTML = "";
    addMessage("Chat history cleared. Start a new conversation.", "model");
  } catch (error) {
    alert(`Delete failed: ${error.message}`);
  }
}

$("login-form").addEventListener("submit", signIn);
$("attach-btn").addEventListener("click", () => $("file-input").click());
$("file-input").addEventListener("change", e => handleFile(e.target.files[0]));
$("remove-file").addEventListener("click", clearFile);
$("send-btn").addEventListener("click", sendMessage);
$("user-input").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

$("settings-open").addEventListener("click", async () => {
  $("settings-modal").style.display = "flex";
  $("settings-modal").setAttribute("aria-hidden", "false");
  try {
    await getDocs(query(messagesRef, limit(1)));
    $("server-status").textContent = "● Firebase Cloud Memory Connected";
  } catch {
    $("server-status").textContent = "● Cloud Memory Error (Check Config)";
  }
});

$("settings-close").addEventListener("click", () => {
  $("settings-modal").style.display = "none";
  $("settings-modal").setAttribute("aria-hidden", "true");
});

$("export-btn").addEventListener("click", exportBackup);
$("clear-history-btn").addEventListener("click", clearHistory);
$("logout-btn").addEventListener("click", () => {
  isUnlocked = false;
  sessionStorage.removeItem("mrlewi_unlocked");
  chatBox.innerHTML = "";
  setSignedIn(false);
});

(async function init() {
  if (isUnlocked) {
    setSignedIn(true);
    await loadHistory();
  } else {
    setSignedIn(false);
  }
})();
