
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { TutorMode } from '../types';
import { SYSTEM_INSTRUCTIONS } from '../constants';

interface VoiceInterfaceProps {
  mode: TutorMode;
  onClose: () => void;
  onModeChange: (newMode: TutorMode) => void;
}

// Audio Utilities
function encode(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function decode(base64: string) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
  return bytes;
}

async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
  }
  return buffer;
}

const VoiceInterface: React.FC<VoiceInterfaceProps> = ({ mode: initialMode, onClose, onModeChange }) => {
  const [currentMode, setCurrentMode] = useState<TutorMode>(initialMode);
  const [status, setStatus] = useState<'connecting' | 'active' | 'error'>('connecting');
  const [userTranscription, setUserTranscription] = useState('');
  const [modelTranscription, setModelTranscription] = useState('');
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);

  const sessionRef = useRef<any>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const cleanup = useCallback(() => {
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    inputAudioCtxRef.current?.close();
    outputAudioCtxRef.current?.close();
    sourcesRef.current.forEach(s => s.stop());
    sourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  }, []);

  const startSession = useCallback(async (mode: TutorMode) => {
    cleanup();
    setStatus('connecting');
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

    try {
      // Ưu tiên lọc nhiễu và tăng độ nhạy từ phần cứng
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 16000
        } 
      });

      inputAudioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      outputAudioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

      // Tạo Gain Node để khuếch đại âm thanh đầu vào thêm 1.5 lần
      const gainNode = inputAudioCtxRef.current.createGain();
      gainNode.gain.value = 1.8; // Tăng độ nhạy micro lên 80%

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            setStatus('active');
            const source = inputAudioCtxRef.current!.createMediaStreamSource(stream);
            const processor = inputAudioCtxRef.current!.createScriptProcessor(4096, 1, 1);
            
            source.connect(gainNode);
            gainNode.connect(processor);
            processor.connect(inputAudioCtxRef.current!.destination);

            processor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const int16 = new Int16Array(inputData.length);
              for (let i = 0; i < inputData.length; i++) {
                // Chuyển đổi sang PCM Int16 với hệ số khuếch đại an toàn
                const s = Math.max(-1, Math.min(1, inputData[i]));
                int16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
              }
              sessionPromise.then(s => {
                if(s) s.sendRealtimeInput({
                  media: { data: encode(new Uint8Array(int16.buffer)), mimeType: 'audio/pcm;rate=16000' }
                });
              });
            };
          },
          onmessage: async (message: LiveServerMessage) => {
            if (message.serverContent?.inputTranscription) setUserTranscription(prev => prev + ' ' + message.serverContent!.inputTranscription!.text);
            if (message.serverContent?.outputTranscription) setModelTranscription(prev => prev + message.serverContent!.outputTranscription!.text);
            if (message.serverContent?.turnComplete) { setUserTranscription(''); setModelTranscription(''); }

            const audioData = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioData && outputAudioCtxRef.current) {
              setIsAiSpeaking(true);
              const ctx = outputAudioCtxRef.current;
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
              const buffer = await decodeAudioData(decode(audioData), ctx, 24000, 1);
              const source = ctx.createBufferSource();
              source.buffer = buffer;
              source.connect(ctx.destination);
              source.onended = () => {
                sourcesRef.current.delete(source);
                if (sourcesRef.current.size === 0) setIsAiSpeaking(false);
              };
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += buffer.duration;
              sourcesRef.current.add(source);
            }
            if (message.serverContent?.interrupted) {
              sourcesRef.current.forEach(s => s.stop());
              sourcesRef.current.clear();
              nextStartTimeRef.current = 0;
              setIsAiSpeaking(false);
            }
          },
          onerror: (e) => { console.error(e); setStatus('error'); },
          onclose: () => {}
        },
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
          systemInstruction: SYSTEM_INSTRUCTIONS[mode] + "\nIMPORTANT: Be highly responsive. Respond immediately (within 2s) once the user stops talking. Your hearing is now enhanced with noise filters."
        }
      });
      sessionRef.current = await sessionPromise;
    } catch (err) {
      console.error(err);
      setStatus('error');
    }
  }, [cleanup]);

  useEffect(() => {
    startSession(currentMode);
    return cleanup;
  }, [currentMode, startSession, cleanup]);

  const handleModeSwitch = (newMode: TutorMode) => {
    if(newMode !== currentMode) {
      setCurrentMode(newMode);
      onModeChange(newMode);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950 flex flex-col items-center justify-between p-6 text-white animate-in fade-in duration-300">
      <div className="w-full flex justify-between items-center">
        <div className="flex bg-white/5 p-1 rounded-xl border border-white/10">
          <button 
            onClick={() => handleModeSwitch(TutorMode.CONVERSATION)}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${currentMode === TutorMode.CONVERSATION ? 'bg-pink-600 text-white shadow-lg' : 'text-white/40'}`}
          >Chat</button>
          <button 
            onClick={() => handleModeSwitch(TutorMode.IELTS)}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${currentMode === TutorMode.IELTS ? 'bg-rose-600 text-white shadow-lg' : 'text-white/40'}`}
          >IELTS</button>
          <button 
            onClick={() => handleModeSwitch(TutorMode.TUTOR_30_DAYS)}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${currentMode === TutorMode.TUTOR_30_DAYS ? 'bg-orange-600 text-white shadow-lg' : 'text-white/40'}`}
          >30D</button>
        </div>
        <button onClick={onClose} className="p-3 bg-white/5 hover:bg-white/10 rounded-xl transition-all">
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-10 w-full max-w-lg">
        <div className="relative">
          <div className={`w-32 h-32 rounded-[2rem] bg-gradient-to-br from-pink-600 to-rose-600 flex items-center justify-center shadow-2xl transition-all duration-500 ${isAiSpeaking ? 'scale-110 shadow-pink-500/50' : 'scale-100'}`}>
            <div className="flex items-end gap-1 h-10">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="w-1.5 bg-white rounded-full transition-all duration-200" style={{ height: isAiSpeaking ? `${20 + Math.random() * 80}%` : '6px' }} />
              ))}
            </div>
          </div>
        </div>

        <div className="text-center space-y-2">
          <h2 className="text-2xl font-black tracking-tight">{status === 'connecting' ? 'SYNCING...' : isAiSpeaking ? 'AURA IS TALKING' : 'I CAN HEAR YOU'}</h2>
          <p className="text-pink-400 text-[10px] font-black uppercase tracking-[0.3em]">Enhanced Sensitivity Active</p>
        </div>

        <div className="w-full bg-white/5 border border-white/10 rounded-2xl p-6 min-h-[160px] flex flex-col gap-4 shadow-inner">
           <div>
              <span className="text-[9px] font-black text-pink-500 uppercase tracking-widest block mb-1">Your Voice</span>
              <p className="text-sm text-slate-300 italic leading-relaxed">{userTranscription || "Ready for your input..."}</p>
           </div>
           <div className="pt-4 border-t border-white/5">
              <span className="text-[9px] font-black text-rose-500 uppercase tracking-widest block mb-1">Aura's Response</span>
              <p className="text-sm text-white font-medium leading-relaxed">{modelTranscription || "..."}</p>
           </div>
        </div>
      </div>

      <div className="w-full max-w-sm pb-8 flex flex-col gap-3">
        <div className="flex justify-center gap-2">
           <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
           <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Noise Filtering Enabled</span>
        </div>
        <button onClick={onClose} className="w-full bg-white text-slate-950 font-black py-4 rounded-xl shadow-xl active:scale-95 transition-all uppercase tracking-widest text-sm">
          Finish Session
        </button>
      </div>
    </div>
  );
};

export default VoiceInterface;
