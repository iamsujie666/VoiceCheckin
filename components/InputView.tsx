import React, { useState, useRef, useEffect } from 'react';
import { processAudioEntry } from '../services/gemini';
import { db, ref, push } from '../services/firebase'; // Use Firebase
import { VoiceCardData, Mood } from '../types';

interface InputViewProps {
  onGoToWall: () => void;
}

const moodColors: Record<Mood, string> = {
  [Mood.Passionate]: 'from-rose-500 to-red-600 shadow-rose-500/50 ring-2 ring-rose-400/30',
  [Mood.Urgent]: 'from-orange-500 to-red-500 shadow-orange-600/50 ring-2 ring-orange-400/30',
  [Mood.Energetic]: 'from-amber-400 to-orange-500 shadow-amber-500/50 ring-2 ring-amber-300/30',
  [Mood.Humorous]: 'from-yellow-300 to-lime-400 shadow-yellow-400/50 text-gray-900 ring-2 ring-yellow-200/50',
  [Mood.Professional]: 'from-cyan-500 to-blue-600 shadow-cyan-500/50 ring-2 ring-cyan-400/30',
  [Mood.Calm]: 'from-violet-500 to-purple-600 shadow-violet-500/50 ring-2 ring-violet-400/30',
};

const InputView: React.FC<InputViewProps> = ({ onGoToWall }) => {
  const [hasPermission, setHasPermission] = useState(false); // Track permission state
  const [isStarting, setIsStarting] = useState(false); // Visual feedback during getUserMedia latency
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null); // For detailed error logs
  
  // Timer State
  const [timeLeft, setTimeLeft] = useState(15);
  
  // Preview & Editing State
  const [previewCard, setPreviewCard] = useState<VoiceCardData | null>(null);
  
  // Editable Fields
  const [editName, setEditName] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editTagsString, setEditTagsString] = useState(""); 

  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  
  // Track physical button state to handle race conditions where getUserMedia takes too long
  const isPressingRef = useRef(false);

  // NEW: Generation Session ID
  const generationIdRef = useRef(0);

  // Helper: Detect Environment
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

  // Initialize edit fields when preview card is generated
  useEffect(() => {
    if (previewCard) {
      setEditName(previewCard.name);
      setEditTitle(previewCard.title);
      setEditSummary(previewCard.summary);
      setEditTagsString(previewCard.keywords ? previewCard.keywords.join(" ") : "");
    }
  }, [previewCard]);

  // Timer Logic
  useEffect(() => {
    let interval: number;
    if (isRecording) {
      interval = window.setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) return 15; // Loop back to 15
          return prev - 1;
        });
      }, 1000);
    } else {
      setTimeLeft(15); // Reset when not recording
    }
    return () => clearInterval(interval);
  }, [isRecording]);

  // Processing Timeout Logic
  useEffect(() => {
    let timer1: number;
    let timer2: number;
    let timerTimeout: number;

    // Capture the current ID to check inside closures
    const currentGenId = generationIdRef.current;

    if (isProcessing) {
      // 5 seconds: Friendly notice
      timer1 = window.setTimeout(() => {
         if (generationIdRef.current === currentGenId) setStatusMessage("📡 正在深入分析音频...");
      }, 5000);

      // 10 seconds: Network slow notice
      timer2 = window.setTimeout(() => {
         if (generationIdRef.current === currentGenId) setStatusMessage("🐢 网络较慢，请耐心等待...");
      }, 10000);

      // 25 seconds: Force timeout
      timerTimeout = window.setTimeout(() => {
         if (generationIdRef.current === currentGenId) {
             console.warn("Processing timed out.");
             resetState("❌ 请求超时", "网络请求超时，请尝试切换浏览器或网络环境。");
         }
      }, 25000);
    }

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timerTimeout);
    };
  }, [isProcessing]);

  // --- HARD RESET FUNCTION ---
  // Cleans up everything to ensure fresh state
  const resetState = (msg: string | null = null, detail: string | null = null) => {
      // 1. Invalidate current session
      generationIdRef.current += 1; 

      // 2. Stop Recorder
      if (mediaRecorderRef.current) {
          try {
            if (mediaRecorderRef.current.state !== 'inactive') {
                mediaRecorderRef.current.stop();
            }
          } catch(e) {}
          mediaRecorderRef.current = null;
      }

      // Stop Tracks
      if (streamRef.current) {
          streamRef.current.getTracks().forEach(track => track.stop());
          streamRef.current = null;
      }
      
      // 3. Clear Refs
      audioChunksRef.current = [];
      isPressingRef.current = false;
      
      // 4. Reset UI State
      setIsStarting(false);
      setIsRecording(false);
      setIsProcessing(false);
      
      if (msg) setStatusMessage(msg);
      if (detail) {
          setErrorDetail(detail);
      } else {
          setErrorDetail(null);
      }
  };

  // Request Permission Only (Do not record)
  const requestPermission = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
         throw new Error("No mediaDevices support");
      }

      setStatusMessage("🔒 正在请求麦克风权限...");
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: true 
      });
      stream.getTracks().forEach(track => track.stop());
      setHasPermission(true);
      setStatusMessage("✅ 权限已获取，请【再次按住】开始说话");
    } catch (err: any) {
      console.error("Permission denied:", err);
      resetState("🚫 无法访问麦克风", "请在设置中允许访问，或尝试【更换浏览器】(如Chrome/Safari)。");
    }
  };

  const startRecording = async () => {
    try {
      // Start new session
      generationIdRef.current += 1;
      const thisSessionId = generationIdRef.current;

      setErrorDetail(null);
      setIsStarting(true);
      setStatusMessage("🎙️ 正在启动...");
      
      // Safety: Ensure previous tracks are killed
      if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop());
      }

      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          // Explicit sample rate helps some Android WebViews
          sampleRate: 44100 
        } 
      });
      streamRef.current = stream;
      
      // Race Check: If user released button or session changed
      if (!isPressingRef.current || generationIdRef.current !== thisSessionId) {
          stream.getTracks().forEach(track => track.stop());
          setIsStarting(false);
          setStatusMessage(null);
          return;
      }

      // MIME Type Selection Strategy
      // iOS strictly prefers audio/mp4 (AAC). Chrome/Android prefers webm.
      let mimeType = '';
      let options: MediaRecorderOptions | undefined = undefined;

      const types = [
        'audio/mp4',             // iOS Priority
        'audio/webm;codecs=opus',// Chrome Best
        'audio/webm',            // Chrome Default
        'audio/ogg;codecs=opus', // Firefox
        ''                       // Fallback
      ];

      for (const t of types) {
        if (t === '' || MediaRecorder.isTypeSupported(t)) {
          if (t !== '') {
             options = { mimeType: t };
             mimeType = t;
          }
          break;
        }
      }

      let mediaRecorder;
      try {
        mediaRecorder = new MediaRecorder(stream, options);
      } catch (e) {
        console.warn("MediaRecorder init failed with options, trying default");
        mediaRecorder = new MediaRecorder(stream);
      }
      
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => handleRecordingStop(thisSessionId, mimeType);
      
      // IMPORTANT: Use TimeSlice (200ms). 
      // This forces the browser to flush data regularly.
      // Solves the issue where short recordings result in empty blobs on some browsers.
      mediaRecorder.start(200); 
      
      setIsStarting(false);
      setIsRecording(true);
      setStatusMessage("🎙️ 正在录音...松开结束");

    } catch (err: any) {
      console.error("Recording start failed:", err);
      resetState("🚫 录音启动失败", "浏览器不兼容或被占用。请尝试【更换浏览器】使用。");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    } else {
      setIsStarting(false);
      setIsRecording(false);
    }
  };

  const handleManualCancel = (e: React.MouseEvent) => {
      e.stopPropagation(); // Prevent triggering record start
      resetState("🛑 已打断，请重新录制");
      
      setTimeout(() => {
          // Only clear if still in the same idle state
          setStatusMessage((prev) => prev === "🛑 已打断，请重新录制" ? null : prev);
      }, 2000);
  };

  const handleRecordingStop = async (sessionId: number, mimeType: string) => {
    // 1. Immediate Session Check
    if (generationIdRef.current !== sessionId) return;

    setIsProcessing(true);
    
    // Buffer time for last chunk
    await new Promise(resolve => setTimeout(resolve, 300));

    // Release Hardware
    if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
    }

    // 2. Data Check
    if (audioChunksRef.current.length === 0) {
         if (generationIdRef.current === sessionId) {
             resetState("⚠️ 录音失败(数据为空)", "未能采集到音频。请尝试【更换浏览器】。");
         }
         return;
    }

    const finalBlob = new Blob(audioChunksRef.current, { type: mimeType || 'audio/webm' });
    console.log(`Blob size: ${finalBlob.size}, Type: ${mimeType}`);

    if (finalBlob.size < 1000) { 
        if (generationIdRef.current === sessionId) {
            resetState("⚠️ 说话时间太短", "请多说几句（至少2秒）。");
        }
        return;
    }

    // 3. Reader & Analysis
    const reader = new FileReader();
    reader.readAsDataURL(finalBlob);
    reader.onloadend = async () => {
      // Double check session inside callback
      if (generationIdRef.current !== sessionId) return;

      const resultString = reader.result as string;
      const base64String = resultString.includes(',') ? resultString.split(',')[1] : resultString;
      
      try {
        setStatusMessage("🤖 AI 正在分析您的身份...");
        
        // --- AI CALL ---
        const result = await processAudioEntry(base64String, mimeType);
        
        // Final Session Check
        if (generationIdRef.current !== sessionId) return;

        const tempCard: VoiceCardData = {
          id: Date.now().toString(),
          timestamp: Date.now(),
          ...result,
          audioBase64: base64String, 
          audioMimeType: mimeType || 'audio/webm'
        };

        setPreviewCard(tempCard);
        setIsProcessing(false);
        setStatusMessage("✅ 生成完毕，可点击文字修改！");
        setErrorDetail(null); // Clear errors on success

      } catch (error: any) {
        console.error("AI/Network Error:", error);
        if (generationIdRef.current === sessionId) {
            let userMsg = "❌ 识别失败";
            let debugMsg = error.message || "未知错误";

            if (debugMsg.includes("fetch") || debugMsg.includes("Network")) {
                userMsg = "❌ 网络连接失败";
                debugMsg = "无法连接 AI 服务。请检查网络或【更换浏览器】。";
            } else if (debugMsg.includes("Candidate")) {
                userMsg = "❌ 无法识别内容";
                debugMsg = "录音可能不清晰或格式不兼容。请尝试【更换浏览器】。";
            }

            resetState(userMsg, debugMsg);
        }
      }
    };
    reader.onerror = () => {
        if (generationIdRef.current === sessionId) resetState("❌ 音频处理出错", "浏览器无法处理此录音。请尝试【更换浏览器】。");
    };
  };

  const handleConfirmSend = async () => {
    if (!previewCard) return;
    setStatusMessage("📡 正在上传到星系...");

    const finalKeywords = editTagsString.split(/[\s,，]+/).filter(k => k.trim().length > 0);

    const finalCard: VoiceCardData = {
      ...previewCard,
      name: editName || "神秘嘉宾",
      title: editTitle || "参会者",
      summary: editSummary || "暂无介绍",
      keywords: finalKeywords.length > 0 ? finalKeywords : ["新朋友"]
    };

    try {
      const checkinsRef = ref(db, 'checkins');
      await push(checkinsRef, finalCard);

      setPreviewCard(null);
      setStatusMessage("🚀 签到成功！您的星球已加入现场星系。");
      
      setTimeout(() => setStatusMessage(null), 3000);
    } catch (e: any) {
      console.error("Firebase upload failed", e);
      setStatusMessage("❌ 上传失败，请检查网络");
      setErrorDetail(e.message);
    }
  };

  const handleRetry = () => {
    setPreviewCard(null);
    setErrorDetail(null);
    setStatusMessage(null);
    if(previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
        setIsPlayingPreview(false);
    }
  };

  // --- Interaction Handlers (FIXED FOR TOUCH SLIP) ---
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    
    // Ignore inputs/textareas
    if (['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
    
    // Ignore small buttons inside (like Cancel) unless it's the main record button area
    if (target.tagName === 'BUTTON' && target.closest('button')?.id !== 'record-btn' && !target.closest('#record-container')) {
        return;
    }
    
    // Prevent start if we are already processing
    if (isProcessing) return; 
    if (previewCard) return;

    if (!hasPermission) {
        requestPermission();
    } else {
        isPressingRef.current = true;
        // CRITICAL FIX: setPointerCapture locks the stream of events to this element
        // even if the user slides their finger outside the element bounds.
        try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch (err) {
            console.log("Pointer capture failed", err);
        }
        startRecording();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only stop if we were pressing
    if (isPressingRef.current) {
        isPressingRef.current = false;
        try {
           (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        } catch(err) {
            // Ignore
        }
        stopRecording();
    }
  };

  const togglePreviewAudio = () => {
    if (!previewCard?.audioBase64) return;
    
    if (!previewAudioRef.current) {
        previewAudioRef.current = new Audio(`data:${previewCard.audioMimeType};base64,${previewCard.audioBase64}`);
        previewAudioRef.current.onended = () => setIsPlayingPreview(false);
    }

    if (isPlayingPreview) {
        previewAudioRef.current?.pause();
        setIsPlayingPreview(false);
    } else {
        previewAudioRef.current?.play();
        setIsPlayingPreview(true);
    }
  };

  // --- Render Preview UI (Editable) ---
  if (previewCard) {
    const colorClass = moodColors[previewCard.mood] || moodColors[Mood.Professional];
    const isDarkText = previewCard.mood === Mood.Humorous;
    const textColor = isDarkText ? 'text-gray-900' : 'text-white';
    const placeholderColor = isDarkText ? 'placeholder:text-gray-600' : 'placeholder:text-white/50';

    return (
      <div className="flex flex-col items-center justify-center h-full p-6 relative animate-fade-in overflow-hidden w-full max-w-lg mx-auto">
         <div className="text-center mb-8 z-10 animate-pop-in">
            <h2 className="text-3xl font-black mb-1 text-transparent bg-clip-text bg-gradient-to-r from-blue-200 to-pink-300">
                身份生成完毕
            </h2>
            <p className="text-white/60 text-sm font-medium">请确认或修改您的签到信息</p>
         </div>

         {/* SPHERE PREVIEW CONTAINER */}
         <div className="relative z-10 flex flex-col items-center animate-float w-full">
             
             {/* 1. The Sphere (Editable) */}
             <div 
                className={`
                    relative flex flex-col items-center justify-center text-center
                    w-40 h-40 rounded-full
                    bg-gradient-to-br ${colorClass}
                    shadow-[0_0_60px_rgba(0,0,0,0.5)]
                    border border-white/20
                    mb-6
                    group
                `}
             >
                <div className="absolute top-4 left-6 w-10 h-5 bg-white/30 rounded-full blur-md rotate-[-20deg] pointer-events-none"></div>
                <button 
                    onClick={(e) => { e.stopPropagation(); togglePreviewAudio(); }}
                    className="absolute -right-2 -top-2 w-10 h-10 bg-white text-black rounded-full shadow-lg flex items-center justify-center hover:scale-110 transition-transform z-20"
                >
                    {isPlayingPreview ? '⏸' : '▶'}
                </button>
                <div className={`px-2 w-full flex flex-col items-center z-10 ${textColor}`}>
                    <input 
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className={`w-full bg-transparent text-center text-xl font-bold border-b border-transparent hover:border-white/30 focus:border-white focus:outline-none transition-colors ${placeholderColor} truncate`}
                        placeholder="姓名"
                        maxLength={8}
                    />
                    <input 
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className={`w-full bg-transparent text-center text-xs uppercase tracking-wide opacity-90 mt-1 border-b border-transparent hover:border-white/30 focus:border-white focus:outline-none transition-colors ${placeholderColor} truncate`}
                        placeholder="职位/公司"
                        maxLength={12}
                    />
                </div>
             </div>

             {/* 2. The Info Panel (Editable) */}
             <div className="w-full bg-white/10 backdrop-blur-xl border border-white/20 p-6 rounded-3xl shadow-2xl relative flex flex-col gap-4">
                <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 bg-white/10 backdrop-blur-xl border-l border-t border-white/20 rotate-45"></div>
                <div>
                    <label className="text-[10px] uppercase tracking-widest text-blue-200/50 font-bold mb-1 block">我的诉求</label>
                    <textarea 
                        value={editSummary}
                        onChange={(e) => setEditSummary(e.target.value)}
                        className="w-full bg-black/20 text-white text-sm rounded-lg p-3 border border-transparent focus:border-blue-400 focus:outline-none focus:bg-black/40 transition-all resize-none leading-relaxed text-center"
                        rows={2}
                        placeholder="来这里想做什么？"
                        maxLength={30}
                    />
                </div>
                <div>
                    <label className="text-[10px] uppercase tracking-widest text-blue-200/50 font-bold mb-1 block">身份标签 (空格分隔)</label>
                    <input 
                        value={editTagsString}
                        onChange={(e) => setEditTagsString(e.target.value)}
                        className="w-full bg-black/20 text-blue-200 text-sm rounded-lg p-2 border border-transparent focus:border-blue-400 focus:outline-none focus:bg-black/40 transition-all text-center placeholder:text-blue-200/30"
                        placeholder="市场 融资 AIGC"
                    />
                </div>
             </div>
         </div>

         <div className="flex flex-col gap-3 w-full mt-8 z-10">
            <button 
              onClick={handleConfirmSend}
              className="w-full py-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-2xl font-black text-lg shadow-xl shadow-blue-900/40 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2"
            >
              ✅ 确认签到上墙
            </button>
            <button 
              onClick={handleRetry}
              className="w-full py-3 bg-white/5 border border-white/10 rounded-2xl font-bold text-gray-300 hover:bg-white/10 active:bg-white/5 transition-all"
            >
              🔄 重新录制
            </button>
         </div>
      </div>
    );
  }

  // --- Render Recording UI ---
  return (
    <div className="flex flex-col items-center justify-between h-full p-6 w-full max-w-lg mx-auto relative touch-none select-none">
      {/* Navigation Switch - Hidden on mobile, shown on md+ screens */}
      <div className="absolute top-2 right-2 z-50 hidden md:block">
        <button 
          onClick={onGoToWall}
          className="bg-black/30 hover:bg-black/50 text-xs px-4 py-2 rounded-full border border-white/10 backdrop-blur-md transition-colors flex items-center gap-2 text-gray-300"
        >
          <span>📺</span> 大屏端
        </button>
      </div>

      {/* Header */}
      <div className="text-center mt-8 space-y-2 z-10">
        <h1 className="text-4xl font-black bg-clip-text text-transparent bg-gradient-to-r from-cyan-300 to-indigo-400 drop-shadow-lg italic">
          VoiceCheckin
        </h1>
        <p className="text-blue-200 text-sm font-medium tracking-wide">按住说话，完成现场签到</p>
      </div>

      {/* Prompts */}
      <div className="w-full space-y-4 z-10 my-4">
        <div className="glass-panel p-5 rounded-2xl">
          <p className="text-blue-200/60 text-[10px] uppercase tracking-wider mb-3 font-bold">请通过语音告诉大家：</p>
          <ul className="space-y-3 text-base font-bold text-white/90">
            <li className="flex items-center gap-3">
              <span className="text-xl">👤</span> 我是谁？(姓名/公司)
            </li>
            <li className="flex items-center gap-3">
              <span className="text-xl">🛠️</span> 我在做什么业务？
            </li>
            <li className="flex items-center gap-3">
              <span className="text-xl">🤝</span> 本次活动想找什么资源？
            </li>
          </ul>
        </div>
      </div>

      {/* Main Action Area */}
      <div className="flex-1 flex flex-col items-center justify-center relative w-full min-h-[350px]">
        {/* Visual Rings - Scaled Up */}
        {(isRecording || isStarting) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className={`w-[400px] h-[400px] bg-purple-500/30 rounded-full absolute ${isRecording ? 'animate-ripple' : 'animate-pulse'}`}></div>
            <div className={`w-[400px] h-[400px] bg-blue-500/30 rounded-full absolute ${isRecording ? 'animate-ripple' : 'animate-pulse'}`} style={{ animationDelay: '0.5s' }}></div>
          </div>
        )}

        {/* The Button Container - EXPANDED TOUCH AREA */}
        {/* CRITICAL: touch-action: none prevents scrolling while pressing */}
        <div 
          id="record-container"
          className="relative flex items-center justify-center w-96 h-96 cursor-pointer touch-none select-none"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp} 
          onContextMenu={(e) => e.preventDefault()} 
          style={{ touchAction: 'none' }}
        >
            {/* The actual visible button - BIGGER (72x72 tailwind = 288px) */}
            <div
                id="record-btn"
                className={`
                    relative z-20 w-72 h-72 rounded-full flex items-center justify-center shadow-[0_0_50px_rgba(0,0,0,0.3)] transition-all duration-200
                    ${isProcessing ? 'bg-gray-700 cursor-default scale-90' : ''}
                    ${isRecording ? 'bg-gradient-to-br from-rose-500 to-pink-600 scale-105 shadow-rose-500/50 border-8 border-rose-400/30' : 
                      isStarting ? 'bg-gradient-to-br from-indigo-500 to-purple-600 scale-100 shadow-indigo-500/50 border-8 border-white/20' :
                      'bg-gradient-to-br from-blue-500 to-indigo-600 hover:scale-105 active:scale-95 hover:shadow-blue-500/40 border-8 border-white/5'}
                    backdrop-blur-sm 
                    ${isProcessing ? 'pointer-events-auto' : 'pointer-events-none'} 
                `}
            >
                {isProcessing ? (
                    <div className="flex flex-col items-center justify-center h-full w-full" onClick={(e) => e.stopPropagation()}>
                        <div className="animate-spin text-5xl mb-3">🪐</div>
                        <span className="text-base text-white/90 font-bold mb-2">星球生成中...</span>
                        
                        {/* Cancel Button */}
                        <button 
                            onClick={handleManualCancel}
                            className="mt-2 px-4 py-1.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-full text-xs font-bold text-red-300 hover:text-red-200 transition-colors flex items-center gap-1 z-30 pointer-events-auto"
                        >
                            <span>❌</span> 打断重来
                        </button>
                    </div>
                ) : isStarting ? (
                     <div className="flex flex-col items-center justify-center h-full">
                        <div className="animate-spin text-5xl mb-2">🔄</div>
                        <span className="text-sm font-bold tracking-widest uppercase text-white/80">启动中...</span>
                     </div>
                ) : isRecording ? (
                    <div className="flex flex-col items-center justify-center h-full">
                    <span className="text-8xl font-black text-white drop-shadow-lg tabular-nums animate-pulse">{timeLeft}</span>
                    <span className="text-sm font-bold tracking-widest uppercase mt-2">松开结束</span>
                    </div>
                ) : (
                    <div className="flex flex-col items-center">
                    <span className="text-7xl mb-3 drop-shadow-md">🎙️</span>
                    <span className="text-xl font-black tracking-widest uppercase text-white/90">
                        {hasPermission ? "按住说话" : "点击授权"}
                    </span>
                    </div>
                )}
            </div>
            
            {/* Pulsing Hint for "Click to Authorize" state */}
            {!hasPermission && !isProcessing && (
                <div className="absolute inset-0 rounded-full border-4 border-blue-400/50 animate-ping opacity-50 pointer-events-none scale-75"></div>
            )}
        </div>
        
        <div className="mt-4 flex flex-col items-center min-h-[40px] px-4">
             <p className={`font-bold text-sm transition-colors duration-300 text-center ${statusMessage ? 'text-cyan-300' : 'text-transparent'}`}>
                {statusMessage || "Ready"}
             </p>
             {errorDetail && (
                 <p className="text-[10px] text-red-300/80 text-center mt-1 max-w-xs leading-tight animate-fade-in border border-red-500/20 bg-red-900/20 p-2 rounded-lg">
                     💡 {errorDetail}
                 </p>
             )}
        </div>
      </div>
    </div>
  );
};

export default InputView;