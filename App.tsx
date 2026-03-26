
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { TutorMode, Message } from './types';
import { getGeminiResponse } from './services/geminiService';
import ChatMessage from './components/ChatMessage';
import VoiceInterface from './components/VoiceInterface';
import { CURRICULUM_DATA } from './constants';

const STORAGE_KEY = 'aura_ai_v2_history';

const App: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [
      {
        id: 'welcome',
        role: 'model',
        content: "Hi there! I'm **Aura**, your private English guide. I've analyzed our past sessions to personalize today's practice. Shall we start?",
        timestamp: Date.now()
      }
    ];
  });

  const [mode, setMode] = useState<TutorMode>(() => {
    const savedMode = localStorage.getItem('aura_current_mode');
    return (savedMode as TutorMode) || TutorMode.CONVERSATION;
  });

  const [currentDay, setCurrentDay] = useState(() => {
    const savedDay = localStorage.getItem('aura_current_day');
    return savedDay ? parseInt(savedDay) : 1;
  });

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    localStorage.setItem('aura_current_mode', mode);
  }, [messages, mode]);

  useEffect(() => {
    localStorage.setItem('aura_current_day', currentDay.toString());
  }, [currentDay]);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, scrollToBottom]);

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim(),
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      // Pass up to 30 messages for deep habit analysis
      const historyForApi = messages.slice(-30); 
      const responseText = await getGeminiResponse(
        userMessage.content, 
        mode, 
        historyForApi, 
        currentDay, 
        "Daily Practice"
      );

      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        content: responseText,
        timestamp: Date.now()
      };

      setMessages(prev => [...prev, aiMessage]);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 overflow-hidden relative font-sans">
      {isVoiceActive && (
        <VoiceInterface 
          mode={mode} 
          onClose={() => setIsVoiceActive(false)} 
          onModeChange={(newMode) => setMode(newMode)}
        />
      )}

      <header className="bg-white/80 backdrop-blur-md border-b border-slate-100 px-4 py-4 flex items-center justify-between shadow-sm sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-slate-900 to-black rounded-xl flex items-center justify-center text-white font-black shadow-lg shadow-slate-200">A</div>
          <div>
            <h1 className="font-black text-slate-950 text-lg tracking-tight leading-none">AuraAI</h1>
            <p className="text-[10px] text-pink-600 font-black uppercase tracking-widest mt-1">Personal Adaptive Tutor</p>
          </div>
        </div>
        <button onClick={() => setIsVoiceActive(true)} className="bg-slate-950 text-white px-5 py-2.5 rounded-xl text-xs font-black hover:bg-black transition-all active:scale-95 flex items-center gap-2 shadow-xl shadow-slate-200">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
          TALK NOW
        </button>
      </header>

      <div className="bg-white border-b border-slate-100 py-2.5 px-4 flex justify-center gap-2 z-10 shadow-sm">
        <button onClick={() => setMode(TutorMode.CONVERSATION)} className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all border ${mode === TutorMode.CONVERSATION ? 'bg-pink-600 text-white border-pink-600' : 'bg-white text-slate-400 border-slate-200'}`}>Casual</button>
        <button onClick={() => setMode(TutorMode.IELTS)} className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all border ${mode === TutorMode.IELTS ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-400 border-slate-200'}`}>IELTS</button>
        <button onClick={() => setMode(TutorMode.TUTOR_30_DAYS)} className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all border ${mode === TutorMode.TUTOR_30_DAYS ? 'bg-orange-600 text-white border-orange-600' : 'bg-white text-slate-400 border-slate-200'}`}>30 Days</button>
      </div>

      <main ref={scrollRef} className="flex-1 overflow-y-auto p-4 md:px-32 xl:px-80 relative z-10 space-y-2 pb-32">
        <div className="text-center py-6">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-100 px-4 py-1.5 rounded-full italic shadow-sm">Analyzing 30+ history turns for best results</span>
        </div>
        {messages.map(msg => <ChatMessage key={msg.id} message={msg} />)}
        {isLoading && (
          <div className="flex items-center gap-2 p-3 bg-white rounded-xl w-fit border border-slate-200 shadow-sm ml-4">
            <div className="w-1.5 h-1.5 bg-pink-500 rounded-full animate-bounce"></div>
            <div className="w-1.5 h-1.5 bg-pink-500 rounded-full animate-bounce [animation-delay:0.2s]"></div>
            <span className="text-[10px] font-black text-slate-400 uppercase">Aura is thinking...</span>
          </div>
        )}
      </main>

      <footer className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-lg p-4 md:px-32 xl:px-80 pb-8 z-20">
        <div className="relative max-w-4xl mx-auto flex gap-3 items-center bg-white p-1.5 rounded-2xl shadow-2xl border border-slate-200">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSendMessage())}
            placeholder="Talk to me in English..."
            className="flex-1 bg-transparent border-none focus:ring-0 px-4 py-2 resize-none text-[15px] font-medium placeholder:text-slate-300 min-h-[44px] max-h-32"
          />
          <button onClick={handleSendMessage} className={`p-3.5 rounded-xl transition-all shadow-lg active:scale-95 ${input.trim() ? 'bg-slate-950 text-white shadow-slate-200' : 'bg-slate-50 text-slate-200 shadow-none'}`}>
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>
          </button>
        </div>
      </footer>
    </div>
  );
};

export default App;
