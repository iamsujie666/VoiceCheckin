import React, { useState, useEffect } from 'react';
import InputView from './components/InputView';
import DisplayView from './components/DisplayView';

type ViewMode = 'home' | 'input' | 'display';

const App: React.FC = () => {
  const [view, setView] = useState<ViewMode>('home');
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      // Simple check: width < 768px or user agent check
      const mobile = window.innerWidth < 768 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
      setIsMobile(mobile);
      
      // Safety: If somehow on display view but switched to mobile, force back to home
      if (mobile && view === 'display') {
        setView('home');
      }
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, [view]);

  return (
    <div className="h-full w-full">
      {view === 'home' && (
        <div className="flex flex-col items-center justify-center h-screen p-6 relative overflow-hidden">
          {/* Vibrant Blobs */}
          <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-purple-600/30 rounded-full blur-[100px] animate-pulse"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-blue-600/30 rounded-full blur-[100px] animate-pulse" style={{animationDelay: '2s'}}></div>

          <div className="text-center space-y-4 max-w-2xl z-10 animate-pop-in">
            <h1 className="text-5xl md:text-7xl font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-blue-400 to-purple-500 drop-shadow-[0_0_30px_rgba(100,100,255,0.5)]">
              VoiceCheckin
            </h1>
            <p className="text-xl md:text-2xl text-blue-100/90 font-medium">
              用声音签到，剩下的交给<span className="text-yellow-300 font-bold mx-1">AI</span>
            </p>
            
            {/* Guide Card */}
            <div className="glass-panel rounded-3xl p-6 mt-8 mx-4 text-left shadow-2xl transform rotate-1 hover:rotate-0 transition-transform duration-300">
              <h3 className="text-white font-bold text-lg mb-4 flex items-center gap-2">
                <span>📝</span> 签到流程
              </h3>
              <ul className="space-y-4 text-gray-200 text-sm md:text-base font-medium">
                <li className="flex items-start gap-3">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold shadow-lg">1</span>
                  <span><strong>语音录入</strong>：简单介绍自己（姓名、公司、本次来意）。</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold shadow-lg">2</span>
                  <span><strong>AI 生成</strong>：系统自动生成你的“个人星球”名片。</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold shadow-lg">3</span>
                  <span><strong>大屏互动</strong>：星球汇入大屏星系，匹配志同道合的伙伴。</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col w-full max-w-md gap-4 z-10 mt-12 px-4">
            <button
              onClick={() => setView('input')}
              className="w-full py-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 rounded-xl font-bold text-xl shadow-xl shadow-blue-900/40 transform transition-all hover:scale-105 active:scale-95 flex items-center justify-center gap-2 group"
            >
              <span>🎙️</span> 
              <span>开始语音签到</span>
            </button>

            {!isMobile && (
              <button
                onClick={() => setView('display')}
                className="w-full py-4 bg-gray-800/50 hover:bg-gray-700/60 border border-gray-600 hover:border-blue-400/50 rounded-xl font-bold text-lg text-gray-300 hover:text-white transition-all flex items-center justify-center gap-2 backdrop-blur-sm"
              >
                <span>📺</span> 
                <span>打开活动大屏</span>
              </button>
            )}
            
            {isMobile && (
               <p className="text-xs text-white/40 text-center">手机端仅支持签到，请在大屏查看星系效果</p>
            )}
          </div>
          
          <div className="absolute bottom-6 text-center text-white/20 text-[10px] font-mono tracking-widest uppercase">
            Vibe Coding by iamsujie
          </div>
        </div>
      )}

      {view === 'input' && <InputView onGoToWall={() => setView('display')} />}
      
      {/* PERFORMANCE: Only mount DisplayView if strictly NOT mobile. This prevents data fetching. */}
      {view === 'display' && !isMobile && (
        <DisplayView onBack={() => setView('home')} onSwitchToInput={() => setView('input')} />
      )}
    </div>
  );
};

export default App;