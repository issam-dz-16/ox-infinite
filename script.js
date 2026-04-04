document.addEventListener('DOMContentLoaded', () => {
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');
    const chatMessages = document.getElementById('chatMessages');
    const mainEditor = document.getElementById('mainEditor');
    const writingModeBtn = document.getElementById('writingMode');
    const codingModeBtn = document.getElementById('codingMode');
    const fileTag = document.querySelector('.file-tag');
    const copyBtn = document.getElementById('copyBtn');
    const downloadBtn = document.getElementById('downloadBtn');
    const clearBtn = document.getElementById('clearBtn');
    const fileInput = document.getElementById('fileInput');
    const uploadBtn = document.getElementById('uploadBtn');
    const micBtn = document.getElementById('micBtn');
    const historyList = document.getElementById('historyList');
    const menuToggle = document.getElementById('menuToggle');
    const sidebar = document.getElementById('sidebar');
    const mobileOverlay = document.getElementById('mobileOverlay');
    
    let currentMode = 'writing';
    let selectedFile = null;
    let recognition = null;
    let isRecording = false;

    // --- Persistence (History & Editor) ---
    let chatHistory = JSON.parse(localStorage.getItem('ox_chats')) || [];

    const saveEditorContent = () => localStorage.setItem('ox_editor_content', mainEditor.value);
    const loadEditorContent = () => {
        const saved = localStorage.getItem('ox_editor_content');
        if (saved) mainEditor.value = saved;
    };

    const updateHistoryUI = () => {
        historyList.innerHTML = '';
        chatHistory.slice().reverse().forEach((chat, index) => {
            const item = document.createElement('div');
            item.className = 'history-item';
            item.textContent = chat.title || `Chat ${chatHistory.length - index}`;
            item.onclick = () => loadChat(chatHistory.length - 1 - index);
            historyList.appendChild(item);
        });
    };

    const loadChat = (index) => {
        const chat = chatHistory[index];
        if (!chat) return;
        chatMessages.innerHTML = '';
        chat.messages.forEach(m => addMessage(m.text, m.sender, null, false));
    };

    const saveCurrentChat = (title, messages) => {
        chatHistory.push({ title, messages, date: new Date().toISOString() });
        localStorage.setItem('ox_chats', JSON.stringify(chatHistory));
        updateHistoryUI();
    };

    // --- Voice Recognition ---
    if ('webkitSpeechRecognition' in window) {
        recognition = new webkitSpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'ar-SA'; // Default to Arabic, can be changed

        recognition.onstart = () => {
            isRecording = true;
            micBtn.classList.add('recording');
        };

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            chatInput.value += (chatInput.value ? ' ' : '') + transcript;
        };

        recognition.onend = () => {
            isRecording = false;
            micBtn.classList.remove('recording');
        };
    }

    micBtn.addEventListener('click', () => {
        if (!recognition) return alert('Voice recognition not supported in this browser.');
        if (isRecording) {
            recognition.stop();
        } else {
            recognition.start();
        }
    });

    // --- Mode Selection ---
    writingModeBtn.addEventListener('click', () => {
        currentMode = 'writing';
        writingModeBtn.classList.add('active');
        codingModeBtn.classList.remove('active');
        if (fileTag) fileTag.textContent = 'untitled.md';
    });

    codingModeBtn.addEventListener('click', () => {
        currentMode = 'coding';
        codingModeBtn.classList.add('active');
        writingModeBtn.classList.remove('active');
        if (fileTag) fileTag.textContent = 'untitled.py';
    });

    // --- File Handling ---
    uploadBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) handleFileSelect(file);
    });

    const handleFileSelect = (file) => {
        selectedFile = file;
        uploadBtn.style.color = 'var(--accent-color)';
        let preview = document.querySelector('.file-preview-tag') || document.createElement('div');
        preview.className = 'file-preview-tag';
        preview.innerHTML = `<span>📎 ${file.name}</span><button onclick="this.parentElement.remove(); selectedFile=null; document.getElementById('uploadBtn').style.color='var(--text-secondary)';" style="background:none;border:none;color:white;cursor:pointer;">×</button>`;
        document.querySelector('.chat-input-row').prepend(preview);
    };

    // --- Chat Logic ---
    const addMessage = (text, sender, file = null, shouldSave = true) => {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender}`;
        
        let html = '';
        if (file && file.type.startsWith('image/')) {
            html += `<img src="${URL.createObjectURL(file)}" class="chat-image-preview">`;
        }

        // Use marked.js for elite markdown rendering
        html += marked.parse(text);
        
        msgDiv.innerHTML = html;
        chatMessages.appendChild(msgDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        if (shouldSave && sender === 'user') {
            // Logic to persist if needed
        }
        return msgDiv;
    };

    const sendMessage = async () => {
        const message = chatInput.value.trim();
        if (!message && !selectedFile) return;

        addMessage(message || (selectedFile ? `File: ${selectedFile.name}` : ''), 'user', selectedFile);
        chatInput.value = '';
        
        const loading = document.createElement('div');
        loading.className = 'message assistant loading';
        loading.innerHTML = '<p>OX is reasoning...</p>';
        chatMessages.appendChild(loading);

        const formData = new FormData();
        formData.append('message', message);
        formData.append('context', currentMode);
        if (selectedFile) formData.append('file', selectedFile);

        try {
            const res = await fetch('/api/chat', { method: 'POST', body: formData });
            const data = await res.json();
            chatMessages.removeChild(loading);
            
            if (data.reply) {
                const msg = addMessage(data.reply, 'assistant');
                if (chatMessages.children.length === 2) {
                    saveCurrentChat(message.substring(0, 30) + '...', [{text: message, sender: 'user'}, {text: data.reply, sender: 'assistant'}]);
                }
            }
        } catch (e) {
            chatMessages.removeChild(loading);
            addMessage('System offline.', 'assistant');
        }
    };

    // --- Init ---
    loadEditorContent();
    updateHistoryUI();
    mainEditor.addEventListener('input', saveEditorContent);
    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } });

    // --- Mobile Sidebar Toggle ---
    const toggleSidebar = () => {
        sidebar.classList.toggle('open');
        mobileOverlay.classList.toggle('hidden');
    };

    menuToggle.addEventListener('click', toggleSidebar);
    mobileOverlay.addEventListener('click', toggleSidebar);

    // --- Actions ---
    copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(mainEditor.value);
        copyBtn.style.color = '#34c759';
        setTimeout(() => copyBtn.style.color = 'var(--text-secondary)', 2000);
    });

    downloadBtn.addEventListener('click', () => {
        const blob = new Blob([mainEditor.value], { type: 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileTag.textContent;
        a.click();
    });

    clearBtn.addEventListener('click', () => {
        if (confirm('Clear workspace?')) {
            mainEditor.value = '';
            saveEditorContent();
        }
    });
});
