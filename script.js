document.addEventListener('DOMContentLoaded', () => {
    const chatInput = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');
    const chatMessages = document.getElementById('chatMessages');
    const mainEditor = document.getElementById('mainEditor');
    const codeDisplay = document.getElementById('codeDisplay');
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
    const editorWelcome = document.getElementById('editorWelcome');

    let currentMode = 'writing';
    let selectedFile = null;
    let recognition = null;
    let isRecording = false;
    let isSending = false;
    let activeRequestController = null;
    let activeTypingIndicator = null;
    let activeRequestId = 0;
    let lastUserPayload = null;
    let lastAssistantReply = '';
    let currentConversationMessages = []; // Full conversation history for AI context
    let currentChatSessionId = null;
    const uploadDefaultColor = 'var(--text-2)';
    const uploadActiveColor = 'var(--accent)';
    const LAST_SESSION_KEY = 'ox_last_session_id';
    const MODE_KEY = 'ox_current_mode';
    const API_PORT = '5050';

    const OX_SYSTEM_PROMPT = `أنت "OX Infinite"، مساعد ذكاء اصطناعي متخصص ومتقدم. شخصيتك ذكية، دقيقة، ومتمكنة. أنت تساعد في:
- الكتابة الإبداعية والمحتوى (Writing Mode)
- البرمجة وتحليل الكود (Coding Mode)
- الأسئلة العامة والتحليل

قواعدك:
1. ردودك دائماً واضحة ومنظمة مع استخدام Markdown بشكل احترافي
2. في الكود، دائماً استخدم code blocks مع تحديد اللغة
3. أنت تتذكر المحادثة السابقة وتبني عليها
4. إذا كان السؤال بالعربية، أجب بالعربية. إذا كان بالإنجليزية، أجب بالإنجليزية.
5. كن موجزاً وذا قيمة - لا ثرثرة`;

    // =====================
    // PERSISTENCE & HISTORY
    // =====================
    let allChats = JSON.parse(localStorage.getItem('ox_all_chats')) || [];

    const saveEditorContent = () => localStorage.setItem('ox_editor_content', mainEditor.value);
    const loadEditorContent = () => {
        const saved = localStorage.getItem('ox_editor_content');
        if (saved) mainEditor.value = saved;
    };
    const updateEditorWelcomeState = () => {
        if (!editorWelcome) return;
        editorWelcome.classList.toggle('hidden', mainEditor.value.trim().length > 0);
    };

    const updateHistoryUI = () => {
        historyList.innerHTML = '';
        if (allChats.length === 0) {
            historyList.innerHTML = '<div class="no-history">No chats yet</div>';
            return;
        }
        allChats.slice().reverse().forEach((chat, idx) => {
            const realIdx = allChats.length - 1 - idx;
            const item = document.createElement('div');
            item.className = 'history-item';
            item.dataset.id = chat.id;
            const date = new Date(chat.date).toLocaleDateString('ar-DZ', { month: 'short', day: 'numeric' });
            item.innerHTML = `
                <span class="history-title">${chat.title || `Chat ${idx + 1}`}</span>
                <span class="history-date">${date}</span>
            `;
            item.onclick = () => loadChatSession(realIdx);
            historyList.appendChild(item);
        });
    };

    const loadChatSession = (index) => {
        const chat = allChats[index];
        if (!chat) return;
        currentConversationMessages = [...chat.messages];
        currentChatSessionId = chat.id;
        chatMessages.innerHTML = '';
        // Show welcome back header
        const header = document.createElement('div');
        header.className = 'session-header';
        header.textContent = chat.title;
        chatMessages.appendChild(header);
        chat.messages.forEach(m => renderMessage(m.text, m.role, null, false));
        // Close sidebar on mobile
        if (window.innerWidth <= 900 && sidebar.classList.contains('open')) toggleSidebar();
    };

    const startNewSession = () => {
        currentConversationMessages = [];
        currentChatSessionId = 'session_' + Date.now();
        chatMessages.innerHTML = '';
        renderMessage('أهلاً بك! أنا **OX Infinite**، رفيقك الذكي في الكتابة والبرمجة. كيف أساعدك اليوم؟', 'assistant', null, false);
        localStorage.setItem(LAST_SESSION_KEY, currentChatSessionId);
    };

    const saveCurrentSessionMessage = (text, role) => {
        currentConversationMessages.push({ text, role });
        localStorage.setItem(LAST_SESSION_KEY, currentChatSessionId);
        // Check if this session already exists
        const existingIdx = allChats.findIndex(c => c.id === currentChatSessionId);
        if (existingIdx >= 0) {
            allChats[existingIdx].messages = currentConversationMessages;
        } else {
            const firstUserMsg = currentConversationMessages.find(m => m.role === 'user');
            const title = firstUserMsg ? firstUserMsg.text.substring(0, 40) + (firstUserMsg.text.length > 40 ? '...' : '') : 'New Chat';
            allChats.push({
                id: currentChatSessionId,
                title,
                messages: currentConversationMessages,
                date: new Date().toISOString()
            });
        }
        localStorage.setItem('ox_all_chats', JSON.stringify(allChats));
        updateHistoryUI();
    };

    const setSendingState = (sending) => {
        isSending = sending;
        sendBtn.disabled = sending;
        sendBtn.title = sending ? 'Sending...' : 'Send (Enter)';
        sendBtn.style.opacity = sending ? '0.7' : '1';
        sendBtn.style.cursor = sending ? 'not-allowed' : 'pointer';
    };
    const getApiCandidates = () => {
        // If app is opened directly from file://, relative /api/chat won't resolve.
        if (window.location.protocol === 'file:') {
            return [
                `http://127.0.0.1:${API_PORT}/api/chat`,
                `http://localhost:${API_PORT}/api/chat`,
                `http://${window.location.hostname || '127.0.0.1'}:${API_PORT}/api/chat`
            ];
        }
        return [
            '/api/chat',
            `http://127.0.0.1:${API_PORT}/api/chat`,
            `http://localhost:${API_PORT}/api/chat`
        ];
    };
    const postChat = async (formData, signal) => {
        const candidates = getApiCandidates();
        let lastError = null;
        for (const url of candidates) {
            try {
                const res = await fetch(url, { method: 'POST', body: formData, signal });
                return res;
            } catch (error) {
                lastError = error;
                if (error && error.name === 'AbortError') throw error;
            }
        }
        throw lastError || new Error('Unable to reach API endpoint.');
    };
    const removeChatActionNotice = () => {
        document.querySelectorAll('.chat-action-notice').forEach((n) => n.remove());
    };
    const showChatActionNotice = (label, buttonText, onClick) => {
        removeChatActionNotice();
        const notice = document.createElement('div');
        notice.className = 'code-notif chat-action-notice';
        const labelSpan = document.createElement('span');
        labelSpan.textContent = label;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = buttonText;
        button.addEventListener('click', () => {
            notice.remove();
            onClick();
        });
        notice.appendChild(labelSpan);
        notice.appendChild(button);
        chatMessages.appendChild(notice);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    };
    const buildSmartPrompt = (message) => {
        const commandMap = {
            '/fix': 'Analyze and fix the provided content or code. Explain the issue briefly, then provide the corrected version.',
            '/explain': 'Explain the provided content clearly step-by-step for a beginner.',
            '/summarize': 'Summarize the provided content into concise bullet points with key takeaways.',
            '/translate': 'Translate the provided content while preserving meaning and tone. Keep formatting when possible.'
        };
        const trimmed = message.trim();
        const parts = trimmed.split(/\s+/);
        const command = (parts[0] || '').toLowerCase();
        const isCommand = Object.prototype.hasOwnProperty.call(commandMap, command);
        if (!isCommand) {
            return { finalUserMessage: message, commandUsed: null };
        }
        const rest = trimmed.slice(command.length).trim();
        const instruction = commandMap[command];
        const finalUserMessage = rest
            ? `${instruction}\n\nInput:\n${rest}`
            : `${instruction}\n\nIf no input was supplied, ask the user for the missing text/code in one short sentence.`;
        return { finalUserMessage, commandUsed: command };
    };
    const requestAIReply = async ({ message, file, skipRenderUser = false }) => {
        const { finalUserMessage, commandUsed } = buildSmartPrompt(message);
        const userText = message || (file ? `📎 ${file.name}` : '');

        if (userText && !skipRenderUser) {
            renderMessage(userText, 'user', file);
        }

        // Build conversation context for API
        const contextMessages = currentConversationMessages.slice(-10); // last 10 msgs for context
        const contextStr = contextMessages.map(m => `${m.role === 'user' ? 'User' : 'OX'}: ${m.text}`).join('\n\n');
        const modeContext = currentMode === 'coding'
            ? 'The user is in CODING MODE - focus on code, debugging, and technical explanations.'
            : 'The user is in WRITING MODE - focus on creative writing, editing, and content.';
        const commandContext = commandUsed ? `User used quick command: ${commandUsed}` : '';
        const fullPrompt = `${OX_SYSTEM_PROMPT}\n\n${modeContext}\n${commandContext}\n\n${contextStr ? 'Conversation so far:\n' + contextStr + '\n\n' : ''}User: ${finalUserMessage}`;

        const formData = new FormData();
        formData.append('message', fullPrompt);
        formData.append('context', currentMode);
        if (file) formData.append('file', file);

        lastUserPayload = { message, file: null, context: currentMode };
        const typing = showTyping();
        activeTypingIndicator = typing;
        const controller = new AbortController();
        activeRequestController = controller;
        const requestId = ++activeRequestId;

        try {
            const res = await postChat(formData, controller.signal);
            const responseType = res.headers.get('content-type') || '';
            let data = null;
            if (responseType.includes('application/json')) {
                data = await res.json();
            } else {
                const textPayload = await res.text();
                throw new Error(`Server returned non-JSON response: ${textPayload.slice(0, 140)}`);
            }

            if (activeTypingIndicator) {
                activeTypingIndicator.remove();
                activeTypingIndicator = null;
            }

            if (!res.ok) {
                const backendError = data && data.error ? `: ${data.error}` : '';
                renderMessage(`⚠️ Server error (${res.status})${backendError}`, 'assistant');
                showChatActionNotice('Request failed.', 'Retry', () => {
                    if (lastUserPayload) {
                        sendMessage(lastUserPayload.message, { skipRenderUser: false });
                    }
                });
            } else if (data.reply) {
                lastAssistantReply = data.reply;
                renderMessage(data.reply, 'assistant');
                showChatActionNotice('Need another variation?', 'Regenerate', () => {
                    if (lastUserPayload) {
                        sendMessage(lastUserPayload.message, { skipRenderUser: true });
                    }
                });
                // If reply contains code, offer to put it in editor
                if (data.reply.includes('```') && currentMode === 'coding') {
                    autoExtractCode(data.reply);
                }
            } else if (data.error) {
                renderMessage(`⚠️ Error: ${data.error}`, 'assistant');
                showChatActionNotice('Model returned an error.', 'Retry', () => {
                    if (lastUserPayload) {
                        sendMessage(lastUserPayload.message, { skipRenderUser: false });
                    }
                });
            }
        } catch (e) {
            if (activeTypingIndicator) {
                activeTypingIndicator.remove();
                activeTypingIndicator = null;
            }
            if (e.name !== 'AbortError') {
                const detail = e && e.message ? ` (${e.message})` : '';
                renderMessage(`⚠️ Connection failed. Make sure the server is running on port ${API_PORT}${detail}`, 'assistant');
                showChatActionNotice('Connection problem.', 'Retry', () => {
                    if (lastUserPayload) {
                        sendMessage(lastUserPayload.message, { skipRenderUser: false });
                    }
                });
            }
        } finally {
            if (requestId === activeRequestId) {
                activeRequestController = null;
                setSendingState(false);
            }
        }
    };

    // ================
    // RENDER MESSAGES
    // ================
    const escapeHtml = (unsafeText) => unsafeText
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');

    const renderMessage = (text, role, file = null, shouldSave = true) => {
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${role}`;

        if (role === 'assistant') {
            const icon = document.createElement('div');
            icon.className = 'msg-icon';
            icon.textContent = '✦';
            msgDiv.appendChild(icon);
        }

        const content = document.createElement('div');
        content.className = 'msg-content';

        if (file && file.type.startsWith('image/')) {
            const img = document.createElement('img');
            img.src = URL.createObjectURL(file);
            img.className = 'chat-image-preview';
            content.appendChild(img);
        }

        const textDiv = document.createElement('div');
        // Keep assistant markdown rendering, but escape user text to avoid HTML injection.
        textDiv.innerHTML = role === 'assistant' ? marked.parse(text) : `<p>${escapeHtml(text)}</p>`;
        content.appendChild(textDiv);

        // Add copy button for assistant messages
        if (role === 'assistant') {
            const actions = document.createElement('div');
            actions.className = 'msg-actions';
            const copyMsgBtn = document.createElement('button');
            copyMsgBtn.className = 'msg-action-btn';
            copyMsgBtn.innerHTML = '📋 Copy';
            copyMsgBtn.onclick = () => {
                navigator.clipboard.writeText(text);
                copyMsgBtn.innerHTML = '✅ Copied!';
                setTimeout(() => copyMsgBtn.innerHTML = '📋 Copy', 2000);
            };
            // Insert to editor button
            const insertBtn = document.createElement('button');
            insertBtn.className = 'msg-action-btn';
            insertBtn.innerHTML = '📝 Insert';
            insertBtn.onclick = () => {
                mainEditor.value += (mainEditor.value ? '\n\n' : '') + text;
                saveEditorContent();
                updateEditorWelcomeState();
                insertBtn.innerHTML = '✅ Done!';
                setTimeout(() => insertBtn.innerHTML = '📝 Insert', 2000);
            };
            actions.appendChild(copyMsgBtn);
            actions.appendChild(insertBtn);
            content.appendChild(actions);
        }

        msgDiv.appendChild(content);
        chatMessages.appendChild(msgDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        if (shouldSave) saveCurrentSessionMessage(text, role);
        return msgDiv;
    };

    // ================
    // TYPING INDICATOR
    // ================
    const showTyping = () => {
        const div = document.createElement('div');
        div.className = 'message assistant typing-indicator';
        div.id = 'typingIndicator';
        div.innerHTML = `
            <div class="msg-icon">✦</div>
            <div class="msg-content">
                <div class="typing-dots">
                    <span></span><span></span><span></span>
                </div>
            </div>
        `;
        chatMessages.appendChild(div);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        return div;
    };

    // ================
    // SEND MESSAGE
    // ================
    const sendMessage = async (overrideMessage = null, options = {}) => {
        const message = typeof overrideMessage === 'string' ? overrideMessage.trim() : chatInput.value.trim();
        const { skipRenderUser = false } = options;
        if (!message && !selectedFile) return;
        if (isSending && activeRequestController) {
            activeRequestController.abort();
        }
        setSendingState(true);
        removeChatActionNotice();
        if (overrideMessage === null) {
            chatInput.value = '';
            chatInput.style.height = 'auto';
        }

        const fileToSend = selectedFile;
        if (selectedFile) {
            selectedFile = null;
            const preview = document.querySelector('.file-preview-tag');
            if (preview) preview.remove();
            uploadBtn.style.color = uploadDefaultColor;
        }
        if (skipRenderUser) {
            requestAIReply({ message, file: fileToSend, skipRenderUser: true });
            return;
        }
        requestAIReply({ message, file: fileToSend, skipRenderUser: false });
    };

    // ========================
    // AUTO EXTRACT CODE TO EDITOR
    // ========================
    const autoExtractCode = (text) => {
        const codeBlocks = [...text.matchAll(/```(\w+)?\n([\s\S]*?)```/g)];
        if (codeBlocks.length === 0) return;

        const notif = document.createElement('div');
        notif.className = 'code-notif';

        if (codeBlocks.length === 1) {
            const lang = codeBlocks[0][1] || 'code';
            const code = codeBlocks[0][2];
            notif.innerHTML = `<span>💡 Code detected (${lang})</span><button id="openEditorBtn">Open in Editor →</button>`;
            chatMessages.appendChild(notif);
            chatMessages.scrollTop = chatMessages.scrollHeight;
            document.getElementById('openEditorBtn').onclick = () => {
                mainEditor.value = code;
                saveEditorContent();
                updateEditorWelcomeState();
                notif.remove();
            };
            return;
        }

        const langSummary = codeBlocks.map((block, idx) => block[1] || `code${idx + 1}`).join(', ');
        notif.innerHTML = `<span>💡 ${codeBlocks.length} code blocks detected (${langSummary})</span><button id="openEditorBtn">Insert all →</button>`;
        chatMessages.appendChild(notif);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        document.getElementById('openEditorBtn').onclick = () => {
            const merged = codeBlocks
                .map((block, idx) => {
                    const lang = block[1] || `code-${idx + 1}`;
                    return `// --- ${lang} block ${idx + 1} ---\n${block[2].trim()}`;
                })
                .join('\n\n');
            mainEditor.value = merged;
            saveEditorContent();
            updateEditorWelcomeState();
            notif.remove();
        };
    };

    // ================
    // VOICE RECOGNITION
    // ================
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        recognition = new SR();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'ar-DZ';

        recognition.onstart = () => {
            isRecording = true;
            micBtn.classList.add('recording');
            micBtn.title = 'Stop Recording';
        };

        recognition.onresult = (event) => {
            let transcript = '';
            for (let i = 0; i < event.results.length; i++) {
                transcript += event.results[i][0].transcript;
            }
            chatInput.value = transcript;
            autoResize();
        };

        recognition.onend = () => {
            isRecording = false;
            micBtn.classList.remove('recording');
            micBtn.title = 'Voice Input';
        };

        recognition.onerror = (e) => {
            isRecording = false;
            micBtn.classList.remove('recording');
            console.error('Speech error:', e.error);
        };
    }

    micBtn.addEventListener('click', () => {
        if (!recognition) return alert('Voice recognition not supported in your browser.');
        if (isRecording) {
            recognition.stop();
        } else {
            recognition.start();
        }
    });

    // ================
    // MODE SELECTION
    // ================
    writingModeBtn.addEventListener('click', () => {
        currentMode = 'writing';
        localStorage.setItem(MODE_KEY, currentMode);
        writingModeBtn.classList.add('active');
        codingModeBtn.classList.remove('active');
        fileTag.textContent = 'untitled.md';
        mainEditor.style.fontFamily = "-apple-system, BlinkMacSystemFont, 'Inter', sans-serif";
    });

    codingModeBtn.addEventListener('click', () => {
        currentMode = 'coding';
        localStorage.setItem(MODE_KEY, currentMode);
        codingModeBtn.classList.add('active');
        writingModeBtn.classList.remove('active');
        fileTag.textContent = 'untitled.py';
        mainEditor.style.fontFamily = "'Fira Code', 'SF Mono', monospace";
    });

    // ================
    // FILE HANDLING
    // ================
    uploadBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) handleFileSelect(file);
        e.target.value = ''; // reset
    });

    const handleFileSelect = (file) => {
        selectedFile = file;
        uploadBtn.style.color = uploadActiveColor;
        document.querySelector('.file-preview-tag')?.remove();
        const preview = document.createElement('div');
        preview.className = 'file-preview-tag';
        const fileInfo = document.createElement('span');
        fileInfo.textContent = `📎 ${file.name} (${(file.size / 1024).toFixed(1)}KB)`;
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', () => {
            selectedFile = null;
            uploadBtn.style.color = uploadDefaultColor;
            preview.remove();
        });
        preview.appendChild(fileInfo);
        preview.appendChild(removeBtn);
        document.querySelector('.chat-input-row').prepend(preview);
    };

    // ========================
    // DRAG & DROP for files
    // ========================
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) handleFileSelect(file);
    });

    // ================
    // AUTO-RESIZE TEXTAREA
    // ================
    const autoResize = () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = Math.min(chatInput.scrollHeight, 200) + 'px';
    };
    chatInput.addEventListener('input', autoResize);

    // ================
    // KEYBOARD SHORTCUTS
    // ================
    document.addEventListener('keydown', (e) => {
        // Cmd/Ctrl + Enter to send
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            sendMessage();
        }
        // Escape to close sidebar on mobile
        if (e.key === 'Escape' && sidebar.classList.contains('open')) {
            toggleSidebar();
        }
        // Cmd/Ctrl + S to quick download editor content
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            downloadBtn.click();
        }
    });

    // ================
    // ACTIONS
    // ================
    copyBtn.addEventListener('click', () => {
        if (!mainEditor.value) return;
        navigator.clipboard.writeText(mainEditor.value);
        copyBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#34c759" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
        setTimeout(() => {
            copyBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg>`;
        }, 2000);
    });

    downloadBtn.addEventListener('click', () => {
        if (!mainEditor.value) return;
        const blob = new Blob([mainEditor.value], { type: 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileTag.textContent;
        a.click();
        URL.revokeObjectURL(a.href);
    });

    clearBtn.addEventListener('click', () => {
        if (!mainEditor.value) return;
        if (confirm('Clear the editor? This cannot be undone.')) {
            mainEditor.value = '';
            saveEditorContent();
            updateEditorWelcomeState();
        }
    });

    // New Chat button
    const newChatBtn = document.getElementById('newChatBtn');
    if (newChatBtn) {
        newChatBtn.addEventListener('click', () => {
            startNewSession();
            if (window.innerWidth <= 900) toggleSidebar();
        });
    }

    // ================
    // MOBILE SIDEBAR
    // ================
    const toggleSidebar = () => {
        sidebar.classList.toggle('open');
        mobileOverlay.classList.toggle('hidden');
    };
    menuToggle.addEventListener('click', toggleSidebar);
    mobileOverlay.addEventListener('click', toggleSidebar);

    // ================
    // SEND BUTTON
    // ================
    sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // ================
    // INIT
    // ================
    loadEditorContent();
    updateEditorWelcomeState();
    const savedMode = localStorage.getItem(MODE_KEY);
    if (savedMode === 'coding') {
        codingModeBtn.click();
    } else {
        writingModeBtn.click();
    }
    updateHistoryUI();
    mainEditor.addEventListener('input', () => {
        saveEditorContent();
        updateEditorWelcomeState();
    });
    const lastSessionId = localStorage.getItem(LAST_SESSION_KEY);
    const lastSessionIndex = allChats.findIndex(c => c.id === lastSessionId);
    if (lastSessionIndex >= 0) {
        loadChatSession(lastSessionIndex);
    } else {
        startNewSession();
    }
});
