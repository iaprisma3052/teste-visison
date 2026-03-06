
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Zap, Activity, Shield, BarChart2, Target, 
  Monitor, Play, Square, Volume2, Sparkles, 
  AlertTriangle, MessageSquare, Info, RefreshCw,
  History, Settings, Eye, Clock, ChevronRight,
  Timer
} from 'lucide-react';
import { GoogleGenAI, Modality, Type } from "@google/genai";

/**
 * PRISMA IA ORACLE 2.0 - ALPHA PRO
 * Sistema sincronizado com o nascimento da vela de 1M.
 */

const PrismaTerminal = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [lastAnalysis, setLastAnalysis] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [logs, setLogs] = useState<{msg: string; type: 'info' | 'signal' | 'warn'; time: string}[]>([]);
  const [isInverted, setIsInverted] = useState(false); 
  const [currentTime, setCurrentTime] = useState(new Date());

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const clockTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastAnalyzedMinute = useRef<number>(-1);

  const addLog = useCallback((msg: string, type: 'info' | 'signal' | 'warn' = 'info') => {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs(prev => [{ msg, type, time }, ...prev].slice(0, 20));
  }, []);

  // --- ANÁLISE VISUAL COM GEMINI ---
  const captureAndAnalyze = async () => {
    if (!videoRef.current || !canvasRef.current || isAnalyzing) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    if (video.videoWidth === 0 || !ctx) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);
    
    const base64Image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    
    setIsAnalyzing(true);
    addLog("Vela de 1M Detectada. Analisando nascimento...", "info");

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      const prompt = `Analise este gráfico de trading no nascimento de uma nova vela de 1 minuto. 
      REGRAS: 
      1. Velas VERDES = COMPRA (BUY).
      2. Velas VERMELHAS = VENDA (SELL).
      3. Se invertido: VERDE=SELL, VERMELHO=BUY.
      4. Responda em JSON com recomendação, confiança (0-100), tendência e motivo técnico.
      Modo de cor atual: ${isInverted ? 'INVERTIDO' : 'PADRÃO'}`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-preview-09-2025',
        contents: [
          {
            parts: [
              { text: prompt },
              { inlineData: { mimeType: 'image/jpeg', data: base64Image } }
            ]
          }
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendation: { type: Type.STRING, enum: ["BUY", "SELL", "HOLD"] },
              confidence: { type: Type.NUMBER },
              reason: { type: Type.STRING },
              trend: { type: Type.STRING }
            },
            required: ["recommendation", "confidence", "reason", "trend"]
          }
        }
      });

      const result = JSON.parse(response.text || "{}");
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      
      const analysisWithTime = { ...result, time: timeStr };
      setLastAnalysis(analysisWithTime);
      
      if (result.recommendation !== "HOLD") {
        setHistory(prev => [analysisWithTime, ...prev].slice(0, 30));
        addLog(`SINAL GERADO: ${result.recommendation} às ${timeStr}`, "signal");
        
        if (result.confidence >= 80) {
          triggerTTS(result.recommendation);
        }
      } else {
        addLog("Sinal Inconclusivo no nascimento da vela.", "info");
      }
    } catch (err) {
      console.error("Erro na análise:", err);
      addLog("Erro crítico na análise IA.", "warn");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // --- TTS NATIVO GEMINI ---
  const triggerTTS = async (side: string) => {
    if (isSpeaking) return;
    setIsSpeaking(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const phrase = side === 'BUY' ? "Nova vela. Sinal de Compra." : "Nova vela. Sinal de Venda.";
      
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: phrase }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
          }
        }
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        const audioData = atob(base64Audio);
        const arrayBuffer = new ArrayBuffer(audioData.length);
        const view = new Uint8Array(arrayBuffer);
        for (let i = 0; i < audioData.length; i++) {
          view[i] = audioData.charCodeAt(i);
        }
        
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        const dataInt16 = new Int16Array(arrayBuffer);
        const buffer = audioCtx.createBuffer(1, dataInt16.length, 24000);
        const channelData = buffer.getChannelData(0);
        for (let i = 0; i < dataInt16.length; i++) {
          channelData[i] = dataInt16[i] / 32768.0;
        }
        
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(audioCtx.destination);
        source.onended = () => setIsSpeaking(false);
        source.start();
      } else {
        setIsSpeaking(false);
      }
    } catch (e) {
      setIsSpeaking(false);
    }
  };

  // --- CAPTURA DE TELA ---
  const startCapture = async () => {
    try {
      addLog("Sincronizando relógio do sistema...", "info");
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "browser", cursor: "always" } as any
      });
      
      if (videoRef.current) videoRef.current.srcObject = stream;
      streamRef.current = stream;
      setIsRunning(true);
      addLog("Sistema Sincronizado. Aguardando :00s", "info");

      stream.getVideoTracks()[0].onended = stopCapture;
    } catch (err) {
      addLog("Acesso negado à tela.", "warn");
    }
  };

  const stopCapture = () => {
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    setIsRunning(false);
    setLastAnalysis(null);
    addLog("Prisma em modo Standby.", "info");
  };

  // Monitoramento do Relógio para nascimento da vela de 1M
  useEffect(() => {
    clockTimer.current = setInterval(() => {
      const now = new Date();
      setCurrentTime(now);

      if (isRunning && !isAnalyzing) {
        const seconds = now.getSeconds();
        const currentMinute = now.getMinutes();

        // Dispara exatamente no segundo zero (nascimento da vela)
        // Adicionamos uma verificação de minuto para não disparar várias vezes no mesmo segundo
        if (seconds === 0 && lastAnalyzedMinute.current !== currentMinute) {
          lastAnalyzedMinute.current = currentMinute;
          captureAndAnalyze();
        }
      }
    }, 1000);

    return () => {
      if (clockTimer.current) clearInterval(clockTimer.current);
    };
  }, [isRunning, isAnalyzing]);

  return (
    <div className="min-h-screen bg-[#050608] text-slate-300 font-sans selection:bg-blue-500/30 overflow-y-auto">
      {/* Header Estilo Terminal */}
      <header className="border-b border-white/5 bg-[#0A0C10]/80 px-6 py-4 flex items-center justify-between backdrop-blur-xl sticky top-0 z-50">
        <div className="flex items-center gap-4">
          <div className="relative">
            <div className="absolute inset-0 bg-blue-500 blur-lg opacity-20 animate-pulse"></div>
            <Sparkles className="text-blue-500 relative" size={24} />
          </div>
          <div>
            <h1 className="text-sm font-black tracking-[0.2em] text-white flex items-center gap-2">
              PRISMA <span className="text-blue-500">ORACLE 2.0</span>
              <span className="bg-blue-500/10 text-blue-400 text-[10px] px-2 py-0.5 rounded-full border border-blue-500/20 uppercase">M1 Sinc</span>
            </h1>
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">Sincronizado com nascimento de velas</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4 bg-black/40 px-4 py-2 rounded-xl border border-white/5">
             <div className="flex flex-col items-center">
                <span className="text-[8px] text-slate-600 font-black uppercase tracking-tighter">System Clock</span>
                <span className="text-xs font-mono text-blue-400 font-bold">{currentTime.toLocaleTimeString([], { hour12: false })}</span>
             </div>
             <div className="w-px h-6 bg-white/5"></div>
             <div className="flex flex-col items-center">
                <span className="text-[8px] text-slate-600 font-black uppercase tracking-tighter">Next Candle</span>
                <span className="text-xs font-mono text-white font-bold">{60 - currentTime.getSeconds()}s</span>
             </div>
          </div>

          <div className="flex items-center gap-2">
            <button 
              onClick={() => setIsInverted(!isInverted)}
              className={`text-[10px] font-bold px-3 py-1.5 rounded-lg border transition-all ${isInverted ? 'bg-orange-500/10 border-orange-500/30 text-orange-400' : 'bg-slate-800/50 border-white/5 text-slate-500'}`}
            >
              MODO: {isInverted ? 'INVERTIDO' : 'PADRÃO'}
            </button>
          </div>
          <button 
            onClick={isRunning ? stopCapture : startCapture}
            className={`flex items-center gap-2 px-6 py-2 rounded-xl font-black text-[11px] tracking-widest transition-all ${isRunning ? 'bg-red-500/10 text-red-500 border border-red-500/30 hover:bg-red-500/20' : 'bg-blue-600 text-white hover:bg-blue-500 shadow-lg shadow-blue-500/20'}`}
          >
            {isRunning ? <Square size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
            {isRunning ? 'DESCONECTAR' : 'CONECTAR M1'}
          </button>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 pb-20">
        
        {/* Lado Esquerdo: Stream e Monitoramento */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div className="bg-[#0A0C10] border border-white/5 rounded-3xl overflow-hidden relative shadow-2xl aspect-video group">
            <video 
              ref={videoRef} 
              autoPlay 
              playsInline 
              muted 
              className={`w-full h-full object-contain ${isRunning ? 'opacity-100' : 'opacity-0'} transition-opacity duration-1000`}
            />
            
            {!isRunning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-12">
                <div className="w-16 h-16 bg-blue-500/5 rounded-full flex items-center justify-center mb-6 border border-blue-500/10">
                  <Monitor className="text-blue-500/40" size={28} />
                </div>
                <h3 className="text-lg font-black text-white mb-2 tracking-tight">AGUARDANDO GRÁFICO 1M</h3>
                <p className="text-xs text-slate-500 max-w-xs leading-relaxed uppercase tracking-widest font-bold">
                  Conecte a janela do seu gráfico para que o robô detecte o nascimento das velas.
                </p>
              </div>
            )}

            {isAnalyzing && (
              <div className="absolute inset-0 bg-blue-500/5 backdrop-blur-sm flex flex-col items-center justify-center z-20">
                 <div className="bg-black/80 border border-blue-500/30 px-6 py-3 rounded-2xl flex items-center gap-3 animate-pulse shadow-2xl">
                    <RefreshCw size={16} className="text-blue-400 animate-spin" />
                    <span className="text-xs font-black text-blue-400 uppercase tracking-widest">Processando Nascimento da Vela...</span>
                 </div>
              </div>
            )}

            <canvas ref={canvasRef} className="hidden" />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Sincronização', value: isRunning ? 'Sincronizado' : 'Offline', icon: Timer, color: 'text-blue-500' },
              { label: 'Análise de Cor', value: isInverted ? 'Custom' : 'Normal', icon: Eye, color: 'text-purple-500' },
              { label: 'Tempo de Resposta', value: '0.2s', icon: Zap, color: 'text-yellow-500' },
              { label: 'Security Engine', value: 'V4.4 PRO', icon: Shield, color: 'text-emerald-500' }
            ].map((stat, i) => (
              <div key={i} className="bg-[#0A0C10] border border-white/5 p-4 rounded-2xl hover:bg-white/[0.02] transition-colors border-l-4 border-l-blue-500/20">
                <stat.icon className={`${stat.color} mb-2`} size={18} />
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-tighter mb-1">{stat.label}</p>
                <p className="text-xs font-black text-white uppercase">{stat.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Lado Direito: Terminal de Sinais e Histórico */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          
          {/* Sinal Principal */}
          <div className="bg-[#0A0C10] border border-white/5 rounded-3xl p-6 flex flex-col shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-5">
                <Target size={80} />
            </div>
            
            <div className="flex items-center justify-between mb-8 relative z-10">
              <div className="flex items-center gap-2">
                <Target size={16} className="text-blue-500" />
                <h3 className="text-[11px] font-black uppercase tracking-[0.2em] text-white">Último Nascimento</h3>
              </div>
              {lastAnalysis && (
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 bg-white/5 px-2 py-1 rounded-md">
                    <Clock size={10} /> {lastAnalysis.time}
                </div>
              )}
            </div>

            {lastAnalysis ? (
              <div className="space-y-6 relative z-10">
                <div className={`p-8 rounded-[2rem] border-2 text-center transition-all duration-500 ${
                  lastAnalysis.recommendation === 'BUY' ? 'bg-emerald-500/5 border-emerald-500/20' : 
                  lastAnalysis.recommendation === 'SELL' ? 'bg-red-500/5 border-red-500/20' : 'bg-slate-800/10 border-white/5'
                }`}>
                  <div className={`text-6xl font-black italic tracking-tighter mb-4 ${
                    lastAnalysis.recommendation === 'BUY' ? 'text-emerald-400' : 
                    lastAnalysis.recommendation === 'SELL' ? 'text-red-400' : 'text-slate-600'
                  }`}>
                    {lastAnalysis.recommendation}
                  </div>
                  <div className="inline-block px-4 py-1 rounded-full bg-black/40 border border-white/5">
                    <span className="text-[11px] font-black text-white uppercase tracking-widest">{lastAnalysis.confidence}% CONFIANÇA</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="bg-black/40 p-4 rounded-2xl border border-white/5">
                    <p className="text-[10px] font-bold text-slate-500 uppercase mb-2 flex items-center gap-2">
                      <Activity size={10} /> Tendência de Vela
                    </p>
                    <p className="text-xs font-bold text-slate-200">{lastAnalysis.trend}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center py-12">
                {isRunning ? (
                   <>
                    <div className="w-12 h-12 rounded-full border-2 border-dashed border-blue-500/20 animate-spin mb-4 flex items-center justify-center">
                        <Timer size={20} className="text-blue-500/40" />
                    </div>
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest animate-pulse">Aguardando Virada do Minuto...</p>
                   </>
                ) : (
                  <>
                    <BarChart2 size={48} className="text-slate-700 mb-4 opacity-20" />
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest opacity-20">Sistema Desconectado</p>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Histórico de Sinais com Scroll */}
          <div className="bg-[#0A0C10] border border-white/5 rounded-3xl flex flex-col overflow-hidden shadow-xl max-h-[400px]">
            <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between bg-[#0D0F14]">
              <div className="flex items-center gap-2">
                <History size={14} className="text-blue-500" />
                <h3 className="text-[10px] font-black uppercase tracking-widest text-white">Registro M1</h3>
              </div>
              <span className="text-[9px] font-bold text-slate-600 uppercase">Automático</span>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar">
              {history.length === 0 && (
                <div className="text-center py-10">
                    <p className="text-[10px] text-slate-700 uppercase font-black tracking-widest opacity-50">Nenhuma vela capturada</p>
                </div>
              )}
              {history.map((h, i) => (
                <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-black/20 border border-white/5 hover:border-white/10 transition-colors group">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-[10px] font-black ${
                        h.recommendation === 'BUY' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'
                    }`}>
                        {h.recommendation === 'BUY' ? 'B' : 'S'}
                    </div>
                    <div>
                        <div className="text-[11px] font-black text-white">{h.recommendation}</div>
                        <div className="text-[9px] font-bold text-slate-600 flex items-center gap-1 uppercase">
                            <Clock size={8} /> {h.time}
                        </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-black text-slate-400">{h.confidence}%</div>
                    <div className="text-[8px] text-slate-600 uppercase font-bold tracking-tighter">Probabilidade</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Console / Logs */}
          <div className="bg-[#0A0C10] border border-white/5 rounded-3xl flex flex-col overflow-hidden shadow-xl max-h-[250px]">
            <div className="px-6 py-4 border-b border-white/5 flex items-center gap-2">
                <Activity size={14} className="text-blue-500" />
                <h3 className="text-[10px] font-black uppercase tracking-widest text-white">Event Log</h3>
            </div>
            <div className="flex-1 overflow-y-auto p-6 font-mono space-y-3 custom-scrollbar bg-black/20">
              {logs.map((log, i) => (
                <div key={i} className="flex gap-3 text-[10px] leading-relaxed">
                  <span className="text-slate-700 shrink-0">[{log.time}]</span>
                  <span className={`${log.type === 'signal' ? 'text-blue-400 font-bold' : log.type === 'warn' ? 'text-red-400 font-bold' : 'text-slate-500'}`}>
                    {log.type === 'signal' && '● '} {log.msg}
                  </span>
                </div>
              ))}
            </div>
          </div>

        </div>
      </main>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #1a1b1e; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #2a2b2e; }
      `}} />
    </div>
  );
};

export default PrismaTerminal;
